import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
// Test the tsc-compiled classes: Nest's emitted decorator metadata is part of the contract.
const {AppModule}=require('../dist/main');
const {SupabaseFactory}=require('../dist/security');
const {csvCell,observationGuidance}=require('../dist/domain');
const userId='a0000000-0000-4000-a000-000000000001';
const cropId='b0000000-0000-4000-a000-000000000001';

test('HTTP authentication, role guards and DTO validation',async(t)=>{
 let profileError:any=null,repairRole:string|undefined,authUnavailable=false,repairs=0;
 const factory={
  configured:true,
  client:()=>({
   auth:{getUser:async(token:string)=>authUnavailable ? {data:{user:null},error:{message:'fetch failed',name:'AuthRetryableFetchError',status:0}} : token==='test-session'
    ? {data:{user:{id:userId}},error:null}
    : {data:{user:null},error:{message:'invalid'}}},
   from:()=>({
    select:()=>({
     eq:()=>({
      single:async()=>profileError ? {data:null,error:profileError} : {data:{role:'farmer'},error:null}
     })
    })
   }),
   rpc:()=>({single:async()=>{repairs++;return repairRole ? {data:{role:repairRole},error:null} : {data:null,error:{code:'PGRST202'}};}})
  })
 };
 const module=await Test.createTestingModule({imports:[AppModule]}).overrideProvider(SupabaseFactory).useValue(factory).compile();
 const app=module.createNestApplication({logger:false});app.setGlobalPrefix('v1');app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));await app.init();
 const server=app.getHttpServer();
 const auth=(req:request.Test)=>req.set('Authorization','Bearer test-session');
 try{
 await t.test('Health stays public, private routes reject missing and invalid tokens',async()=>{
  await request(server).get('/v1/health').expect(200);
  await request(server).get('/v1/crops').expect(401);
  await request(server).get('/v1/crops').set('Authorization','Bearer forged').expect(401);
 });
  await t.test('Farmer cannot enter admin or agronomy routes',async()=>{
  await auth(request(server).get('/v1/admin/users')).expect(403);
  await auth(request(server).get('/v1/agronomy/reports')).expect(403);
  });
  await t.test('Missing application schema is not reported as expired login or missing internet',async()=>{
   profileError={code:'PGRST205'};repairs=0;
   try{const response=await auth(request(server).get('/v1/crops')).expect(503);assert.equal(response.body.code,'PROFILE_NOT_READY');assert.match(response.body.message,/sesión es válida/);assert.equal(repairs,0);}finally{profileError=null;}
  });
  await t.test('An existing Auth account can repair its own missing profile without gaining a role',async()=>{
   profileError={code:'PGRST116'};repairRole='farmer';repairs=0;
   try{await auth(request(server).get('/v1/admin/users')).expect(403);assert.equal(repairs,1);}finally{profileError=null;repairRole=undefined;}
  });
  await t.test('Supabase transport failures remain server errors rather than invalid-session errors',async()=>{
   authUnavailable=true;try{const response=await auth(request(server).get('/v1/crops')).expect(503);assert.match(response.body.message,/Supabase no pudo verificar/);}finally{authUnavailable=false;}
  });
 await t.test('Caller cannot supply owner_id, role or workflow state',async()=>{
  await auth(request(server).post('/v1/crops')).send({crop_type_id:'00000000-0000-4000-a000-000000000001',name:'Parcela',owner_id:userId}).expect(400);
  await auth(request(server).patch('/v1/me')).send({role:'admin'}).expect(400);
  await auth(request(server).patch(`/v1/tasks/${cropId}`)).send({status:'completed'}).expect(400);
  await auth(request(server).post(`/v1/crops/${cropId}/plans`)).send({status:'approved'}).expect(400);
 });
 await t.test('Coordinates, UUIDs, dates and non-string descriptions are validated',async()=>{
  await auth(request(server).post('/v1/crops')).send({crop_type_id:'00000000-0000-4000-a000-000000000001',name:'Parcela',latitude:100}).expect(400);
  await auth(request(server).get('/v1/crops/not-an-id')).expect(400);
  await auth(request(server).post(`/v1/crops/${cropId}/activities`)).send({title:'Labor',performed_at:'yesterday',status:'completed'}).expect(400);
  await auth(request(server).post(`/v1/crops/${cropId}/reports`)).send({kind:'crop',title:{malformed:true}}).expect(400);
 });
 await t.test('Upload rejects unsupported or invalid bytes before any Storage write',async()=>{
  await auth(request(server).post('/v1/uploads')).attach('file',Buffer.from('not an image'),'bad.txt').expect(400);
  await auth(request(server).post('/v1/uploads')).attach('file',Buffer.from('not a png'),'bad.png').expect(400);
  await auth(request(server).post('/v1/uploads')).attach('file',Buffer.from('not a PDF'),'bad.pdf').expect(400);
 });
 await t.test('Account deletion requires explicit confirmation payload',async()=>{
  await auth(request(server).delete('/v1/me')).send({}).expect(400);
  await auth(request(server).delete('/v1/me')).send({confirmation:'YES'}).expect(400);
 });
 }finally{await app.close();}
});
test('Exports neutralize spreadsheet formulas and escape quotes',()=>{
 assert.equal(csvCell('=HYPERLINK("evil")'),'"\'=HYPERLINK(""evil"")"');
 assert.equal(csvCell('  @SUM(1)'), '"\'  @SUM(1)"');
 assert.equal(csvCell('Café'),'"Café"');
});
test('Guidance never presents unconfirmed observations as diagnoses or application doses',()=>{
 const g=observationGuidance({kind:'crop',severity:'high'});assert.equal(g.status,'unconfirmed');assert.equal(g.source,'rules');assert.equal(g.needs_review,true);assert.ok(g.summary.includes('no está confirmada'));
 const v=observationGuidance({kind:'visit'});assert.equal(v.needs_review,false);assert.ok(v.summary.includes('reportes abiertos'));
});

test('Unconfigured and placeholder Supabase values are detected without network calls',()=>{
 const oldUrl=process.env.SUPABASE_URL,oldKey=process.env.SUPABASE_PUBLISHABLE_KEY,oldAnon=process.env.SUPABASE_ANON_KEY;
 try{
  process.env.SUPABASE_URL='https://YOUR_PROJECT.supabase.co';
  process.env.SUPABASE_PUBLISHABLE_KEY='YOUR_PUBLISHABLE_KEY';
  delete process.env.SUPABASE_ANON_KEY;
  const f=new SupabaseFactory();assert.equal(f.configured,false);assert.throws(()=>f.client(),/Configura/);
  process.env.SUPABASE_URL='https://YOUR-PROJECT.supabase.co';
  process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_abcdefghijklmnopqrstuvwxyz';
  assert.equal(f.configured,false);
 }finally{
  if(oldUrl===undefined) delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=oldUrl;
  if(oldKey===undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;else process.env.SUPABASE_PUBLISHABLE_KEY=oldKey;
  if(oldAnon===undefined) delete process.env.SUPABASE_ANON_KEY;else process.env.SUPABASE_ANON_KEY=oldAnon;
 }
});
