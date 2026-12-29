import assert from 'node:assert/strict';
import test from 'node:test';
import {coffeeProgram191} from '../src/coffee-191';
import {coffeeFields} from '../src/coffee-program';
const values:Record<string,number>={ph:5.96,conductivity:144.36,carbonate:0,organic_matter:2.16,nitrogen:.1,phosphorus:8.63,potassium_available:145.23,cec:11,calcium_exchangeable:9.63,magnesium_exchangeable:.63,potassium_exchangeable:.4,sodium_exchangeable:.2,aluminium_exchangeable:0,acidity_saturation:0,bulk_density:1.28};
const sample={crop_id:'test',sample_type:'own',review_status:'validated',sampled_on:'2026-12-01',depth_cm:15,altitude_m:940,validated_parameters:coffeeFields.filter(f=>f[0] in values).map(([code,label,unit])=>({code,label,unit,value:values[code],kind:'reported' as const,table:'test'}))};
const crop={id:'test',stage:'productive',area_ha:2,crop_type:{slug:'cafe'}};
const base={plants_per_ha:5000,target_yield_qq_ha:50,age_months:60,application_count:4,fertilization_mode:'chemical',fertilizer_sources:['Yaramila complex','Molimax frutales','Compomaster'],application_history:'none'};
const approximate=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);
const run=(d={})=>coffeeProgram191(sample,crop,{...base,...d},'2026-12-28');
test('1.9.1 recalculated Excel after corrected BM17; 50 qq/ha, 4 applications',()=>{
 const p=run();assert.equal(p.version,'AgroCIC 1.9.1');assert.equal(p.calculation_depth_cm,20);assert.equal(p.measured_depth_cm,15);assert.equal(p.mass,2560000);
 [117.938686171429,69.8814976,212.5].forEach((v,i)=>approximate(p.need[i],v));
 const expected:Record<string,number>={'Yaramila complex':635.286341818182,Urea:85.1373473608131,'Cloruro de potasio':163.580764121212,Magnocal:100,Ulexita:50,'Sulfato de Cobre':2.4,'Sulfato de Zinc':2.4,'Sulfato de Manganeso':2.4};
 assert.equal(p.rows.length,Object.keys(expected).length);
 for(const row of p.rows){approximate(row.kgHa,expected[row.name]);approximate(row.perApplication.reduce((a,b)=>a+b,0),row.kgPlot)}
 assert.deepEqual(p.rows.find(r=>r.name==='Sulfato de Manganeso')!.perApplication,[4.8,0,0,0]);
});
test('Excel recalculated with alternate yield, age and application endpoints',()=>{
 const sources=['Urea','Super fosfato triple','Cloruro de potasio'];
 const p=run({fertilizer_sources:sources,target_yield_qq_ha:20,age_months:36,application_count:2});
 const expected:Record<string,number>={'Cloruro de potasio':141.66666666666666,Urea:56.0778891925466,'Super fosfato triple':47.5684730434782,Magnocal:140,Ulexita:40,'Sulfato de Cobre':2.3,'Sulfato de Zinc':2.3,'Sulfato de Manganeso':2.3};
 for(const r of p.rows)approximate(r.kgHa,expected[r.name]);assert.equal(p.rows.length,8);assert.deepEqual(p.rows.find(r=>r.name==='Ulexita')!.perApplication,[80,0]);
 const q=run({fertilizer_sources:sources,target_yield_qq_ha:30,application_count:5});
 const expected2:Record<string,number>={'Cloruro de potasio':212.5,Urea:122.84807552795,'Super fosfato triple':82.3510817391304,Magnocal:60,Ulexita:30,'Sulfato de Cobre':1.8,'Sulfato de Zinc':1.8,'Sulfato de Manganeso':1.8};
 for(const r of q.rows)approximate(r.kgHa,expected2[r.name]);assert.equal(q.rows.length,8);assert.deepEqual(q.rows.find(r=>r.name==='Ulexita')!.perApplication,[12,12,12,12,12]);
});
test('never interpolate, guess missing readings, or silently add conventional correction to organic plan',()=>{
 assert.throws(()=>run({target_yield_qq_ha:25}),/meta oficial/);
 assert.throws(()=>coffeeProgram191({...sample,validated_parameters:sample.validated_parameters.filter(v=>v.code!=='phosphorus')},crop,base,'2026-12-28'),/Faltan resultados/);
 assert.throws(()=>coffeeProgram191({...sample,review_status:'pending'},crop,base,'2026-12-28'),/validado/);
 assert.throws(()=>run({fertilization_mode:'organic',target_yield_qq_ha:40,age_months:48,application_count:3}),/orgánico está en preparación/);
 assert.throws(()=>run({application_history:'previous'}),/cuántos abonamientos/);
 assert.throws(()=>run({fertilizer_sources:[]}),/tres fuentes/);
});
test('known prior amounts credit nutrients, with completed first-application supplements',()=>{
 const p=run({application_history:'previous',completed_applications:1,applied_fertilizers:[{name:'Urea',kg:40},{name:'Magnocal',kg:200},{name:'Sulfato de Cobre',kg:4.8},{name:'Sulfato de Zinc',kg:4.8},{name:'Sulfato de Manganeso',kg:4.8}]});
 approximate(p.credited[0],9.2);assert.equal(p.applications,3);assert.equal(p.rows.some(r=>r.name==='Magnocal'),false);
 assert.throws(()=>run({application_history:'previous',completed_applications:1,applied_fertilizers:[{name:'Urea',kg:40}]}),/complementos pendientes/);
});

