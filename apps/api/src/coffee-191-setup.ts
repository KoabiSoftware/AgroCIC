import {coffee191Names,coffee191Targets} from './coffee-191-catalog';
export function coffee191PlanFields(d:Record<string,any>):string[]{
 const gaps:string[]=[];
 const validNum=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>0;
 if(!validNum(d.age_months)||d.age_months<12||d.age_months>=252)gaps.push('edad de la plantación');
 if(!validNum(d.plants_per_ha)||d.plants_per_ha>100000)gaps.push('densidad');
 if(!coffee191Targets.includes(d.target_yield_qq_ha))gaps.push('meta de producción de la tabla oficial');
 if(!['chemical','organic'].includes(d.fertilization_mode))gaps.push('tipo de fertilización');
 if(![2,3,4,5].includes(d.application_count))gaps.push('número de abonamientos');
 if(d.fertilization_mode==='chemical'&&(!Array.isArray(d.fertilizer_sources)||d.fertilizer_sources.length!==3||new Set(d.fertilizer_sources).size!==3||d.fertilizer_sources.some((n:unknown,i:number)=>typeof n!=='string'||!coffee191Names[i].includes(n))))gaps.push('tres fuentes de fertilizantes');
 if(!['none','previous'].includes(d.application_history))gaps.push('confirmar si ya abonaste');
 if(d.application_history==='previous'&&(!Array.isArray(d.applied_fertilizers)||!d.applied_fertilizers.length||d.applied_fertilizers.some((a:any)=>!a||typeof a.name!=='string'||!a.name||!validNum(a.kg))||!Number.isInteger(d.completed_applications)||d.completed_applications<1||d.completed_applications>=d.application_count))gaps.push('fertilizantes, cantidades y número de abonamientos anteriores');
 return gaps;
}
