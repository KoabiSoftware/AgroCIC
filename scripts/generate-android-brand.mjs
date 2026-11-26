import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { root } from './config-lib.mjs';

const res = path.join(root, 'apps/mobile/android/app/src/main/res');
const alpha = await sharp(path.join(root, 'assets/images/logo-mark-lime.webp')).trim().ensureAlpha().extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
const mark = await sharp({create:{width:alpha.info.width,height:alpha.info.height,channels:3,background:'#B7F34B'}})
  .joinChannel(alpha.data,{raw:{width:alpha.info.width,height:alpha.info.height,channels:1}}).png().toBuffer();
async function icon(size, ratio, background) {
  const width = Math.round(size * ratio);
  const image = await sharp(mark).resize(width, width, {fit:'inside'}).png().toBuffer();
  return sharp({create:{width:size,height:size,channels:4,background}}).composite([{input:image,gravity:'center'}]).png().toBuffer();
}
for (const [density, size] of [['mdpi',48],['hdpi',72],['xhdpi',96],['xxhdpi',144],['xxxhdpi',192]]) {
  const directory = path.join(res, `mipmap-${density}`);
  mkdirSync(directory,{recursive:true});
  await sharp(await icon(size,.64,'#000000')).toFile(path.join(directory,'ic_launcher.png'));
}
const drawable = path.join(res,'drawable-nodpi');
mkdirSync(drawable,{recursive:true});
await sharp(await icon(432,.56,{r:0,g:0,b:0,alpha:0})).toFile(path.join(drawable,'ic_agrocic_foreground.png'));
console.log('Launcher Android generado: fondo negro, logo lima, variantes adaptativas y legado.');
