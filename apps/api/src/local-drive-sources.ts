import type {SupabaseClient} from '@supabase/supabase-js';
import {remoteDriveAssets,remoteDriveBytes} from './drive-assets';
import { readFile, realpath } from 'node:fs/promises';
import { resolve, relative, isAbsolute, basename, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';

const root=resolve(__dirname,'../../../.local/drive-agrocic-20261228');
const entrySchema=z.object({path:z.string().min(1).max(500),size:z.number().int().positive().max(10*1024*1024),sha256:z.string().regex(/^[a-f0-9]{64}$/)});
const eligible=(path:string)=>/^(Analisis de suelos|DATOS|DATOS_PROCESADOS|EXCEL DE ALGORITMOS|Interpretación de Analisis)\//.test(path)&&/\.(pdf|xlsx|geojson)$/i.test(path);
type Source=z.infer<typeof entrySchema>;
export async function localDriveSources(db?:SupabaseClient):Promise<Source[]> {
 try{
  const inventory:unknown=JSON.parse(await readFile(resolve(root,'integrity-manifest.json'),'utf8'));
  if(!Array.isArray(inventory)||inventory.length>500)throw new BadRequestException('Inventario local inválido.');
  const entries=inventory.filter(row=>row&&typeof row.path==='string'&&eligible(row.path)).map(row=>entrySchema.parse(row));
  return [...new Map(entries.map(item=>[item.sha256,item])).values()];
 }catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return db?(await remoteDriveAssets(db,true)).map(a=>({path:a.relative_path,sha256:a.sha256,size:Number(a.size)})):[];throw error;}
}
export async function readLocalDriveSource(sha256:string, db?:SupabaseClient) {
 if(!/^[a-f0-9]{64}$/.test(sha256))throw new BadRequestException('Identificador de fuente inválido.');
 const entry=(await localDriveSources()).find(item=>item.sha256===sha256);
 if(!entry&&db){const asset=(await remoteDriveAssets(db,true)).find(a=>a.sha256===sha256);if(asset)return {entry:{path:asset.relative_path,sha256:asset.sha256,size:Number(asset.size)},bytes:await remoteDriveBytes(db,asset),filename:asset.filename};}
 if(!entry)throw new NotFoundException('Fuente local no encontrada.');
 const base=await realpath(root);
 const path=await realpath(resolve(base,entry.path));
 const rel=relative(base,path);
 if(!rel||rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel))throw new BadRequestException('Ruta de fuente inválida.');
 const bytes=await readFile(path);
 if(bytes.length!==entry.size||createHash('sha256').update(bytes).digest('hex')!==sha256)throw new BadRequestException('El original local cambió; se requiere un nuevo inventario.');
 return {entry,bytes,filename:basename(path)};
}
