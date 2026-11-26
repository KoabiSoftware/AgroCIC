import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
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
 }finally{await db.close();}
});
