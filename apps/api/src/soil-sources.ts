import {BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import {SupabaseClient} from '@supabase/supabase-js';
import {parcelDistrict} from './parcel-location';
import {fieldCatalog,hashOriginal,inspectSoilWorkbookArchive,readSoilWorkbook,xlsxMime} from './soil-workbook';
import {checked,SoilField} from './soil-methods';
import {unwrap} from './domain';

export const columns:Record<string,string>={
 sand:'arena',clay:'arcilla',silt:'limo',texture:'clase_textural',ph:'ph',conductivity:'ce_us_cm',organic_matter:'mo',nitrogen:'n',
 phosphorus:'p_ppm',potassium_available:'k_ppm',cec:'cic_meq_100g',calcium_exchangeable:'ca_meq_100g',magnesium_exchangeable:'mg_meq_100g',
 potassium_exchangeable:'k_cambiable_meq_100g',sodium_exchangeable:'na_meq_100g',aluminium_exchangeable:'al_meq_100g',
 acidity_exchangeable:'al_h_meq_100g',base_saturation:'sat_bases_pct',acidity_saturation:'acidez_intercambiable_pct',bulk_density:'densidad_aparente_t_m3'
};
const norm=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').trim().toUpperCase();
const date=(s:string)=>!s?null:checked(z.iso.date(),s.includes('/')?s.split('/').reverse().map(v=>v.padStart(2,'0')).join('-'):s);
const number=(s:string)=>!s?null:checked(z.number().finite(),Number(s.replace(',','.')));
const shape=z.object({type:z.literal('FeatureCollection'),crs:z.object({properties:z.object({name:z.string().regex(/^(urn:ogc:def:crs:EPSG::|EPSG:)4326$/i)})}).optional(),
 features:z.array(z.object({properties:z.record(z.string(),z.unknown()),id:z.union([z.string(),z.number()]).optional(),
 geometry:z.object({type:z.literal('Point'),coordinates:z.array(z.number().finite()).min(2).max(3)})})).min(1).max(250)});

export async function geoSamples(bytes:Buffer,prefix:string){
 const key=checked(z.string().regex(/^[a-z0-9_-]{1,28}$/i),prefix);
 let raw;try{raw=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));}catch{throw new BadRequestException('GeoJSON ilegible.');}
 const collection=checked(shape,raw);
 const seen=new Set<string>(),samples=[];
 for(const f of collection.features){
  const val=(k:string)=>String(f.properties[k]??'').trim();
  const id=checked(z.string().regex(/^[a-z0-9_-]{1,64}$/i),String(f.id??val('id')));
  if(seen.has(id))throw new BadRequestException('Código duplicado en el lote '+id);
  seen.add(id);
  const [lon,lat,h]=f.geometry.coordinates;
  const place=await parcelDistrict(String(lat),String(lon));
  const declared=[val('departamento'),val('provincia'),val('distrito')];
  const mismatch=declared.some((v,i)=>v&&norm(v)!==norm([place?.department,place?.province,place?.district][i]??''));
  const crop=val('cultivo')||'Sin identificar';
  const fields:SoilField[]=[];
  for(const [code,label,unit] of fieldCatalog){
   const k=columns[code];if(!k||!val(k))continue;
   fields.push({code,label,unit,table:'GeoJSON '+id+' · '+k,value:code==='texture'?val(k):number(val(k)),kind:'reported'});
  }
  if(!fields.some(f=>typeof f.value==='number'))throw new BadRequestException('Sin mediciones reconocidas en '+id);
  for(const k of ['cultivo',...Object.keys(f.properties).filter(k=>k.endsWith('_interpretacion')||k==='riesgo_aluminio')]){
   if(k!=='cultivo'&&!val(k))continue;
   fields.push({code:k==='cultivo'?'sample_crop':k,label:k.replaceAll('_',' '),unit:'texto',table:'GeoJSON '+id,
     value:k==='cultivo'?crop:val(k),kind:'interpretation'});
  }
  const sampled_on=date(val('fecha_muestreo')),altitude_m=number(val('Altitud_msnm'))??h??null;
  const warnings=[mismatch?'Localidad diferente del mapa':!declared[1]||!declared[2]?'Localidad incompleta':null,
   !place?'Fuera del mapa':null,!val('cultivo')?'Sin cultivo':null,!sampled_on?'Sin fecha de muestreo':null,altitude_m==null?'Sin altitud':null].filter(Boolean);
  samples.push({sample_code:key+'-'+id,sample_type:'reference',source:val('imagen_origen')||'GeoJSON',sampled_on,
   report_date:date(val('fecha_reporte')),altitude_m,longitude:lon,latitude:lat,department:place?.department,province:place?.province,district:place?.district,
   coordinates_origin:{system:'WGS84',raw:'GeoJSON '+id+' · punto declarado por verificar'},fields,
   observations:['Cultivo declarado · '+crop,'Localidad indicada · '+[...declared,val('lugar'),val('sector')].filter(Boolean).join(' / '),
    'Ubicación sugerida por el mapa, pendiente de verificación.',...warnings,val('recomendacion_general')?'Texto de origen sin validar · '+val('recomendacion_general'):''].filter(Boolean).join('\n'),
   warnings,externalId:id,crop});
 }
 return samples;
}

