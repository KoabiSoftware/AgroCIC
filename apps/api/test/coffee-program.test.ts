import test from 'node:test';
import assert from 'node:assert/strict';
import {coffeeProgram,coffeeSettings,coffeeFields,organic,sampleAge} from '../src/coffee-program';
import {regionalTier} from '../src/soil-methods';
import {geoReport} from '../src/farmer-analysis';

const values:Record<string,number>={ph:5.8,organic_matter:4.41,nitrogen:.2205,phosphorus:7.2,potassium_available:145.3,
 cec:12.9,calcium_exchangeable:11.36,magnesium_exchangeable:.96,aluminium_exchangeable:0,bulk_density:1.27};
const sample={review_status:'validated',revision:1,sampled_on:'2026-01-01',sample_type:'own',crop_id:'p',sample_code:'QA',
 source:'QA',latitude:-6,longitude:-77,altitude_m:940,depth_cm:15,validated_parameters:coffeeFields.map(([code,label,unit])=>({code,label,unit,value:values[code]}))};
const crop={id:'p',area_ha:2,stage:'productive',crop_type:{slug:'cafe'}};
const settings=coffeeSettings.parse({revision:1,system:'chemical',years:5,density:5000,target:50,applications:4,products:['Yaramila Hydran','Molimax frutales','Compomaster']});
const date='2026-12-23';

test('AGROCIC 1.9.0 cached D7:D18 and F18, including low K and first-only elements',()=>{
 const result=coffeeProgram(sample,crop,settings,date);
 assert.equal(result.mass,1905000);
 assert.equal(result.readings[0].reading,'Moderadamente ácido');
 assert.equal(result.need[2],212.5);
 const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-7,String(a));
 close(result.rows[0].kgHa,536.0766566917293);
 close(result.rows[1].kgHa,113.64131680941483);
 close(result.rows[2].kgHa,184.40905871428566);
 close(result.rows.reduce((a,b)=>a+b.kgHa,0),988.92703221543);
 close(result.rows.reduce((a,b)=>a+b.kgEach,0),651.6635161077149);
});
test('Organic source restrictions, applications, stage and review',()=>{
 for(const applications of [2,3,4,5]){
  const p=coffeeProgram(sample,crop,{...settings,applications,system:'organic',products:organic},date);
  assert.ok(p.rows.every(r=>Math.abs(r.kgEach*r.rounds-r.kgPlot)<1e-7));
  assert.ok(p.rows.filter(r=>r.rounds===applications).every(r=>organic.includes(r.name)||r.name==='Ulexita'));
 }
 for(const applications of [1,6,3.5])assert.equal(coffeeSettings.safeParse({...settings,applications}).success,false);
 assert.equal(coffeeSettings.safeParse({...settings,system:'special'}).success,false);
 assert.throws(()=>coffeeProgram(sample,crop,{...settings,system:'organic'},date));
 assert.throws(()=>coffeeProgram({...sample,review_status:'pending'},crop,settings,date));
 assert.throws(()=>coffeeProgram({...sample,validated_parameters:[]},crop,settings,date));
 assert.throws(()=>coffeeProgram(sample,{...crop,stage:'nursery'},settings,date));
});
test('Inclusive distance, elevation and calendar limits',()=>{
 assert.deepEqual([[5,50],[10,100],[15,200],[8,150],[15.01,30],[1,201]].map(([a,b])=>regionalTier(a,b)),[1,2,3,3,0,0]);
 assert.equal(sampleAge('2024-12-23',date),'warning');
 assert.equal(sampleAge('2024-12-22',date),'historical');
 assert.equal(sampleAge(null,date),'historical');
});
test('GeoJSON keeps reported fields provisional and never merges plots',()=>{
 const point={type:'Feature',properties:{ph:5.8,k_ppm:145.3},geometry:{type:'Point',coordinates:[-77,-6]}};
 assert.equal(geoReport(Buffer.from(JSON.stringify(point))).length,2);
 assert.deepEqual(geoReport(Buffer.from(JSON.stringify({type:'FeatureCollection',features:[point,point]}))),[]);
 assert.throws(()=>geoReport(Buffer.from('{}')));
});

test('Previous compound fertilizer is credited once for all three nutrients',()=>{
 const result=coffeeProgram(sample,crop,{...settings,applied:{'Molimax frutales':100,'Magnocal':100}},date);
 assert.deepEqual(result.credited,[7.5,5,12.5]);
 assert.equal(result.rows.find(r=>r.name==='Magnocal')?.kgPlot,100);
});

test('Private upload rejects mismatched content, uses parcel scope and rolls back failed links',async()=>{
 const {CoffeeController}=require('../dist/coffee-controller');
 const paths:string[]=[],removed:string[]=[];
 const storage={from:()=>({upload:async(path:string)=>{paths.push(path);return {error:null};},
  remove:async([path]:string[])=>removed.push(path)})};
 const controller=new CoffeeController({crop:async()=>({owner_id:'owner'})},{admin:()=>({storage})},{});
 const ctx={user:{id:'owner'},db:{rpc:async(_:string,p:any)=>({data:{id:'sample',original_path:p.p_path,fields:p.p_fields},error:null})}};
 const buffer=Buffer.from(JSON.stringify({type:'Feature',geometry:{type:'Point',coordinates:[-77,-6]},properties:{ph:6}}));
 const file={size:buffer.length,buffer};
 await assert.rejects(controller.submitAnalysis(ctx,'parcel',file,{format:'image'}));
 assert.equal(paths.length,0);
 const row=await controller.submitAnalysis(ctx,'parcel',file,{format:'geojson'});
 assert.equal(row.fields[0].value,6);
 assert.ok(paths[0].startsWith('farmer/owner/parcel/'));
 await assert.rejects(controller.submitAnalysis({...ctx,db:{rpc:async()=>({error:{message:'QA'}})}},'parcel',file,{format:'geojson'}));
 assert.deepEqual(removed,[paths[1]]);
 const duplicate=await controller.submitAnalysis({...ctx,db:{rpc:async()=>({data:{id:'sample',original_path:paths[0]},error:null})}},'parcel',file,{format:'geojson'});
 assert.equal(duplicate.id,'sample');assert.deepEqual(removed,[paths[1],paths[2]]);
});
