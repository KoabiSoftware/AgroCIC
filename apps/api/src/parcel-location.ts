import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

type Point=[longitude:number,latitude:number];
type Polygon=Point[][];
type District=[name:string,province:string,department:string,polygons:Polygon[]];
type IndexedDistrict={district:District; bounds:[west:number,south:number,east:number,north:number]};
let districts:Promise<IndexedDistrict[]>|undefined;

function indexDistrict(district:District):IndexedDistrict {
  const bounds:IndexedDistrict['bounds']=[Infinity,Infinity,-Infinity,-Infinity];
  for(const polygon of district[3]) for(const [x,y] of polygon[0]??[]) {
    bounds[0]=Math.min(bounds[0],x); bounds[1]=Math.min(bounds[1],y);
    bounds[2]=Math.max(bounds[2],x); bounds[3]=Math.max(bounds[3],y);
  }
  return {district,bounds};
}

function insideRing([longitude,latitude]:Point,ring:Point[]) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [x1,y1]=ring[i], [x2,y2]=ring[j];
    if((y1>latitude)!==(y2>latitude) && longitude<(x2-x1)*(latitude-y1)/(y2-y1)+x1)inside=!inside;
  }
  return inside;
}

function coordinate(value:unknown,maximum:number):number {
  if(typeof value==='string'&&value.trim()&&Number.isFinite(Number(value))&&Math.abs(Number(value))<=maximum)return Number(value);
  throw new BadRequestException('Indica una latitud y una longitud válidas.');
}

export async function parcelDistrict(lat:unknown,lon:unknown) {
  const latitude=coordinate(lat,90),longitude=coordinate(lon,180);
  if(latitude<-18.36||latitude>0||longitude<-81.34||longitude>-68.64)return null;
  districts??=readFile(join(__dirname,'../data/peru-districts-2024.json.gz')).then(data=>
    (JSON.parse(gunzipSync(data).toString('utf8')) as District[]).map(indexDistrict)
  ).catch(()=>{districts=undefined;throw new ServiceUnavailableException('El catálogo geográfico no está disponible.');});
  const point:Point=[longitude,latitude];
  for(const {district,bounds:[west,south,east,north]} of await districts) {
    if(longitude<west||longitude>east||latitude<south||latitude>north)continue;
    const [name,province,department,polygons]=district;
    if(polygons.some(polygon=>polygon.length&&insideRing(point,polygon[0])&&!polygon.slice(1).some(ring=>insideRing(point,ring)))) {
      return {district:name,province,department};
    }
  }
  return null;
}

export async function parcelLocality(lat:unknown,lon:unknown) {
  const place=await parcelDistrict(lat,lon);
  return {locality:place?[...new Set([place.district,place.province,place.department])].filter(Boolean).join(', '):null};
}
