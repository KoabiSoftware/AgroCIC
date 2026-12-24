import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
// Test the tsc-compiled classes: Nest's emitted decorator metadata is part of the contract.
const {AppModule,configureApiRoutes}=require('../dist/main');
test('Profile and admin forms store nine local digits for Peruvian phone formats',async()=>{
 const {ProfileDto,EditAccountDto,CreateAccountDto}=require('../dist/dto');
 const pipe=new ValidationPipe({transform:true,whitelist:true});
 for(const metatype of [ProfileDto,EditAccountDto,CreateAccountDto]){
  const payload=metatype===ProfileDto?{}:{full_name:'Test User',role:'farmer',email:'sample@example.org',password:'sample-password'};
  const parse=(phone:unknown)=>pipe.transform({...payload,phone},{type:'body',metatype});
  for(const phone of ['999999999','999 999 999','+51999999999','+51 999 999 999','999-999-999'])
   assert.equal((await parse(phone)).phone,'999999999');
  for(const phone of ['99999999','9999999999','+51 999 999 99','+52 999 999 999','999a999999'])
   await assert.rejects(parse(phone),/Bad Request/);
  for(const phone of ['',null,undefined])assert.equal((await parse(phone)).phone,phone);
 }
});
const {SupabaseFactory}=require('../dist/security');
const {csvCell,observationGuidance}=require('../dist/domain');
const {CourseDto,UpdateCourseDto,LessonDto,UpdateLessonDto}=require('../dist/dto');
const {ModalityConfiguration}=require('../dist/coffee-dto');
const {FieldAssistantController,limaDate}=require('../dist/field-assistant');
const userId='a0000000-0000-4000-a000-000000000001';
const cropId='b0000000-0000-4000-a000-000000000001';

