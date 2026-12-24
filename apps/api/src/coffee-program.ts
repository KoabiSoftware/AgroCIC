import {BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import {measuredField,type SoilField} from './soil-methods';
import {fieldCatalog} from './soil-workbook';

export const coffeeFields=[...fieldCatalog,['carbonate','CaCO₃','%'] as const];
type Row=Record<string,any>;
const meq='meq/100 g';
const levels=(v:number,a:number,b:number)=>v<a?'Bajo':v<=b?'Medio':'Alto';
const band=(v:number,limits:number[],labels:string[])=>labels[limits.filter(x=>v>x).length];

export function soilReadings(fields:SoilField[]){
 const get=(code:string,unit:string)=>measuredField(fields,code,unit);
 const cec=get('cec',meq),acidity=get('acidity_saturation','%');
 const rules:Record<string,(n:number)=>string>={
  ph:n=>n>9?'Revisar rango':band(n,[4.5,5,5.5,6,6.9,7,7.8,8.4],
   ['Extremadamente ácido','Muy fuertemente ácido','Fuertemente ácido','Moderadamente ácido','Ligeramente ácido','Neutro','Ligeramente alcalino','Moderadamente alcalino','Fuertemente alcalino']),
  conductivity:n=>n<1000?'Salinidad despreciable':band(n,[2000,4000,8000,16000],['Muy ligeramente salino','Moderadamente salino','Salino','Fuertemente salino','Muy fuertemente salino']),
  carbonate:n=>n<1?'Sin problemas':n<2?'Problemas ligeros':n<3?'Problemas moderados':'Problemas severos',
  organic_matter:n=>levels(n,2,4), nitrogen:n=>n<.1?'Bajo':n<.2?'Medio':'Alto',
  phosphorus:n=>levels(n,7,14),potassium_available:n=>levels(n,250,600),
  cec:n=>n<10?'Muy pobre':n<15?'Pobre':n<=20?'Medio rico':'Rico',
  calcium_exchangeable:n=>n<2?'Bajo':n<5?'Revisar intervalo sin definir en D26':n<=6?'Medio':'Alto',
  magnesium_exchangeable:n=>levels(n,.5,1),potassium_exchangeable:n=>levels(n,.3,.5),
  sodium_exchangeable:n=>!cec||cec<0?'Revisar CIC':n/cec<.06?'Sin problema de sodio':n/cec<=.15?'Sodio ligeramente elevado':'Suelo sódico',
  aluminium_exchangeable:n=>n===0?'Sin aluminio intercambiable':acidity==null?'Falta acidez intercambiable':acidity<10?'Acidez baja':acidity<=20?'Acidez moderada':'Acidez alta',
 };
 return Object.entries(rules).map(([code,rule])=>{
  const [,label,unit]=coffeeFields.find(f=>f[0]===code)!;
  const value=get(code,unit);
  return {label,unit,value,reading:value==null?'Sin dato único en la unidad indicada':value<0?'Revisar valor':rule(value)};
 });
}

export function sampleAge(sampled:string|null,today:string){
 if(!sampled||sampled>today||!Number.isFinite(Date.parse(sampled)))return 'historical';
 const limit=(months:number)=>{
  const d=new Date(sampled);
  const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+months+1,0));
  end.setUTCDate(Math.min(end.getUTCDate(),d.getUTCDate()));
  return end.toISOString().slice(0,10);
 };
 return today<=limit(12)?'current':today<=limit(18)?'verify':today<=limit(24)?'warning':'historical';
}
export const coffeeSettings=z.object({
 system:z.enum(['chemical','organic']),applications:z.number().int().min(2).max(5),
 years:z.number().int().min(1).max(100),density:z.number().positive().max(100000),target:z.number().int().positive(),
 products:z.array(z.string()).length(3),revision:z.number().int().positive(),
 applied:z.record(z.string(),z.number().finite().nonnegative().max(10000000)).default({}),
 confirm:z.boolean().default(false),publish:z.boolean().default(false),
});
type Settings=z.infer<typeof coffeeSettings>;
// Formula de abonamiento B5:E17. Preserve the non-linear entries for 70 and 200 qq/ha.
export const extraction:Record<number,number[]>={
 10:[21.5,4,42.5],20:[43,8,85],30:[64.5,12,127.5],40:[86,16,170],50:[107.5,20,212.5],
 60:[129,24,255],70:[140.5,28,297.5],80:[172,32,340],90:[193.5,36,382.5],100:[215,40,425],
 110:[236.5,44,467.5],120:[258,48,510],200:[400,52,850.5]
};
// N, P₂O₅, K₂O percentages, followed by number of nutrients for ordering (Fertilizantes U26:W28).
export const products:Record<string,number[]>={
 'Yaramila Hydran':[19,4,19,7],'Molimax frutales':[15,10,25,5],'Compomaster':[15,15,15,3],
 'Guano de isla':[12,11,2,12],'Roca fosfórica':[0,22,.5,2],'Sulfato de potasio':[0,0,50,2],
 'Urea':[46,0,0,1],'Superfosfato triple':[0,46,0,1],'Cloruro de potasio':[0,0,60,1],
 'Sulfato de amonio':[21,0,0,2],'Fosfato diamónico':[18,46,0,2],'Molimax (20-20-20)':[20,20,20,3],
};
export const organic=['Guano de isla','Roca fosfórica','Sulfato de potasio'];
const fail=(message:string):never=>{throw new BadRequestException(message);};
const det=([[a,b,c],[d,e,f],[g,h,i]]:number[][])=>a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);

