import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { SupabaseFactory } from './security';

const bucketName='agrocic-course-videos';
const maxBytes=50_000_000;
export const courseVideoPath=/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.mp4$/;

export async function courseVideoUpload(factory:SupabaseFactory, userId:string, size:number) {
 if (!Number.isSafeInteger(size) || size<1 || size>maxBytes) {
  throw new BadRequestException('Selecciona un video MP4 de hasta 50 MB.');
 }
 const path=`${userId}/${randomUUID()}.mp4`;
 const {data,error}=await factory.admin().storage.from(bucketName).createSignedUploadUrl(path,{upsert:false});
 if(error||!data) throw new ServiceUnavailableException('No se pudo preparar la carga del video.');
 return {path,signedUrl:data.signedUrl};
}

export async function courseVideoLink(factory:SupabaseFactory,path:string,download?:string) {
 const {data,error}=await factory.admin().storage.from(bucketName).createSignedUrl(path,3600,{download});
 if(error||!data) throw new ServiceUnavailableException('No se pudo abrir el video de la capacitación.');
 return data.signedUrl;
}

export async function checkCourseVideo(factory:SupabaseFactory,userId:string,path:string) {
 if(!courseVideoPath.test(path)||!path.startsWith(`${userId}/`)) {
  throw new BadRequestException('Vuelve a seleccionar el video que deseas subir.');
 }
 const bucket=factory.admin().storage.from(bucketName);
 const {data,error}=await bucket.info(path);
 if(error||!data?.size||data.size>maxBytes||data.contentType!=='video/mp4') {
  throw new BadRequestException('La carga no se completó. Selecciona un video MP4 de hasta 50 MB.');
 }
 const url=await courseVideoLink(factory,path);
 const response=await fetch(url,{headers:{Range:'bytes=0-11'},signal:AbortSignal.timeout(10_000)});
 if(response.status!==206){
  await response.body?.cancel();
  throw new ServiceUnavailableException('No se pudo verificar el video cargado. Vuelve a guardar.');
 }
 const header=Buffer.from(await response.arrayBuffer());
 if(header.length!==12||header.toString('ascii',4,8)!=='ftyp') {
  throw new BadRequestException('El archivo seleccionado no es un video MP4 válido.');
 }
}
