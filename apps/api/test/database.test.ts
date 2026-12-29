import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import sharp from 'sharp';
const F1='a0000000-0000-4000-a000-000000000001',F2='a0000000-0000-4000-a000-000000000002',AGR='a0000000-0000-4000-a000-000000000003',ADMIN='a0000000-0000-4000-a000-000000000004',AGR2='a0000000-0000-4000-a000-000000000005';
const C1='b0000000-0000-4000-a000-000000000001',C2='b0000000-0000-4000-a000-000000000002';
const R1='c0000000-0000-4000-a000-000000000001',T1='d0000000-0000-4000-a000-000000000001',T2='d0000000-0000-4000-a000-000000000002',A1='e0000000-0000-4000-a000-000000000001',A2='e0000000-0000-4000-a000-000000000002',P1='f0000000-0000-4000-a000-000000000001';
const TYPE='00000000-0000-4000-a000-000000000001';
const LEGACY='a0000000-0000-4000-a000-000000000009';

test('Transactional bootstrap includes every migration without drift',async()=>{
 const bootstrap=(await readFile(resolve('../../supabase/bootstrap.sql'),'utf8')).replace(/\r\n/g,'\n');
 for(const file of (await readdir(resolve('../../supabase/migrations'))).filter(f=>f.endsWith('.sql'))){
  const migration=(await readFile(resolve('../../supabase/migrations',file),'utf8')).replace(/\r\n/g,'\n').trim();
  assert.ok(bootstrap.includes(migration),`Bootstrap must include ${file}`);
 }
 assert.match(bootstrap,/\nbegin;\s*\n/i);
 assert.match(bootstrap,/\ncommit;\s*$/i);
});

