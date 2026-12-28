import assert from 'node:assert/strict';
import test from 'node:test';
import {coffee191PlanFields} from '../src/coffee-191-setup';
test('existing unsupported target, missing new fields and prior history are reported without mutating the plan',()=>{
 const legacy={target_yield_qq_ha:25,application_history:'previous',age_months:48,plants_per_ha:3333,fertilization_mode:'chemical'};
 const original={...legacy};
 assert.deepEqual(coffee191PlanFields(legacy),['meta de producción de la tabla oficial','número de abonamientos','tres fuentes de fertilizantes','fertilizantes, cantidades y número de abonamientos anteriores']);
 assert.deepEqual(legacy,original);
});
test('complete new conventional and organic plans need no migration',()=>{
 const current={target_yield_qq_ha:30,application_history:'none',age_months:48,plants_per_ha:3333,fertilization_mode:'chemical',application_count:3,fertilizer_sources:['Urea','Super fosfato triple','Cloruro de potasio']};
 assert.deepEqual(coffee191PlanFields(current),[]);
 assert.deepEqual(coffee191PlanFields({...current,fertilization_mode:'organic',fertilizer_sources:undefined}),[]);
 assert.deepEqual(coffee191PlanFields({...current,application_history:'previous',completed_applications:1,applied_fertilizers:[{name:'Urea',kg:20}]}),[]);
});
import {SoilParcelService} from '../src/soil-parcel';
function fixtureDb(plan:any,pending:boolean,observations:any[]=[]){
 return {from(table:string){
  let selected='';
  const query:any={select(value:string){selected=value;return query},eq(){return query},in(){return query},is(){return query},lte(){return query},order(){return query},limit(){return query},not(){return query},
   gte(){return query},range:async()=>({data:selected==='latitude,longitude,altitude_m,sampled_on,validated_parameters'?observations:[],error:null}),
   maybeSingle:async()=>({data:table==='plans'?plan:table==='soil_analyses'&&selected==='id,review_status,sampled_on'&&pending?{id:'pending',review_status:'pending',sampled_on:'2026-12-15'}:null,error:null}),
   upsert:async()=>({data:null,error:null}),
   then(resolve:(x:any)=>void){resolve({data:[],error:null})}
  };return query;
 }};
}
test('actual recommendation endpoint reports prior legacy plan and pending soil separately',async()=>{
 const previous=process.env.SUPABASE_SERVICE_ROLE_KEY;process.env.SUPABASE_SERVICE_ROLE_KEY='test-fixture';
 try{
  const details={target_yield_qq_ha:25,application_history:'previous',age_months:48,plants_per_ha:3333,fertilization_mode:'chemical'};
  const db=fixtureDb({id:'plan',details,created_at:'2026-12-27',updated_at:'2026-12-27'},true);
  const svc=new SoilParcelService({crop:async()=>({id:'test',name:'Finca ficticia',crop_type:{slug:'cafe'},stage:'productive',area_ha:2.5})} as any,{admin:()=>db} as any);
  const status=await svc.runs({db,user:{id:'tester'}} as any,'test');
  assert.equal(status.workbook,null);assert.equal(status.status,'pending_configuration');assert.match(status.farmer_message,/Completa:/);assert.equal(status.guidance_basis?.own_analysis_status,"pending");
  assert.ok(status.diagnostics.some(d=>d.code==='official_191_setup'&&d.message.includes('meta de producción')));
  assert.ok(status.diagnostics.some(d=>d.code==='own_soil_pending'));
  assert.ok(!status.diagnostics.some(d=>d.code==='method_unpublished'||d.code==='recalculation_not_configured'));
  const current={...details,target_yield_qq_ha:30,application_history:'none',application_count:3,fertilizer_sources:['Urea','Super fosfato triple','Cloruro de potasio']};
  const db2=fixtureDb({id:'plan',details:current},false);
  const svc2=new SoilParcelService({crop:async()=>({id:'test',name:'Finca ficticia',crop_type:{slug:'cafe'},stage:'productive',area_ha:2.5})} as any,{admin:()=>db2} as any);
  const status2=await svc2.runs({db:db2,user:{id:'tester'}} as any,'test');
  assert.equal(status2.workbook,null);assert.match(status2.farmer_message,/guías oficiales/);assert.equal(status2.guidance_basis?.kind,"official_guides");assert.ok(!status2.diagnostics.some(d=>d.code==='official_191_setup'));
  const db3=fixtureDb({id:'plan',details:current},false,[{latitude:-6,longitude:-77,altitude_m:900,sampled_on:'2026-12-15',validated_parameters:[{code:'sample_crop',unit:'texto',value:'Café',kind:'reported'},{code:'ph',unit:'pH',value:5.4,kind:'reported'}]}]);
  const svc3=new SoilParcelService({crop:async()=>({id:'test',name:'Finca ficticia',crop_type:{slug:'cafe'},stage:'productive',area_ha:2.5,latitude:-6,longitude:-77,soil_altitude_m:null})} as any,{admin:()=>db3} as any);
  const status3=await svc3.runs({db:db3,user:{id:'tester'}} as any,'test');assert.equal(status3.guidance_basis?.kind,'regional_observations');assert.equal(status3.workbook,null);assert.equal(status3.regional_summary?.ranges[0].min,5.4);
 }finally{if(previous===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=previous}
});
