import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
const owner='a0000000-0000-4000-a000-000000000001',crop='b0000000-0000-4000-a000-000000000001',plan='c0000000-0000-4000-a000-000000000001',approved='c0000000-0000-4000-a000-000000000002';
test('existing review-requested plan becomes saved without changing input or approved history; legacy request cannot reactivate review',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role authenticated;create schema auth;create schema private;grant usage on schema auth,private to authenticated;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.crops(id uuid primary key,owner_id uuid,archived_at timestamptz);
 create table public.plans(id uuid primary key,crop_id uuid,owner_id uuid,status text,details jsonb,notes text);
 create table public.audit_log(id uuid primary key default gen_random_uuid(),actor_id uuid,action text,entity_id uuid,details jsonb);
 create function private.owns_crop(p_crop uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.crops where id=p_crop and owner_id=auth.uid() and archived_at is null)$$;
 insert into public.crops values('${crop}','${owner}',null);
 insert into public.plans values('${plan}','${crop}','${owner}','review_requested','{"age_months":48,"plants_per_ha":3333}','Original'),('${approved}','${crop}','${owner}','approved','{}','History');`);
 await db.exec(await readFile(resolve('../../supabase/migrations/202612280005_automatic_existing_plans.sql'),'utf8'));
 const current=(await db.query<any>('select status,details,notes from public.plans where id=$1',[plan])).rows[0];assert.equal(current.status,'draft');assert.deepEqual(current.details,{age_months:48,plants_per_ha:3333});assert.equal(current.notes,'Original');assert.equal((await db.query<any>('select status from public.plans where id=$1',[approved])).rows[0].status,'approved');
 assert.equal((await db.query<any>('select count(*)::int n from public.audit_log')).rows[0].n,1);
 await db.exec('begin; set local role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);await assert.rejects(db.query('select public.request_plan_review($1)',[plan]));await db.exec('rollback');
 }finally{await db.close();}
});