test('PostgreSQL migrations, tenant isolation, permissions and atomic workflows',async(t)=>{
 const db=new PGlite();
 async function asUser<T>(id:string,fn:()=>Promise<T>):Promise<T>{await db.exec('begin; set local role authenticated;');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);try{const result=await fn();await db.exec('commit');return result;}catch(error){await db.exec('rollback');throw error;}}
 async function rejectsAs(id:string,sql:string,params:unknown[]=[],code?:string){await assert.rejects(asUser(id,()=>db.query(sql,params)),(e:any)=>{if(code) assert.equal(e.code,code);return true;});}
 async function scalar(sql:string,params:unknown[]=[]){return (await db.query<any>(sql,params)).rows[0];}
 try{
 await db.exec(`create role anon nologin;create role authenticated nologin;create schema auth;create schema storage;
 create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,storage to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
 alter table storage.objects enable row level security;grant select,insert,delete on storage.objects to authenticated;
 create function storage.foldername(name text) returns text[] language sql immutable as $$select string_to_array(regexp_replace(name,'/[^/]+$',''),'/')$$;
 grant execute on function storage.foldername(text) to authenticated;`);
  await db.query('insert into auth.users(id,raw_user_meta_data) values($1,$2)',[LEGACY,{full_name:'Existing grower',role:'admin'}]);
  await db.exec(await readFile(resolve('../../supabase/migrations/202611100001_initial.sql'),'utf8'));
  await db.exec(await readFile(resolve('../../supabase/seed.sql'),'utf8'));
  // This fixture exercises the historical schema, before the Drive-only migration.
  await db.exec('update public.courses set published=true; update public.agronomic_rules set active=true');
  const repair=await readFile(resolve('../../supabase/migrations/202611100003_existing_profiles.sql'),'utf8');
  await db.exec(repair);
 for(const id of [F1,F2,AGR,ADMIN,AGR2])await db.query('insert into auth.users(id,raw_user_meta_data) values($1,$2)',[id,{full_name:'Test grower',role:'admin'}]);
 await db.query("update public.profiles set role='agronomist' where id=any($1::uuid[])",[[AGR,AGR2]]);await db.query("update public.profiles set role='admin' where id=$1",[ADMIN]);
 await asUser(F1,()=>db.query('insert into crops(id,owner_id,crop_type_id,name) values($1,$2,$3,$4)',[C1,F1,TYPE,'Parcela propia']));
  await asUser(F2,()=>db.query('insert into crops(id,owner_id,crop_type_id,name) values($1,$2,$3,$4)',[C2,F2,TYPE,'Parcela ajena']));
  await t.test('Existing Auth accounts receive a farmer profile and repair preserves professional roles',async()=>{
   const legacy=await scalar('select full_name,role from profiles where id=$1',[LEGACY]);assert.equal(legacy.full_name,'Existing grower');assert.equal(legacy.role,'farmer');
   await asUser(LEGACY,()=>db.query('select ensure_my_profile()'));
   await asUser(LEGACY,()=>db.query('select ensure_my_profile()'));
   assert.equal((await scalar('select count(*)::int n from profiles where id=$1',[LEGACY])).n,1);
   await db.exec(repair);
   assert.equal((await scalar('select role from profiles where id=$1',[ADMIN])).role,'admin');
   assert.equal((await scalar('select role from profiles where id=$1',[AGR])).role,'agronomist');
  });
  await t.test('An authenticated legacy user can actually insert a missing self-profile under RLS',async()=>{
   await db.query('delete from public.profiles where id=$1',[LEGACY]);
   const repaired=await asUser(LEGACY,()=>db.query<{id:string,role:string,full_name:string}>('select * from ensure_my_profile()'));
   assert.equal(repaired.rows[0].id,LEGACY);
   assert.equal(repaired.rows[0].role,'farmer');
   assert.equal(repaired.rows[0].full_name,'Existing grower');
   assert.equal((await scalar('select count(*)::int n from profiles where id=$1',[LEGACY])).n,1);
  });
   await t.test('Crop creation reads the owner row after a minimal insert under the installed RLS',async()=>{
    const id='b0000000-0000-4000-a000-000000000009';
    // Reproduce the legacy policy's INSERT ... RETURNING visibility limitation.
    await rejectsAs(LEGACY,'insert into crops(id,owner_id,crop_type_id,name) values($1,$2,$3,$4) returning id',[id,LEGACY,TYPE,'New owner crop'],'42501');
    await asUser(LEGACY,()=>db.query('insert into crops(id,owner_id,crop_type_id,name) values($1,$2,$3,$4)',[id,LEGACY,TYPE,'New owner crop']));
    const result=await asUser(LEGACY,()=>db.query<{id:string}>('select id from crops where id=$1',[id]));
    assert.equal(result.rows[0].id,id);
    const foreign=await asUser(F1,()=>db.query('select id from crops where id=$1',[id]));
    assert.equal(foreign.rows.length,0);
   });
   await db.exec(await readFile(resolve('../../supabase/migrations/202611100004_crop_owner_visibility.sql'),'utf8'));
   await t.test('Owner policy supports PostgREST returning a new crop with manual coordinates',async()=>{
    const id='b0000000-0000-4000-a000-000000000010';
    const result=await asUser(LEGACY,()=>db.query<{id:string,latitude:number,longitude:number}>('with created as (insert into crops(id,owner_id,crop_type_id,name,latitude,longitude) values($1,$2,$3,$4,$5,$6) returning *) select id,latitude,longitude from created',[id,LEGACY,TYPE,'Manual location',-8.136948,-79.045258]));
    assert.equal(result.rows[0].id,id);assert.equal(result.rows[0].latitude,-8.136948);assert.equal(result.rows[0].longitude,-79.045258);
    const other=await asUser(F1,()=>db.query('select id from crops where id=$1',[id]));assert.equal(other.rows.length,0);
    await rejectsAs(F1,'insert into crops(owner_id,crop_type_id,name) values($1,$2,$3) returning *',[LEGACY,TYPE,'Foreign attempt'],'42501');
   });
  await t.test('Self-profile repair cannot impersonate another user or choose a privileged role',async()=>{
   const result=await asUser(F1,()=>db.query<{id:string,role:string}>('select (ensure_my_profile()).id,(ensure_my_profile()).role'));assert.equal(result.rows[0].id,F1);assert.equal(result.rows[0].role,'farmer');
   await rejectsAs(F1,'select ensure_my_profile($1)',[ADMIN],'42883');
   await rejectsAs('a0000000-0000-4000-a000-000000000099','select ensure_my_profile()',[],'42501');
   await db.exec('begin;set local role anon;');try{await assert.rejects(db.query('select ensure_my_profile()'),(e:any)=>e.code==='42501');}finally{await db.exec('rollback');}
  });
 await t.test('Auth metadata cannot promote a farmer, and profile column grants prevent self promotion',async()=>{
  assert.equal((await scalar('select role from profiles where id=$1',[F1])).role,'farmer');
  await rejectsAs(F1,"update profiles set role='admin' where id=$1",[F1],'42501');
  await rejectsAs(F1,"select set_user_role($1,'admin')",[F1],'42501');
 });
 await t.test('Farmers only read their own crop and cannot insert another owner',async()=>{
  const rows=await asUser(F1,()=>db.query('select id from crops'));assert.deepEqual(rows.rows,[{id:C1}]);
  await rejectsAs(F1,'insert into crops(owner_id,crop_type_id,name) values($1,$2,$3)',[F2,TYPE,'Attempt'],'42501');
  const profiles=await asUser(F1,()=>db.query('select id from profiles'));assert.deepEqual(profiles.rows,[{id:F1}]);
 });
 await t.test('Owner and crop references cannot be moved to another account',async()=>{
  await rejectsAs(F1,'update crops set owner_id=$1 where id=$2',[F2,C1],'42501');
  await rejectsAs(F1,"insert into reports(crop_id,owner_id,kind,title) values($1,$2,'crop','Attempt')",[C2,F1]);
 });
 await t.test('Report UUID retry is idempotent and mismatched reuse is rejected',async()=>{
  const payload={id:R1,kind:'crop',title:'Manchas en hojas',notes:'Pocas plantas',observed_at:'2026-01-01T10:00:00Z',details:{area:'north'}};
  await asUser(F1,()=>db.query('select create_report($1,$2)',[C1,payload]));
  await asUser(F1,()=>db.query('select create_report($1,$2)',[C1,payload]));
  assert.equal((await scalar('select count(*)::int n from reports where id=$1',[R1])).n,1);
  await rejectsAs(F1,'select create_report($1,$2)',[C1,{...payload,title:'Otro reporte'}],'23505');
  await rejectsAs(F2,'select create_report($1,$2)',[C1,payload],'42501');
  await rejectsAs(F1,"update reports set status='reviewed' where id=$1",[R1],'42501');
 });
 await asUser(F1,()=>db.query("insert into tasks(id,crop_id,owner_id,title) values($1,$2,$3,'Fertilización')",[T1,C1,F1]));
 await asUser(F2,()=>db.query("insert into tasks(id,crop_id,owner_id,title) values($1,$2,$3,'Otra tarea')",[T2,C2,F2]));
 const activity={id:A1,task_id:T1,title:'Fertilización',category:'fertilization',performed_at:'2026-01-01T12:00:00Z',status:'partial',notes:'Sector norte pendiente'};
 await t.test('Activity and task status commit together, retries never duplicate or rewind',async()=>{
  await asUser(F1,()=>db.query('select record_activity($1,$2)',[C1,activity]));
  await asUser(F1,()=>db.query('select record_activity($1,$2)',[C1,activity]));
  assert.equal((await scalar('select count(*)::int n from activities')).n,1);assert.equal((await scalar('select status from tasks where id=$1',[T1])).status,'partial');
  await asUser(F1,()=>db.query('select record_activity($1,$2)',[C1,{...activity,id:A2,status:'completed'}]));
  await asUser(F1,()=>db.query('select record_activity($1,$2)',[C1,activity]));
  assert.equal((await scalar('select status from tasks where id=$1',[T1])).status,'completed');
  await rejectsAs(F1,"update tasks set status='pending' where id=$1",[T1],'42501');
  await rejectsAs(F1,'select record_activity($1,$2)',[C1,{...activity,notes:'Changed'}],'23505');
 });
 await t.test('Direct Supabase RPC rejects future activity dates',async()=>{
  await rejectsAs(F1,'select record_activity($1,$2)',[C1,{title:'Future labor',status:'completed',performed_at:'2999-01-01T00:00:00Z'}],'23514');
  assert.equal((await scalar('select count(*)::int n from activities')).n,2);
 });
 await t.test('Foreign task linkage rolls back the activity',async()=>{
  await rejectsAs(F1,'select record_activity($1,$2)',[C1,{...activity,id:'e0000000-0000-4000-a000-000000000003',task_id:T2}],'23503');
  assert.equal((await scalar('select count(*)::int n from activities')).n,2);
  await rejectsAs(F1,"insert into activities(crop_id,owner_id,title,status) values($1,$2,'Bypass','completed')",[C1,F1],'42501');
 });
 await asUser(ADMIN,()=>db.query('insert into assignments(crop_id,agronomist_id) values($1,$2)',[C1,AGR]));
 await t.test('Only an assigned agronomist can read and review a requested report',async()=>{
  assert.equal((await asUser(AGR,()=>db.query('select id from crops'))).rows.length,1);
  assert.equal((await asUser(AGR2,()=>db.query('select id from crops'))).rows.length,0);
  await rejectsAs(AGR,"select review_report($1,'Observación profesional',array['Registrar contexto'])",[R1],'23514');
  await asUser(F1,()=>db.query('select request_report_review($1)',[R1]));
  await rejectsAs(F1,"select review_report($1,'Autodiagnóstico',array['No permitido'])",[R1],'42501');
  await rejectsAs(AGR2,"select review_report($1,'No asignado',array['No permitido'])",[R1],'42501');
  await asUser(AGR,()=>db.query("select review_report($1,'Se necesita más contexto antes de confirmar la causa.',array['Añadir foto general'])",[R1]));
  assert.equal((await scalar('select status from reports where id=$1',[R1])).status,'reviewed');
  assert.equal((await scalar('select count(*)::int n from notifications where user_id=$1',[F1])).n,1);
  assert.equal((await asUser(F1,()=>db.query("update reports set notes='Tamper' where id=$1 returning id",[R1]))).rows.length,0);
 });
 await t.test('Plans cannot approve themselves and a professional review is audited',async()=>{
  await asUser(F1,()=>db.query("insert into plans(id,crop_id,owner_id) values($1,$2,$3)",[P1,C1,F1]));
  await rejectsAs(F1,"update plans set status='approved' where id=$1",[P1],'42501');
  await rejectsAs(F1,"insert into plans(crop_id,owner_id,review_notes) values($1,$2,'Forged professional review')",[C1,F1],'42501');
  await asUser(F1,()=>db.query('update plans set notes=$1,details=$2 where id=$3',['Notas del agricultor',{source:'farmer'},P1]));
  await asUser(F1,()=>db.query("update profiles set notification_preferences='{\"reviews\":false}' where id=$1",[F1]));
  await asUser(F1,()=>db.query('select request_plan_review($1)',[P1]));
  await asUser(AGR,()=>db.query("select review_plan($1,'changes_requested','Añadir análisis de suelo.',$2)",[P1,{source:'professional'}]));
  assert.equal((await scalar('select status from plans where id=$1',[P1])).status,'changes_requested');
  const reviewed=await scalar('select notes,review_notes,details from plans where id=$1',[P1]);
  assert.equal(reviewed.notes,'Notas del agricultor');
  assert.equal(reviewed.review_notes,'Añadir análisis de suelo.');
  assert.deepEqual(reviewed.details,{source:'professional'});
  const audit=await scalar("select details from audit_log where action='plan.reviewed' and entity_id=$1",[P1]);
  assert.deepEqual(audit.details.previous_details,{source:'farmer'});
  assert.equal((await scalar("select count(*)::int n from audit_log where action='plan.reviewed'")).n,1);
  assert.equal((await scalar('select count(*)::int n from notifications where user_id=$1',[F1])).n,1);
 });
 await t.test('Private media rejects foreign ownership and only assigned reviewers read crop media',async()=>{
  const path=`${F1}/11111111-1111-4111-a111-111111111111.webp`;
  await asUser(F1,()=>db.query("insert into media_files(path,owner_id,crop_id,mime_type,size_bytes) values($1,$2,$3,'image/webp',100)",[path,F1,C1]));
  await asUser(F1,()=>db.query("insert into storage.objects(bucket_id,name) values('agrocic-media',$1)",[path]));
  assert.equal((await asUser(F2,()=>db.query('select * from storage.objects'))).rows.length,0);
  assert.equal((await asUser(AGR,()=>db.query('select * from storage.objects'))).rows.length,1);
  await rejectsAs(F2,"insert into storage.objects(bucket_id,name) values('agrocic-media',$1)",[`${F1}/evil.webp`],'42501');
  await rejectsAs(F2,'update crops set photo_path=$1 where id=$2',[path,C2],'42501');
 });
 await t.test('Archiving preserves history and blocks new field records',async()=>{
  await asUser(F1,()=>db.query('update crops set archived_at=now() where id=$1',[C1]));
  await rejectsAs(F1,'select create_report($1,$2)',[C1,{kind:'visit',title:'Visit archived crop'}],'42501');
  assert.equal((await asUser(F1,()=>db.query('select id from reports'))).rows.length,1);
 });
 await t.test('Demotion removes assignments and last administrator cannot be removed',async()=>{
  await asUser(ADMIN,()=>db.query("select set_user_role($1,'farmer')",[AGR]));
  assert.equal((await asUser(AGR,()=>db.query('select id from crops'))).rows.length,0);
  await rejectsAs(ADMIN,"select set_user_role($1,'farmer')",[ADMIN],'23514');
  await assert.rejects(db.query('delete from auth.users where id=$1',[ADMIN]),(e:any)=>e.code==='23514');
 });
 await t.test('Learning records are isolated and duplicate insert can be ignored safely',async()=>{
  const lesson='20000000-0000-4000-a000-000000000001';
  await asUser(F1,()=>db.query('insert into lesson_progress(user_id,lesson_id) values($1,$2) on conflict do nothing',[F1,lesson]));
  await asUser(F1,()=>db.query('insert into lesson_progress(user_id,lesson_id) values($1,$2) on conflict do nothing',[F1,lesson]));
  assert.equal((await asUser(F2,()=>db.query('select * from lesson_progress'))).rows.length,0);
  await rejectsAs(F1,'insert into lesson_progress(user_id,lesson_id) values($1,$2)',[F2,lesson],'42501');
 });
 await t.test('Inactive crop types remain visible to existing owners but cannot be used for new crops',async()=>{
  await asUser(ADMIN,()=>db.query('update crop_types set active=false where id=$1',[TYPE]));
  const joined=await asUser(F1,()=>db.query<{name:string}>('select ct.name from crops c join crop_types ct on ct.id=c.crop_type_id where c.id=$1',[C1]));
  assert.equal(joined.rows[0]?.name,'Cacao');
  await rejectsAs(F1,"insert into crops(owner_id,crop_type_id,name) values($1,$2,'New inactive species')",[F1,TYPE],'42501');
  await db.exec('begin; set local role anon;');
  try {assert.equal((await db.query('select id from crop_types where id=$1',[TYPE])).rows.length,0);} finally {await db.exec('rollback');}
 });
 await db.exec('create role service_role nologin bypassrls');
 await db.exec(await readFile(resolve('../../supabase/migrations/202611270001_coffee_workflow.sql'),'utf8'));
 await asUser(F1,()=>db.query('update crops set archived_at=null where id=$1',[C1]));
 await asUser(ADMIN,()=>db.query("select set_user_role($1,'agronomist')",[AGR]));
 await asUser(ADMIN,()=>db.query('insert into assignments(crop_id,agronomist_id) values($1,$2)',[C1,AGR]));
 const coffee='00000000-0000-4000-a000-000000000002';
 const coffeePlot='b0000000-0000-4000-a000-000000000020';
 await t.test('Coffee enrollment preserves legacy records and enforces free and unset premium limits',async()=>{
  await rejectsAs(F1,"insert into crops(owner_id,crop_type_id,name) values($1,$2,'Second plot')",[F1,coffee],'P0001');
  await db.query("update profiles set modality='premium' where id=$1",[LEGACY]);
  await rejectsAs(LEGACY,"insert into crops(owner_id,crop_type_id,name) values($1,$2,'Premium')",[LEGACY,coffee],'P0001');
  await asUser(F2,()=>db.query('update crops set archived_at=now() where id=$1',[C2]));
  await rejectsAs(F2,"insert into crops(owner_id,crop_type_id,name) values($1,$2,'Future species')",[F2,TYPE],'23514');
  await asUser(F2,()=>db.query("insert into crops(id,owner_id,crop_type_id,name) values($1,$2,$3,'Coffee plot')",[coffeePlot,F2,coffee]));
  await rejectsAs(F2,'update crops set archived_at=null where id=$1',[C2],'P0001');
  assert.equal((await scalar('select count(*)::int n from crops where id=$1',[C2])).n,1);
 });
 await t.test('Soil originals, chat, receipts and proposals stay within the authorized crop',async()=>{
  const path=F1+'/test.pdf';
  await asUser(F1,()=>db.query("insert into storage.objects(bucket_id,name) values('agrocic-soil',$1)",[path]));
  await rejectsAs(F2,'select link_soil_analysis($1,$2)',[C2,path],'42501');
  const analysis=(await asUser(F1,()=>db.query<any>('select * from link_soil_analysis($1,$2)',[C1,path]))).rows[0];
  assert.equal(analysis.extraction_status,'pending');
  await rejectsAs(F1,"update soil_analyses set extracted_text='manual' where id=$1",[analysis.id],'42501');
  await db.exec('begin; set local role service_role;');
  try {
   const update = await db.query(
    "update soil_analyses set extraction_status='extracted',extracted_text='Synthetic soil result' where id=$1 and owner_id=$2 and crop_id=$3 and original_path=$4",
    [analysis.id,F1,C1,path],
   );
   assert.equal(update.affectedRows,1);
   await db.exec('commit');
  } catch (error) {
   await db.exec('rollback');
   throw error;
  }
  const readAnalysis = (user:string) => asUser(user,()=>db.query<{original_path:string;extracted_text:string}>(
   'select original_path,extracted_text from soil_analyses where id=$1',[analysis.id],
  ));
  assert.deepEqual((await readAnalysis(F1)).rows,[{original_path:path,extracted_text:'Synthetic soil result'}]);
  assert.deepEqual((await readAnalysis(F2)).rows,[]);
  assert.equal((await asUser(AGR,()=>db.query("select name from storage.objects where bucket_id='agrocic-soil'"))).rows.length,1);
  assert.equal((await asUser(AGR2,()=>db.query("select name from storage.objects where bucket_id='agrocic-soil'"))).rows.length,0);
  await rejectsAs(F1,"update soil_analyses set review_status='approved' where id=$1",[analysis.id],'42501');
  await rejectsAs(AGR2,"insert into case_messages(crop_id,body) values($1,'Unauthorized')",[C1],'42501');
  const message=(await asUser(AGR,()=>db.query<any>("insert into case_messages(crop_id,body) values($1,'Assigned specialist reply') returning id,author_id,author_role",[C1]))).rows[0];
  assert.equal(message.author_id,AGR);
  assert.equal(message.author_role,'agronomist');
  assert.equal((await asUser(F2,()=>db.query('select id from case_messages'))).rows.length,0);
  assert.equal((await asUser(F1,()=>db.query('select id from case_messages'))).rows.length,1);
  await asUser(F1,()=>db.query('insert into case_message_receipts(message_id,crop_id) values($1,$2) on conflict(message_id,reader_id) do nothing',[message.id,C1]));
  assert.equal((await asUser(AGR,()=>db.query('select reader_id from case_message_receipts'))).rows.length,1);
  await asUser(AGR,()=>db.query("insert into case_proposals(crop_id,analysis_id,kind,justification) values($1,$2,'correction','Revisar el original')",[C1,analysis.id]));
  assert.equal((await asUser(F1,()=>db.query<{status:string}>('select status from case_proposals'))).rows[0].status,'pending');
  const illustration='70000000-0000-4000-a000-000000000001.webp';
  await asUser(ADMIN,()=>db.query("insert into storage.objects(bucket_id,name) values('agrocic-library',$1)",[illustration]));
  const draft=(await asUser(ADMIN,()=>db.query<{id:string}>("insert into library_entries(title,category,body,source,image_path) values('Test guide','pest','Isolated fixture','Test source',$1) returning id",[illustration]))).rows[0];
  assert.equal((await asUser(F1,()=>db.query('select id from library_entries'))).rows.length,0);
  assert.equal((await asUser(F1,()=>db.query("select name from storage.objects where bucket_id='agrocic-library'"))).rows.length,0);
  await asUser(ADMIN,()=>db.query("update library_entries set published=true,reviewed_at=now() where id=$1",[draft.id]));
  assert.equal((await asUser(F1,()=>db.query("select name from storage.objects where bucket_id='agrocic-library'"))).rows.length,1);
 });
 await t.test('Pending calculation never emits results and real applications retain idempotency',async()=>{
  await rejectsAs(F1,'select request_agronomic_calculation($1)',[coffeePlot],'42501');
  const run=(await asUser(F2,()=>db.query<any>('select * from request_agronomic_calculation($1)',[coffeePlot]))).rows[0];
  assert.equal(run.status,'pending_configuration');
  assert.equal(run.result,null);
  assert.equal(run.formula_version_id,null);
  const payload={id:'e0000000-0000-4000-a000-000000000010',title:'Labour',status:'partial',category:'fertilization',performed_at:'2026-01-01T12:00:00Z',
    details:{product:'Recorded product',quantity:2,unit:'kg',expense:7,currency:'PEN'}};
  await rejectsAs(F2,'select record_activity($1,$2)',[coffeePlot,{...payload,details:{}}],'23514');
  await asUser(F2,()=>db.query('select record_activity($1,$2)',[coffeePlot,payload]));
  await asUser(F2,()=>db.query('select record_activity($1,$2)',[coffeePlot,payload]));
  const totals=(await asUser(F2,()=>db.query<any>('select parcel_record_totals($1) totals',[coffeePlot]))).rows[0];
  assert.deepEqual(totals.totals.expenses,[{currency:'PEN',total:7,records:1}]);
  await rejectsAs(F1,"insert into expense_records(crop_id,incurred_on,description,amount,currency) values($1,'2026-01-01','Travel',9,'PEN')",[coffeePlot],'42501');
  await asUser(F2,()=>db.query("insert into expense_records(crop_id,incurred_on,description,amount,currency) values($1,'2026-01-01','Travel',9,'PEN')",[coffeePlot]));
  const combined=(await asUser(F2,()=>db.query<any>('select parcel_record_totals($1) totals',[coffeePlot]))).rows[0];
  assert.deepEqual(combined.totals.expenses,[{currency:'PEN',total:16,records:2}]);
  const plan=(await asUser(F2,()=>db.query<{id:string}>("insert into plans(crop_id,owner_id,notes) values($1,$2,'Original draft') returning id",[coffeePlot,F2]))).rows[0];
  await asUser(F2,()=>db.query("update plans set notes='Updated draft' where id=$1",[plan.id]));
  const history=await asUser(F2,()=>db.query("select snapshot->>'notes' notes from plan_versions where plan_id=$1 order by revision",[plan.id]));
  assert.deepEqual(history.rows,[{notes:'Original draft'},{notes:'Updated draft'}]);
 });
 const mvp=await readFile(resolve('../../supabase/migrations/202612010001_coffee_mvp.sql'),'utf8');
 const editableLimits=await readFile(resolve('../../supabase/migrations/202612010003_editable_parcel_limits.sql'),'utf8');
 await t.test('Installing the coffee MVP after the plan editor preserves configured quotas',async()=>{
  await db.exec('begin');
  try {
   await db.exec(editableLimits);
   await db.query("update account_modalities set parcel_limit=case code when 'free' then 2 else 7 end");
   await db.exec(mvp);
   assert.deepEqual((await db.query('select * from plan_limits order by code')).rows,[{code:'free',parcel_limit:2},{code:'premium',parcel_limit:7}]);
   assert.equal((await scalar("select has_column_privilege('authenticated','account_modalities','parcel_limit','UPDATE') allowed")).allowed,true);
  } finally {await db.exec('rollback');}
 });
 await db.exec(mvp);
 await db.exec('create publication supabase_realtime;');
 await db.exec(await readFile(resolve('../../supabase/migrations/202612010002_learning_youtube.sql'),'utf8'));
 await t.test('Training video changes notify authenticated readers while drafts and writes obey RLS',async()=>{
  const url='https://www.youtube.com/watch?v=M7lc1UVf-VE';
  const revision=async()=>Number((await asUser(F1,()=>db.query<{revision:string}>('select revision from learning_revision'))).rows[0].revision);
  assert.equal(await revision(),0);
  assert.equal((await scalar("select tablename from pg_publication_tables where pubname='supabase_realtime'")).tablename,'learning_revision');
  assert.ok((await asUser(F1,()=>db.query('select youtube_url from courses where published'))).rows.every((row:any)=>row.youtube_url===null));
  await rejectsAs(F1,'insert into courses(slug,title,youtube_url) values($1,$2,$3)',['video-qa','QA',url],'42501');
  await rejectsAs(F1,'update learning_revision set revision=0',[],'42501');
  await rejectsAs(ADMIN,'insert into courses(slug,title,youtube_url) values($1,$2,$3)',['video-qa','QA','https://example.org'],'23514');
  const id=(await asUser(ADMIN,()=>db.query<{id:string}>("insert into courses(slug,title,youtube_url) values('video-qa','QA',$1) returning id",[url]))).rows[0].id;
  const lesson=(await asUser(ADMIN,()=>db.query<{id:string}>("insert into lessons(course_id,title,body,position,youtube_url) values($1,'QA','Contenido',1,$2) returning id",[id,url]))).rows[0].id;
  assert.equal(await revision(),2);
  assert.equal((await asUser(F1,()=>db.query('select id from lessons where id=$1',[lesson]))).rows.length,0);
  await asUser(ADMIN,()=>db.query('update courses set published=true where id=$1',[id]));
  assert.equal(await revision(),3);
  assert.deepEqual((await asUser(F1,()=>db.query('select body,youtube_url from lessons where id=$1',[lesson]))).rows,[{body:'Contenido',youtube_url:url}]);
  await asUser(ADMIN,()=>db.query('update lessons set youtube_url=null where id=$1',[lesson]));
  assert.equal(await revision(),4);
  assert.deepEqual((await asUser(F1,()=>db.query('select youtube_url from lessons where id=$1',[lesson]))).rows,[{youtube_url:null}]);
  await asUser(ADMIN,()=>db.query('update courses set published=false where id=$1',[id]));
  assert.equal(await revision(),5);
  assert.equal((await asUser(F1,()=>db.query('select id from courses where id=$1',[id]))).rows.length,0);
 });
 await t.test('MVP permissions preserve originals, separate staff and enforce free and Premium quotas',async()=>{
  const sample='90000000-0000-4000-a000-000000000001';
  await rejectsAs(F2,'select register_lab_sample($1,$2)',[sample,coffeePlot],'42501');
  await rejectsAs(F1,"insert into crops(owner_id,crop_type_id,name) values($1,$2,'Second free')",[F1,coffee],'P0001');
  await db.query("update profiles set modality='premium' where id=$1",[F2]);
  for(let i=2;i<=5;i++){
   await asUser(F2,()=>db.query('insert into crops(owner_id,crop_type_id,name) values($1,$2,$3)',[F2,coffee,`Premium ${i}`]));
  }
  await rejectsAs(F2,"insert into crops(owner_id,crop_type_id,name) values($1,$2,'Sixth Premium')",[F2,coffee],'P0001');
  await rejectsAs(F2,'update crops set archived_at=null where id=$1',[C2],'P0001');
  assert.equal((await scalar('select count(*)::int n from crops where owner_id=$1 and archived_at is null',[F2])).n,5);
  await db.query("insert into mvp_staff_permissions values ($1,'laboratory'),($2,'principal_agronomist')",[AGR2,AGR]);
  await asUser(F2,()=>db.query('select register_lab_sample($1,$2)',[sample,coffeePlot]));
  await asUser(F2,()=>db.query('select register_lab_sample($1,$2)',[sample,coffeePlot]));
  await asUser(ADMIN,()=>db.query('select assign_lab_sample($1,$2)',[sample,AGR2]));
  assert.equal((await asUser(AGR,()=>db.query('select id from lab_samples'))).rows.length,0);
  assert.equal((await asUser(AGR2,()=>db.query('select id from lab_samples'))).rows.length,1);
  const path=`laboratory/${sample}/test.pdf`;
  await rejectsAs(AGR,"insert into storage.objects(bucket_id,name) values('agrocic-soil',$1)",[path],'42501');
  await asUser(AGR2,()=>db.query("insert into storage.objects(bucket_id,name) values('agrocic-soil',$1)",[path]));
  const lab=(await asUser(AGR2,()=>db.query<any>('select * from link_lab_analysis($1,$2)',[sample,path]))).rows[0];
  assert.equal(lab.review_status,'pending');
  assert.equal((await asUser(F2,()=>db.query('select id from soil_analyses where id=$1',[lab.id]))).rows.length,1);
  assert.equal((await asUser(F1,()=>db.query('select id from soil_analyses where id=$1',[lab.id]))).rows.length,0);
  assert.equal((await asUser(F1,()=>db.query('select name from storage.objects where name=$1',[path]))).rows.length,0);
  const fields=[{label:'pH',value:5.34,unit:'pH',table:'Resultados primarios'},
    {label:'CE',value:219.5,unit:'µS/cm',table:'Resultados primarios'},
    {label:'M.O.',value:1.98,unit:'%',table:'Resultados primarios'},
    {label:'P disponible',value:6.56,unit:'ppm',table:'Resultados primarios'},
    {label:'K disponible',value:132.2,unit:'ppm',table:'Resultados primarios'},
    {label:'K intercambiable',value:0.3,unit:'meq/100 g',table:'Resultados primarios'},
    {label:'Na',value:0.2,unit:'meq/100 g',table:'Resultados primarios'},
    {label:'Na',value:0.15,unit:'meq/100 g',table:'Resumen'},
    {label:'N',value:0.1,unit:'%',table:'Resultados primarios'},
    {label:'N',value:0.0891,unit:'%',table:'Resumen'}];
  await rejectsAs(AGR,'select validate_soil_transcription($1,$2,$3::jsonb)',[lab.id,coffeePlot,JSON.stringify(fields)],'42501');
  await asUser(ADMIN,()=>db.query('select validate_soil_transcription($1,$2,$3::jsonb)',[lab.id,coffeePlot,JSON.stringify(fields)]));
  const validated=(await asUser(F2,()=>db.query<any>('select review_status,validated_parameters from soil_analyses where id=$1',[lab.id]))).rows[0];
  assert.equal(validated.review_status,'validated');
  assert.deepEqual(validated.validated_parameters,fields);
  const ownPath=F2+'/own-qa-anonymous.pdf';
  await rejectsAs(F1,"insert into storage.objects(bucket_id,name) values('agrocic-soil',$1)",[F1+'/blocked.pdf'],'42501');
  await asUser(F2,()=>db.query("insert into storage.objects(bucket_id,name) values('agrocic-soil',$1)",[ownPath]));
  const own=(await asUser(F2,()=>db.query<{id:string}>('select * from link_soil_analysis($1,$2)',[coffeePlot,ownPath]))).rows[0];
  await db.exec('begin; set local role service_role;');
  try {
   await db.query("update soil_analyses set extraction_status='extracted',extracted_text='pH: 5.34' where id=$1",[own.id]);
  } finally {await db.exec('commit');}
  const readOwn=()=>asUser(F2,()=>db.query(
    'select extraction_status,review_status,original_path from soil_analyses where id=$1',[own.id],
  ));
  assert.deepEqual((await readOwn()).rows,[{extraction_status:'extracted',review_status:'pending',original_path:ownPath}]);
  await asUser(ADMIN,()=>db.query('select validate_soil_transcription($1,$2,$3::jsonb)',[own.id,coffeePlot,JSON.stringify(fields)]));
  assert.deepEqual((await readOwn()).rows,[{extraction_status:'extracted',review_status:'validated',original_path:ownPath}]);
  await asUser(F2,()=>db.query('select consent_soil_reference($1,$2,true)',[lab.id,coffeePlot]));
  await asUser(ADMIN,()=>db.query('insert into assignments(crop_id,agronomist_id) values($1,$2)',[coffeePlot,AGR]));
  const activity='e0000000-0000-4000-a000-000000000010';
  await rejectsAs(AGR2,'select propose_activity_correction($1,$2,null,$3::jsonb,$4,$5)',[coffeePlot,activity,'{"quantity":3}','Motivo','Evidencia'],'42501');
  await asUser(AGR,()=>db.query('select propose_activity_correction($1,$2,null,$3::jsonb,$4,$5)',[coffeePlot,activity,'{"quantity":3}','Motivo','Evidencia']));
  assert.equal((await asUser(F2,()=>db.query<any>("select before_values->'details'->>'quantity' old_qty from activity_corrections"))).rows[0].old_qty,'2');
  await rejectsAs(ADMIN,"insert into agronomic_formula_versions(version) values('Unauthorized')",[],'42501');
  const formula=(await asUser(AGR,()=>db.query<{id:string}>("insert into agronomic_formula_versions(version) values('QA') returning id"))).rows[0];
  await rejectsAs(ADMIN,'select approve_agronomic_version($1)',[formula.id],'42501');
  await asUser(AGR,()=>db.query('select approve_agronomic_version($1)',[formula.id]));
  const calc=(await asUser(F2,()=>db.query<any>('select * from request_agronomic_calculation($1)',[coffeePlot]))).rows[0];
  assert.equal(calc.status,'pending_configuration');assert.equal(calc.result,null);
  await rejectsAs(F1,"insert into case_messages(crop_id,body) values($1,'Free send')",[C1],'42501');
  await asUser(F2,()=>db.query("insert into case_messages(crop_id,body) values($1,'Premium send')",[coffeePlot]));
  await asUser(F2,()=>db.query("insert into coffee_sales(crop_id,sold_on,quantity,unit,unit_price,currency) values($1,current_date,2,'quintal',95,'PEN')",[coffeePlot]));
  const sales=await asUser(F2,()=>db.query("select unit,currency from coffee_sales"));
  assert.deepEqual(sales.rows,[{unit:'quintal',currency:'PEN'}]);
  assert.equal((await asUser(F1,()=>db.query('select id from coffee_sales'))).rows.length,0);
  const supplier=(await asUser(ADMIN,()=>db.query<{id:string}>("insert into commercial_suppliers(name) values('QA Supplier') returning id"))).rows[0];
  const products: {id:string}[] = [];
  for(const name of ['Visible brand','Private brand']){
    const product=(await asUser(ADMIN,()=>db.query<{id:string}>(
      "insert into commercial_products(supplier_id,name,composition) values($1,$2,'QA composition') returning id",[supplier.id,name],
    ))).rows[0];
    products.push(product);
  }
  await rejectsAs(ADMIN,'select approve_commercial_product($1,$2)',[products[0].id,'Technical evidence'],'42501');
  await db.query("insert into mvp_staff_permissions values($1,'commercial_approval')",[AGR2]);
  for(const product of products){
    await asUser(AGR2,()=>db.query('select approve_commercial_product($1,$2)',[product.id,'Technical evidence']));
  }
  await asUser(ADMIN,()=>db.query(
    "insert into commercial_agreements(product_id,sponsored,starts_on,ends_on) values($1,true,current_date,(current_date+interval '1 year')::date-1)",[products[0].id],
  ));
  for(const farmer of [F1,F2]){
    const listing=await asUser(farmer,()=>db.query<{composition:string;sponsored:boolean;name:string|null}>(
      'select composition,sponsored,name from coffee_commercial_catalog() order by sponsored',
    ));
    assert.deepEqual(listing.rows,[
      {composition:'QA composition',sponsored:false,name:null},
      {composition:'QA composition',sponsored:true,name:'Visible brand'},
    ]);
  }
 });
 await db.exec(editableLimits);
 await t.test('Only admins change quota and a reduction preserves all existing plots',async()=>{
  const grower='a0000000-0000-4000-a000-000000000012';
  const restore='b0000000-0000-4000-a000-000000000013';
  const newPlot=(name:string)=>db.query('insert into crops(owner_id,crop_type_id,name) values($1,$2,$3)',[grower,coffee,name]);
  await db.query('insert into auth.users(id) values($1)',[grower]);
  assert.equal((await scalar("select tablename from pg_publication_tables where pubname='supabase_realtime' and tablename='plan_limits'")).tablename,'plan_limits');
  await asUser(grower,()=>newPlot('Primera'));
  await rejectsAs(grower,'insert into crops(owner_id,crop_type_id,name) values($1,$2,$3)',[grower,coffee,'Segunda bloqueada'],'P0001');
  assert.equal((await asUser(grower,()=>db.query("update account_modalities set parcel_limit=4 where code='free' returning code"))).rows.length,0);
  await rejectsAs(grower,"update plan_limits set parcel_limit=4 where code='free'",[],'42501');
  await rejectsAs(ADMIN,"update account_modalities set parcel_limit=0 where code='free'",[],'23514');
  await asUser(ADMIN,()=>db.query("update account_modalities set parcel_limit=2 where code='free'"));
  await asUser(grower,()=>newPlot('Segunda'));
  await asUser(ADMIN,()=>db.query("update account_modalities set parcel_limit=3 where code='free'"));
  await asUser(grower,()=>db.query("insert into crops(id,owner_id,crop_type_id,name) values($1,$2,$3,'Archivada')",[restore,grower,coffee]));
  await asUser(grower,()=>db.query('update crops set archived_at=now() where id=$1',[restore]));
  await asUser(ADMIN,()=>db.query("update account_modalities set parcel_limit=1 where code='free'"));
  await rejectsAs(grower,'update crops set archived_at=null where id=$1',[restore],'P0001');
  assert.equal((await scalar('select count(*)::int n from crops where owner_id=$1 and archived_at is null',[grower])).n,2);
  await asUser(ADMIN,()=>db.query("update account_modalities set parcel_limit=3 where code='free'"));
  await asUser(grower,()=>db.query('update crops set archived_at=null where id=$1',[restore]));
  await asUser(ADMIN,()=>db.query("update account_modalities set parcel_limit=8 where code='premium'"));
  await db.exec('begin; set local role anon;');
  try {
   assert.deepEqual((await db.query('select * from plan_limits order by code')).rows,[{code:'free',parcel_limit:3},{code:'premium',parcel_limit:8}]);
  } finally {await db.exec('rollback');}
 });
 const fieldOwner='a0000000-0000-4000-a000-000000000023';
 const fieldCrop='b0000000-0000-4000-a000-000000000023';
 const normal='c0000000-0000-4000-a000-000000000023';
 const observation='c0000000-0000-4000-a000-000000000024';
 const followup='c0000000-0000-4000-a000-000000000025';
 const runSql=async (name:string)=>db.exec(await readFile(resolve('../../supabase/migrations',name),'utf8'));
 await runSql('202612030001_observation_evidence.sql');
 await t.test('A visit and an observation share a day, and independent photos are attached once',async()=>{
  await db.query('insert into auth.users(id) values($1)',[fieldOwner]);
  await asUser(fieldOwner,()=>db.query("insert into crops(id,owner_id,crop_type_id,name,stage) values($1,$2,$3,'El Mirador','nursery')",[fieldCrop,fieldOwner,coffee]));
  const morning={id:normal,kind:'visit',title:'Visita sin novedades',observed_at:'2026-01-22T08:00:00-05:00',details:{no_new_changes_observed:true}};
  const afternoon={id:observation,kind:'crop',title:'Hojas con cambios',observed_at:'2026-01-22T15:00:00-05:00',notes:'Tres plantas del sector alto',details:{symptom:'yellowing',sector:'Alto'}};
  const push=(body:object)=>asUser(fieldOwner,()=>db.query('select create_report($1,$2)',[fieldCrop,body]));
  await push(morning); await push(afternoon);
  for(const suffix of ['a0000000-0000-4000-a000-000000000030','a0000000-0000-4000-a000-000000000031']) {
   const path=`${fieldOwner}/${suffix}.webp`;
   await asUser(fieldOwner,()=>db.query("insert into media_files(path,owner_id,crop_id,mime_type,size_bytes) values($1,$2,$3,'image/webp',24)",[path,fieldOwner,fieldCrop]));
   await asUser(fieldOwner,()=>db.query('select attach_report_photo($1,$2)',[observation,path]));
   await asUser(fieldOwner,()=>db.query('select attach_report_photo($1,$2)',[observation,path]));
   await rejectsAs(F1,'select attach_report_photo($1,$2)',[observation,path],'42501');
   assert.equal((await asUser(F1,()=>db.query('select path from media_files where path=$1',[path]))).rows.length,0);
  }
  await push(afternoon);
  assert.equal((await scalar('select count(*)::int n from reports where crop_id=$1',[fieldCrop])).n,2);
  assert.equal((await scalar('select count(*)::int n from report_photos where report_id=$1',[observation])).n,2);
  assert.equal((await asUser(F1,()=>db.query('select path from report_photos where report_id=$1',[observation]))).rows.length,0);
  const follow={...afternoon,id:followup,observed_at:'2026-01-29T09:00:00-05:00',details:{...afternoon.details,parent_report_id:observation,location_match:'same_sector'}};
  await rejectsAs(F1,'select create_report($1,$2)',[C1,follow],'42501');
  await push(follow);
  const dates=await scalar("select observed_at < created_at as received_later, details->>'parent_report_id' as parent from reports where id=$1",[followup]);
  assert.deepEqual(dates,{received_later:true,parent:observation});
 });
 await runSql('202612030002_field_agenda.sql');
 await t.test('Approved rules use stage and date, protect prerequisites and queue individual review',async()=>{
  const create=(key:string,stage:string,event:string,offset:number,required:string|null=null,review=false)=>asUser(AGR,()=>db.query<any>(
   `insert into field_rules(rule_key,version,stage,event,offset_days,title,category,explanation,steps,requires_rule_key,review_only)
    values($1,1,$2,$3,$4,$1,'observation','Motivo registrado',array['Paso autorizado'],$5,$6) returning id`,[key,stage,event,offset,required,review]));
  const approve=(id:string)=>asUser(AGR,()=>db.query('select approve_field_rule($1)',[id]));
  const first=(await create('nursery-inspection','nursery','transplant',0)).rows[0].id;
  await rejectsAs(ADMIN,'select approve_field_rule($1)',[first],'42501');
  await approve(first);
  await approve((await create('nursery-follow','nursery','transplant',0,'nursery-inspection')).rows[0].id);
  await approve((await create('nursery-review','nursery','transplant',0,null,true)).rows[0].id);
  await approve((await create('production-only','productive','transplant',2)).rows[0].id);
  const evaluate=async()=>(await asUser(fieldOwner,()=>db.query<any>('select evaluate_field_agenda($1) result',[fieldCrop]))).rows[0].result;
  assert.ok((await evaluate()).missing.includes('Completa la fecha de trasplante.'));
  await asUser(fieldOwner,()=>db.query("insert into plans(crop_id,owner_id,details) values($1,$2,jsonb_build_object('transplanted_on',(now() at time zone 'America/Lima')::date))",[fieldCrop,fieldOwner]));
  assert.equal((await evaluate()).review_count,1);
  await evaluate();
  const tasks=(await db.query<any>("select id,title from tasks where crop_id=$1 and not field_obsolete order by title",[fieldCrop])).rows;
  assert.deepEqual(tasks.map(row=>row.title),['nursery-follow','nursery-inspection']);
  const task=(row:any)=>({task_id:row.id,title:row.title,category:'observation',status:'completed'});
  await rejectsAs(fieldOwner,'select record_activity($1,$2)',[fieldCrop,task(tasks[0])],'23514');
  await asUser(fieldOwner,()=>db.query('select record_activity($1,$2)',[fieldCrop,task(tasks[1])]));
  await asUser(fieldOwner,()=>db.query('select record_activity($1,$2)',[fieldCrop,task(tasks[0])]));
  await asUser(fieldOwner,()=>db.query("update crops set stage='productive' where id=$1",[fieldCrop]));
  await evaluate();
  const upcoming=(await scalar("select id,title,(due_at at time zone 'America/Lima')::time= time '00:00' midnight from tasks where crop_id=$1 and status='pending' and not field_obsolete",[fieldCrop]));
  assert.equal(upcoming.title,'production-only');assert.equal(upcoming.midnight,true);
  await rejectsAs(fieldOwner,'select record_activity($1,$2)',[fieldCrop,task(upcoming)],'23514');
  const application={title:'Aplicación con datos desconocidos',status:'partial',category:'fertilization',details:{capture_incomplete:true,quantity:5,unit:'g/planta',plants_treated:12,hectares_treated:.1,product:null}};
  const saved=(await asUser(fieldOwner,()=>db.query<any>('select (record_activity($1,$2)).details',[fieldCrop,application]))).rows[0].details;
  assert.deepEqual(saved,application.details);
 });
 await runSql('202612030003_learning_rewards.sql');
 await t.test('One task awards once and a course exposes its link only after the accumulated threshold',async()=>{
  const balance=async()=>(await asUser(fieldOwner,()=>db.query<any>('select learning_account() result'))).rows[0].result.points;
  const before=await balance();
  const level=(await asUser(ADMIN,()=>db.query<any>("insert into reward_levels(label,minimum_points) values('Universidad QA',$1) returning id",[before+11]))).rows[0].id;
  const course=(await asUser(ADMIN,()=>db.query<any>("insert into courses(slug,title,published,teacher,institution,youtube_url,required_level_id) values('qa-tier','Clase QA',true,'Docente','Universidad','https://www.youtube.com/watch?v=M7lc1UVf-VE',$1) returning id",[level]))).rows[0].id;
  const lesson=(await asUser(ADMIN,()=>db.query<any>("insert into lessons(course_id,title,body,position,youtube_url) values($1,'Lección','Privado',1,'https://www.youtube.com/watch?v=M7lc1UVf-VE') returning id",[course]))).rows[0].id;
  const catalog=async()=>(await asUser(fieldOwner,()=>db.query<any>('select locked,youtube_url,points_needed from learning_catalog() where id=$1',[course]))).rows[0];
  assert.equal((await catalog()).youtube_url,null);assert.equal((await catalog()).locked,true);
  assert.equal((await asUser(fieldOwner,()=>db.query('select body from lessons where course_id=$1',[course]))).rows.length,0);
  await rejectsAs(fieldOwner,'insert into lesson_progress(user_id,lesson_id) values($1,$2)',[fieldOwner,lesson],'42501');
  await asUser(ADMIN,()=>db.query("update reward_rules set repeatable=true,points=11 where action='task'"));
  const taskId=(await asUser(fieldOwner,()=>db.query<any>("insert into tasks(crop_id,owner_id,title,category) values($1,$2,'Una labor','observation') returning id",[fieldCrop,fieldOwner]))).rows[0].id;
  const first={id:'e0000000-0000-4000-a000-000000000023',title:'Una labor',status:'partial',task_id:taskId,category:'observation'};
  const save=(body:object)=>asUser(fieldOwner,()=>db.query('select record_activity($1,$2)',[fieldCrop,body]));
  await save(first);await save(first);await save({...first,id:'e0000000-0000-4000-a000-000000000024',status:'completed'});
  assert.equal(await balance(),before+11);
  assert.equal((await catalog()).locked,false);assert.ok((await catalog()).youtube_url);
  assert.equal((await asUser(fieldOwner,()=>db.query('select body from lessons where course_id=$1',[course]))).rows.length,1);
  assert.equal(await balance(),before+11);
 });
 await runSql('202612030004_versioned_task_guides.sql');
 await t.test('Task guides isolate drafts, freeze illustrations on approval and distinguish an evaluated agenda',async()=>{
  const image=(await sharp({create:{width:2,height:2,channels:3,background:'#487f37'}}).webp().toBuffer()).toString('base64');
  const create=async(version:number)=>(await asUser(AGR,()=>db.query<{id:string}>(
   `insert into field_rules(rule_key,version,stage,event,offset_days,title,category,explanation,steps)
    values('qa-harvest-guide',$1,'harvest','transplant',2,'Inspección QA','observation','Motivo QA',array['Paso QA']) returning id`,[version]))).rows[0].id;
  const id=await create(1);
  const save=(actor:string,rule:string,base64:string)=>asUser(actor,()=>db.query('select save_field_rule_illustration($1,$2,$3)',[rule,base64,'Ilustración QA']));
  const imageFor=(actor:string,rule:string)=>asUser(actor,()=>db.query('select webp_base64 from field_rule_illustrations where field_rule_id=$1',[rule]));
  await assert.rejects(save(ADMIN,id,image),{code:'42501'});
  await assert.rejects(save(AGR,id,Buffer.from('invalid image').toString('base64')),{code:'22023'});
  await save(AGR,id,image);
  assert.equal((await imageFor(AGR,id)).rows.length,1);
  assert.equal((await imageFor(fieldOwner,id)).rows.length,0);
  await asUser(AGR,()=>db.query('select approve_field_rule($1)',[id]));
  assert.deepEqual((await imageFor(fieldOwner,id)).rows,[{webp_base64:image}]);
  await assert.rejects(save(AGR,id,image),{code:'23514'});

  await asUser(fieldOwner,()=>db.query("update crops set stage='harvest' where id=$1",[fieldCrop]));
  const agenda=async()=>(await asUser(fieldOwner,()=>db.query<any>('select evaluate_field_agenda($1) as data',[fieldCrop]))).rows[0].data;
  assert.equal((await agenda()).routine_evaluated,true);
  const task=(await scalar('select field_rule_id from tasks where crop_id=$1 and field_rule_id=$2 and not field_obsolete',[fieldCrop,id]));
  assert.equal(task.field_rule_id,id);
  const replacement=await create(2);
  await asUser(AGR,()=>db.query('select approve_field_rule($1)',[replacement]));
  assert.equal((await imageFor(fieldOwner,replacement)).rows.length,0);
  assert.equal((await imageFor(fieldOwner,id)).rows.length,1);
  await asUser(fieldOwner,()=>db.query("update crops set stage='growing' where id=$1",[fieldCrop]));
  assert.equal((await agenda()).routine_evaluated,false);
 });
 await runSql('202612050001_soil_management.sql');
 await runSql('202612050002_managed_soil_methods.sql');
 await runSql('202612060008_soil_authorizer_audit.sql');
 await t.test('Technical permissions are audited once per change without publishing a method',async()=>{
  const setPermission='select set_soil_authorizer($1,$2)';
  await rejectsAs(AGR2,setPermission,[AGR2,true],'42501');
  await rejectsAs(ADMIN,setPermission,[F1,true],'22023');
  const before=(await db.query('select version,status from agronomic_formula_versions order by version')).rows;
  for(const enabled of [true,true,false,false]) await asUser(ADMIN,()=>db.query(setPermission,[AGR2,enabled]));
  const events=(await asUser(ADMIN,()=>db.query<any>(`select action,actor_id,details from audit_log
    where entity_id=$1 and action in ('soil_technical_permission_granted','soil_technical_permission_revoked')
    order by action`,[AGR2]))).rows;
  assert.deepEqual(events,['granted','revoked'].map(state=>({action:`soil_technical_permission_${state}`,
    actor_id:ADMIN,details:{capability:'principal_agronomist'}})));
  assert.deepEqual((await db.query('select version,status from agronomic_formula_versions order by version')).rows,before);
 });
 await t.test('Soil samples keep stable identities, distinct dates, normalized locality and private revisions',async()=>{
  const save=(user:string,samples:object[])=>asUser(user,()=>db.query<any>('select * from save_soil_samples($1::jsonb)',[JSON.stringify(samples)]));
  const sample={sample_code:'QA-A',sample_type:'reference',department:'San Martín',province:'Lamas',district:'Tabalosos',sampled_on:'2026-01-01',source:'QA',source_sha256:'a'.repeat(64),source_row:'1:2'};
  const [first,second,third]=(await save(ADMIN,[sample,{...sample,sampled_on:'2026-02-01',department:' san martin ',source_row:'1:3'},
    {...sample,department:'Amazonas',province:null,district:null,locality:'Caterpiza',source_row:'1:4'}])).rows;
  assert.notEqual(first.id,second.id);assert.equal(first.location_id,second.location_id);assert.notEqual(first.location_id,third.location_id);
  assert.equal(third.latitude,null);assert.equal(third.review_status,'draft');
  assert.equal((await save(ADMIN,[sample])).rows[0].id,first.id);
  assert.equal((await asUser(AGR,()=>db.query('select id from soil_analyses where id=$1',[first.id]))).rows.length,0);
  await rejectsAs(F1,'select * from save_soil_samples($1::jsonb)',[JSON.stringify([sample])],'42501');
  await rejectsAs(AGR2,'select * from save_soil_samples($1::jsonb)',[JSON.stringify([{...sample,crop_id:fieldCrop,sample_type:'own'}])],'42501');
  const [own]=(await save(ADMIN,[{...sample,crop_id:fieldCrop,sample_type:'own',source_row:'1:5'}])).rows;
  assert.equal((await asUser(fieldOwner,()=>db.query('select id from soil_analyses where id=$1',[own.id]))).rows.length,0);
  const fields=[{code:'ph',label:'pH',value:5.34,unit:'pH',table:'QA',kind:'reported'},
    {code:'nitrogen',label:'Nitrógeno',value:null,unit:'%',table:'QA',kind:'reported'},
    {code:'texture',label:'Clase textural',value:'Arcilla',unit:'clase',table:'QA',kind:'reported'}];
  const validated=(await asUser(ADMIN,()=>db.query<any>("select * from review_soil_sample($1,$2,$3,'Cotejo de prueba','validate')",
    [own.id,own.revision,JSON.stringify(fields)]))).rows[0];
  assert.equal(validated.review_status,'validated');assert.equal(validated.validated_parameters[1].value,null);
  assert.equal((await asUser(fieldOwner,()=>db.query('select id from soil_analyses where id=$1',[own.id]))).rows.length,1);
  assert.equal((await asUser(F1,()=>db.query('select id from soil_analyses where id=$1',[own.id]))).rows.length,0);
  await rejectsAs(ADMIN,"select review_soil_sample($1,$2,'[]','Sin ubicación','enable')",[own.id,validated.revision],'22023');
  const corrected=(await save(ADMIN,[{...sample,id:own.id,revision:validated.revision,crop_id:fieldCrop,sample_type:'own',fields,reason:'Corrección de prueba'}])).rows[0];
  assert.equal(corrected.id,own.id);assert.equal(corrected.review_status,'pending');
  const history=await asUser(ADMIN,()=>db.query<any>('select snapshot from soil_analysis_revisions where analysis_id=$1 order by revision desc',[own.id]));
  assert.equal(history.rows[0].snapshot.validated_parameters[0].value,5.34);
  assert.equal((await asUser(fieldOwner,()=>db.query('select analysis_id from soil_analysis_revisions where analysis_id=$1',[own.id]))).rows.length,0);
 });
 await t.test('QR processing follows assignment and managed publication keeps older calculation results',async()=>{
  const sample='d0000000-0000-4000-a000-000000000099';
  await db.query('insert into lab_samples(id,crop_id,owner_id) values($1,$2,$3)',[sample,fieldCrop,fieldOwner]);
  assert.equal((await asUser(ADMIN,()=>db.query('select id from lab_samples where id=$1',[sample]))).rows.length,1);
  assert.equal((await asUser(AGR2,()=>db.query('select id from lab_samples where id=$1',[sample]))).rows.length,0);
  await db.query('insert into assignments(crop_id,agronomist_id) values($1,$2) on conflict do nothing',[fieldCrop,AGR]);
  const path=`laboratory/${sample}/synthetic.pdf`;
  await asUser(AGR,()=>db.query("insert into storage.objects(bucket_id,name) values('agrocic-soil',$1)",[path]));
  const linked=(await asUser(AGR,()=>db.query<any>('select * from link_lab_analysis($1,$2)',[sample,path]))).rows[0];
  assert.equal(linked.crop_id,fieldCrop);assert.equal(linked.owner_id,fieldOwner);
  await rejectsAs(AGR2,'select link_lab_analysis($1,$2)',[sample,path],'42501');
  const managed={crop_type_id:TYPE,modality:'organic',definition:{synthetic:true},justification:'Fixtures used only in isolated PostgreSQL'};
  const create=(actor:string,value:object)=>db.query<any>('select * from save_managed_soil_method($1,$2)',[actor,value]);
  await assert.rejects(create(ADMIN,{...managed,version:'Test unauthorized'}),{code:'42501'});
  const first=(await create(AGR,{...managed,version:'QA managed 1'})).rows[0];
  await rejectsAs(AGR,'select advance_soil_method($1,$2,$3,$4,$5)',[AGR,first.id,'publish',{passed:true},'QA publication'],'42501');
  const advance=(id:string,action:string,passed=true)=>db.query('select * from advance_soil_method($1,$2,$3,$4,$5)',[AGR,id,action,{passed},'QA validation']);
  await assert.rejects(advance(first.id,'publish'),{code:'22023'});
  await advance(first.id,'review');await assert.rejects(advance(first.id,'publish',false),{code:'22023'});await advance(first.id,'publish');
  await db.query("insert into agronomic_calculations(crop_id,formula_version_id,input_snapshot,status,result) values($1,$2,'{}','calculated','{\"qa\":1}')",[fieldCrop,first.id]);
  const second=(await create(AGR,{...managed,version:'QA managed 2',previous_version_id:first.id})).rows[0];
  await advance(second.id,'review');await advance(second.id,'publish');
  assert.ok((await scalar('select superseded_at from agronomic_formula_versions where id=$1',[first.id])).superseded_at);
  assert.deepEqual((await scalar('select result from agronomic_calculations where formula_version_id=$1',[first.id])).result,{qa:1});
  assert.equal((await asUser(fieldOwner,()=>db.query('select id from agronomic_formula_versions where id=$1',[second.id]))).rows.length,0);
 });
 await db.exec(`create role authenticator nologin;
   alter table auth.users add column raw_app_meta_data jsonb default '{}',
     add column email text,add column banned_until timestamptz;
   create table auth.sessions(user_id uuid);`);
 await runSql('202612060002_admin_accounts.sql');
 await runSql('202612060003_training_videos_and_resources.sql');
 await runSql('202612060004_landing_operations.sql');
 await runSql('202612060005_professional_dashboard.sql');
 await runSql('202612060006_account_dashboard_and_free_plan.sql');
 await runSql('202612060007_timed_account_plans.sql');
 await runSql('202612080001_review_workflows.sql');
 await runSql('202612080002_farmer_guides.sql');
 await runSql('202612080003_fertilization_setup.sql');
 await runSql('202612060001_approved_plan_tasks.sql');
 await runSql('202612080004_observation_agenda.sql');
 await runSql('202612080005_windows_releases.sql');
 await t.test('Windows publication is independent of Android and cannot downgrade',async()=>{
  const publish="update landing_settings set windows_version_code=$1,windows_version_name=$2 where id";
  await rejectsAs(F1,publish,[4,'1.0.3'],'42501');
  await assert.rejects(db.query(publish,[4,null]),{code:'23514'});
  await db.query(publish,[4,'1.0.3']);
  const release=await scalar('select windows_version_name, download_enabled, android_version_name from landing_settings where id');
  assert.deepEqual(release,{windows_version_name:'1.0.3',download_enabled:false,android_version_name:null});
  await assert.rejects(db.query(publish,[3,'1.0.2']),{code:'23514'});
  await assert.rejects(db.query(publish,[4,'1.0.4']),{code:'23514'});
 });
 await runSql('202612080006_windows_installer.sql');
 await t.test('Existing Windows releases retain their ZIP until an installer is published',async()=>{
  assert.equal((await scalar('select windows_download_format from landing_settings where id')).windows_download_format,'zip');
  await assert.rejects(db.query("update landing_settings set windows_download_format='url' where id"),{code:'23514'});
  await db.query("update landing_settings set windows_version_code=7, windows_version_name='1.0.6', windows_download_format='installer' where id");
  const release=await scalar('select windows_version_name, windows_download_format, download_enabled from landing_settings where id');
  assert.deepEqual(release,{windows_version_name:'1.0.6',windows_download_format:'installer',download_enabled:false});
 });
 await t.test('Pending calculation retries return one record and cannot cross parcels',async()=>{
  const request=()=>asUser(fieldOwner,()=>db.query<any>('select * from request_agronomic_calculation($1)',[fieldCrop]));
  const first=(await request()).rows[0];
  const second=(await request()).rows[0];
  assert.equal(first.id,second.id);
  await rejectsAs(AGR,'select * from request_agronomic_calculation($1)',[fieldCrop],'42501');
  await rejectsAs(fieldOwner,'select * from persist_agronomic_calculation($1)',[{}],'42501');
  const entry = {crop_id:fieldCrop,requested_by:fieldOwner,status:'pending_configuration',input_snapshot:{method:null,source:null}};
  const saved = await scalar('select * from persist_agronomic_calculation($1)',[entry]);
  assert.equal((await scalar('select * from persist_agronomic_calculation($1)',[entry])).id,saved.id);
  assert.notEqual((await scalar('select * from persist_agronomic_calculation($1)',[{...entry,parent_id:saved.id}])).id,saved.id);
 });
 await t.test('Server enforces positive and ordered quotas, with existing parcels kept after reduction',async()=>{
  const free='a0000000-0000-4000-a000-000000000071';
  const premium='a0000000-0000-4000-a000-000000000072';
  for(const user of [free,premium]) await db.query('insert into auth.users(id) values($1)',[user]);
  await asUser(ADMIN,()=>db.query("select admin_assign_account_plan($1,'premium',current_date-1,current_date+30)",[premium]));
  const setLimit=(code:string,value:number)=>asUser(ADMIN,()=>db.query('update account_modalities set parcel_limit=$2 where code=$1',[code,value]));
  await setLimit('premium',5);
  await setLimit('free',1);
  await assert.rejects(setLimit('free',6),{code:'22023'});
  await assert.rejects(setLimit('free',0),{code:'23514'});
  await assert.rejects(setLimit('premium',-1),{code:'22023'});
  const add=(user:string,name:string)=>asUser(user,()=>db.query('insert into crops(owner_id,crop_type_id,name) values($1,$2,$3)',[user,coffee,name]));
  await add(free,'Free one');
  await assert.rejects(add(free,'Free over quota'),{detail:'PARCEL_LIMIT_REACHED'});
  await add(premium,'Premium one');
  await add(premium,'Premium two');
  await setLimit('premium',1);
  assert.equal((await scalar('select count(*)::int as count from crops where owner_id=$1 and archived_at is null',[premium])).count,2);
  await assert.rejects(add(premium,'Premium over reduced quota'),{detail:'PARCEL_LIMIT_REACHED'});
  await assert.rejects(add(AGR,'Own field disabled'),{code:'42501'});
 });
 await t.test('Offer drafts, human publication and archival preserve the published snapshot',async()=>{
  const path='select * from save_account_plan_offer($1,$2,$3,$4,$5)';
  const offer={slug:'qa-plus',name:'QA Plus',price:19.99,periodicity:'monthly',benefits:['Aprender','Consultar'],
    parcel_limit:5,message_limit:2,analysis_limit:0};
  const call=(id:string|null,rev:number|null,action:string,values:object|null,reason:string|null)=>
    asUser(ADMIN,()=>db.query<any>(path,[id,rev,action,values,reason]));
  const published=async()=>(await asUser(F1,()=>db.query<any>('select list_published_account_offers() as offer'))).rows.map(row=>row.offer);
  await rejectsAs(AGR,path,[null,null,'save',offer,null],'42501');
  const draft=(await call(null,null,'save',offer,null)).rows[0];
  assert.deepEqual(await published(),[]);
  await assert.rejects(call(draft.id,draft.revision,'publish',null,''),{code:'22023'});
  const first=(await call(draft.id,draft.revision,'publish',null,'Revisión humana de oferta')).rows[0];
  assert.deepEqual(await published(),[offer]);
  const updated=(await call(first.id,first.revision,'save',{...offer,price:22},null)).rows[0];
  assert.deepEqual(await published(),[offer]);
  await assert.rejects(call(first.id,first.revision,'archive',null,'Decisión anterior'),{code:'22023'});
  await call(updated.id,updated.revision,'archive',null,'Oferta retirada del catálogo');
  assert.deepEqual(await published(),[]);
 });
 await t.test('Fertilization setup updates one parcel draft atomically and accepts an idempotent retry',async()=>{
  const actor='a0000000-0000-4000-a000-000000000081';
  await db.query('insert into auth.users(id) values($1)',[actor]);
  const parcel=(await asUser(actor,()=>db.query<any>("insert into crops(name,owner_id,crop_type_id) values ('Cafetal de prueba',$1,$2) returning id",[actor,coffee]))).rows[0];
  const write='select * from save_fertilization_setup($1,$2,$3,$4)';
  const planId='f0000000-0000-4000-a000-000000000081';
  const plan={notes:'Ficha inicial',details:{fertilization_mode:'chemical',plants_per_ha:3500}};
  const profile={stage:'growing',area_ha:1.5,variety:'Variedad de prueba'};
  const run=()=>asUser(actor,()=>db.query<any>(write,[parcel.id,planId,plan,profile]));
  const first=(await run()).rows[0];
  const again=(await run()).rows[0];
  assert.deepEqual(first,again);
  assert.equal(first.id,planId);
  assert.deepEqual(first.details,{stage:'growing',area_ha:1.5,variety:'Variedad de prueba',fertilization_mode:'chemical',plants_per_ha:3500});
  assert.equal((await scalar('select count(*)::int n from plan_versions where plan_id=$1',[planId])).n,1);
  await rejectsAs(F2,write,[parcel.id,planId,plan,profile],'42501');
  await rejectsAs(actor,write,[parcel.id,planId,{...plan,soil_analysis_path:'foreign.pdf'},{area_ha:2}]);
  assert.equal((await scalar('select area_ha::float8 area from crops where id=$1',[parcel.id])).area,1.5);
 });
 await t.test('Only a published condition matching the recorded plot observation schedules its task once',async()=>{
  await asUser(fieldOwner,()=>db.query("update crops set stage='nursery' where id=$1",[fieldCrop]));
  const rule=(await asUser(AGR,()=>db.query<any>(`insert into field_rules(rule_key,version,stage,event,offset_days,title,category,explanation,steps,observation_conditions,materials)
    values('qa-rain-observation',1,'nursery','observation',2,'Revisar observación','observation','Regla de prueba','{"Revisar registro"}','{"rain":"yes","soil_condition":"waterlogged"}','{}') returning id`))).rows[0];
  await asUser(AGR,()=>db.query('select approve_field_rule($1)',[rule.id]));
  const observe=(id:string,condition:string)=>asUser(fieldOwner,()=>db.query('select create_report($1,$2)',[fieldCrop,{id,kind:'plot',title:'Lluvia de prueba',details:{rain:'yes',soil_condition:condition,rain_duration_minutes:60}}]));
  const evaluate=()=>asUser(fieldOwner,()=>db.query('select evaluate_field_agenda($1)',[fieldCrop]));
  const count=async()=>(await scalar('select count(*)::int n from tasks where crop_id=$1 and field_rule_id=$2',[fieldCrop,rule.id])).n;
  await rejectsAs(fieldOwner,'select create_report($1,$2)',[fieldCrop,{kind:'plot',title:'Registro incompleto',details:{rain:'yes'}}],'23514');
  await observe('c0000000-0000-4000-a000-000000000081','dry');
  await evaluate();
  assert.equal(await count(),0);
  await observe('c0000000-0000-4000-a000-000000000082','waterlogged');
  await evaluate();await evaluate();
  assert.equal(await count(),1);
  const reminders=await asUser(fieldOwner,()=>db.query('select title from actionable_task_reminders(now())'));
  assert.ok(reminders.rows.some((row:any)=>row.title==='Revisar observación'));
 });
 await t.test('A stage questionnaire stays private before the principal agronomist publishes it',async()=>{
  const definition={questions:[{id:'fixture',prompt:'Pregunta de prueba',options:[{id:'yes',label:'Sí'},{id:'no',label:'No'}]}],
    rules:[{stage:'nursery',when:{fixture:'yes'}}]};
  const form=(await asUser(AGR,()=>db.query<any>('insert into stage_questionnaire_versions(version,definition) values($1,$2) returning id',['qa-flujo',definition]))).rows[0];
  assert.equal((await asUser(F1,()=>db.query('select id from stage_questionnaire_versions where id=$1',[form.id]))).rows.length,0);
  await rejectsAs(F1,'select approve_stage_questionnaire($1,$2)',[form.id,definition],'42501');
  await asUser(AGR,()=>db.query('select approve_stage_questionnaire($1,$2)',[form.id,definition]));
  const published=(await asUser(F1,()=>db.query('select status,approved_by from stage_questionnaire_versions where id=$1',[form.id]))).rows[0];
  assert.deepEqual(published,{status:'approved',approved_by:AGR});
 });
 await runSql('202612080007_course_video_uploads.sql');
 await t.test('Uploaded course videos keep storage private and use the same access and completion rules',async()=>{
  const path=`${ADMIN}/b0000000-0000-4000-a000-000000000091.mp4`;
  assert.deepEqual(await scalar("select public,allowed_mime_types from storage.buckets where id='agrocic-course-videos'"),
    {public:false,allowed_mime_types:['video/mp4']});
  await db.query("insert into storage.objects(bucket_id,name) values('agrocic-course-videos',$1)",[path]);
  assert.equal((await asUser(F1,()=>db.query('select name from storage.objects where name=$1',[path]))).rows.length,0);
  await rejectsAs(F1,"insert into courses(slug,title,video_path) values('mp4-qa','MP4 QA',$1)",[path],'42501');
  const course=(await asUser(ADMIN,()=>db.query<{id:string}>(
    "insert into courses(slug,title,teacher,institution,video_path) values('mp4-qa','MP4 QA','Docente','Institución',$1) returning id",[path]))).rows[0].id;
  assert.equal((await asUser(F1,()=>db.query('select video_path from courses where id=$1',[course]))).rows.length,0);
  await rejectsAs(ADMIN,"update courses set youtube_url='https://www.youtube.com/watch?v=M7lc1UVf-VE' where id=$1",[course],'23514');
  await asUser(ADMIN,()=>db.query('update courses set published=true where id=$1',[course]));
  assert.equal((await asUser(F1,()=>db.query<{video_path:string}>('select video_path from courses where id=$1',[course]))).rows[0].video_path,path);
  const watch='select record_course_watch($1,$2,$3,$4,$5)';
  await rejectsAs(F1,watch,[course,'https://www.youtube.com/watch?v=M7lc1UVf-VE',0,2,false],'42501');
  await asUser(F1,()=>db.query(watch,[course,path,0,2,false]));
  await db.query("update course_video_progress set server_at=now()-interval '1.5 seconds' where course_id=$1",[course]);
  await asUser(F1,()=>db.query(watch,[course,path,2,2,true]));
  const marked=await asUser(F1,()=>db.query<{result:{marked:boolean}}>('select mark_course_seen($1) as result',[course]));
  assert.equal(marked.rows[0].result.marked,true);
 });
 await runSql('202612080009_regional_soil_workflow.sql');
 await t.test('Only an authorized regional sample can power the current field plan',async()=>{
  const parcel=(await db.query<{id:string}>(`select id from crops where id=$1 and archived_at is null`,[fieldCrop])).rows[0];
  await db.query('update crops set latitude=-6.421,longitude=-76.522,soil_altitude_m=750 where id=$1',[parcel.id]);
  await db.query("update agronomic_formula_versions set superseded_at=now() where crop_type_id=$1 and modality='organic' and status='approved' and superseded_at is null",[coffee]);
  const method=await scalar(`insert into agronomic_formula_versions(version,crop_type_id,modality,status,managed_definition)
    values('Regional QA',$1,'organic','approved','{"stages":[],"references":{"max_age_days":30}}') returning id`,[coffee]);
  const sample=await scalar(`insert into soil_analyses(sample_code,created_by,origin,sample_type,review_status,sampled_on,
      latitude,longitude,altitude_m,reference_authorized_at)
    values('REGIONAL-QA',$1,'manual','reference','validated',(now() at time zone 'America/Lima')::date,
      -6.422,-76.523,755,now()) returning id,revision`,[ADMIN]);
  const plan=await scalar(`insert into plans(owner_id,crop_id,details) values($1,$2,'{"fertilization_mode":"organic"}') returning id`,[fieldOwner,parcel.id]);
  const revision=(await scalar('select max(revision) n from plan_versions where plan_id=$1',[plan.id])).n;
  const snapshot={parcel:{latitude:-6.421,longitude:-76.522,altitude_m:750,stage:'nursery'},
    source:{id:sample.id,revision:Number(sample.revision),type:'own'}};
  const run=await scalar(`insert into agronomic_calculations(crop_id,formula_version_id,plan_revision,status,input_snapshot,result)
    values($1,$2,$3,'calculated',$4,'{"fixture":1}') returning id`,[parcel.id,method.id,revision,snapshot]);
  const current=()=>scalar('select (private.current_own_field_plan($1,$2)).id',[parcel.id,method.id]);
  assert.equal((await current()).id,null);
  snapshot.source.type='reference';
  await db.query('update agronomic_calculations set input_snapshot=$1 where id=$2',[snapshot,run.id]);
  assert.equal((await current()).id,run.id);
  await db.query('update soil_analyses set retired_at=now() where id=$1',[sample.id]);
  assert.equal((await current()).id,null);
  await rejectsAs(fieldOwner,'select request_agronomic_calculation($1,$2,null)',[parcel.id,sample.id],'22023');
  assert.equal((await scalar("select has_function_privilege('authenticated','public.link_soil_analysis(uuid,text,text,date)','execute') allowed")).allowed,false);
 });
 await t.test('Catalog images replace parcel overrides without deleting existing media',async()=>{
  const path=`${fieldOwner}/40234000-0000-4000-a000-000000000001.webp`;
  await asUser(fieldOwner,()=>db.query("insert into media_files(path,owner_id,crop_id,mime_type,size_bytes) values($1,$2,$3,'image/webp',100)",[path,fieldOwner,fieldCrop]));
  await asUser(fieldOwner,()=>db.query('update crops set photo_path=$1 where id=$2',[path,fieldCrop]));
  await runSql('202612090001_catalog_parcel_images.sql');
  await asUser(fieldOwner,()=>db.query("update crops set location_label='Lamas' where id=$1",[fieldCrop]));
  assert.equal((await scalar('select photo_path from crops where id=$1',[fieldCrop])).photo_path,path);
  await db.query('update crops set photo_path=null where id=$1',[fieldCrop]);
  await rejectsAs(fieldOwner,'update crops set photo_path=$1 where id=$2',[path,fieldCrop],'23514');
  const newOwner='a0000000-0000-4000-a000-000000000024';
  const newPath=`${newOwner}/40234000-0000-4000-a000-000000000002.webp`;
  await db.query('insert into auth.users(id) values($1)',[newOwner]);
  await asUser(newOwner,()=>db.query("insert into media_files(path,owner_id,mime_type,size_bytes) values($1,$2,'image/webp',100)",[newPath,newOwner]));
  await rejectsAs(newOwner,"insert into crops(owner_id,crop_type_id,name,photo_path) values($1,$2,'Otra parcela',$3)",[newOwner,coffee,newPath],'23514');
  assert.equal((await scalar('select path from media_files where path=$1',[path])).path,path);
 });
 await runSql('202612090002_guides_and_automatic_agenda.sql');
 await t.test('Field guides can be published by agronomists and schedule one approved task on distinct observation days',async()=>{
  const writeGuide="insert into library_entries(title,category,body,symptoms,source,published,reviewed_at) values('Guía de prueba','pest','Detalle','Señal registrada','QA',true,now()) returning id";
  await rejectsAs(fieldOwner,writeGuide,[],'42501');
  const guide=(await asUser(AGR,()=>db.query<{id:string}>(writeGuide))).rows[0].id;
  await rejectsAs(fieldOwner,`insert into tasks(crop_id,owner_id,title,status) values($1,$2,'Manual','pending')`,[fieldCrop,fieldOwner],'42501');
  await asUser(fieldOwner,()=>db.query("update crops set stage='nursery' where id=$1",[fieldCrop]));
  const rule=(await asUser(AGR,()=>db.query<{id:string}>(`
    insert into field_rules(rule_key,version,stage,event,offset_days,title,category,explanation,steps,observation_conditions,observation_days,observation_window_days)
    values('qa-recurring-guide',1,'nursery','observation',1,'Seguimiento de guía','observation','Observaciones en días distintos','{"Registrar evidencia"}',$1,2,7) returning id
  `,[{library_entry_id:guide}]))).rows[0].id;
  await asUser(AGR,()=>db.query('select approve_field_rule($1)',[rule]));
  const create=(days:number,sec=0)=>asUser(fieldOwner,()=>db.query('select create_report($1,$2)',[fieldCrop,{
    kind:'incident',title:'Señal observada',observed_at:new Date(Date.now()-days*86400000+sec*1000).toISOString(),details:{library_entry_id:guide},
  }]));
  const evaluate=()=>asUser(fieldOwner,()=>db.query('select evaluate_field_agenda($1)',[fieldCrop]));
  const taskCount=async()=>(await scalar('select count(*)::int n from tasks where field_rule_id=$1 and not field_obsolete',[rule])).n;
  await create(0,1); await create(0,2); await evaluate();
  assert.equal(await taskCount(),0);
  await create(1); await evaluate(); await evaluate();
  assert.equal(await taskCount(),1);
  await create(0,3); await evaluate();
  assert.equal((await scalar('select count(*)::int n from tasks where field_rule_id=$1',[rule])).n,1);
  const changed=await asUser(fieldOwner,()=>db.query("update tasks set title='Cambio manual' where field_rule_id=$1 returning id",[rule]));
  assert.equal(changed.rows.length,0);
  await asUser(AGR,()=>db.query('update library_entries set published=false where id=$1',[guide]));
  await evaluate();
  assert.equal(await taskCount(),0);
 });
 await runSql('202612090003_task_results_only.sql');
 await t.test('Farmers only record outcomes of their approved agenda tasks',async()=>{
  const base={title:'Revisar el cafetal',category:'observation',status:'completed',performed_at:new Date().toISOString()};
  await assert.rejects(asUser(fieldOwner,()=>db.query('select record_activity($1,$2)',[fieldCrop,base])),{code:'P0001',detail:'TASK_RESULT_REQUIRED'});
  const rule=(await asUser(AGR,()=>db.query<{id:string}>(`
    insert into field_rules(rule_key,version,stage,event,offset_days,title,category,explanation,steps)
    values('qa-task-outcome',1,'nursery','observation',0,'Revisar el cafetal','observation','Revisar registro','{"Ver plantas"}') returning id
  `))).rows[0].id;
  await asUser(AGR,()=>db.query('select approve_field_rule($1)',[rule]));
  await asUser(fieldOwner,()=>db.query('select create_report($1,$2)',[fieldCrop,{
    kind:'crop',title:'Observación de prueba',observed_at:new Date(Date.now()+1000).toISOString(),
  }]));
  await asUser(fieldOwner,()=>db.query('select evaluate_field_agenda($1)',[fieldCrop]));
  const task=await scalar('select id from tasks where crop_id=$1 and field_rule_id=$2',[fieldCrop,rule]);
  assert.ok(task.id);
  await assert.rejects(asUser(fieldOwner,()=>db.query('select record_activity($1,$2)',[fieldCrop,{...base,task_id:task.id,title:'Otra tarea'}])),
    {code:'P0001',detail:'TASK_RESULT_REQUIRED'});
  for(const status of ['partial','completed']){
   await asUser(fieldOwner,()=>db.query('select record_activity($1,$2)',[fieldCrop,{...base,task_id:task.id,status}]));
   assert.equal((await scalar('select status from tasks where id=$1',[task.id])).status,status);
  }
  assert.equal((await scalar('select count(*)::int as n from activities where task_id=$1',[task.id])).n,2);
 });
 await t.test('Deleting one owned parcel removes its history and leaves other parcels available',async()=>{
  const another=(await scalar('select id from crops where id<>$1 limit 1',[fieldCrop])).id;
  const foreign=await db.query('delete from crops where id=$1 and owner_id=$2 returning id',[fieldCrop,AGR]);
  assert.equal(foreign.rows.length,0);
  const deleted=await db.query('delete from crops where id=$1 and owner_id=$2 returning id',[fieldCrop,fieldOwner]);
  assert.deepEqual(deleted.rows,[{id:fieldCrop}]);
  for(const table of ['reports','activities','tasks','plans']) {
   assert.equal((await scalar(`select count(*)::int n from ${table} where crop_id=$1`,[fieldCrop])).n,0);
  }
  assert.equal((await scalar('select count(*)::int n from crops where id=$1',[another])).n,1);
 });
 await runSql('202612090004_progress_redemptions.sql');
 await t.test('Course coin redemptions are private, price-checked, and leave the earned level intact',async()=>{
  const learner='a0000000-0000-4000-a000-000000000051';
  await db.query("insert into auth.users(id,raw_user_meta_data) values($1,$2)",[learner,{full_name:'Estudiante de prueba'}]);
  await asUser(learner,()=>db.query('select ensure_my_profile()'));
  const course=(await scalar("select id from courses where slug='observaciones-utiles-parcela'")).id;
  const account=async()=>(await asUser(learner,()=>db.query<{data:any}>('select learning_account() data'))).rows[0].data;
  const redeem=(amount:number)=>asUser(learner,()=>db.query<{result:{available_coins:number}}>('select redeem_course($1,$2) result',[course,amount]));
  assert.deepEqual((await account()).levels.map((item:any)=>item.minimum_points),[0,60,150]);
  await assert.rejects(redeem(20),{code:'P0001',detail:'INSUFFICIENT_COINS'});
  assert.equal((await asUser(learner,()=>db.query('select title from lessons where course_id=$1',[course]))).rows.length,0);
  await db.query("insert into reward_ledger(user_id,event_key,action,points) values($1,'test-award','report',65)",[learner]);
  await assert.rejects(redeem(5),{code:'P0001',detail:'REWARD_PRICE_CHANGED'});
  for(let attempt=0;attempt<2;attempt++)assert.equal((await redeem(20)).rows[0].result.available_coins,45);
  assert.equal((await account()).points,65);
  assert.equal((await account()).level.tier,2);
  assert.ok((await account()).bonuses[0].items.length);
  assert.equal((await account()).bonuses[1].items,null);
  assert.equal((await asUser(learner,()=>db.query('select title from lessons where course_id=$1',[course]))).rows.length,3);
  assert.equal((await asUser(F2,()=>db.query('select title from lessons where course_id=$1',[course]))).rows.length,0);
  await rejectsAs(learner,'select parcel_record_totals($1)',[C1],'42501');
 });
 await runSql('202612090005_embedded_field_and_onboarding.sql');
 await t.test('An agronomist can manage a personal parcel while assigned parcels remain protected',async()=>{
  const own='a0000000-0000-4000-a000-000000000053';
  await asUser(AGR,()=>db.query('insert into crops(id,owner_id,crop_type_id,name) values($1,$2,$3,$4)',[own,AGR,coffee,'Personal parcel']));
  assert.deepEqual((await asUser(AGR,()=>db.query('select id from crops where owner_id=$1',[AGR]))).rows,[{id:own}]);
  assert.equal((await asUser(AGR,()=>db.query('update crops set name=$2 where id=$1 returning id',[own,'Updated personal parcel']))).rows.length,1);
  assert.equal((await asUser(AGR,()=>db.query('update crops set name=$2 where id=$1 returning id',[C1,'Foreign parcel']))).rows.length,0);
  await rejectsAs(AGR,'insert into crops(owner_id,crop_type_id,name) values($1,$2,$3)',[F1,coffee,'Foreign parcel'],'42501');
  assert.deepEqual((await scalar("select images->>'auth' as auth, images->>'empty_parcel' as empty_parcel from landing_settings where id")),{
   auth:'auth-coffee-sunrise.webp',empty_parcel:'first-parcel.webp'
  });
 });
 await runSql('202612090006_apply_empty_artwork.sql');
 await runSql('202612130001_coffee_monitoring.sql');
 await runSql('202612140001_guide_reactions.sql');
 await db.exec('alter table auth.users add column if not exists last_sign_in_at timestamptz');
 await runSql('202612140002_account_activity.sql');
 await runSql('202612230001_guidance_folders_and_guide_sections.sql');
 await t.test('Account activity is deduplicated per day and visible only to admins',async()=>{
  for(const id of [F1,F1,AGR])await asUser(id,()=>db.query('select record_account_visit()'));
  assert.equal((await scalar('select count(*)::int n from private.account_visits')).n,2);
  for(const id of [F1,AGR]){
    await assert.rejects(asUser(id,()=>db.query('select admin_usage($1)',[F1])),(e:any)=>e.code==='42501');
    await assert.rejects(asUser(id,()=>db.query('select admin_usage()')),(e:any)=>e.code==='42501');
  }
  const {summary,person}=(await asUser(ADMIN,()=>db.query<any>('select admin_usage() as summary,admin_usage($1) as person',[F1]))).rows[0];
  assert.equal(summary.days.length,14);
  assert.ok(summary.days[13].people>=2);
  assert.ok(person.visit);
  assert.equal(person.points,(await scalar('select coalesce(sum(points),0)::int n from reward_ledger where user_id=$1',[F1])).n);
  assert.ok(Array.isArray(person.plots));
 });
 await t.test('Guide feedback keeps the favorite, stays private and requires a published guide',async()=>{
  const entry=await scalar("insert into library_entries(title,category,body,source,published,reviewed_at) values('Guía de prueba','work','Contenido de prueba','QA',true,now()) returning id");
  const sections=[{title:'Condiciones favorables',content:'Texto de prueba'},{title:'Prevención',content:'Otra sección'}];
  await asUser(AGR,()=>db.query('update library_entries set sections=$1 where id=$2',[JSON.stringify(sections),entry.id]));
  assert.deepEqual((await asUser(F1,()=>scalar('select sections from library_entries where id=$1',[entry.id]))).sections,sections);
  const save='select * from save_library_engagement($1,$2,$3,$4)';
  await asUser(F1,()=>db.query(save,[entry.id,true,null,null]));
  await asUser(F1,()=>db.query(save,[entry.id,null,false,'Faltan imágenes']));
  assert.deepEqual((await asUser(F1,()=>db.query('select favorite,helpful,feedback from library_engagement'))).rows,[{favorite:true,helpful:false,feedback:'Faltan imágenes'}]);
  assert.equal((await asUser(F2,()=>db.query('select * from library_engagement'))).rows.length,0);
  assert.equal((await asUser(ADMIN,()=>db.query('select * from library_engagement where entry_id=$1',[entry.id]))).rows.length,1);
  const react='select * from save_guide_reaction($1,null,null,$2,$3)';
  for(const mood of ['happy','angry','sad']){
    const result=(await asUser(F1,()=>db.query<{emotion:string;favorite:boolean;helpful:boolean}>(react,[entry.id,' Más ejemplos ',mood]))).rows[0];
    assert.equal(result.emotion,mood);
    assert.equal(result.favorite,true);
    assert.equal(result.helpful,mood==='happy');
  }
  await asUser(F1,()=>db.query(save,[entry.id,false,null,null]));
  const inbox='select * from guide_feedback where entry_id=$1 order by rated_at';
  assert.equal((await asUser(F2,()=>db.query(inbox,[entry.id]))).rows.length,0);
  const messages=(await asUser(AGR,()=>db.query<{emotion:string|null;feedback:string}>(inbox,[entry.id]))).rows;
  assert.deepEqual(messages.map(m=>m.emotion),[null,'happy','angry','sad']);
  assert.equal(messages[3].feedback,'Más ejemplos');
  assert(!('user_id' in messages[0])&&!('favorite' in messages[0]));
  await rejectsAs(F1,react,[entry.id,'','other'],'22023');
  await db.query('update library_entries set published=false where id=$1',[entry.id]);
  await rejectsAs(F1,save,[entry.id,true,null,null],'42501');
 });

 await t.test('Institutional sources stay private and observation reminders respect the newest report',async()=>{
  await rejectsAs(F1,"insert into soil_sources(sha256,filename,object_path) values(repeat('a',64),'test',repeat('a',64))");
  await asUser(ADMIN,()=>db.query("insert into soil_sources(sha256,filename,object_path) values(repeat('a',64),'test',repeat('a',64))"));
  assert.equal((await asUser(F1,()=>db.query('select * from soil_sources'))).rows.length,0);
  await asUser(fieldOwner,()=>db.query("update crops set stage='productive' where id=$1",[fieldCrop]));
  await db.query("insert into crops(id,owner_id,crop_type_id,name,stage) values($1,$2,$3,'Prueba','productive')",[fieldCrop,fieldOwner,coffee]);
  const observe=async(value:string)=>{
   await asUser(fieldOwner,()=>db.query('select create_report($1,$2)',[fieldCrop,{kind:'plot',title:'Suelo',details:{soil_condition:value,rain:'no'}}]));
   await asUser(fieldOwner,()=>db.query('select evaluate_field_agenda($1)',[fieldCrop]));
   return (await scalar("select count(*)::int n from tasks t join field_rules r on r.id=t.field_rule_id where t.crop_id=$1 and not t.field_obsolete and r.rule_key='seguimiento-humedad-productive'",[fieldCrop])).n;
  };
  assert.equal(await observe('dry'),1);
  assert.equal(await observe('moist'),0);
  assert.equal(await observe('dry'),1);
  const job=await scalar("select t.id,t.title from tasks t join field_rules r on t.field_rule_id=r.id where t.crop_id=$1 and r.rule_key='seguimiento-humedad-productive' and not t.field_obsolete",[fieldCrop]);
  await asUser(fieldOwner,()=>db.query('select record_activity($1,$2)',[fieldCrop,{task_id:job.id,title:job.title,category:'observation',status:'completed',performed_at:new Date().toISOString()}]));
  const follow="insert into field_followups(task_id,outcome) values($1,'worse')";
  await rejectsAs(F2,follow,[job.id],'42501');
  await asUser(fieldOwner,()=>db.query(follow,[job.id]));
  assert.equal((await scalar("select count(*)::int n from field_review_cases where event_key=$1",['followup:'+job.id])).n,1);
  await rejectsAs(fieldOwner,follow,[job.id],'23505');
  await asUser(fieldOwner,()=>db.query('select evaluate_field_agenda($1)',[fieldCrop]));
  assert.equal((await scalar("select status from tasks where id=$1",[job.id])).status,'completed');
 });
 await t.test('Parcel folders count all evaluations and respect crop visibility',async()=>{
  await db.query("insert into parcel_guidance(crop_id,fingerprint,evidence,recommendation) select $1,i::text,'{}','{}' from generate_series(1,101) i",[fieldCrop]);
  const folders='select crop_id,evaluations::int from guidance_folders where crop_id=$1';
  assert.deepEqual((await asUser(ADMIN,()=>db.query(folders,[fieldCrop]))).rows,[{crop_id:fieldCrop,evaluations:101}]);
  assert.equal((await asUser(F2,()=>db.query(folders,[fieldCrop]))).rows.length,0);
 });
 await runSql('202612230002_farmer_soil.sql');
 await runSql('202612240001_profile_phone.sql');
 await runSql('202612240002_nine_digit_phone.sql');
 await t.test('Optional profile phones must contain exactly nine digits',async()=>{
  const sql='update profiles set phone=$1 where id=$2 returning phone';
  for(const value of ['12345678','1234567890','+51987654321','987 654 321','98765432a','987-654-321'])
   await rejectsAs(F1,sql,[value,F1],'23514');
  for(const value of ['987654321','012345678','',null])
   assert.equal((await asUser(F1,()=>scalar(sql,[value,F1]))).phone,value);
 });
 await t.test('Private farmer submissions require ownership and manual review',async()=>{
  const path='farmer/'+fieldOwner+'/'+fieldCrop+'/sample.pdf';
  await db.query("insert into storage.objects(bucket_id,name) values('agrocic-soil',$1)",[path]);
  const today="(now() at time zone 'America/Lima')::date";
  const sql=`select * from submit_parcel_analysis($1,$2,${today},'QA','[]')`;
  await rejectsAs(F2,sql,[fieldCrop,path],'42501');
  await rejectsAs(fieldOwner,sql.replace(today,`${today}+1`),[fieldCrop,path],'22023');
  const row=(await asUser(fieldOwner,()=>scalar(sql,[fieldCrop,path])));
  assert.equal(row.review_status,'pending');
  await rejectsAs(fieldOwner,sql,[fieldCrop,path],'42501');
  assert.equal((await asUser(F2,()=>db.query('select * from soil_analyses where id=$1',[row.id]))).rows.length,0);
  const review="select * from review_soil_sample($1,1,$2,'QA','validate')";
  const params=[row.id,JSON.stringify([{code:'ph',label:'pH',unit:'pH',value:5.8,table:'QA'}])];
  await rejectsAs(fieldOwner,review,params,'42501');
  assert.equal((await asUser(ADMIN,()=>scalar(review,params))).review_status,'validated');
 });
 await runSql('202612290001_official_reference_date_waiver.sql');
 await t.test('Official regional references can be explicitly enabled without dates, but never without coordinates, altitude or permission',async()=>{
  const hash='3f6ebdc4c0de28b689bfd945c3cd10495ee3edaf84052405c2143db09aefec7c';
  await db.query("insert into soil_sources(sha256,filename,object_path) values($1,'QA.geojson',$1) on conflict do nothing",[hash]);
  const make=async(code:string,source:string|null,altitude:number|null)=>scalar(`insert into soil_analyses(sample_code,created_by,origin,sample_type,review_status,latitude,longitude,altitude_m,source_sha256) values($1,$2,'manual','reference','validated',-6,-77,$3,$4) returning id,revision`,[code,ADMIN,altitude,source]);
  const official=await make('OFFICIAL-DATE-WAIVER',hash,940);
  const untrusted=await make('UNOFFICIAL-DATE-WAIVER',null,940);
  const missingAltitude=await make('MISSING-ALTITUDE-WAIVER',hash,null);
  const query="select * from review_soil_sample($1,$2,'[]','QA explicit authorization','enable')";
  await rejectsAs(F1,query,[official.id,official.revision],'42501');
  await rejectsAs(ADMIN,query,[untrusted.id,untrusted.revision],'22023');
  await rejectsAs(ADMIN,query,[missingAltitude.id,missingAltitude.revision],'22023');
  const enabled=await asUser(ADMIN,()=>scalar(query,[official.id,official.revision]));
  assert.ok(enabled.reference_authorized_at);assert.equal(enabled.sampled_on,null);assert.equal(enabled.depth_cm,null);
 });
 }finally{await db.close();}
});
