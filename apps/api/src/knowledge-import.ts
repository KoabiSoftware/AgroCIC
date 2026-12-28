import { z } from 'zod';
import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { requireOfficialKnowledge } from './official-drive';

const identifier = z.string().regex(/^[a-z0-9_-]{1,100}$/);
const fileId = z.string().regex(/^[A-Za-z0-9_-]{5,160}$/);
const stage = z.enum(['propagacion','crecimiento_vegetativo','floracion','llenado_grano','maduracion_fruto']);
const labels: Record<string,string> = {propagacion:'Propagación',crecimiento_vegetativo:'Crecimiento vegetativo',floracion:'Floración',llenado_grano:'Llenado de grano',maduracion_fruto:'Maduración del fruto'};
const stageMapping: Record<string,string> = {propagacion:'nursery',crecimiento_vegetativo:'growing',floracion:'productive',llenado_grano:'productive',maduracion_fruto:'productive'};
const imageSchema = z.object({source_file_id:fileId,source_filename:z.string().min(1).max(500),mime_type:z.string().regex(/^image\/[a-z0-9.+-]+$/i),rights_status:z.string().max(100).optional(),labels_status:z.string().max(100).optional(),publication_allowed:z.literal(false).optional()});
const descriptionSchema = z.object({file_id:fileId,source_text:z.string().trim().min(1).max(20000)});
const manifestSchema = z.object({
 schema_version:z.literal('0.1.0'), package_id:identifier, source_review:z.object({confirmed_by_owner:z.string().max(30),status:z.string().max(100),technical_verification_required:z.boolean()}).optional(),
 condition_dictionary:z.array(z.object({key:identifier,name:z.string().min(1).max(180),scientific:z.string().max(160).nullable()})).min(1).max(100),
 condition_stage_catalog:z.array(z.object({crop:z.literal('cafe'),phenological_stage:stage,condition_id:identifier,source_folder_label:z.string().min(1).max(300),description_source:descriptionSchema.nullable(),images:z.array(imageSchema).max(150)})).min(1).max(200),
 candidate_classification_rules:z.array(z.unknown()).max(200).default([]),
 source_files:z.array(z.unknown()).max(200).default([]),
 outstanding_checks:z.array(z.unknown()).max(100).default([]),
});
type StageEntry = z.infer<typeof manifestSchema>['condition_stage_catalog'][number];
const pests = new Set(['aranero','minador_hoja','queresas']);
const uncertain = new Set(['aranero','pie_negro','fumagina']);
const splitDescription = (source:string) => {
 const parts=source.trim().split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const sym=parts.findIndex(s=>/^s[ií]ntomas$/i.test(s));
 const conditions=parts.findIndex(s=>/^condiciones favorables$/i.test(s));
 const citation=parts.findIndex(s=>/^fuentes?\s*:/i.test(s));
 const end=citation>=0?citation:parts.length;
 const symptoms=sym>=0 ? parts.slice(sym+1,conditions>=0?conditions:end).join('\n') : '';
 const favorable=conditions>=0 ? parts.slice(conditions+1,end).join('\n') : '';
 return {symptoms,favorable,source:citation>=0?parts.slice(citation).join(' '):''};
};
export function prepareKnowledgeImport(value:unknown) {
 const result=manifestSchema.safeParse(value);
 if(!result.success) throw new BadRequestException(result.error.issues.slice(0,5).map(i=>i.path.join('.')+': '+i.message).join('; '));
 const data=result.data;
 const dictionary=new Map(data.condition_dictionary.map(r=>[r.key,r]));
 if(dictionary.size!==data.condition_dictionary.length)throw new BadRequestException('Identificadores de condición duplicados.');
 const seen=new Set<string>();const groups=new Map<string,StageEntry[]>();
 for(const row of data.condition_stage_catalog){
  if(!dictionary.has(row.condition_id)) throw new BadRequestException('Condición desconocida en el catálogo.');
  const key=row.condition_id+':'+row.phenological_stage;
  if(seen.has(key))throw new BadRequestException('Condición y etapa duplicadas.');
  seen.add(key);groups.set(row.condition_id,[...(groups.get(row.condition_id)??[]),row]);
 }
 const guides=[...groups].map(([id,rows])=>{
  const def=dictionary.get(id)!;const sections:{title:string;content:string}[]=[];const symptoms:string[]=[];
  for(const row of rows){
   if(!row.description_source)continue;
   const desc=splitDescription(row.description_source.source_text);
   if(desc.symptoms)symptoms.push(labels[row.phenological_stage]+': '+desc.symptoms);
   if(desc.favorable)sections.push({title:labels[row.phenological_stage]+' — condiciones favorables',content:desc.favorable});
   if(!desc.symptoms&&!desc.favorable)sections.push({title:labels[row.phenological_stage]+' — descripción de origen',content:row.description_source.source_text.slice(0,10000)});
   if(desc.source)sections.push({title:labels[row.phenological_stage]+' — fuente',content:desc.source});
  }
  const stableKey='drive-cafe-'+id;
  return {import_key:stableKey,title:def.name,category:pests.has(id)?'pest':'disease',classification:def.scientific??'',stages:[...new Set(rows.map(r=>stageMapping[r.phenological_stage]))],
    symptoms:symptoms.join('\n').slice(0,10000),sections:sections.slice(0,20),
    body:'Ficha de referencia de café. '+(symptoms.length?'Consulta los síntomas y condiciones por etapa.':'La descripción de esta condición está pendiente de completar.')+(uncertain.has(id)?' La clasificación específica debe confirmarse.':''),
    source:'Material agronómico de AgroCIC proporcionado por el equipo. Las imágenes de referencia se conservan en el manifiesto privado; su publicación requiere comprobar los créditos y permisos.',
    published:false,reviewed_at:null};
 });
 const counts={guides:guides.length,condition_stages:seen.size,images:data.condition_stage_catalog.reduce((sum,row)=>sum+row.images.length,0),descriptions:data.condition_stage_catalog.filter(row=>row.description_source).length,classification_rules:data.candidate_classification_rules.length};
 const normalized=JSON.stringify(data);
 const sha256=createHash('sha256').update(normalized).digest('hex');
 return {package_id:data.package_id,sha256,counts,guides,manifest:data,warnings:['Las imágenes no se publican automáticamente: se conservan las referencias privadas y los créditos.','La importación no activa fórmulas de fertilización: usa el motor de métodos existente para comprobar unidades, fórmulas y casos de prueba.','Las fichas se crean como borradores editables sin reemplazar guías existentes.']};
}


export function selectPublishedGuides<T extends {id:string;title:string;category:string}>(catalog:T[],ids:unknown) {
 const selected=new Set<string>(Array.isArray(ids)?ids.filter((id):id is string=>typeof id==='string').slice(0,3):[]);
 return catalog.filter(guide=>selected.has(guide.id)).slice(0,3).map(({id,title,category})=>({id,title,category}));
}
// The owner's confirmation applies to the specific verified snapshot, not arbitrary JSON.
export function prepareOfficialKnowledgeImport(value:unknown) {
 const p=prepareKnowledgeImport(value);
 requireOfficialKnowledge(p.sha256);
 const documented=new Set(p.manifest.condition_stage_catalog.filter(row=>row.description_source).map(row=>'drive-cafe-'+row.condition_id));
 return {...p,guides:p.guides.map(g=>({...g,published:documented.has(g.import_key)})),
  warnings:['Se publica únicamente el texto respaldado por la descripción oficial de Drive. Las fichas sin descripción permanecen disponibles en administración sin inventar informaci?n.','Las imágenes se conservan de forma privada hasta confirmar sus permisos.','Las fórmulas incompletas o sin equivalencia técnica comprobada no generan dosis; no se requiere una nueva revisión agronómica del material.']};
}
