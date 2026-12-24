import {BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import {checked, type SoilField} from './soil-methods';
import {columns} from './soil-sources';
import {fieldCatalog} from './soil-workbook';

const point=z.object({type:z.literal('Feature'),properties:z.record(z.string(),z.unknown()).nullable(),
  geometry:z.object({type:z.literal('Point'),coordinates:z.tuple([z.number().min(-180).max(180),z.number().min(-90).max(90)]).rest(z.number()).refine(c=>c.length<=3)})});

// Preserve multi-point reports for human review without combining distinct samples.
export function geoReport(bytes:Buffer):SoilField[]{
  let json;
  try {json=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));}
  catch {throw new BadRequestException('GeoJSON ilegible.');}
  const features=checked(z.object({type:z.literal('FeatureCollection'),features:z.array(point).min(1).max(250)}),
    json?.type==='Feature'?{type:'FeatureCollection',features:[json]}:json).features;
  const values=features[0].properties;
  if(features.length!==1||!values)return [];
  const fields:SoilField[]=[];
  for(const [code,label,unit] of fieldCatalog){
    const raw=values[columns[code]]??values[code];
    if(typeof raw!=='number'&&typeof raw!=='string')continue;
    const text=String(raw).trim();
    if(!text||text.length>160)continue;
    const value=['texture','sample_crop'].includes(code)?text:Number(text.replace(',','.'));
    if(typeof value==='number'&&!Number.isFinite(value))continue;
    fields.push({code,label,unit,value,kind:'reported',table:'GeoJSON · propiedades'});
  }
  return fields;
}
