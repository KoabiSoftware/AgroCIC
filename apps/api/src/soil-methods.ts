import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export function checked<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.slice(0,6)
    .map(issue => `${issue.path.join('.') || 'Formulario'}: ${issue.message}`).join('; '));
  return parsed.data;
}

export const number = z.number().finite();
const key = z.string().regex(/^[a-z][a-z0-9_]{0,59}$/);
const unit = z.string().trim().min(1).max(40);
const criteriaLimits = z.object({max_km:number.positive(),max_altitude_m:number.nonnegative()});
const referenceCriteria = z.object({
  strong:criteriaLimits, weak:criteriaLimits.optional(), weak_behavior:z.enum(['warn_and_calculate','warn_only']).optional(),
  max_age_days:z.number().int().positive(), required_fields:z.array(z.object({code:key,unit})).min(1).max(60),
  excluded_departments:z.array(z.string().trim().min(1).max(100)).max(30).default([]),
}).refine(value => !value.weak || !!value.weak_behavior && value.weak.max_km >= value.strong.max_km &&
  value.weak.max_altitude_m >= value.strong.max_altitude_m, 'Define el comportamiento débil y límites mayores o iguales a los de una referencia representativa.');

export const soilField = z.object({
  code:key.optional(),label:z.string().trim().min(1).max(120),value:z.union([number,z.string().trim().min(1).max(160),z.null()]),
  unit,table:z.string().trim().min(1).max(250),kind:z.enum(['reported','calculated','interpretation']).default('reported'),
});
export type SoilField = z.infer<typeof soilField>;
const operation = z.enum(['add','subtract','multiply','divide','min','max']);
export const methodDraft = z.object({
  version:z.string().trim().min(1).max(80),crop_type_id:z.uuid(),modality:z.enum(['organic','chemical']),
  previous_version_id:z.uuid().nullish(),justification:z.string().trim().min(5).max(2000),
  definition:z.object({
    inputs:z.array(z.object({key,unit,from:z.enum(['soil','parcel']),field:key})).min(1).max(60),
    constants:z.array(z.object({key,unit,value:number,note:z.string().trim().min(1).max(250)})).max(100),
    operations:z.array(z.object({key,unit,operation,left:key,right:key,output:z.boolean().default(false)})).min(1).max(180),
    conditions:z.array(z.object({key,min:number.optional(),max:number.optional(),reason:z.string().trim().min(1).max(250)})).max(30).default([]),
    interpretations:z.array(z.object({key,lower_exclusive:number.optional(),upper_inclusive:number.optional(),label:z.string().trim().min(1).max(120)})).max(80).default([]),
    stages:z.array(z.string().trim().min(1).max(40)).max(20).default([]),
    references:referenceCriteria.nullish(),
    examples:z.array(z.object({name:z.string().trim().min(1).max(100),input:z.record(key,number),expected:z.record(key,number),tolerance:number.nonnegative().max(1)})).min(1).max(30),
  }),
});
export type Method = z.infer<typeof methodDraft>['definition'];
export type Criteria = z.infer<typeof referenceCriteria>;
export const parcelVariables: Record<string,string> = {area_ha:'ha',density_plants_ha:'plantas/ha',altitude_m:'m',target_yield_qq_ha:'qq/ha'};

export function verifyMethod(method: Method) {
  const keys=new Set<string>();
  for (const row of [...method.inputs,...method.constants,...method.operations]) {
    if (keys.has(row.key)) throw new BadRequestException(`Variable repetida: ${row.key}.`);
    if ('from' in row && row.from==='parcel' && parcelVariables[row.field]!==row.unit) {
      throw new BadRequestException(`Variable de parcela o unidad incompatible: ${row.field}.`);
    }
    if ('operation' in row && (!keys.has(row.left) || !keys.has(row.right))) {
      throw new BadRequestException(`Los operandos de ${row.key} deben estar definidos en filas anteriores.`);
    }
    keys.add(row.key);
  }
  for (const condition of method.conditions) {
    if (!keys.has(condition.key) || (condition.min==null && condition.max==null) || (condition.min??-Infinity)>(condition.max??Infinity)) {
      throw new BadRequestException('Revisa los límites y la variable de la condición.');
    }
  }
  for (const range of method.interpretations) {
    if (!keys.has(range.key) || (range.lower_exclusive??-Infinity)>=(range.upper_inclusive??Infinity))
      throw new BadRequestException('Revisa los intervalos de interpretación.');
    if (method.interpretations.some(other=>other!==range && other.key===range.key &&
      Math.max(range.lower_exclusive??-Infinity,other.lower_exclusive??-Infinity)<Math.min(range.upper_inclusive??Infinity,other.upper_inclusive??Infinity)))
      throw new BadRequestException(`Los intervalos de ${range.key} se superponen.`);
  }
  if (!method.operations.some(row=>row.output)) throw new BadRequestException('Marca al menos una operación como resultado.');
  return method;
}

