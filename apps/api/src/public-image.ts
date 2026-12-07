import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

export async function storePublicImage(db:SupabaseClient,folder:string,file?:Express.Multer.File) {
  if(!file?.buffer.length)throw new BadRequestException('Selecciona un archivo de imagen.');
  let image:Buffer;
  try {
    const source=sharp(file.buffer,{limitInputPixels:25_000_000});
    if(!['jpeg','png','webp'].includes((await source.metadata()).format??''))throw Error('Formato no admitido');
    image=await source.rotate().resize({width:2400,height:1600,fit:'inside',withoutEnlargement:true}).webp({quality:86}).toBuffer();
  } catch {throw new BadRequestException('No se pudo leer la imagen. Usa JPEG, PNG o WebP.');}
  const path=`${folder}/${randomUUID()}.webp`;
  const bucket=db.storage.from('agrocic-landing');
  if((await bucket.upload(path,image,{contentType:'image/webp',cacheControl:'3600'})).error) {
    throw new ServiceUnavailableException('No se pudo guardar la imagen en Storage.');
  }
  return {url:bucket.getPublicUrl(path).data.publicUrl,remove:()=>bucket.remove([path])};
}
