import assert from 'node:assert/strict';
import test from 'node:test';
import {coffeeProgram191} from '../src/coffee-191';
import {coffeeFields} from '../src/coffee-program';
const values:Record<string,number>={ph:5.96,conductivity:144.36,carbonate:0,organic_matter:2.16,nitrogen:.1,phosphorus:8.63,potassium_available:145.23,cec:11,calcium_exchangeable:9.63,magnesium_exchangeable:.63,potassium_exchangeable:.4,sodium_exchangeable:.2,aluminium_exchangeable:0,acidity_saturation:0,bulk_density:1.28};
const sample={crop_id:'test',sample_type:'own',review_status:'validated',sampled_on:'2026-12-01',depth_cm:15,altitude_m:940,validated_parameters:coffeeFields.filter(f=>f[0] in values).map(([code,label,unit])=>({code,label,unit,value:values[code],kind:'reported',table:'test'}))};
const crop={id:'test',stage:'productive',area_ha:2,crop_type:{slug:'cafe'}};
const base={plants_per_ha:5000,target_yield_qq_ha:50,age_months:60,application_count:4,fertilization_mode:'chemical',fertilizer_sources:['Yaramila complex','Molimax frutales','Compomaster'],application_history:'none'};
const approximate=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);
const run=(d={})=>coffeeProgram191(sample,crop,{...base,...d},'2026-12-28');
test('1.9.1 recalculated Excel after corrected BM17; 50 qq/ha, 4 applications',()=>{
 const p=run();assert.equal(p.version,'AgroCIC 1.9.1');
 [126.84687177142857,72.41112319999999,212.5].forEach((v,i)=>approximate(p.need[i],v));
 const expected:Record<string,number>={'Yaramila complex':658.282938181818,Urea:98.30388573235462,'Cloruro de potasio':156.68178521212127,Magnocal:100,Ulexita:50,'Sulfato de Cobre':2.4,'Sulfato de Zinc':2.4,'Sulfato de Manganeso':2.4};
 assert.equal(p.rows.length,Object.keys(expected).length);
 for(const row of p.rows){approximate(row.kgHa,expected[row.name]);approximate(row.perApplication.reduce((a,b)=>a+b,0),row.kgPlot)}
 assert.deepEqual(p.rows.find(r=>r.name==='Sulfato de Manganeso')!.perApplication,[4.8,0,0,0]);
});
test('Excel recalculated with alternate yield, age and application endpoints',()=>{
 const sources=['Urea','Super fosfato triple','Cloruro de potasio'];
 const p=run({fertilizer_sources:sources,target_yield_qq_ha:20,age_months:36,application_count:2});
 const expected:Record<string,number>={'Cloruro de potasio':141.66666666666666,Urea:75.4435100621118,'Super fosfato triple':53.06765913043477,Magnocal:140,Ulexita:40,'Sulfato de Cobre':2.3,'Sulfato de Zinc':2.3,'Sulfato de Manganeso':2.3};
 for(const r of p.rows)approximate(r.kgHa,expected[r.name]);assert.equal(p.rows.length,8);assert.deepEqual(p.rows.find(r=>r.name==='Ulexita')!.perApplication,[80,0]);
 const q=run({fertilizer_sources:sources,target_yield_qq_ha:30,application_count:5});
 const expected2:Record<string,number>={'Cloruro de potasio':212.5,Urea:142.2136963975155,'Super fosfato triple':87.85026782608695,Magnocal:60,Ulexita:30,'Sulfato de Cobre':1.8,'Sulfato de Zinc':1.8,'Sulfato de Manganeso':1.8};
 for(const r of q.rows)approximate(r.kgHa,expected2[r.name]);assert.equal(q.rows.length,8);assert.deepEqual(q.rows.find(r=>r.name==='Ulexita')!.perApplication,[12,12,12,12,12]);
});
test('never interpolate, guess missing readings, or silently add conventional correction to organic plan',()=>{
 assert.throws(()=>run({target_yield_qq_ha:25}),/meta oficial/);
 assert.throws(()=>coffeeProgram191({...sample,validated_parameters:sample.validated_parameters.filter(v=>v.code!=='phosphorus')},crop,base,'2026-12-28'),/Faltan resultados/);
 assert.throws(()=>coffeeProgram191({...sample,review_status:'pending'},crop,base,'2026-12-28'),/validado/);
 assert.throws(()=>run({fertilization_mode:'organic',target_yield_qq_ha:40,age_months:48,application_count:3}),/déficit/);
 assert.throws(()=>run({application_history:'previous'}),/cuántos abonamientos/);
 assert.throws(()=>run({fertilizer_sources:[]}),/tres fuentes/);
});
test('known prior amounts credit nutrients, with completed first-application supplements',()=>{
 const p=run({application_history:'previous',completed_applications:1,applied_fertilizers:[{name:'Urea',kg:40},{name:'Magnocal',kg:200},{name:'Sulfato de Cobre',kg:4.8},{name:'Sulfato de Zinc',kg:4.8},{name:'Sulfato de Manganeso',kg:4.8}]});
 approximate(p.credited[0],9.2);assert.equal(p.applications,3);assert.equal(p.rows.some(r=>r.name==='Magnocal'),false);
 assert.throws(()=>run({application_history:'previous',completed_applications:1,applied_fertilizers:[{name:'Urea',kg:40}]}),/complementos pendientes/);
});
