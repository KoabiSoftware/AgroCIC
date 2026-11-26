import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { root } from './config-lib.mjs';

test('Android launcher icons have a black background and a lime-only brand silhouette', async () => {
  const res = path.join(root,'apps/mobile/android/app/src/main/res');
  for (const [density,size] of [['mdpi',48],['hdpi',72],['xhdpi',96],['xxhdpi',144],['xxxhdpi',192]]) {
    const {data,info} = await sharp(path.join(res,`mipmap-${density}/ic_launcher.png`)).removeAlpha().raw().toBuffer({resolveWithObject:true});
    assert.equal(info.width,size); assert.equal(info.height,size);
    assert.deepEqual([...data.subarray(0,3)],[0,0,0]);
    let lime=0;
    for(let i=0;i<data.length;i+=3) if(data[i+1]>150 && data[i+1]>data[i] && data[i]>data[i+2]) lime++;
    assert.ok(lime>size*size*.08,`${density}: visible lime logo required`);
  }
  assert.match(readFileSync(path.join(res,'values/colors.xml'),'utf8'),/#000000/);
  assert.match(readFileSync(path.join(res,'mipmap-anydpi-v26/ic_launcher.xml'),'utf8'),/adaptive-icon/);
});