export async function describeFile(name:string,bytes:Buffer,prefix:string){
 if(/\.geojson$/i.test(name)){
  const samples=await geoSamples(bytes,prefix);
  return {mime:'application/geo+json',samples,summary:{count:samples.length,prefix,alerts:samples.filter(s=>s.warnings.length).length}};
 }
 if(/\.pdf$/i.test(name)&&bytes.subarray(0,5).toString()==='%PDF-')return {mime:'application/pdf',summary:{type:'Informe de laboratorio'}};
 if(!/\.xlsx$/i.test(name)) throw new BadRequestException('Elige un PDF, XLSX o GeoJSON de muestras.');
 const archive=inspectSoilWorkbookArchive(bytes);
 if(archive.externalLinks) return {mime:xlsxMime,summary:{archive_only:true,external_links:true,
  issue:'El original contiene enlaces a otro libro. Se conserva como fuente documental, sin ejecutar fórmulas ni habilitar cálculos dependientes.'}};
 const book=await readSoilWorkbook(bytes);
 const sheets=book.worksheets.map(sheet=>{
  let formulas=0;
  const errors:string[]=[],rules:{cell:string;expression:string}[]=[];
  sheet.eachRow(row=>row.eachCell(cell=>{
   if(cell.isMerged&&cell.master!==cell)return;
   if(cell.type===6){formulas++;
    if(cell.model.formula?.includes('#REF!')&&errors.length<30)errors.push(cell.address);
    if(rules.length<20&&cell.model.formula?.startsWith('IF(')) rules.push({cell:cell.address,expression:cell.model.formula.slice(0,1200)});
   }
  }));
  return {name:sheet.name,formulas,errors,rules};
 });
 const table=book.getWorksheet('Formula de abonamiento');
 const extraction:unknown[][]=[],products:unknown[][]=[];
 if(table&&table.getCell('B4').text.trim().toLowerCase()==='qq/ha'){
   const value=(row:number,col:number)=>table.getRow(row).getCell(col).text.trim().slice(0,120);
   for(let i=5;i<=34;i++){
     if(value(i,2))extraction.push([2,3,4,5].map(c=>value(i,c)));
     for(const [name,start] of [['N',8],['P',26],['K',44],['Mg',62]] as const){
       if(value(i,start))products.push([name,value(i,start),...(start===62?['','','',value(i,65)]:[1,2,3,4].map(offset=>value(i,start+offset)))]);
     }
   }
 }
 return {mime:xlsxMime,summary:{sheets,extraction,products}};
}

export async function archiveSource(db:SupabaseClient,filename:string,bytes:Buffer,mime:string,summary:object){
 const sha256=hashOriginal(bytes),bucket=db.storage.from('agrocic-sources');
 const known=unwrap(await db.from('soil_sources').select('sha256').eq('sha256',sha256).maybeSingle());
 if(!known){
  const upload=await bucket.upload(sha256,bytes,{contentType:mime,upsert:false});
  if(upload.error){
   const prior=await bucket.download(sha256);
   if(!prior.data||hashOriginal(Buffer.from(await prior.data.arrayBuffer()))!==sha256) throw new BadRequestException('No se pudo verificar la copia privada del archivo.');
  }
  const row=await db.from('soil_sources').insert({filename,sha256,object_path:sha256,summary});
  if(row.error?.code!=='23505')unwrap(row);
 }
 return sha256;
}
