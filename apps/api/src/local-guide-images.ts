import type {SupabaseClient} from '@supabase/supabase-js';
import {remoteDriveAssets,remoteDriveBytes} from './drive-assets';
import { readFile,realpath } from 'node:fs/promises';
import { resolve,relative,isAbsolute,sep } from 'node:path';
import { createHash } from 'node:crypto';
import { BadRequestException,NotFoundException } from '@nestjs/common';
import { prepareKnowledgeImport } from './knowledge-import';

const baseName=resolve(__dirname,'../../../.local/drive-agrocic-20261228');
const stages:Record<string,string>={propagacion:'PROPAGACIÓN',crecimiento_vegetativo:'CRECIMINETO_VEGETATIVO',floracion:'1. FLORACIÓN',llenado_grano:'2. LLENADO DE GRANO',maduracion_fruto:'3. MADURACIÓN DEL FRUTO'};
async function readInventory() {
 try {
  const [manifest,inventory]=await Promise.all([readFile(resolve(baseName,'knowledge-manifest-20261228.json'),'utf8'),readFile(resolve(baseName,'integrity-manifest.json'),'utf8')]);
  const records=JSON.parse(inventory);
  if(!Array.isArray(records)||records.length>500)throw new BadRequestException('Inventario inválido.');
  return {manifest:prepareKnowledgeImport(JSON.parse(manifest)).manifest,records:records as {path:string;sha256:string;size:number}[]};
 }catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw error;}
}
async function guideFiles(key:string) {
 if(!/^drive-cafe-[a-z0-9_-]{1,100}$/.test(key))return [];
 const info=await readInventory();if(!info)return [];
 const id=key.slice('drive-cafe-'.length);
 return info.manifest.condition_stage_catalog.filter(e=>e.condition_id===id).flatMap(e=>e.images.flatMap(img=>{
  const path=['FOTOS','PLAGAS Y ENFERMEDADES',stages[e.phenological_stage],e.source_folder_label,img.source_filename].join('/');
  const record=info.records.find(r=>r.path===path);
  return record?[{id:img.source_file_id,filename:img.source_filename,stage:e.phenological_stage,mime_type:img.mime_type,relative_path:record.path,sha256:record.sha256,size:record.size}]:[];
 }));
}
export async function localGuideImages(key:string, db?:SupabaseClient) {
 const local=await guideFiles(key);
 if(!local.length&&db)return (await remoteDriveAssets(db)).filter(a=>a.guide_key===key&&a.source_file_id).map(a=>({id:a.source_file_id!,filename:a.filename,stage:a.phenological_stage!,mime_type:a.mime_type,size:Number(a.size)}));
 return local.map(({relative_path,sha256,size,...image})=>({...image,size}));
}
export async function readGuideImage(key:string,id:string,db?:SupabaseClient) {
 const record=(await guideFiles(key)).find(row=>row.id===id);
 if(!record&&db){const asset=(await remoteDriveAssets(db)).find(a=>a.guide_key===key&&a.source_file_id===id);if(asset)return {bytes:await remoteDriveBytes(db,asset),filename:asset.filename};}
 if(!record)throw new NotFoundException('Imagen de origen no encontrada.');
 if(record.size>10*1024*1024)throw new BadRequestException('La imagen supera 10 MB; utiliza una copia optimizada conservando el original.');
 const base=await realpath(baseName);
 const path=await realpath(resolve(base,record.relative_path));
 const rel=relative(base,path);
 if(!rel||rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel))throw new BadRequestException('Ruta de imagen inválida.');
 const bytes=await readFile(path);
 if(bytes.length!==record.size||createHash('sha256').update(bytes).digest('hex')!==record.sha256)throw new BadRequestException('La imagen original cambió.');
 return {bytes,filename:record.filename};
}
