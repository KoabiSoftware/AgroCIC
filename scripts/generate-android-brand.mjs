import sharp from 'sharp';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './config-lib.mjs';

const mobile = path.join(root, 'apps/mobile');
const res = path.join(mobile, 'android/app/src/main/res');
const mark = path.join(root, 'assets/images/logo-launcher.webp');
const interfaceMark = path.join(root, 'assets/images/logo-mark.webp');
const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
const cream = '#FFF5DF';

async function icon(size, ratio, background, source = mark) {
  const artSize = Math.round(size * ratio);
  const image = await sharp(source).resize(artSize, artSize, {fit:'inside'}).png().toBuffer();
  return sharp({create:{width:size,height:size,channels:4,background}})
    .composite([{input:image,gravity:'center'}]).png().toBuffer();
}

for (const [density, size] of [['mdpi',48],['hdpi',72],['xhdpi',96],['xxhdpi',144],['xxxhdpi',192]]) {
  const directory = path.join(res, `mipmap-${density}`);
  mkdirSync(directory,{recursive:true});
  const roundedSquare = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size*.22}" fill="white"/></svg>`);
  await sharp(await icon(size,.78,cream)).composite([{input:roundedSquare,blend:'dest-in'}])
    .png().toFile(path.join(directory,'ic_launcher.png'));
}
const drawable = path.join(res,'drawable-nodpi');
mkdirSync(drawable,{recursive:true});
// The adaptive artwork is centered inside the 66 dp safe area of a 108 dp layer.
const foreground = await icon(432,.49,transparent);
await sharp(foreground).toFile(path.join(drawable,'ic_agrocic_foreground.png'));
const alpha = await sharp(foreground).extractChannel('alpha').raw().toBuffer();
await sharp({create:{width:432,height:432,channels:3,background:'#FFFFFF'}})
  .joinChannel(alpha,{raw:{width:432,height:432,channels:1}}).png()
  .toFile(path.join(drawable,'ic_agrocic_monochrome.png'));

const ios = path.join(mobile,'ios/Runner/Assets.xcassets');
const catalog = path.join(ios,'AppIcon.appiconset');
const {images} = JSON.parse(readFileSync(path.join(catalog,'Contents.json'),'utf8'));
for (const image of images) {
  const size = Math.round(parseFloat(image.size) * parseInt(image.scale,10));
  await sharp(await icon(size,.78,cream)).removeAlpha().png().toFile(path.join(catalog,image.filename));
}
for (const scale of [1,2,3]) {
  const suffix = scale===1 ? '' : `@${scale}x`;
  await sharp(await icon(168*scale,.75,transparent,interfaceMark)).extend({
    top:8*scale,bottom:9*scale,left:0,right:0,background:transparent,
  }).png().toFile(path.join(ios,`LaunchImage.imageset/LaunchImage${suffix}.png`));
}

const web = path.join(mobile,'web');
for (const size of [192,512]) {
  await sharp(await icon(size,.78,cream)).toFile(path.join(web,`icons/Icon-${size}.png`));
  await sharp(await icon(size,.62,cream)).toFile(path.join(web,`icons/Icon-maskable-${size}.png`));
}
await sharp(interfaceMark).resize(48,48).png().toFile(path.join(web,'favicon.png'));
await sharp(await icon(180,.78,cream)).toFile(path.join(root,'apps/web/public/apple-touch-icon.png'));
console.log('Iconos de AgroCIC generados para Android, iOS y web.');
