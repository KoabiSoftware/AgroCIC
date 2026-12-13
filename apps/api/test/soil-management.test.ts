import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbook } from 'exceljs';
import { readFile } from 'node:fs/promises';
import { checked, chooseReference, measuredField, methodChecks, methodDraft, runMethod, verifyMethod, type Criteria, type Reference } from '../src/soil-methods';
import { coffeeForm, mappedWorkbookRow, readSoilWorkbook, workbookMethodPreview, workbookRows } from '../src/soil-workbook';
import { lamasWorkbookHash, sampleReview } from '../src/soil-review';

function method() {
  return checked(methodDraft,{version:'synthetic 1',crop_type_id:'00000000-0000-4000-8000-000000000001',modality:'organic',
    justification:'Synthetic QA only',definition:{inputs:[{key:'measured',unit:'ppm',from:'soil',field:'phosphorus'}],
      constants:[{key:'factor',value:2,unit:'factor',note:'Synthetic coefficient'}],
      operations:[{key:'total',unit:'ppm',operation:'multiply',left:'measured',right:'factor',output:true}],
      examples:[{name:'QA',input:{measured:5},expected:{total:10},tolerance:0}]}}).definition;
}

test('Managed methods handle a true zero, reject missing or ambiguous inputs and verify expected results',()=>{
  const draft=verifyMethod(method());
  assert.deepEqual(runMethod(draft,{measured:0}).result?.total,{value:0,unit:'ppm'});
  assert.equal(runMethod(draft,{measured:null}).result,null);
  assert.equal(methodChecks(draft).passed,true);
  const other=method();other.constants[0].value=3;
  assert.equal(methodChecks(other,draft).passed,false);
  assert.equal(methodChecks(other,draft).cases[0].before?.result?.total.value,10);
  const value={code:'phosphorus',label:'P',value:0,unit:'ppm',table:'A',kind:'reported'} as const;
  assert.equal(measuredField([value],'phosphorus','ppm'),0);
  assert.equal(measuredField([value],'phosphorus','mg/kg'),null);
  assert.equal(measuredField([value,{...value,value:7,table:'B'}],'phosphorus','ppm'),null);
  assert.throws(()=>checked(methodDraft,{definition:{operations:[{operation:'eval'}]}}));
  const withAltitude=method();
  withAltitude.inputs.push({key:'altitude',unit:'m',from:'parcel',field:'altitude_m'});
  assert.deepEqual(runMethod(verifyMethod(withAltitude),{measured:5,altitude:null}).missing,['altitude (m)']);
  assert.equal(runMethod(withAltitude,{measured:5,altitude:800}).result?.total.value,10);
});

test('Reference ranking uses published distance, altitude, age and measurements independently of labels',()=>{
  const requirements:Criteria={strong:{max_km:4,max_altitude_m:120},weak:{max_km:20,max_altitude_m:200},weak_behavior:'warn_only',
    max_age_days:450,required_fields:[{code:'phosphorus',unit:'ppm'}],excluded_departments:['Excluida']};
  const point={latitude:-6,longitude:-76,altitude_m:800};
  const sample:Reference={...point,latitude:-6.02,altitude_m:905,sampled_on:'2026-04-01',revision:1,id:'near',fields:[
    {code:'phosphorus',label:'P',value:5,unit:'ppm',table:'QA',kind:'reported'}]};
  const on='2026-12-05';
  assert.equal(chooseReference(point,[sample],null,on).status,'pending_criteria');
  assert.equal(chooseReference({...point,altitude_m:null},[sample],requirements,on).status,'missing_data');
  assert.equal(chooseReference(point,[],requirements,on).status,'no_reference');
  for(const excluded of [{...sample,department:'Excluida'},{...sample,altitude_m:1300},{...sample,sampled_on:'2023-05-01'},
    {...sample,fields:[]},{...sample,longitude:-74}]) assert.equal(chooseReference(point,[excluded],requirements,on).status,'no_reference');
  const weak={...sample,id:'weak',latitude:-6.1};
  assert.equal(chooseReference(point,[weak],requirements,on).status,'weak_reference');
  assert.equal(chooseReference(point,[weak],requirements,on).can_calculate,false);
  assert.equal(chooseReference(point,[weak,sample],requirements,on).item?.id,'near');
});

