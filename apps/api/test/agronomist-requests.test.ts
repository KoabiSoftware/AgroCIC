import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
const owner='a0000000-0000-4000-a000-000000000001',free='a0000000-0000-4000-a000-000000000002',admin='a0000000-0000-4000-a000-000000000003',agr='a0000000-0000-4000-a000-000000000004',outsider='a0000000-0000-4000-a000-000000000005',crop='b0000000-0000-4000-a000-000000000001',other='b0000000-0000-4000-a000-000000000002';
test('Premium request is scoped, idempotent, assigned and notified without granting unrelated staff access',async()=>{
 const db=new PGlite();
 const as=async<T>(id:string,fn:()=>Promise<T>)=>{await db.exec('begin; set local role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);try{const value=await fn();await db.exec('commit');return value;}catch(e){await db.exec('rollback');throw e;}};
 try{
 await db.exec(`create role authenticated;create role anon;create schema auth;create schema private;grant usage on schema auth,private to authenticated;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.profiles(id uuid primary key,full_name text,role text,account_status text,modality text);
 create table public.crops(id uuid primary key,owner_id uuid references public.profiles(id),name text,archived_at timestamptz,unique(id,owner_id));
 create table public.assignments(id uuid primary key default gen_random_uuid(),crop_id uuid,agronomist_id uuid,created_at timestamptz default now(),unique(crop_id,agronomist_id));
 create table public.case_messages(id uuid primary key default gen_random_uuid(),crop_id uuid,author_id uuid,body text);
 create table public.notifications(id uuid primary key default gen_random_uuid(),user_id uuid,title text,body text,target_type text,target_id uuid);
 create table public.soil_analyses(id uuid primary key default gen_random_uuid(),crop_id uuid,owner_id uuid,origin text,sample_type text,review_status text,retired_at timestamptz,source_sha256 text,original_path text,created_at timestamptz default now());
 create function public.submit_parcel_analysis(p_crop uuid,p_path text,p_date date,p_source text,p_fields jsonb) returns public.soil_analyses language sql security definer set search_path='' as $$insert into public.soil_analyses(crop_id,owner_id,origin,sample_type,review_status,original_path) values(p_crop,auth.uid(),'upload','own','pending',p_path) returning *$$;

 create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and account_status='active')$$;
 create function private.is_premium_farmer() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and modality='premium' and account_status='active')$$;
 create function private.owns_crop(p_crop uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.crops where id=p_crop and owner_id=auth.uid() and archived_at is null)$$;
 insert into public.profiles values('${owner}','Pilot','farmer','active','premium'),('${free}','Free','farmer','active','free'),('${admin}','Admin','admin','active','free'),('${agr}','Agr','agronomist','active','free'),('${outsider}','Other','agronomist','active','free');
 insert into public.crops values('${crop}','${owner}','Test',null),('${other}','${free}','Other',null);`);
 await db.exec(await readFile(resolve('../../supabase/migrations/202612280004_agronomist_requests.sql'),'utf8'));
 const request=(id:string,c:string)=>as(id,()=>db.query<any>('select (public.request_agronomist($1,$2)).*',[c,'Consulta']));
 const list=(id:string)=>as(id,()=>db.query<any>('select public.list_agronomist_requests() data'));
 await assert.rejects(request(free,other));await assert.rejects(request(owner,other));
 const first=(await request(owner,crop)).rows[0];assert.equal(first.status,'pending');assert.equal((await request(owner,crop)).rows[0].id,first.id);
 assert.equal((await db.query<any>('select count(*)::int n from public.case_messages')).rows[0].n,1);
 assert.equal((await list(admin)).rows[0].data.length,1);assert.equal((await list(agr)).rows[0].data.length,0);assert.equal((await list(outsider)).rows[0].data.length,0);
 const assign=(actor:string)=>as(actor,()=>db.query<any>('select (public.assign_agronomist_request($1,$2)).*',[first.id,agr]));
 await assert.rejects(assign(owner));assert.equal((await assign(admin)).rows[0].status,'assigned');await assign(admin);
 assert.equal((await list(agr)).rows[0].data.length,1);assert.equal((await list(outsider)).rows[0].data.length,0);
 assert.equal((await db.query<any>('select count(*)::int n from public.notifications')).rows[0].n,3);
 const resolveRequest=(actor:string)=>as(actor,()=>db.query<any>('select (public.resolve_agronomist_request($1)).*',[first.id]));
 await assert.rejects(resolveRequest(outsider));assert.equal((await resolveRequest(agr)).rows[0].status,'resolved');
 const second=(await request(owner,crop)).rows[0];assert.notEqual(second.id,first.id);assert.equal(second.status,'assigned');assert.equal(second.agronomist_id,agr);
 const upload=(id:string,c:string,digest:string,path:string)=>as(id,()=>db.query<any>("select (public.submit_parcel_analysis_once($1,$2,null,'Lab','[]'::jsonb,$3)).*",[c,path,digest]));
 const soil=(await upload(free,other,'a'.repeat(64),'first')).rows[0];
 assert.equal((await upload(free,other,'a'.repeat(64),'retry')).rows[0].id,soil.id);
 assert.notEqual((await upload(free,other,'b'.repeat(64),'updated')).rows[0].id,soil.id);
 await assert.rejects(upload(owner,other,'a'.repeat(64),'unauthorized'));

 }finally{await db.close();}
});
