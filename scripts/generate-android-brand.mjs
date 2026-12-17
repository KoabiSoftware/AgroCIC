import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './config-lib.mjs';

const mobile = path.join(root, 'apps/mobile');
const res = path.join(mobile, 'android/app/src/main/res');
const web = path.join(mobile,'web');
const site = path.join(root,'apps/web/public');
const mark = path.join(root, 'assets/images/logo-launcher.webp');
const interfaceMark = path.join(root, 'assets/images/logo-mark.webp');
const transparent = { r: 0, g: 0, b: 0, alpha: 0 };

async function icon(size, ratio, source = mark) {
  const artSize = Math.round(size * ratio);
  const image = await sharp(source).resize(artSize, artSize, {fit:'inside'}).png().toBuffer();
  return sharp({create:{width:size,height:size,channels:4,background:transparent}})
    .composite([{input:image,gravity:'center'}]).png().toBuffer();
}

// Render the background to the edge. Only desktop and legacy launchers need
// rounded corners baked in. Other platforms apply their own shape.
const background = Buffer.from(`<svg width="1024" height="1024" xmlns="http://www.w3.org/2000/svg">
  <defs><radialGradient id="leaf" cx="12%" cy="-9%" r="109%">
    <stop stop-color="#afd62b"/><stop offset=".22" stop-color="#42830c"/>
    <stop offset=".52" stop-color="#125710"/><stop offset="1" stop-color="#003209"/>
  </radialGradient></defs>
  <rect width="1024" height="1024" fill="url(#leaf)"/></svg>`);
const square = await sharp(background).composite([{input:await icon(1024,.8)}]).removeAlpha().png().toBuffer();
const maskable = await sharp(background).composite([{input:await icon(1024,.69)}]).png().toBuffer();
const rounded = await sharp(square).composite([{
  input: Buffer.from('<svg width="1024" height="1024"><rect width="1024" height="1024" rx="246" fill="white"/></svg>'),
  blend:'dest-in',
}]).png().toBuffer();

for (const [density, size] of [['mdpi',48],['hdpi',72],['xhdpi',96],['xxhdpi',144],['xxxhdpi',192]]) {
  const directory = path.join(res, `mipmap-${density}`);
  mkdirSync(directory,{recursive:true});
  await sharp(rounded).resize(size).png().toFile(path.join(directory,'ic_launcher.png'));
}
const drawable = path.join(res,'drawable-nodpi');
mkdirSync(drawable,{recursive:true});
// The adaptive artwork is centered inside the 66 dp safe area of a 108 dp layer.
const foreground = await icon(432,.53);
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
  await sharp(square).resize(size).removeAlpha().png().toFile(path.join(catalog,image.filename));
}
for (const scale of [1,2,3]) {
  const suffix = scale===1 ? '' : `@${scale}x`;
  await sharp(await icon(168*scale,.92,interfaceMark)).extend({
    top:8*scale,bottom:9*scale,left:0,right:0,background:transparent,
  }).png().toFile(path.join(ios,`LaunchImage.imageset/LaunchImage${suffix}.png`));
}

for (const size of [192,512]) {
  await sharp(rounded).resize(size).png().toFile(path.join(web,`icons/Icon-${size}.png`));
  await sharp(maskable).resize(size).png().toFile(path.join(web,`icons/Icon-maskable-${size}.png`));
}
await sharp(rounded).resize(48).png().toFile(path.join(web,'favicon.png'));
await sharp(square).resize(180).removeAlpha().png().toFile(path.join(site,'apple-touch-icon.png'));

// Keep the header lightweight on mobile connections.
await sharp(interfaceMark).resize(320).webp({quality:92}).toFile(path.join(site,'agrocic-color.webp'));
await sharp(mark).resize(280).webp({quality:92}).toFile(path.join(site,'agrocic-light.webp'));

// PNG-compressed ICO entries for Windows shortcuts, installers and browsers.
async function ico(sizes) {
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(1,2);
  header.writeUInt16LE(sizes.length,4);
  const images = [];
  let offset = header.length;
  for (const [index,size] of sizes.entries()) {
    const png = await sharp(rounded).resize(size).png().toBuffer();
    const entry = 6 + index * 16;
    header[entry] = header[entry+1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1,entry+4);
    header.writeUInt16LE(32,entry+6);
    header.writeUInt32LE(png.length,entry+8);
    header.writeUInt32LE(offset,entry+12);
    offset += png.length;
    images.push(png);
  }
  return Buffer.concat([header,...images]);
}
writeFileSync(path.join(mobile,'windows/runner/resources/app_icon.ico'),await ico([16,24,32,48,64,128,256]));
writeFileSync(path.join(site,'favicon.ico'),await ico([16,32,48,64]));
console.log('Iconos de AgroCIC generados para Android, iOS, Windows y web.');
