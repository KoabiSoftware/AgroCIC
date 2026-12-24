import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { root } from './config-lib.mjs';

test('Launcher icons show the orange bird and dark wing on a cream tile', async () => {
  const res = path.join(root,'apps/mobile/android/app/src/main/res');
  for (const [density,size] of [['mdpi',48],['hdpi',72],['xhdpi',96],['xxhdpi',144],['xxxhdpi',192]]) {
    const {data,info} = await sharp(path.join(res,`mipmap-${density}/ic_launcher.png`)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    assert.equal(info.width,size);
    assert.equal(info.height,size);
    assert.equal(data[3],0,`${density}: legacy icon corners are rounded`);
    let orange=0,cream=0,wing=0;
    for(let i=0;i<data.length;i+=4) {
      const [r,g,b,a]=data.subarray(i,i+4);
      if(a<240) continue;
      if(r>180 && g<150 && b<80) orange++;
      if(r>245 && g>240 && b>230 && b<250) cream++;
      if(r<100 && g<100 && b<100) wing++;
    }
    assert.ok(cream>size*size*.5 && orange>size*size*.1 && wing>size*size*.015,`${density}: missing logo colors`);
  }
  assert.match(readFileSync(path.join(res,'values/colors.xml'),'utf8'),/#FFFAF1/);
  for(const version of [26,33]){
    assert.match(readFileSync(path.join(res,`mipmap-anydpi-v${version}/ic_launcher.xml`),'utf8'),/@drawable\/agrocic_tile/);
  }
  assert.match(readFileSync(path.join(res,'mipmap-anydpi-v26/ic_launcher.xml'),'utf8'),/adaptive-icon/);
  assert.match(readFileSync(path.join(res,'mipmap-anydpi-v33/ic_launcher.xml'),'utf8'),/ic_agrocic_monochrome/);
});

test('Adaptive launcher keeps both foreground layers in the safe area', async () => {
  const drawable = path.join(root,'apps/mobile/android/app/src/main/res/drawable-nodpi');
  const alpha = async name => sharp(path.join(drawable,`${name}.png`)).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
  const foreground = await alpha('ic_agrocic_foreground');
  const monochrome = await alpha('ic_agrocic_monochrome');
  assert.equal(foreground.info.width,432);
  assert.equal(foreground.info.height,432);
  assert.deepEqual(monochrome.data,foreground.data);
  for(let y=0;y<432;y++) {
    for(let x=0;x<432;x++) {
      if(Math.hypot(x+.5-216,y+.5-216)>132) assert.ok(foreground.data[y*432+x]<16);
    }
  }
});

test('Windows and browser icons have PNG entries at native resolutions', async()=>{
  for(const [file,sizes] of [
    ['apps/mobile/windows/runner/resources/app_icon.ico',[16,24,32,48,64,128,256]],
    ['apps/web/public/favicon.ico',[16,32,48,64]],
  ]){
    const bytes=readFileSync(path.join(root,file));
    assert.equal(bytes.readUInt16LE(2),1);
    assert.equal(bytes.readUInt16LE(4),sizes.length);
    for(const [index,size] of sizes.entries()){
      const entry=6+16*index;
      const start=bytes.readUInt32LE(entry+12);
      const image=await sharp(bytes.subarray(start,start+bytes.readUInt32LE(entry+8))).metadata();
      assert.deepEqual([image.width,image.height,image.format],[size,size,'png']);
    }
  }
});
