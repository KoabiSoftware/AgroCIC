import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { root } from './config-lib.mjs';

test('Android launcher icons retain the cream tile and the green, orange and red emblem', async () => {
  const res = path.join(root,'apps/mobile/android/app/src/main/res');
  for (const [density,size] of [['mdpi',48],['hdpi',72],['xhdpi',96],['xxhdpi',144],['xxxhdpi',192]]) {
    const {data,info} = await sharp(path.join(res,`mipmap-${density}/ic_launcher.png`)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    assert.equal(info.width,size);
    assert.equal(info.height,size);
    assert.equal(data[3],0,`${density}: legacy icon corners are rounded`);
    const topCenter = Math.floor(size/2)*4;
    assert.deepEqual([...data.subarray(topCenter,topCenter+4)],[255,245,223,255]);
    let green=0,red=0,orange=0;
    for(let i=0;i<data.length;i+=4) {
      const [r,g,b,a]=data.subarray(i,i+4);
      if(a<240) continue;
      if(g>r+20 && g>b+25) green++;
      if(r>120 && g<90 && b<80) red++;
      if(r>225 && g>110 && g<200 && b<95) orange++;
    }
    assert.ok(green>size*size*.12 && red>0 && orange>0,`${density}: all emblem colors remain visible`);
  }
  assert.match(readFileSync(path.join(res,'values/colors.xml'),'utf8'),/#FFF5DF/);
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
