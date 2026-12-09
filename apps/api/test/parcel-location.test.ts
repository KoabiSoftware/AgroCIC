import assert from 'node:assert/strict';
import test from 'node:test';
import { parcelDistrict, parcelLocality } from '../src/parcel-location';

test('Resolves Peruvian districts from their polygons and leaves an outside point unlabeled', async()=>{
  assert.deepEqual(await parcelLocality('-6.488','-76.361'),{locality:'Tarapoto, San Martin'});
  assert.deepEqual(await parcelLocality('-12.0453','-77.0321'),{locality:'Lima'});
  assert.deepEqual(await parcelLocality('0','0'),{locality:null});
  assert.deepEqual(await parcelDistrict('-6.421','-76.522'),{district:'Lamas',province:'Lamas',department:'San Martin'});
});

test('Rejects missing and invalid coordinate pairs', async()=>{
  await assert.rejects(parcelLocality('','-76.361'),{status:400});
  await assert.rejects(parcelLocality('-6.488','-181'),{status:400});
});
