import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { prepareKnowledgeImport } from '../src/knowledge-import';

const admin='a0000000-0000-4000-a000-000000000001', farmer='a0000000-0000-4000-a000-000000000002';
test('knowledge migration restricts raw source material to admin and idempotently creates unpublished guides', async()=>{
 const db=new PGlite();
 async function asUser<T>(id:string,task:()=>Promise<T>):Promise<T>{
  await db.exec('begin; set local role authenticated;');
  await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);
  try{const result=await task();await db.exec('commit');return result;}
  catch(e){await db.exec('rollback');throw e;}
 }
 try{
 await db.exec(`
  create role anon; create role authenticated;
  create schema private; create schema auth;
  grant usage on schema auth,private to authenticated;
  create table public.profiles(id uuid primary key,role text);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin')$$;
  create table public.crop_types(id uuid primary key default gen_random_uuid(),slug text unique);
  insert into public.crop_types(slug) values('cafe');
  create table public.library_entries(id uuid primary key default gen_random_uuid(),title text not null,category text not null,crop_type_id uuid references public.crop_types(id),stages text[],classification text,symptoms text,sections jsonb,body text not null,source text not null,published boolean not null default false,reviewed_at timestamptz);
  insert into public.profiles values ('${admin}','admin'),('${farmer}','farmer');`);
 const sql=await readFile(resolve('../../supabase/migrations/202612280001_drive_knowledge_import.sql'),'utf8');
 await db.exec(sql);
 const p=prepareKnowledgeImport({schema_version:'0.1.0',package_id:'qa',condition_dictionary:[{key:'roya',name:'Roya',scientific:null}],condition_stage_catalog:[{crop:'cafe',phenological_stage:'floracion',condition_id:'roya',source_folder_label:'Roya',description_source:null,images:[]}]});
 const values=[p.package_id,p.sha256,JSON.stringify(p.manifest),JSON.stringify(p.counts),JSON.stringify(p.guides)];
 const insert=()=>db.query<{result:{added:number;reused:number}}>('select public.import_agrocic_knowledge($1,$2,$3::jsonb,$4::jsonb,$5::jsonb) result',values);
 await assert.rejects(asUser(farmer,insert));
 assert.equal((await asUser(admin,insert)).rows[0].result.added,1);
 assert.equal((await asUser(admin,insert)).rows[0].result.reused,1);
 const guides=await db.query<{published:boolean;reviewed_at:string|null}>('select published,reviewed_at from public.library_entries');
 assert.equal(guides.rows.length,1);assert.equal(guides.rows[0].published,false);assert.equal(guides.rows[0].reviewed_at,null);
 const read=()=>db.query('select id from public.knowledge_import_packages');
 assert.equal((await asUser(admin,read)).rows.length,1);assert.equal((await asUser(farmer,read)).rows.length,0);
 }finally{await db.close();}
});
