import {measuredField,normalized,type SoilField} from './soil-methods';
type Observation={latitude:number|null;longitude:number|null;altitude_m:number|null;sampled_on:string|null;validated_parameters:SoilField[]};
type Point={latitude:number|null;longitude:number|null;altitude_m:number|null};
const fields=[['ph','pH','pH'],['organic_matter','Materia orgánica','%'],['cec','CIC','meq/100 g']] as const;
// Regional descriptive context only. Never feeds a dose or replaces a verified analysis.
// Official technical Reglas C7/C9/C11: 15 km and 200 m is outer bound; unknown altitude is geographical context only.
export function regionalObservations(point:Point,rows:Observation[],today:string){
 if(point.latitude==null||point.longitude==null)return null;
 const rad=Math.PI/180;
 const cutoff=new Date(today+'T00:00:00Z');cutoff.setUTCMonth(cutoff.getUTCMonth()-24);
 const dates=rows.filter(row=>{
  if(row.latitude==null||row.longitude==null||!row.sampled_on||row.sampled_on>today||Date.parse(row.sampled_on)<cutoff.getTime()||!Number.isFinite(Date.parse(row.sampled_on)))return false;
  const crop=row.validated_parameters?.find(f=>f.code==='sample_crop')?.value;
  if(!crop||normalized(String(crop))!=='cafe')return false;
  const a=Math.sin((row.latitude-point.latitude!)*rad/2)**2+Math.cos(point.latitude!*rad)*Math.cos(row.latitude*rad)*Math.sin((row.longitude-point.longitude!)*rad/2)**2;
  const km=12742.0176*Math.asin(Math.sqrt(Math.max(0,Math.min(1,a))));
  if(km>15)return false;
  if(point.altitude_m!=null&&row.altitude_m!=null&&Math.abs(row.altitude_m-point.altitude_m)>200)return false;
  return true;
 });
 if(!dates.length)return null;
 const ranges=fields.flatMap(([code,label,unit])=>{const values=dates.map(r=>measuredField(r.validated_parameters,code,unit)).filter((v):v is number=>v!==null&&Number.isFinite(v)&&v>=0);
 return values.length?[{label,unit,min:Math.min(...values),max:Math.max(...values),count:values.length}]:[];});
 if(!ranges.length)return null;
 return {sampleCount:dates.length,radiusKm:15,altitudeIncomplete:point.altitude_m==null||dates.some(r=>r.altitude_m==null),ranges,kind:'descriptive_only' as const};
}
