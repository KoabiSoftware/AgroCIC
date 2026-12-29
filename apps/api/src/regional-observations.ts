import {measuredField,normalized,regionalTier,type SoilField} from './soil-methods';
import {officialSoilSourceHashes} from './official-drive';
import {fieldCatalog} from './soil-workbook';
type Observation={latitude:number|null;longitude:number|null;altitude_m:number|null;sampled_on:string|null;validated_parameters:SoilField[]};
type Point={latitude:number|null;longitude:number|null;altitude_m:number|null};
export type OfficialReference=Observation&{id:string;revision:number;review_status:string;sample_type:string;owner_id?:string|null;crop_id?:string|null;retired_at?:string|null;source_sha256:string;reference_authorized_at?:string|null;depth_cm?:number|null};
// Confirmed by the AgroCIC agronomist on 2026-12-28: official complete non-rice samples can be used automatically.
 // He proposed 15–20 km; start at the conservative 15 km and retain the previously approved 200 m outer elevation limit.
export const coffeeReferencePolicy={version:'2026-12-28-regional-auto-v2',maxKm:15,maxAltitudeDifferenceM:200} as const;
export const needed191=['ph','conductivity','organic_matter','nitrogen','phosphorus','potassium_available','cec','calcium_exchangeable','magnesium_exchangeable','potassium_exchangeable','sodium_exchangeable','aluminium_exchangeable','acidity_saturation','bulk_density'];
const validAltitude=(n:number|null)=>n!=null&&Number.isFinite(n)&&n>=-500&&n<=9000;
const validPoint=(p:Point)=>p.latitude!=null&&p.longitude!=null&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;
export function compatibleCoffeeCrop(fields:SoilField[]){
 // The agronomist accepts unknown previous crops; explicitly excludes rice/paddy soils.
 const labels=(fields??[]).filter(f=>f.code==='sample_crop').map(f=>normalized(String(f.value??'')));
 return !labels.some(label=>/\barroz\b|\brice\b|\bpaddy\b/.test(label));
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
export function coffeeReferenceReadingsComplete(row:OfficialReference){
 if(!Array.isArray(row.validated_parameters)||!validAltitude(row.altitude_m))return false;
 const reading=(code:string)=>{const unit=fieldCatalog.find(f=>f[0]===code)?.[2];return unit?measuredField(row.validated_parameters,code,unit):null};
 if(needed191.some(code=>{const v=reading(code);return v==null||!Number.isFinite(v)||v<0;}))return false;
 const ph=reading('ph')!,om=reading('organic_matter')!;
 return ph<=14&&om<=100&&reading('bulk_density')!>0&&reading('cec')!>0&&ph-.5-row.altitude_m!*.002>0;
}
export function automaticCoffeeReferenceEligible(row:OfficialReference){
 // The documented rule grants use, not an individual manual authorization or a private sample's consent.
 return isOfficialCoffeeReference(row)&&validPoint(row)&&validAltitude(row.altitude_m)&&coffeeReferenceReadingsComplete(row);
}
export function coffeeReferenceCandidates(point:Point,rows:OfficialReference[]){
 if(!validPoint(point)||!validAltitude(point.altitude_m))return [];
 return rows.filter(isOfficialCoffeeReference).flatMap(item=>{
  if(!validAltitude(item.altitude_m))return [];
  const distance_km=coffeeDistance(point,item),difference_m=Math.abs(point.altitude_m!-item.altitude_m!);
  if(distance_km>coffeeReferencePolicy.maxKm||difference_m>coffeeReferencePolicy.maxAltitudeDifferenceM)return [];
  const tier=regionalTier(distance_km,difference_m);
  return tier?[{item,distance_km,difference_m,tier,canCalculate:automaticCoffeeReferenceEligible(item)}]:[];
 }).sort((a,b)=>Number(b.canCalculate)-Number(a.canCalculate)||a.tier-b.tier||a.distance_km-b.distance_km||a.difference_m-b.difference_m||a.item.id.localeCompare(b.item.id));
}
/** Explain why a validated regional sample can still fail the approved dose criteria. */
export function coffeeReferenceMissingReason(point:Point,rows:OfficialReference[]){
 if(!validPoint(point))return 'Marca la ubicación de tu parcela para buscar muestras en tu zona.';
 if(!validAltitude(point.altitude_m))return 'Registra o confirma la altitud de tu parcela para calcular el plan con una referencia regional.';
 const nearby=rows.filter(isOfficialCoffeeReference).filter(row=>coffeeDistance(point,row)<=coffeeReferencePolicy.maxKm);
 if(!nearby.length)return 'No hay muestras oficiales compatibles dentro del radio de 15 km.';
 const elevationMatches=nearby.filter(row=>validAltitude(row.altitude_m)&&Math.abs(point.altitude_m!-row.altitude_m!)<=coffeeReferencePolicy.maxAltitudeDifferenceM);
 if(elevationMatches.some(automaticCoffeeReferenceEligible))return null;
 if(elevationMatches.length)return 'Las muestras cercanas que coinciden en altitud no tienen todos los resultados válidos para calcular las dosis.';
 if(nearby.some(row=>!validAltitude(row.altitude_m)))return 'Hay muestras cercanas cuyo registro de altitud está incompleto. Se necesita confirmarlo antes de calcular dosis.';
 return 'Las muestras oficiales cercanas superan la diferencia máxima de altitud de 200 m.';
}
const fields=[['ph','pH','pH'],['organic_matter','Materia orgánica','%'],['cec','CIC','meq/100 g']] as const;
// Regional descriptive context only. Never feeds a dose or replaces a verified analysis.
// Official technical Reglas C7/C9/C11: 15 km and 200 m is outer bound; unknown altitude is geographical context only.
export function regionalObservations(point:Point,rows:Observation[],_today:string){
 if(point.latitude==null||point.longitude==null)return null;
 const dates=rows.filter(row=>{
  if(!compatibleCoffeeCrop(row.validated_parameters)||coffeeDistance(point,row)>coffeeReferencePolicy.maxKm)return false;
  if(point.altitude_m!=null&&row.altitude_m!=null&&Math.abs(row.altitude_m-point.altitude_m)>coffeeReferencePolicy.maxAltitudeDifferenceM)return false;
  return true;
 });
 if(!dates.length)return null;
 const ranges=fields.flatMap(([code,label,unit])=>{const values=dates.map(r=>measuredField(r.validated_parameters,code,unit)).filter((v):v is number=>v!==null&&Number.isFinite(v)&&v>=0);
 return values.length?[{label,unit,min:Math.min(...values),max:Math.max(...values),count:values.length}]:[];});
 if(!ranges.length)return null;
 return {sampleCount:dates.length,radiusKm:coffeeReferencePolicy.maxKm,altitudeIncomplete:point.altitude_m==null||dates.some(r=>r.altitude_m==null),ranges,kind:'descriptive_only' as const};
}