function blend(settings:Settings,need:number[]){
 const names=[...settings.products];
 if(new Set(names).size!==3||names.some(n=>!Object.hasOwn(products,n)))fail('Selecciona tres fuentes distintas del catálogo.');
 if(settings.system==='organic'&&!organic.every(n=>names.includes(n)))fail('El sistema orgánico exige guano de isla, roca fosfórica y sulfato de potasio.');
 names.sort((a,b)=>products[b][3]-products[a][3]||Math.max(...products[b].slice(0,3))-Math.max(...products[a].slice(0,3)));
 const matrix=names.map(name=>products[name].slice(0,3).map(x=>x/100));
 const divisor=det(matrix);
 const exact=matrix.map((_,i)=>det(matrix.map((row,j)=>j===i?need:row))/divisor);
 const feasible=Math.abs(divisor)>1e-12&&exact.every(v=>v>=-1e-9);
 const remaining=[...need],amounts:Record<string,number>={};
 function add(name:string,amount:number){
  if(amount<1e-8)return;
  amounts[name]=(amounts[name]??0)+amount;
  remaining.forEach((v,j)=>remaining[j]=Math.max(0,v-amount*products[name][j]/100));
 }
 matrix.forEach((row,i)=>add(names[i],feasible?exact[i]:Math.min(...row.map((c,j)=>c>0?remaining[j]/c:Infinity))));
 if(settings.system==='chemical'){
  ['Urea','Superfosfato triple','Cloruro de potasio'].forEach((name,i)=>add(name,remaining[i]*100/products[name][i]));
 }
 return {amounts,remaining:remaining.map(v=>v<1e-6?0:v)};
}

