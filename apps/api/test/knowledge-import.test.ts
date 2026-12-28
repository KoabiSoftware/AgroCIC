import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareKnowledgeImport, selectPublishedGuides } from '../src/knowledge-import';

const image={source_file_id:'image123',source_filename:'roya.png',mime_type:'image/png'};
const entry=(phenological_stage:string)=>({crop:'cafe',phenological_stage,condition_id:'roya',source_folder_label:'Roya',description_source:{file_id:'doc123',source_text:'Síntomas\nManchas amarillas.\nCondiciones favorables\nLluvias frecuentes.\nFuente: ejemplo'},images:[image]});
const manifest=()=>({schema_version:'0.1.0',package_id:'test-pack',condition_dictionary:[{key:'roya',name:'Roya amarilla',scientific:'Hemileia vastatrix'}],condition_stage_catalog:[entry('floracion'),entry('llenado_grano')]});
test('agrupa variantes por condición y conserva las etapas y las fuentes',()=>{
 const result=prepareKnowledgeImport(manifest());
 assert.equal(result.counts.guides,1);
 assert.equal(result.counts.condition_stages,2);
 assert.equal(result.counts.images,2);
 assert.deepEqual(result.guides[0].stages,['productive']);
 assert.equal(result.guides[0].published,false);
 assert.match(result.guides[0].symptoms,/Floración/);
 assert.match(result.guides[0].symptoms,/Llenado de grano/);
 assert.equal(result.sha256,prepareKnowledgeImport(manifest()).sha256);
});
test('rechaza duplicación de etapa y condición no definida',()=>{
 const bad=manifest();bad.condition_stage_catalog.push(entry('floracion'));assert.throws(()=>prepareKnowledgeImport(bad));
 const other=manifest();other.condition_stage_catalog[0].condition_id='desconocida';assert.throws(()=>prepareKnowledgeImport(other));
});


test('el asistente no devuelve fichas inventadas ni duplicadas',()=>{
 const catalog=[{id:'real',title:'Ficha de ejemplo',category:'disease',internal:'no mostrar'}];
 assert.deepEqual(selectPublishedGuides(catalog,['inventada','real','real']),[{id:'real',title:'Ficha de ejemplo',category:'disease'}]);
 assert.deepEqual(selectPublishedGuides(catalog,undefined),[]);
 assert.deepEqual(selectPublishedGuides(catalog,['x']),[]);
});