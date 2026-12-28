import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
import {prepareOfficialKnowledgeImport} from '../src/knowledge-import';
import {officialKnowledgeHash,officialSoilReadings,officialSoilSourceHashes} from '../src/official-drive';
import {inspectOfficialWorkbook,evaluateOfficialSheet} from '../src/official-workbook';
import {Workbook} from 'exceljs';
import {existsSync} from 'node:fs';

test('Official Drive classifications preserve crop, units and gaps',()=>{
 const fields:any[]=[{code:'sample_crop',value:'cafe'},{code:'organic_matter',unit:'%',value:2},{code:'ph',unit:'pH',value:5.1},{code:'calcium_exchangeable',unit:'meq/100 g',value:4},{code:'phosphorus',unit:'wrong',value:20}];
 const result=officialSoilReadings(fields);
 assert.equal(result.length,8);
 assert.equal(result.find(r=>r.label==='Materia orgánica')?.reading,'Medio');
 assert.match(result.find(r=>r.label==='pH')!.reading,/Sin intervalo/);
 assert.match(result.find(r=>r.label==='Calcio intercambiable')!.reading,/Sin intervalo/);
 assert.equal(result.find(r=>r.label==='Fósforo disponible')?.value,null);
 assert.deepEqual(officialSoilReadings(fields.slice(1)),[]);
 assert.equal(officialSoilSourceHashes.length,23);
});
test('Formula execution is restricted to simple original operations and does not silently invent values',()=>{
 const sheet=new Workbook().addWorksheet('test');
 sheet.getCell('A1').value=2;
 sheet.getCell('B1').value={formula:'IF(AND(A1>=2,A1<=4),"Medio","Otro")',result:'Medio'};
 sheet.getCell('C1').value={formula:'A1*10/2',result:10};
 sheet.getCell('D1').value={formula:'WEBSERVICE("https://example.com")',result:'unsafe'};
 const rows=evaluateOfficialSheet(sheet);
 assert.equal(rows[0].value,'Medio');assert.equal(rows[1].value,10);assert.ok(rows[2].error);
 assert.throws(()=>evaluateOfficialSheet(sheet,{B1:100}));
});
const sourceRoot=resolve('../../.local/drive-agrocic-20261228/EXCEL DE ALGORITMOS');
test('Every formula in the three original independent workbooks matches its saved calculation',{skip:!existsSync(sourceRoot)},async()=>{
 let count=0;
 for(const name of ['FORMATO CAFE.xlsx','FORMATO CACAO.xlsx','FORMATO ARROZ.xlsx']){
  const result=await inspectOfficialWorkbook(await readFile(resolve(sourceRoot,name)));
  for(const sheet of result.sheets){assert.equal(sheet.matches,sheet.total);count+=sheet.total;}
 }
 assert.equal(count,687);
});
const manifestPath=resolve('../../.local/knowledge-manifest-20261228.json');
test('Official migration hides legacy knowledge, retains historical records, and accepts only the exact verified package',{skip:!existsSync(manifestPath)},async()=>{
 const db=new PGlite();
 const admin='a0000000-0000-4000-a000-000000000001',farmer='a0000000-0000-4000-a000-000000000002';
 const run=(sql:string,params:unknown[]=[])=>db.query<any>(sql,params);
 const as=async(id:string,fn:()=>Promise<any>)=>{await db.exec('begin; set local role authenticated;');await run("select set_config('request.jwt.claim.sub',$1,true)",[id]);try{const r=await fn();await db.exec('commit');return r;}catch(e){await db.exec('rollback');throw e;}};
 try{
 await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema private; create schema auth; create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated; grant select on storage.objects to authenticated;
 grant usage on schema auth,private to authenticated;
 create table public.profiles(id uuid primary key,role text);
 insert into public.profiles values ('${admin}','admin'),('${farmer}','farmer');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin')$$;
 create table public.crop_types(id uuid primary key default gen_random_uuid(),slug text unique);
 insert into public.crop_types(slug) values('cafe');
 create table public.library_entries(id uuid primary key default gen_random_uuid(),title text not null,category text not null,crop_type_id uuid references public.crop_types(id),stages text[],classification text,symptoms text,sections jsonb,body text not null,source text not null,published boolean not null default false,reviewed_at timestamptz,image_path text,image text,gallery_paths text[]);
 create table public.agronomic_rules(id uuid default gen_random_uuid(),active boolean);
 create table public.field_rules(id uuid primary key default gen_random_uuid(),approved_at timestamptz,superseded_at timestamptz);
 create table public.tasks(id uuid default gen_random_uuid(),field_rule_id uuid,status text,field_obsolete boolean default false);
 create table public.agronomic_formula_versions(id uuid default gen_random_uuid(),status text,superseded_at timestamptz);
 create table public.coffee_programs(id uuid default gen_random_uuid());
 create table public.courses(id uuid default gen_random_uuid(),published boolean);
 create table public.reports(id uuid default gen_random_uuid());
 insert into public.library_entries(title,category,body,source,published,reviewed_at) values('Anterior','disease','No oficial','sin fuente',true,now());
 insert into public.agronomic_rules(active) values(true);
 insert into public.field_rules(approved_at) values(now());
 insert into public.tasks(field_rule_id,status) select id,'pending' from public.field_rules;
 insert into public.tasks(field_rule_id,status) select id,'completed' from public.field_rules;
 insert into public.agronomic_formula_versions(status) values('approved');
 insert into public.coffee_programs default values;
 insert into public.courses(published) values(true);
 insert into public.reports default values;
 `);
 for(const file of ['202612280001_drive_knowledge_import.sql','202612280002_official_drive_only.sql','202612280003_private_drive_assets.sql'])await db.exec(await readFile(resolve('../../supabase/migrations',file),'utf8'));
 assert.equal((await run('select published from library_entries')).rows[0].published,false);
 assert.equal((await run('select active from agronomic_rules')).rows[0].active,false);
 assert.equal((await run("select field_obsolete from tasks where status='pending'")).rows[0].field_obsolete,true);
 assert.equal((await run("select field_obsolete from tasks where status='completed'")).rows[0].field_obsolete,false);
 assert.equal((await run('select count(*)::int total from reports')).rows[0].total,1);
 assert.equal((await run('select count(*)::int total from coffee_programs')).rows[0].total,1);
 assert.ok((await run('select retired_at from coffee_programs')).rows[0].retired_at);
 assert.ok((await run('select superseded_at from agronomic_formula_versions')).rows[0].superseded_at);
 await assert.rejects(run("update agronomic_rules set active=true"));
 await assert.rejects(run("update library_entries set published=true"));
 const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
 const p=prepareOfficialKnowledgeImport(manifest);
 assert.equal(p.sha256,officialKnowledgeHash);assert.equal(p.guides.length,12);
 assert.throws(()=>prepareOfficialKnowledgeImport({...manifest,package_id:'alterado'}));
 const vals=[p.package_id,p.sha256,JSON.stringify(p.manifest),JSON.stringify(p.counts),JSON.stringify(p.guides)];
 const importSql='select public.import_agrocic_knowledge($1,$2,$3::jsonb,$4::jsonb,$5::jsonb) result';
 await assert.rejects(as(farmer,()=>run(importSql,vals)));
 assert.equal((await as(admin,()=>run(importSql,vals))).rows[0].result.added,12);
 assert.equal((await as(admin,()=>run(importSql,vals))).rows[0].result.reused,12);
 assert.equal((await run('select count(*)::int total from library_entries where published')).rows[0].total,p.guides.filter(g=>g.published).length);
 await assert.rejects(run("update library_entries set body='Contenido no oficial' where official_drive_package_id is not null"));
 assert.equal((await run("select public from storage.buckets where id='agrocic-drive-originals'")).rows[0].public,false);
 const h='a'.repeat(64);
 await run("insert into public.official_drive_assets(relative_path,package_id,sha256,filename,folder,size,mime_type) select 'fuente.pdf',id,$1,'fuente.pdf','Drive',3,'application/pdf' from public.knowledge_import_packages",[h]);
 await run("insert into storage.objects(bucket_id,name) values('agrocic-drive-originals',$1)",['official-drive-objects/'+h]);
 assert.equal((await as(admin,()=>run('select sha256 from public.official_drive_assets'))).rows.length,1);
 assert.equal((await as(farmer,()=>run('select sha256 from public.official_drive_assets'))).rows.length,0);
 assert.equal((await as(admin,()=>run('select name from storage.objects'))).rows.length,1);
 assert.equal((await as(farmer,()=>run('select name from storage.objects'))).rows.length,0);

 }finally{await db.close();}
});