export function coffeeProgram(sample:Row,crop:Row,settings:Settings,today:string){
 if(sample.review_status!=='validated'||sample.revision!==settings.revision||sample.retired_at||
    sample.crop_id!==crop.id||sample.sample_type!=='own'||crop.archived_at||crop.crop_type?.slug!=='cafe')
   fail('Se requiere un análisis propio de café validado y vigente. Actualiza la muestra.');
 if(!['productive','harvest','growing'].includes(crop.stage))fail('Esta etapa no tiene una fórmula de abonamiento habilitada.');
 const age=sampleAge(sample.sampled_on,today);
 if(age==='historical')fail('Verifica la fecha de muestreo. Los análisis de más de 24 meses son históricos.');
 const {target,density,years,applications}=settings;
 if(!extraction[target])fail('Meta sin tabla de extracción.');
 const fields:SoilField[]=sample.validated_parameters??[];
 const get=(code:string)=>measuredField(fields,code,coffeeFields.find(f=>f[0]===code)![2]);
 const required=['ph','organic_matter','phosphorus','potassium_available','cec','bulk_density','calcium_exchangeable','magnesium_exchangeable'];
 if((get('ph')??7)<7)required.push('aluminium_exchangeable');
 const missing=required.filter(k=>get(k)==null||get(k)!<0);
 if((get('nitrogen')??get('nitrogen_calculated')??-1)<0)missing.push('nitrogen');
 if(missing.length)fail('Revisa los valores y unidades de '+missing.map(k=>coffeeFields.find(f=>f[0]===k)?.[1]).join(', '));
 const area=Number(crop.area_ha),altitude=sample.altitude_m;
 if(!(area>0&&sample.depth_cm>0&&get('bulk_density')!>0&&get('cec')!>0)||altitude==null||sample.latitude==null||sample.longitude==null)
  fail('Verifica superficie, profundidad, densidad aparente, CIC, coordenadas y altitud de la muestra.');
 if(!sample.source||!sample.sample_code||get('organic_matter')!>100||get('ph')!>9)fail('Revisa la identificación y los valores del análisis.');
 const mass=10000*sample.depth_cm/100*get('bulk_density')!*1000;
 const mineralization=get('ph')!-.5-altitude*.002;
 if(mineralization<=0)fail('Coeficiente de mineralización fuera del rango operativo.');
 const available=[mass*get('organic_matter')!*.045/100*mineralization/100*.4*.7,
   mass*get('phosphorus')!/1e6*2.29*.2*.25,mass*get('potassium_available')!/1e6*1.204*.4*.7];
 const need=extraction[target].map((v,i)=>i===2&&get('potassium_available')!<250?v:Math.max(0,v-available[i])/[.7,.25,.55][i]);
 const credited=[0,0,0];
 const supplements=['Magnocal','Ulexita','Sulfato de cobre','Sulfato de zinc'];
 for(const [name,kg] of Object.entries(settings.applied)){
  if(supplements.includes(name))continue;
  if(!Object.hasOwn(products,name))fail('Verifica la composición del producto aplicado.');
  credited.forEach((n,i)=>credited[i]=n+kg/area*products[name][i]/100);
 }
 const balance=need.map((n,i)=>Math.max(0,n-credited[i]));
 const {amounts,remaining}=blend(settings,balance);
 const excess=need.some((n,i)=>credited[i]>n+1e-6);
 let supplementExcess=false;
 const rows:{name:string;kgHa:number;kgPlot:number;kgEach:number;gramsPlant:number;rounds:number}[]=[];
 function line(name:string,kgHa:number,rounds:number){
  if(supplements.includes(name)){
   kgHa-=(settings.applied[name]??0)/area;
   if(kgHa< -1e-6)supplementExcess=true;
  }
  if(kgHa>1e-8)rows.push({name,kgHa,kgPlot:kgHa*area,kgEach:kgHa*area/rounds,gramsPlant:kgHa*1000/density/rounds,rounds});
 }
 for(const [name,kg] of Object.entries(amounts))line(name,kg,applications);
 // Recomendación C12:C16. D16 has no matching magnesium sulfate row in the lookup table.
 const trace=years>4?[1,1.5,1.8,2.1,2.4,2.7,3,3.3,3.6,3.9,4.2,4.5,7.5][Object.keys(extraction).indexOf(String(target))]:[.1,.2,.46,.4][years-1]*density/1000;
 line('Magnocal',years>4?2*target:[0,10,28,50][years-1]*density/1000,1);
 line('Ulexita',years>4?target:[0,4,8,8][years-1]*density/1000,years===3?applications-1:years>=4?applications:1);
 line('Sulfato de cobre',trace,1);
 line('Sulfato de zinc',trace,1);
 const warnings=['Calcio (Cálculos H42) y sulfato de magnesio (Recomendación D16) requieren revisión independiente.'];
 if(excess||supplementExcess)warnings.push('Hay aportes superiores al programa. Revisa los excesos antes de continuar.');
 if(age!=='current')warnings.push(age==='verify'?'Más de 12 meses. Verifica el historial de manejo.':'Más de 18 meses. Verifica el manejo y programa un nuevo análisis.');
 if(remaining.some(Boolean))warnings.push('Queda un déficit sin cubrir. No se han añadido fuentes incompatibles.');
 return {version:'AgroCIC 1.9.0',mass,mineralization,available,need,credited,balance,remaining,rows,warnings,applications,system:settings.system,
  area,density,target,years,stage:crop.stage,readings:soilReadings(fields)};
}
