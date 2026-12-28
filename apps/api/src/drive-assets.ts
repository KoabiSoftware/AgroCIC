import {BadRequestException,NotFoundException} from '@nestjs/common';
import {createHash} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {unwrap} from './domain';
export const driveBucket='agrocic-drive-originals';
export const driveObject=(sha:string)=>'official-drive-objects/'+sha;
export type OfficialAsset={relative_path:string;sha256:string;filename:string;folder:string;size:number;mime_type:string;eligible_soil:boolean;source_file_id:string|null;guide_key:string|null;phenological_stage:string|null};
export async function remoteDriveAssets(db:SupabaseClient,soil=false) {
 let query=db.from('official_drive_assets').select('relative_path,sha256,filename,folder,size,mime_type,eligible_soil,source_file_id,guide_key,phenological_stage').order('relative_path');
 if(soil)query=query.eq('eligible_soil',true);
 return unwrap<OfficialAsset[]>(await query.limit(500));
}
export async function remoteDriveBytes(db:SupabaseClient,asset:OfficialAsset) {
 if(!/^[a-f0-9]{64}$/.test(asset.sha256)||asset.size>10*1024*1024)throw new BadRequestException('El original requiere descarga directa del archivo privado.');
 const downloaded=await db.storage.from(driveBucket).download(driveObject(asset.sha256));
 if(downloaded.error||!downloaded.data)throw new NotFoundException('El original oficial no está disponible.');
 const bytes=Buffer.from(await downloaded.data.arrayBuffer());
 if(bytes.length!==Number(asset.size)||createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw new BadRequestException('El original no coincide con la huella oficial.');
 return bytes;
}
export async function signedDriveAsset(db:SupabaseClient,sha:string){
 if(!/^[a-f0-9]{64}$/.test(sha))throw new BadRequestException('Identificador de archivo incorrecto.');
 const asset=(await remoteDriveAssets(db)).find(a=>a.sha256===sha);
 if(!asset)throw new NotFoundException('Archivo oficial no encontrado.');
 return unwrap(await db.storage.from(driveBucket).createSignedUrl(driveObject(sha),120,{download:asset.filename}));
}