test('HTTP authentication, role guards and DTO validation',async(t)=>{
 let profileError:any=null,profileRole='farmer',repairRole:string|undefined,authUnavailable=false,repairs=0,maintenance=false;
 let apkDownloadPath:string|undefined;
 let apkTickets=0;
 const apkHash='a'.repeat(64);
 const savedApk={id:'release-qa',version_name:'1.0.2',version_code:3,byte_size:27282171};
 const factory={
  configured:true,
  admin:()=>({
   storage:{from:(bucket:string)=>{
    assert.equal(bucket,'agrocic-apk');
    return {
     list:async()=>({data:[],error:null}),
     createSignedUploadUrl:async(_path:string,options:{upsert:boolean})=>{
      assert.equal(options.upsert,false);
      apkTickets++;
      return {data:{token:'test-upload-token',signedUrl:'https://storage.example/upload'},error:null};
     },
     download:async(path:string)=>{
      apkDownloadPath=path;
      return {data:null,error:{message:'missing'}};
     },
    };
   }},
   from:()=>({select:()=>({eq:(field:string,value:string)=>({maybeSingle:async()=>({
    data:field==='sha256'&&value===apkHash?savedApk:null,error:null,
   })})})}),
  }),
  client:()=>({
   auth:{getUser:async(token:string)=>authUnavailable ? {data:{user:null},error:{message:'fetch failed',name:'AuthRetryableFetchError',status:0}} : token==='test-session'
    ? {data:{user:{id:userId}},error:null}
    : {data:{user:null},error:{message:'invalid'}}},
   from:()=>({
    select:()=>({
     eq:()=>({
      eq:()=>({limit:()=>({maybeSingle:async()=>({data:null,error:null})})}),
      single:async()=>profileError ? {data:null,error:profileError} : {data:{role:profileRole},error:null},
      maybeSingle:async()=>({data:{maintenance,maintenance_message:'Pausa QA'},error:null})
     })
    })
   }),
   rpc:(name:string)=>name==='my_account_profile'?Promise.resolve({data:{id:userId,avatar_path:null,modality:'free'},error:null}):({single:async()=>{repairs++;return repairRole ? {data:{role:repairRole},error:null} : {data:null,error:{code:'PGRST202'}};}})
  })
 };
 const module=await Test.createTestingModule({imports:[AppModule]}).overrideProvider(SupabaseFactory).useValue(factory).compile();
 const app=module.createNestApplication({logger:false});configureApiRoutes(app);app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));await app.init();
 const server=app.getHttpServer();
 const auth=(req:request.Test)=>req.set('Authorization','Bearer test-session');
 try{
 await t.test('Health stays public, private routes reject missing and invalid tokens',async()=>{
  await request(server).get('/v1/health').expect(200);
  await request(server).get('/v1/crops').expect(401);
  await request(server).get('/v1/crops').set('Authorization','Bearer forged').expect(401);
 });
 await t.test('The Vercel browser prefix reaches the same authenticated API routes',async()=>{
  await request(server).get('/agrocic-api/health').expect(200);
  await request(server).get('/agrocic-api/me').expect(401);
  const canonical=await auth(request(server).get('/v1/me')).expect(200);
  await auth(request(server).get('/agrocic-api/me')).expect(200,canonical.body);
  await auth(request(server).patch('/agrocic-api/me')).send({role:'admin'}).expect(400);
  await request(server).get('/agrocic-api-other/me').expect(404);
 });
 await t.test('Maintenance blocks field operations without blocking profile bootstrap',async()=>{
  maintenance=true;
  try {
   const response=await auth(request(server).get('/v1/crops')).expect(503);
   assert.equal(response.body.code,'PLATFORM_MAINTENANCE');
   assert.equal(response.body.message,'Pausa QA');
   await auth(request(server).get('/v1/me')).expect(200);
  } finally {maintenance=false;}
 });
  await t.test('Farmer cannot enter admin or agronomy routes',async()=>{
  await auth(request(server).post('/v1/admin/assistant/check')).expect(403);
  await auth(request(server).get('/v1/admin/users')).expect(403);
  await auth(request(server).patch('/v1/admin/modalities/free')).send({parcel_limit:2}).expect(403);
  await auth(request(server).post('/v1/admin/courses')).send({slug:'video-qa',title:'QA'}).expect(403);
  await auth(request(server).delete(`/v1/admin/courses/${cropId}`)).expect(403);
  await auth(request(server).patch(`/v1/admin/lessons/${cropId}`)).send({youtube_url:null}).expect(404);
  await auth(request(server).get('/v1/agronomy/reports')).expect(403);
  });
 await t.test('APK uploads use a private admin path and reject unsupported or missing files',async()=>{
  const prepare='/v1/admin/platform/android/uploads';
  await auth(request(server).post(prepare)).send({filename:'app.apk',size:27282171}).expect(403);
  profileRole='admin';
  try {
   await auth(request(server).post(prepare)).send({filename:'app.zip',size:27282171}).expect(400);
   await auth(request(server).post(prepare)).send({filename:'app.apk',size:50000001}).expect(400);
   const duplicate=await auth(request(server).post(prepare)).send({filename:'renamed.apk',size:27282171,sha256:apkHash}).expect(201);
   assert.deepEqual(duplicate.body,{release:savedApk});
   assert.equal(apkTickets,0);
   const ticket=await auth(request(server).post(prepare)).send({filename:'app.apk',size:27282171}).expect(201);
   assert.equal(ticket.body.path,`pending/${userId}/${ticket.body.id}.apk`);
   assert.equal(ticket.body.token,'test-upload-token');
   assert.equal(ticket.body.signedUrl,'https://storage.example/upload');
   await auth(request(server).post(`${prepare}/invalid/verify`)).expect(400);
   await auth(request(server).post(`${prepare}/${ticket.body.id}/verify`)).expect(400);
   assert.equal(apkDownloadPath,ticket.body.path);
  } finally {profileRole='farmer';}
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
  profileRole='admin';
  try {
   await auth(request(server).patch(`/v1/tasks/${cropId}`)).send({status:'completed'}).expect(400);
  } finally {profileRole='farmer';}
  await auth(request(server).post(`/v1/crops/${cropId}/plans`)).send({status:'approved'}).expect(400);
 });
 await t.test('Farmers cannot create or edit agenda tasks directly',async()=>{
  await auth(request(server).post(`/v1/crops/${cropId}/tasks`))
   .send({title:'Tarea de prueba',category:'maintenance',due_at:'2026-12-10T08:00:00-05:00'}).expect(403);
  await auth(request(server).patch(`/v1/tasks/${cropId}`)).send({title:'Cambio manual'}).expect(403);
 });
 await t.test('Missing coffee workbook returns a valid JSON null for the Methods panel',async()=>{
  profileRole='admin';
  try {
   await auth(request(server).get('/v1/soil-workspace/methods/coffee-workbook')).expect(200).expect('Content-Type',/json/).expect('null');
  } finally {profileRole='farmer';}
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
test('Training DTOs normalize videos and support removing or omitting the URL',async()=>{
 const pipe=new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true});
 const parse=(metatype:any,payload:object)=>pipe.transform(payload,{type:'body',metatype});
 const id='M7lc1UVf-VE',canonical=`https://www.youtube.com/watch?v=${id}`;
 const course=await parse(CourseDto,{slug:'video-qa',title:'QA',youtube_url:`https://youtu.be/${id}?si=abc`});
 assert.equal(course.youtube_url,canonical);
 const lesson=await parse(LessonDto,{course_id:cropId,title:'QA',body:'Contenido',position:1,youtube_url:`https://m.youtube.com/shorts/${id}`});
 assert.equal(lesson.youtube_url,canonical);
 assert.equal((await parse(UpdateCourseDto,{youtube_url:''})).youtube_url,null);
 assert.equal((await parse(UpdateLessonDto,{youtube_url:null})).youtube_url,null);
 assert.equal((await parse(UpdateLessonDto,{title:'Nuevo'})).youtube_url,undefined);
 for(const invalid of [`https://www.youtube.com.attacker.invalid/watch?v=${id}`,`https://youtu.be:8080/${id}`,`https://www.youtube.com/playlist?list=${id}`,'javascript:alert(1)',4]){
  await assert.rejects(parse(UpdateCourseDto,{youtube_url:invalid}),{status:400});
 }
});
test('A quota edit requires a whole positive number and never changes billing settings',async()=>{
 const pipe=new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true});
 const parse=(body:object)=>pipe.transform(body,{type:'body',metatype:ModalityConfiguration});
 assert.equal((await parse({parcel_limit:2})).parcel_limit,2);
 assert.equal((await parse({benefits:'Course access'})).parcel_limit,undefined);
 for(const value of [null,0,-1,1.5,'2',2147483648]) await assert.rejects(parse({parcel_limit:value}),{status:400});
 await assert.rejects(parse({message_limit:8}),{status:400});
});
test('Field assistant uses Lima calendar and stages an authorized partial application without a write',async()=>{
 assert.equal(limaDate(new Date('2026-01-15T03:00:00Z')),'2026-01-14');
 assert.equal(limaDate(new Date('2026-01-15T03:00:00Z'),true),'2026-01-13');
 const controller=new FieldAssistantController({crops:async()=>[{id:cropId,name:'El Mirador'}]});
 const draft=await controller.answer({}, {message:'Ayer hice una aplicación parcial en El Mirador'});
 assert.equal(draft.draft.crop_id,cropId);assert.equal(draft.draft.status,'partial');
 assert.equal(draft.draft.date,limaDate(new Date(),true));assert.match(draft.message,/producto, cantidad/);
 const unauthorized=await controller.answer({}, {message:'Ayer hice una aplicación parcial en Otra Parcela'});
 assert.equal(unauthorized.kind,'clarification');assert.equal(unauthorized.draft,undefined);
});
test('Observation assistant keeps traces and gives a fallback when the vision provider is unavailable',async()=>{
 const antecedents=[{id:userId,title:'Primera observación',observed_at:'2026-01-01T13:00:00Z',details:{sector:'Alto'}}];
 const controller=new FieldAssistantController({
  report:async()=>({kind:'crop',notes:'Tres plantas',details:{symptom:'yellowing'},photo_paths:['private/photo.webp']}),
  guidance:async()=>({actions:['¿Es el mismo sector?'],antecedents}),
  observationContext:async()=>({parcela:{etapa:'growing'},observaciones:[],labores:[{category:'fertilization'}]}),
  signedUrl:async()=>({signed_url:'https://storage.example/photo.webp?temporary=1'}),
 });
 const originalFetch=global.fetch;
 const oldKey=process.env.GEMINI_API_KEY,oldModel=process.env.GEMINI_MODEL;
 process.env.GEMINI_API_KEY='isolated-fixture';process.env.GEMINI_MODEL='gemini-test';
 try {
  global.fetch=async (endpoint,options)=>{
   if(endpoint==='https://storage.example/photo.webp?temporary=1')return new Response('demo-image');
   assert.equal(endpoint,'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent');
   assert.equal(new Headers(options?.headers).get('x-goog-api-key'),'isolated-fixture');
   const body=JSON.parse(String(options?.body));
   assert(!String(options?.body).includes('storage.example'));
   const parts=body.contents[0].parts;
   assert.deepEqual(parts[1].inlineData,{mimeType:'image/webp',data:Buffer.from('demo-image').toString('base64')});
   assert.match(parts[0].text,/Alto/);
   assert.match(parts[0].text,/fertilization/);
   const text=JSON.stringify({image_quality:'unclear',signal:'',review_reason:'none',question:'¿Puedes tomar otra imagen del sector alto?'});
   return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text}]}}]});
  };
  const blurry=await controller.observation({},cropId);
  assert.equal(blurry.source,'gemini');assert.equal(blurry.provider_status,'available');
  assert.equal(blurry.image_quality,'unclear');assert.deepEqual(blurry.antecedents,antecedents);
  global.fetch=async()=>new Response('',{status:429});
  const fallback=await controller.observation({},cropId);
  assert.equal(fallback.provider_status,'unavailable');assert.equal(fallback.source,'rules');
  assert.equal(fallback.question,'¿Es el mismo sector?');
 } finally {
  global.fetch=originalFetch;
  if(oldKey===undefined) delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=oldKey;
  if(oldModel===undefined) delete process.env.GEMINI_MODEL;else process.env.GEMINI_MODEL=oldModel;
 }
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