test('Preview maps separate workbook rows and preserves a formula cache, a zero and an absent value',async()=>{
  const book=new Workbook();
  const rows=book.addWorksheet('Lote QA');
  rows.addRow(['Código','Fósforo','Potasio']);
  rows.addRow(['QA-1',0]);
  rows.addRow(['QA-2',{formula:'2+3',result:5},4]);
  const bytes=Buffer.from(await book.xlsx.writeBuffer());
  const sheet=(await readSoilWorkbook(bytes)).worksheets[0];
  assert.deepEqual(workbookRows(sheet,1).rows.map(row=>row.row),[2,3]);
  const map={sample_code:'A',phosphorus:'B',potassium_available:'C'};
  const first=mappedWorkbookRow(sheet,2,map);
  const next=mappedWorkbookRow(sheet,3,map);
  assert.deepEqual(first.fields.map(field=>field.value),[0,null]);
  assert.deepEqual(next.fields.map(field=>[field.value,field.kind]),[[5,'calculated'],[4,'reported']]);
  await assert.rejects(readSoilWorkbook(Buffer.from('not an archive')));
});

test('The supplied Lamas workbook matches the cached values and separates samples from operations',{
  skip:!process.env.AGROCIC_VALIDATION_XLSX,
},async()=>{
  const sheet=(await readSoilWorkbook(await readFile(process.env.AGROCIC_VALIDATION_XLSX!))).worksheets[0];
  assert.ok(workbookRows(sheet,1).rows.length>1);
  const sample=coffeeForm(sheet)!;
  assert.equal(sample.district,'TABALOSOS');
  assert.equal(sample.fields.find(field=>field.code==='nitrogen'),undefined);
  assert.equal(sample.fields.find(field=>field.code==='nitrogen_calculated')?.value,.1075);
  const review=workbookMethodPreview(sheet);
  assert.ok(review.known_case?.checks.every(entry=>entry.passed));
  assert.equal(review.known_case?.checks.length,51);
  assert.ok(review.formulas.some(row=>row.cell==='Q24'&&row.expression.includes('138')));
  assert.ok(review.formulas.some(row=>row.cell==='Q31'&&row.expression.includes('138')));
});

test('Sample review separates provenance, incomplete data and geographic eligibility',()=>{
  const draft={source_sha256:lamasWorkbookHash,review_status:'draft',sample_type:'reference'};
  const pending=sampleReview(draft);
  assert.deepEqual(pending.issues.map(item=>item.code),['draft','incomplete_data','location_pending','reference_not_evaluable','unverified_link']);
  assert.equal(pending.source_identity?.citation,'FORMATO CAFE.xlsx, A7');
  const own=sampleReview({...draft,review_status:'validated',sample_type:'own',crop_id:'qa',validated_parameters:[{label:'pH',value:5,unit:'pH'}]});
  assert.deepEqual(own.issues.map(item=>item.code),['location_pending']);
  const reviewed={...draft,review_status:'validated',validated_parameters:[{label:'pH',value:5,unit:'pH'}]};
  const reference=sampleReview(reviewed);
  assert.equal(reference.documentary,true);
  assert.deepEqual(reference.issues.map(item=>item.code),['location_pending','reference_not_evaluable']);
  assert.equal(sampleReview({...reviewed,reference_authorized_at:'2026-12-13'}).documentary,false);
  assert.equal(sampleReview({...reviewed,owner_id:'owner'}).documentary,false);
  assert.equal(sampleReview({...reviewed,retired_at:'2026-12-13'}).documentary,false);
});
