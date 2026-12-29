import {measuredField,normalized,regionalTier,type SoilField} from './soil-methods';
import {officialSoilSourceHashes} from './official-drive';
type Observation={latitude:number|null;longitude:number|null;altitude_m:number|null;sampled_on:string|null;validated_parameters:SoilField[]};
type Point={latitude:number|null;longitude:number|null;altitude_m:number|null};
export type OfficialReference=Observation&{id:string;revision:number;review_status:string;sample_type:string;owner_id?:string|null;crop_id?:string|null;retired_at?:string|null;source_sha256:string;reference_authorized_at?:string|null;depth_cm?:number|null};
const validPoint=(p:Point)=>p.latitude!=null&&p.longitude!=null&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;
export function compatibleCoffeeCrop(fields:SoilField[]){
 // The agronomist accepts unknown previous crops; explicitly excludes rice/paddy soils.
 const label=fields?.find(f=>f.code==='sample_crop')?.value;
 return !/\barroz\b|\brice\b|\bpaddy\b/.test(normalized(String(label??'')));
}
export function coffeeDistance(point:Point,row:Point){
 if(!validPoint(point)||!validPoint(row))return Infinity;
 const rad=Math.PI/180;
 const a=Math.sin((row.latitude!-point.latitude!)*rad/2)**2+Math.cos(point.latitude!*rad)*Math.cos(row.latitude!*rad)*Math.sin((row.longitude!-point.longitude!)*rad/2)**2;
 return 12742.0176*Math.asin(Math.sqrt(Math.max(0,Math.min(1,a))));
}
export function isOfficialCoffeeReference(row:OfficialReference){
 return row.review_status==='validated'&&row.sample_type==='reference'&&!row.owner_id&&!row.crop_id&&!row.retired_at&&officialSoilSourceHashes.includes(row.source_sha256)&&compatibleCoffeeCrop(row.validated_parameters);
}
export function coffeeReferenceCandidates(point:Point,rows:OfficialReference[]){
 // Strong (5 km AND 50 m) remains necessary for numerical use; authorization confirms other compatibility.
 if(!validPoint(point)||point.altitude_m==null||!Number.isFinite(point.altitude_m))return [];
 return rows.filter(isOfficialCoffeeReference).flatMap(item=>{
  if(item.altitude_m==null||!Number.isFinite(item.altitude_m))return [];
  const distance_km=coffeeDistance(point,item),difference_m=Math.abs(point.altitude_m!-item.altitude_m);
  const tier=regionalTier(distance_km,difference_m);
  return tier?[{item,distance_km,difference_m,tier,canCalculate:tier===1&&!!item.reference_authorized_at}]:[];
 }).sort((a,b)=>Number(b.canCalculate)-Number(a.canCalculate)||a.tier-b.tier||a.distance_km-b.distance_km||a.difference_m-b.difference_m||a.item.id.localeCompare(b.item.id));
}
const fields=[['ph','pH','pH'],['organic_matter','Materia orgánica','%'],['cec','CIC','meq/100 g']] as const;
// Regional descriptive context only. Never feeds a dose or replaces a verified analysis.
// Official technical Reglas C7/C9/C11: 15 km and 200 m is outer bound; unknown altitude is geographical context only.
export function regionalObservations(point:Point,rows:Observation[],_today:string){
 if(point.latitude==null||point.longitude==null)return null;
 const dates=rows.filter(row=>{
  if(!compatibleCoffeeCrop(row.validated_parameters)||coffeeDistance(point,row)>15)return false;
  if(point.altitude_m!=null&&row.altitude_m!=null&&Math.abs(row.altitude_m-point.altitude_m)>200)return false;
  return true;
 });
 if(!dates.length)return null;
 const ranges=fields.flatMap(([code,label,unit])=>{const values=dates.map(r=>measuredField(r.validated_parameters,code,unit)).filter((v):v is number=>v!==null&&Number.isFinite(v)&&v>=0);
 return values.length?[{label,unit,min:Math.min(...values),max:Math.max(...values),count:values.length}]:[];});
 if(!ranges.length)return null;
 return {sampleCount:dates.length,radiusKm:15,altitudeIncomplete:point.altitude_m==null||dates.some(r=>r.altitude_m==null),ranges,kind:'descriptive_only' as const};
}
