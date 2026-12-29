import { BadRequestException } from '@nestjs/common';
import { coffee191SourceHash, extraction191, sources191, coffee191Organic, supplements191, young191 } from './coffee-191-catalog';
import { measuredField, type SoilField } from './soil-methods';
import { coffeeFields, sampleAge } from './coffee-program';
import {coffeeAnswersSourceHash,coffeePhBand,coffeePhProduct} from './coffee-ph-guidance';
import {coffeeReferenceCandidates,coffeeReferencePolicy,needed191,type OfficialReference} from './regional-observations';

type Row=Record<string,any>;
type Source=typeof sources191[number][number];
export const coffee191Version='AgroCIC 1.9.1';
const eps=1e-6;
const invalid=(message:string):never=>{throw new BadRequestException(message)};
const canonical=(s:string)=>s.trim().normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const allSources=sources191.flat();
const sourceByName=(name:string)=>allSources.find(s=>canonical(s.name)===canonical(name));
const num=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)?x:null;
const det=([[a,b,c],[d,e,f],[g,h,i]]:number[][])=>a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);
const fractions=(s:Source)=>s.composition.map((n,i)=>n/(i>=7&&i!==11?1e6:100));
// Fertilizantes U26:W28; stable tie-break follows the original row order.
function ranked(selected:Source[]){
 return selected.map((s,i)=>({s,i,positive:s.composition.filter(n=>n>0).length,max:Math.max(...fractions(s))}))
 .sort((a,b)=>b.positive-a.positive||b.max-a.max||a.i-b.i).map(x=>x.s);
}
export function blend191(selected:Source[],need:number[],organic:boolean){
 const ordered=ranked(selected), matrix=ordered.map(s=>fractions(s).slice(0,3));
 const denominator=det(matrix);
 const exact=matrix.map((_,i)=>det(matrix.map((row,j)=>j===i?need:row))/denominator);
 const feasible=Math.abs(denominator)>=1e-12&&exact.every(v=>Number.isFinite(v)&&v>=-1e-9)
   &&need.every((v,j)=>Math.abs(matrix.reduce((sum,r,i)=>sum+r[j]*exact[i],0)-v)<=eps);
 const remaining=[...need], amounts=new Map<string,number>();
 function add(s:Source,kg:number){
  if(!Number.isFinite(kg)||kg<0)invalid('No existe una mezcla válida para las fuentes seleccionadas.');
  if(kg<=eps)return;
  amounts.set(s.name,(amounts.get(s.name)??0)+kg);
  fractions(s).slice(0,3).forEach((c,j)=>remaining[j]-=kg*c);
 }
 matrix.forEach((r,i)=>{
  const max= Math.min(...r.map((c,j)=>c>0?Math.max(0,remaining[j]/c):Infinity));
  add(ordered[i],feasible?Math.max(0,exact[i]):Number.isFinite(max)?max:0);
 });
 for(let j=0;j<3;j++){
  if(remaining[j]<=eps)continue;
  // The workbook's deficit correction uses pure N/P/K sources; never introduce a conventional product into an organic plan.
  if(organic)invalid('Las fuentes orgánicas dejan un déficit. Se necesita una alternativa orgánica aprobada para completar el plan.');
  const s=sources191[j].find(s=>s.composition.filter(n=>n>0).length===1&&s.composition[j]>0);
  if(!s)invalid('No hay una fuente oficial para completar el déficit.');
  add(s!,remaining[j]/fractions(s!)[j]);
 }
 if(remaining.some(v=>Math.abs(v)>eps))invalid('La combinación no cubre exactamente el requerimiento del Excel.');
 return {amounts,remaining:remaining.map(v=>Math.abs(v)<=eps?0:v)};
}
const labels=Object.fromEntries(coffeeFields.map(f=>[f[0],f[1]]));
const units=Object.fromEntries(coffeeFields.map(f=>[f[0],f[2]]));
// Require all numerical results in Interpretación used by the classifications/plan. Units must be verified, not inferred.
export {needed191} from './regional-observations';
export function coffeeProgram191(sample:Row,crop:Row,details:Row,today:string,reference=false) {
 const regionalMatch=reference?coffeeReferenceCandidates({latitude:crop.latitude??null,longitude:crop.longitude??null,altitude_m:crop.soil_altitude_m??null},[sample as OfficialReference]).find(c=>c.canCalculate):undefined;
 if(reference&&!regionalMatch)invalid('No hay una referencia oficial compatible con ubicación, altitud y resultados completos.');
 if(sample.review_status!=='validated'||sample.retired_at||(!reference&&(sample.crop_id!==crop.id||sample.sample_type!=='own'))||crop.archived_at||crop.crop_type?.slug!=='cafe')
  invalid('Se necesita un análisis propio de café validado.');
 if(!reference&&sampleAge(sample.sampled_on,today)!=='current')invalid('El análisis debe estar vigente o actualizado por el equipo técnico.');
 if(!['productive','harvest','growing'].includes(crop.stage))invalid('Esta etapa no cuenta con un plan de abonamiento validado.');
 const area=num(Number(crop.area_ha)), density=num(details.plants_per_ha), target=num(details.target_yield_qq_ha);
 const years=typeof details.age_months==='number'?Math.floor(details.age_months/12):null;
 const applications=num(details.application_count), system=details.fertilization_mode;
 if(area===null||area<=0||density===null||density<=0||density>100000||years===null||years<1||years>20||target===null||!extraction191[target]||
    applications===null||!Number.isInteger(applications)||applications<2||applications>5||!['chemical','organic'].includes(system))invalid('Completa la superficie, edad (1–20 años), densidad, meta oficial, sistema y 2–5 abonamientos.');
 if(system==='organic')invalid('El cálculo orgánico está en preparación por el equipo agronómico. Tus datos están guardados.');
 const fields:SoilField[]=sample.validated_parameters??[];
 const get=(code:string)=>measuredField(fields,code,units[code]);
 const missing=needed191.filter(k=>get(k)==null||!Number.isFinite(get(k))||get(k)!<0);
 if(missing.length)invalid('Faltan resultados verificados: '+missing.map(k=>labels[k]).join(', ')+'.');
 const depth=20,altitude=num(sample.altitude_m);
 if(altitude===null||!Number.isFinite(altitude)||get('bulk_density')!<=0||get('cec')!<=0||
    get('ph')!>14||get('organic_matter')!>100)invalid('Verifica altitud, densidad aparente y resultados del laboratorio.');
 const mass=10000*depth!/100*get('bulk_density')!*1000;
 const mineralization=get('ph')!-.5-altitude!*.002;
 if(mineralization<=0)invalid('Coeficiente de mineralización fuera del rango operativo; solicita evaluación.');
 const available=[mass*get('organic_matter')!*.045/100*mineralization/100*.4*.7,mass*get('phosphorus')!/1e6*2.29*.2*.25,mass*get('potassium_available')!/1e6*1.204*.4*.7];
 const need=extraction191[target!].map((v,i)=>i===2&&get('potassium_available')!<250?v:Math.max(0,(v-available[i])/[.7,.25,.55][i]));
 const selectedNames=system==='organic'?coffee191Organic:details.fertilizer_sources;
 if(!Array.isArray(selectedNames)||selectedNames.length!==3||selectedNames.some(n=>typeof n!=='string'))invalid('Selecciona las tres fuentes de fertilizantes del catálogo.');
 const selected=(selectedNames as string[]).map((name:string,i:number)=>sources191[i].find(s=>canonical(s.name)===canonical(name)));
 if(selected.some(s=>!s)||new Set(selectedNames.map(canonical)).size!==3)invalid('Selecciona tres fuentes distintas, una por cada grupo del catálogo.');
 const band=coffeePhBand(get('ph'));
 if(band!=='undetermined'){
  for(const name of selectedNames){const fit=coffeePhProduct(name);if(fit?.[band]==='no')invalid('La guía de pH no recomienda '+name+' para este suelo. Cambia esa fuente en tu plan.');}
 }
 const credited=[0,0,0];const prior=details.application_history;
 let remainingApplications=applications!;
 const priorSupplements:Record<string,number>={};
 if(prior==='previous'){
  const applied=details.applied_fertilizers;
  const completed=num(details.completed_applications);
  if(!Array.isArray(applied)||applied.length<1||applied.length>50||completed===null||!Number.isInteger(completed)||completed<1||completed>=applications!)
   invalid('Indica cuántos abonamientos realizaste y las cantidades reales de cada fertilizante.');
  remainingApplications=applications!-completed!;
  for(const item of applied){
   if(!item||typeof item.name!=='string'||num(item.kg)===null||item.kg<=0||item.kg>10000000)invalid('Verifica las cantidades de fertilizantes realmente aplicadas.');
   const s=sourceByName(item.name);
   if(!s){
    const supplement=Object.keys(supplements191).find(n=>canonical(n)===canonical(item.name));
    if(!supplement)invalid('La composición del producto aplicado no está en el catálogo oficial.');
    priorSupplements[supplement!]=(priorSupplements[supplement!]??0)+item.kg/area!;
    continue;
   }
   // The approved answer requires nutrient credits. Supplement conversions from mixed-source secondary/trace nutrients are not defined.
   if(s.composition.slice(3).some(n=>n>0))invalid('El fertilizante aplicado contiene otros nutrientes. Se requiere evaluar su aporte a los complementos antes de generar una dosis.');
   fractions(s).slice(0,3).forEach((c,i)=>credited[i]+=item.kg*c/area!);
  }
 }else if(prior!=='none')invalid('Confirma si ya abonaste en esta campaña.');
 const balance=need.map((n,i)=>Math.max(0,n-credited[i]));
 const {amounts,remaining}=blend191(selected as Source[],balance,system==='organic');
 const warnings:string[]=[];
 if(regionalMatch){
  warnings.push('Plan referencial: muestra oficial a '+regionalMatch.distance_km.toFixed(1)+' km, con '+Math.round(regionalMatch.difference_m)+' m de diferencia de altitud. No es una medición de tu parcela.');
  if(regionalMatch.tier>1)warnings.push('Referencia de alcance ampliado. Si dispones de un análisis propio, podrás obtener un cálculo más representativo.');
 }
 if(band==='undetermined')warnings.push('La guía de pH no define una elección automática para este valor. Verifica las fuentes según el análisis.');
 if(credited.some((n,i)=>n>need[i]+eps))warnings.push('Hay nutrientes ya aportados por encima del requerimiento. No se agregan dosis para ellos.');
 const rows:Array<{name:string;kgHa:number;kgPlot:number;kgEach:number;gramsPlant:number;rounds:number;perApplication:number[];bagKg:number|null}>=[];
 function line(name:string,kgHa:number,rounds:number,bagKg:number|null){
  if(!Number.isFinite(kgHa)||kgHa<0||rounds<1)invalid('El Excel no define una dosis válida para estas condiciones.');
  if(kgHa<=eps)return;
  const fit=coffeePhProduct(name);
  if(fit&&band!=='undetermined'){
   if(fit[band]==='no')invalid('La guía de pH no recomienda '+name+' para este suelo. Cambia las fuentes o consulta al agrónomo antes de calcular.');
   if(fit[band]==='review')invalid('Confirma la composición de '+name+' antes de calcular.');
   if(fit[band]==='caution')warnings.push(name+': usar con cuidado. '+fit.note);
  }
  const kgPlot=kgHa*area!,kgEach=kgPlot/rounds;
  rows.push({name,kgHa,kgPlot,kgEach,gramsPlant:kgEach*1000/(area!*density!),rounds,perApplication:Array.from({length:remainingApplications},(_,i)=>i<rounds?kgEach:0),bagKg});
 }
 for(const [name,kg] of amounts)line(name,kg,remainingApplications,sourceByName(name)?.bagKg??null);
 for(const [name,supplement] of Object.entries(supplements191)){
  const full=years!>4?supplement.amounts[target!]:young191[system][years!]?.[name]===undefined?0:young191[system][years!][name]*density!/1000;
  if(typeof full!=='number'||!Number.isFinite(full))invalid('No hay requerimiento oficial para los complementos de esta edad y meta.');
  const left=Math.max(0,full-(priorSupplements[name]??0));
  // If the first campaign application already occurred, the workbook does not define redistributing a missed first-only supplement.
  if(prior==='previous'&&left>eps&&name!=='Ulexita')invalid('Se requiere evaluar los complementos pendientes de la primera aplicación antes de redistribuirlos.');
  const rounds=name==='Ulexita'?(years===3?Math.min(remainingApplications,applications!-1):years!>=4?remainingApplications:1):1;
  line(name,left,rounds,supplement.bagKg);
 }
 return {version:coffee191Version,source_sha256:coffee191SourceHash,criteria_sha256:coffeeAnswersSourceHash,reference_policy:regionalMatch?coffeeReferencePolicy.version:null,reference_distance_km:regionalMatch?.distance_km??null,reference_altitude_difference_m:regionalMatch?.difference_m??null,calculation_depth_cm:depth,measured_depth_cm:sample.depth_cm??null,area,density,target,years,system,applications:remainingApplications,
  campaignApplications:applications,stage:crop.stage,mass,mineralization,available,need,credited,balance,remaining,rows,warnings};
}
