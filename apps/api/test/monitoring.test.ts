import test from 'node:test';
import assert from 'node:assert/strict';
import {signals,rankApproved,retryRanking} from '../src/parcel-guidance';
import {geoSamples} from '../src/soil-sources';
import {compareSheet} from '../src/soil-comparison';

test('Only recent reports contribute and a later update resolves the old signal',()=>{
 const now=Date.parse('2026-12-13T14:00:00Z');
 const reports=[{observed_at:'2026-12-10',details:{soil_condition:'dry',sector:'private'}},
  {observed_at:'2026-12-11',details:{vigor:'low'}},{observed_at:'2026-10-15',details:{soil_condition:'dry'}}];
 const result=signals(reports,now);
 assert.equal(result.priority,true);
 assert.equal(result.dryCount,1);
 assert(!JSON.stringify(result).includes('private'));
 assert.equal(signals([...reports,{observed_at:'2026-12-12',details:{soil_condition:'moist'}}],now).priority,false);
});
test('Rule fallback can recover after an hour without new farmer reports',()=>{
 const cached={created_at:'2026-12-13T10:00:00Z',recommendation:{source:'rules'}};
 const now=Date.parse('2026-12-13T11:00:00Z');
 assert.equal(retryRanking(cached,true,now-1),false);
 assert.equal(retryRanking(cached,true,now),true);
 assert.equal(retryRanking(cached,false,now),false);
 assert.equal(retryRanking({...cached,recommendation:{source:'openai'}},true,now),false);
 assert.equal(retryRanking({...cached,recommendation:{source:'rules',ranking_attempt_at:new Date(now).toISOString()}},true,now+1),false);
});
test('AI can only select an allowed index and gracefully handles quota limits',async()=>{
 const {OPENAI_API_KEY:key,OPENAI_MODEL:model}=process.env;
 try{
  process.env.OPENAI_API_KEY='synthetic';process.env.OPENAI_MODEL='synthetic';
  const choose=(index:number)=>rankApproved({},['Revisar'],async()=>Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({index})}]}]}));
  assert.equal(await choose(0),0);assert.equal(await choose(-1),null);assert.equal(await choose(1),null);
  assert.equal(await rankApproved({},['Revisar'],async()=>new Response(null,{status:429})),null);
 }finally{
  if(key)process.env.OPENAI_API_KEY=key;else delete process.env.OPENAI_API_KEY;
  if(model)process.env.OPENAI_MODEL=model;else delete process.env.OPENAI_MODEL;
 }
});
test('GeoJSON imports preserve IDs, dates and original labels and isolate interpretation gaps',async()=>{
 const f={properties:{id:'007',fecha_muestreo:'9/04/2026',ph:'5.1',cultivo:'CAFÉ',k_ppm:'135',k_interpretacion:'Medio'},geometry:{type:'Point',coordinates:[-76.2,-6.9]}};
 const read=(features:unknown[])=>geoSamples(Buffer.from(JSON.stringify({type:'FeatureCollection',features})),'TEST');
 const [s]=await read([f]);
 assert.equal(s.sample_code,'TEST-007');assert.equal(s.sampled_on,'2026-04-09');
 const result=compareSheet(s.fields,[{cell:'D18',expression:'IF(AND(H14>5.1,H14<=5.5),"Acido","")'},{cell:'D24',expression:'IF(AND(N14<200),"Bajo","")'}]);
 assert.equal(result[0].reading,'Sin intervalo único');assert.equal(result[1].original,'Medio');assert.equal(result[1].reading,'Bajo');
 await assert.rejects(read([f,f]));
 await assert.rejects(read([{...f,geometry:{type:'Point',coordinates:[-76,360]}}]));
});