import {coffeePhGuidance,coffeePhProduct,coffeePhBand} from '../src/coffee-ph-guidance';
import {officialSoilSourceHashes} from '../src/official-drive';
test('agronomist reply: optional carbonate and fixed calculation depth never fill source measurements',()=>{
 const input={...sample,depth_cm:null,validated_parameters:sample.validated_parameters.filter(f=>f.code!=='carbonate')};
 const p=coffeeProgram191(input,crop,base,'2026-12-28');
 assert.equal(p.measured_depth_cm,null);assert.equal(p.calculation_depth_cm,20);assert.equal(p.mass,run().mass);
 assert.equal(input.depth_cm,null);assert.ok(!input.validated_parameters.some(f=>f.code==='carbonate'));
 assert.throws(()=>coffeeProgram191({...input,altitude_m:null},crop,base,'2026-12-28'),/altitud/);
});
test('organic mode never emits conventional doses even when its mixture could cover all nutrients',()=>{
 assert.throws(()=>run({fertilization_mode:'organic'}),/orgánico está en preparación/);
 assert.throws(()=>run({fertilization_mode:'other'}),/sistema/);
});
test('official pH catalog retains aliases, cautions, and does not invent a borderline rule',()=>{
 assert.equal(coffeePhProduct('Sullfato de amonio')?.acid,'no');
 assert.equal(coffeePhProduct('Super fosfato triple')?.acid,'caution');
 assert.equal(coffeePhProduct('Magnocal')?.alkaline,'no');
 assert.equal(coffeePhProduct('Sulfato de Manganeso')?.acid,'caution');
 assert.equal(coffeePhBand(5.4),'acid');assert.equal(coffeePhBand(5.96),'undetermined');assert.equal(coffeePhBand(7.6),'alkaline');
 assert.equal(coffeePhGuidance(null,'general').products.length,26);
 const acid={...sample,validated_parameters:sample.validated_parameters.map(f=>f.code==='ph'?{...f,value:5.4}:f)};
 assert.throws(()=>coffeeProgram191(acid,crop,{...base,fertilizer_sources:['Sullfato de amonio','Super fosfato triple','Cloruro de potasio']},'2026-12-28'),/no recomienda/);
 const p=coffeeProgram191(acid,crop,{...base,fertilizer_sources:['Urea','Super fosfato triple','Cloruro de potasio']},'2026-12-28');
 assert.ok(p.warnings.some(w=>w.includes('Urea')));
});
import {coffeeReferenceCandidates,automaticCoffeeReferenceEligible,coffeeReferenceMissingReason,coffeeReferencePolicy} from '../src/regional-observations';
import {sampleReview} from '../src/soil-review';
test('automatic regional doses use complete official non-rice references without individual authorization',()=>{
 const point={...crop,latitude:-6,longitude:-77,soil_altitude_m:940};
 const ref={...sample,id:'reference',revision:1,crop_id:null,owner_id:null,sample_type:'reference',source_sha256:officialSoilSourceHashes[0],reference_authorized_at:null,sampled_on:null,depth_cm:null,latitude:-6,longitude:-77,validated_parameters:sample.validated_parameters.filter(f=>f.code!=='carbonate')};
 const regional=coffeeProgram191(ref,point,base,'2026-12-28',true);
 assert.equal(regional.calculation_depth_cm,20);assert.equal(regional.reference_policy,coffeeReferencePolicy.version);assert.equal(regional.reference_distance_km,0);
 assert.equal(ref.reference_authorized_at,null);
 assert.equal(automaticCoffeeReferenceEligible(ref),true);
 assert.equal(sampleReview(ref).automatic_coffee_reference,true);
 assert.ok(!sampleReview(ref).issues.some(i=>i.code==='reference_not_evaluable'));
 const distant={...ref,latitude:-6.13,altitude_m:1140};
 const p=coffeeProgram191(distant,point,base,'2026-12-28',true);
 assert.ok(p.reference_distance_km!>14&&p.reference_distance_km!<15);assert.equal(p.reference_altitude_difference_m,200);assert.ok(p.warnings.some(w=>w.includes('alcance ampliado')));
 const cacao={...ref,validated_parameters:[...ref.validated_parameters,{code:'sample_crop',unit:'texto',value:'Cacao',kind:'reported' as const,label:'Cultivo',table:'test'}]};
 assert.equal(coffeeProgram191(cacao,point,base,'2026-12-28',true).calculation_depth_cm,20);
 for(const invalid of [
   {...ref,altitude_m:null},{...ref,altitude_m:1141},{...ref,latitude:-6.14},{...ref,longitude:null},{...ref,source_sha256:'not-official'},
   {...ref,owner_id:'private'},{...ref,crop_id:'other'},{...ref,retired_at:'2026-12-28'},{...ref,review_status:'pending'},
   {...ref,validated_parameters:ref.validated_parameters.filter(v=>v.code!=='phosphorus')},
   {...ref,validated_parameters:ref.validated_parameters.map(v=>v.code==='phosphorus'?{...v,unit:'unknown'}:v)},
   {...ref,validated_parameters:[...ref.validated_parameters,ref.validated_parameters.find(v=>v.code==='ph')!]},
   {...ref,validated_parameters:[...ref.validated_parameters,{code:'sample_crop',unit:'texto',value:'Arroz',kind:'reported',label:'Cultivo',table:'test'}]}
 ])assert.throws(()=>coffeeProgram191(invalid,point,base,'2026-12-28',true),/referencia oficial compatible/);
 assert.throws(()=>coffeeProgram191(ref,{...point,soil_altitude_m:null},base,'2026-12-28',true),/referencia oficial compatible/);
 assert.throws(()=>coffeeProgram191(ref,point,{...base,fertilization_mode:'organic'},'2026-12-28',true),/orgánico está en preparación/);
 const candidates=coffeeReferenceCandidates({latitude:-6,longitude:-77,altitude_m:940},[
  {...distant,id:'far'},{...ref,id:'close-but-incomplete',validated_parameters:ref.validated_parameters.filter(v=>v.code!=='phosphorus')},
  {...ref,id:'near-complete',latitude:-6.02}
 ]);
 assert.equal(candidates[0].item.id,'near-complete');assert.equal(candidates[1].item.id,'far');assert.equal(candidates[2].canCalculate,false);
});

test('validated regional source reports precise calculation blocker without changing eligibility',()=>{
 const point={latitude:-6,longitude:-77,altitude_m:940};
 const ref={...sample,id:'reference',revision:1,crop_id:null,owner_id:null,sample_type:'reference',source_sha256:officialSoilSourceHashes[0],latitude:-6,longitude:-77};
 assert.equal(coffeeReferenceMissingReason(point,[ref]),null);
 assert.match(coffeeReferenceMissingReason({...point,altitude_m:null},[ref])!,/altitud de tu parcela/);
 assert.match(coffeeReferenceMissingReason({...point,latitude:null},[ref])!,/ubicación/);
 assert.match(coffeeReferenceMissingReason(point,[{...ref,altitude_m:null}])!,/registro de altitud/);
 assert.match(coffeeReferenceMissingReason(point,[{...ref,altitude_m:1141}])!,/200 m/);
 assert.match(coffeeReferenceMissingReason(point,[{...ref,latitude:-6.15}])!,/15 km/);
 assert.match(coffeeReferenceMissingReason(point,[{...ref,validated_parameters:ref.validated_parameters.filter(f=>f.code!=='phosphorus')}])!,/resultados válidos/);
});
