import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { gzipSync } from 'node:zlib';

const [source,output='apps/api/data/peru-districts-2024.json.gz']=process.argv.slice(2);
if(!source)throw Error('Indica el GeoJSON Distrital del INEI publicado por SERFOR.');
const {features}=JSON.parse(await readFile(source,'utf8'));
const toleranceSquared=0.00012**2;

function segmentDistanceSquared([x,y],[ax,ay],[bx,by]) {
  const dx=bx-ax,dy=by-ay;
  const length=dx*dx+dy*dy;
  const t=length?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/length)):0;
  return (x-ax-t*dx)**2+(y-ay-t*dy)**2;
}

function simplifyRing(ring) {
  const keep=new Set([0,ring.length-1]);
  const pending=[[0,ring.length-1]];
  while(pending.length){
    const [first,last]=pending.pop();
    let found=-1,maximum=toleranceSquared;
    for(let i=first+1;i<last;i++){
      const distance=segmentDistanceSquared(ring[i],ring[first],ring[last]);
      if(distance>maximum){maximum=distance;found=i;}
    }
    if(found!==-1){keep.add(found);pending.push([first,found],[found,last]);}
  }
  return keep.size<4?ring:ring.filter((_,index)=>keep.has(index));
}

function displayName(value) {
  return value.trim().toLocaleLowerCase('es').replace(/\p{L}+/gu,(word,index)=>
    index>0&&['de','del','la','el','las','los','y'].includes(word)?word:word[0].toLocaleUpperCase('es')+word.slice(1));
}

if(!Array.isArray(features)||features.length<1800)throw Error('El catálogo de distritos está incompleto.');
const districts=features.map(({properties,geometry})=>{
  if(!geometry||!['Polygon','MultiPolygon'].includes(geometry.type)||!properties.IDDIST)throw Error('Distrito sin geometría válida.');
  const parts=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates;
  return [properties.NOMBDIST,properties.NOMBPROV,properties.NOMBDEP].map(displayName).concat([parts.map(polygon=>polygon.map(simplifyRing))]);
});
await mkdir(dirname(output),{recursive:true});
await writeFile(output,gzipSync(JSON.stringify(districts),{level:9}));
console.log(`${districts.length} distritos en ${output}`);