export function runMethod(method: Method, inputs: Record<string,number | null | undefined>) {
  const values = new Map<string,number>();
  const missing:string[]=[];
  for (const input of method.inputs) {
    const value=inputs[input.key];
    if (value==null || !Number.isFinite(value)) missing.push(`${input.key} (${input.unit})`);
    else values.set(input.key,value);
  }
  if (missing.length) return {result:null,missing};
  for (const item of method.constants) values.set(item.key,item.value);
  const result: Record<string,{value:number;unit:string}> = Object.create(null);
  for (const row of method.operations) {
    const a=values.get(row.left)!;
    const b=values.get(row.right)!;
    const value = {add:()=>a+b,subtract:()=>a-b,multiply:()=>a*b,divide:()=>a/b,min:()=>Math.min(a,b),max:()=>Math.max(a,b)}[row.operation]();
    if (!Number.isFinite(value)) return {result:null,missing:[`Operación ${row.key}: revisa el divisor o el rango.`]};
    values.set(row.key,value);
    if (row.output) result[row.key]={value,unit:row.unit};
  }
  const invalid=method.conditions.filter(rule=>values.get(rule.key)!<(rule.min??-Infinity) || values.get(rule.key)!>(rule.max??Infinity));
  if (invalid.length) return {result:null,missing:invalid.map(rule=>rule.reason)};
  const interpretations=method.interpretations.filter(rule=>values.get(rule.key)!>(rule.lower_exclusive??-Infinity)
    && values.get(rule.key)!<=(rule.upper_inclusive??Infinity)).map(rule=>({key:rule.key,label:rule.label}));
  return {result,missing,interpretations};
}

export function methodChecks(method: Method, previous?: Method) {
  const cases=method.examples.map(example=>{
    const next=runMethod(method,example.input);
    const before=previous ? runMethod(previous,example.input) : null;
    const outputs=Object.keys(next.result ?? {});
    const passed=outputs.length>0 && outputs.length===Object.keys(example.expected).length &&
      outputs.every(output=>Object.hasOwn(example.expected,output) && Math.abs(next.result![output].value-example.expected[output])<=example.tolerance);
    return {name:example.name,input:example.input,expected:example.expected,before,next,passed};
  });
  return {passed:cases.every(example=>example.passed),cases};
}

export function measuredField(fields: SoilField[], code: string, unit: string) {
  const matches=fields.filter(field=>field.code===code && field.unit===unit && field.kind!=='interpretation' && typeof field.value==='number');
  return matches.length===1 ? matches[0].value as number : null;
}

type Point = {latitude:number|null;longitude:number|null;altitude_m:number|null};
export type Reference = Point & {id:string;revision:number;sampled_on:string|null;fields:SoilField[];department?:string|null};
export function regionalTier(km:number,altitude:number){
  return km<=5&&altitude<=50?1:km<=10&&altitude<=100?2:km<=15&&altitude<=200?3:0;
}
export function chooseReference(point:Point, candidates: Reference[], criteria: Criteria | undefined | null, date: string) {
  if (!criteria) return {status:'pending_criteria' as const};
  if (point.latitude==null || point.longitude==null || point.altitude_m==null) return {
    status:'missing_data' as const,missing:[...(point.latitude==null || point.longitude==null ? ['Ubicación de la parcela'] : []),
      ...(point.altitude_m==null ? ['Altitud de la parcela'] : [])],
  };
  const rad=Math.PI/180;
  const ranked=candidates.flatMap(item=>{
    if (!item.sampled_on || item.altitude_m==null || item.latitude==null || item.longitude==null) return [];
    const age=(Date.parse(date)-Date.parse(item.sampled_on))/86_400_000;
    if (!Number.isFinite(age) || age<0 || age>criteria.max_age_days || criteria.excluded_departments.some(value=>normalized(value)===normalized(item.department??'')) ||
      criteria.required_fields.some(field=>measuredField(item.fields,field.code,field.unit)==null)) return [];
    const a=Math.sin((item.latitude-point.latitude!)*rad/2)**2 + Math.cos(point.latitude!*rad)*Math.cos(item.latitude*rad)*Math.sin((item.longitude-point.longitude!)*rad/2)**2;
    const km=12742.0176*Math.asin(Math.sqrt(Math.min(1,a)));
    const difference=Math.abs(item.altitude_m-point.altitude_m!);
    const tier=regionalTier(km,difference);
    if(!tier)return [];
    const eligible=tier===1 && km<=criteria.strong.max_km && difference<=criteria.strong.max_altitude_m;
    const weak=criteria.weak && km<=criteria.weak.max_km && difference<=criteria.weak.max_altitude_m;
    return eligible || weak || (km<=criteria.strong.max_km && difference<=criteria.strong.max_altitude_m) ? [{item,km,difference,eligible,tier}] : [];
  }).sort((a,b)=>Number(b.eligible)-Number(a.eligible) || a.tier-b.tier || a.km-b.km || a.difference-b.difference || a.item.id.localeCompare(b.item.id));
  const best=ranked[0];
  if (!best) return {status:'no_reference' as const};
  return {status:best.eligible ? 'reference' as const : 'weak_reference' as const,
    item:best.item, distance_km:best.km, difference_m:best.difference, tier:best.tier,can_calculate:best.tier<3 && (best.eligible || criteria.weak_behavior==='warn_and_calculate')};
}

export const normalized = (value:string) => value.trim().toLowerCase().normalize('NFC').replace(/[áéíóúü]/g,v=>'aeiouu'['áéíóúü'.indexOf(v)]).replace(/\s+/g,' ');
