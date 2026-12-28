import {coffee191Targets,coffee191Organic,coffee191Names} from './coffee-191-catalog.ts';
export type PlanChatValues=Record<string,string>;
export type AnswerOption={value:string;label:string};
export type PlanQuestion={
  key:string; prompt:string; type:"number"|"text"|"date"|"choice"|"age"|"notes"|"sources"|"prior";
  hint?:string; min?:number; max?:number; step?:string; options?:AnswerOption[]; unit?:string;
};
export const planQuestions:PlanQuestion[]=[
  {key:"area_ha",prompt:"¿Cuántas hectáreas tiene tu parcela?",type:"number",min:0.0001,max:10000000,step:"0.0001",unit:"ha"},
  {key:"variety",prompt:"¿Qué variedad de café cultivas?",type:"text",hint:"Por ejemplo, Catimor o Caturra."},
  {key:"age",prompt:"¿Qué edad tiene tu cafetal?",type:"age",min:0,step:"1"},
  {key:"terrain",prompt:"¿Cómo es el terreno de tu parcela?",type:"text",hint:"Por ejemplo, plano o pendiente moderada."},
  {key:"stage",prompt:"¿En qué etapa está tu cultivo ahora?",type:"choice",options:[
    {value:"nursery",label:"Vivero"},{value:"growing",label:"Crecimiento"},{value:"productive",label:"Productivo"},{value:"harvest",label:"Cosecha"},{value:"unknown",label:"No estoy seguro"}]},
  {key:"fertilization_mode",prompt:"¿Cómo piensas fertilizar tu cultivo?",type:"choice",options:[
    {value:"chemical",label:"Convencional"},{value:"organic",label:"Orgánica"},{value:"",label:"Todavía no lo sé"}]},
  {key:"plants_per_ha",prompt:"¿Cuántas plantas tienes por hectárea?",type:"number",min:1,step:"1",unit:"plantas/ha"},
  {key:"target_yield_qq_ha",prompt:"¿Cuál es tu meta de producción por hectárea?",type:"choice",options:coffee191Targets.map(n=>({value:String(n),label:n+" qq/ha"})),unit:"qq/ha",hint:"Elige una meta de la tabla oficial."},
  {key:"transplanted_on",prompt:"¿Cuándo trasplantaste el café?",type:"date"},
  {key:"application_history",prompt:"¿Ya fertilizaste en esta campaña?",type:"choice",options:[
    {value:"none",label:"Todavía no"},{value:"previous",label:"Sí, quiero continuar"},{value:"",label:"Por confirmar"}]},
  {key:"last_application",prompt:"¿Cuándo fue la última vez que fertilizaste?",type:"date",hint:"Puede ser de una campaña anterior. Si no recuerdas, puedes omitirla."},
  {key:"last_preflowering_on",prompt:"¿Cuándo observaste la última prefloración?",type:"date",hint:"Si no corresponde o no recuerdas, puedes omitirla."},
  {key:"goal",prompt:"¿Qué nombre quieres darle a tu plan?",type:"text"},
  {key:"notes",prompt:"¿Hay algo más que quieras contarme sobre tu cultivo?",type:"notes",hint:"Puedes agregar cualquier detalle."},
  {key:"application_count",prompt:"¿Cuántos abonamientos harás en toda la campaña?",type:"choice",options:[2,3,4,5].map(n=>({value:String(n),label:n===3?"3 · recomendado":String(n)}))},
  {key:"fertilizer_sources",prompt:"¿Qué fertilizantes tienes disponibles?",type:"sources"},
  {key:"applied_fertilizers",prompt:"¿Qué fertilizantes aplicaste anteriormente en esta campaña?",type:"prior"},
];
export const valueKeys=[...planQuestions.map(q=>q.key),"age_unit","stage_questionnaire_id","completed_applications"];
const stringValue=(value:unknown)=>value==null?"":String(value);
const dateValue=(value:unknown)=>stringValue(value).slice(0,10);
export function initialPlanChat(crop:Record<string,unknown>,previous?:Record<string,any>):PlanChatValues {
  const d=previous?.details??{};
  const stage=planQuestions.find(q=>q.key==="stage")?.options?.some(o=>o.value===crop.stage)?stringValue(crop.stage):"unknown";
  return {
    area_ha:stringValue(crop.area_ha),variety:stringValue(crop.variety||d.variety),
    age:stringValue(d.age_months!=null&&Number(d.age_months)>0&&Number(d.age_months)%12===0?Number(d.age_months)/12:d.age_months),
    age_unit:d.age_months!=null&&Number(d.age_months)>0&&Number(d.age_months)%12===0?"years":"months",terrain:stringValue(d.terrain),
    stage,fertilization_mode:stringValue(d.fertilization_mode),
    plants_per_ha:stringValue(d.plants_per_ha),target_yield_qq_ha:coffee191Targets.includes(Number(d.target_yield_qq_ha))?stringValue(d.target_yield_qq_ha):"",
    transplanted_on:dateValue(d.transplanted_on),application_history:stringValue(d.application_history),
    last_application:dateValue(d.last_application),last_preflowering_on:dateValue(d.last_preflowering_on),
    goal:stringValue(d.goal||d.objective||"Plan de fertilización"),
    notes:stringValue(previous?.notes),stage_questionnaire_id:stringValue(d.stage_questionnaire_id),
    application_count:stringValue(d.application_count),fertilizer_sources:JSON.stringify(d.fertilizer_sources??[]),applied_fertilizers:JSON.stringify(d.applied_fertilizers??[]),completed_applications:stringValue(d.completed_applications),
  };
}
export function answerText(question:PlanQuestion,values:PlanChatValues):string {
  const value=values[question.key]??"";
  const choice=question.options?.find(option=>option.value===value);
  if(choice)return choice.label;
  if(question.type==="sources"){if(values.fertilization_mode==="organic")return coffee191Organic.join(", ");try{return JSON.parse(value||"[]").filter(Boolean).join(", ")||"Por confirmar"}catch{return "Por confirmar"}}
  if(question.type==="prior"){if(values.application_history!=="previous")return "No corresponde";try{return JSON.parse(value||"[]").map((r:{name:string;kg:number})=>r.name+": "+r.kg+" kg").join(", ")||"Por confirmar"}catch{return "Por confirmar"}}
  if(!value)return "Sin registrar";
  if(question.type==="date")return /^\d{4}-\d{2}-\d{2}$/.test(value)?value.split("-").reverse().join("/"):value;
  if(question.type==="age")return value+" "+(values.age_unit==="years"?"años":"meses");
  return value+(question.unit?" "+question.unit:"");
}
export function updatePlanAnswer(values:PlanChatValues,key:string,value:string):PlanChatValues {
  return {...values,[key]:value,...(key==="stage"&&values.stage!==value?{stage_questionnaire_id:""}:{}),...(key==="fertilization_mode"&&values.fertilization_mode!==value?{fertilizer_sources:"[]"}:{}),...(key==="application_history"&&value!=="previous"?{applied_fertilizers:"[]",completed_applications:""}:{})};
}
// Resume a saved plan at the first missing 1.9.1 field; never replace legacy values by guessing.
export function nextIncompletePlanStep(v:PlanChatValues,start=0):number{
 const positive=(s:string)=>Number.isFinite(Number(s))&&Number(s)>0;
 const ageMonths=Number(v.age)*(v.age_unit==="years"?12:1);
 let sources:string[]=[];let applied:Array<{name:string;kg:number}>=[];
 try{sources=JSON.parse(v.fertilizer_sources||"[]");if(!Array.isArray(sources))sources=[]}catch{}
 try{applied=JSON.parse(v.applied_fertilizers||"[]");if(!Array.isArray(applied))applied=[]}catch{}
 const needed:Record<string,boolean>={
  area_ha:!positive(v.area_ha),age:!Number.isFinite(ageMonths)||ageMonths<12||ageMonths>=252,
  stage:!["productive","harvest","growing","nursery"].includes(v.stage),
  fertilization_mode:!["chemical","organic"].includes(v.fertilization_mode),
  plants_per_ha:!positive(v.plants_per_ha)||Number(v.plants_per_ha)>100000,
  target_yield_qq_ha:!coffee191Targets.includes(Number(v.target_yield_qq_ha)),
  application_history:!["none","previous"].includes(v.application_history),
  application_count:![2,3,4,5].includes(Number(v.application_count)),
  fertilizer_sources:v.fertilization_mode==="chemical"&&(sources.length!==3||new Set(sources).size!==3||sources.some((name,i)=>!coffee191Names[i].includes(name))),
  applied_fertilizers:v.application_history==="previous"&&(!Number.isInteger(Number(v.completed_applications))||Number(v.completed_applications)<1||Number(v.completed_applications)>=Number(v.application_count)||!applied.length||applied.some(a=>!a?.name||!Number.isFinite(Number(a.kg))||Number(a.kg)<=0)),
 };
 return planQuestions.findIndex((q,i)=>i>=start&&needed[q.key]===true);
}
export function planDraftKey(userId:string,cropId:string,basePlanId:string):string {
  return "agrocic.plan-chat.v1."+JSON.stringify([userId,cropId,basePlanId]);
}
export function isPlanDraftForParcel(key:string,userId:string,cropId:string):boolean {
  const prefix="agrocic.plan-chat.v1.";
  if(!key.startsWith(prefix))return false;
  try{const parsed=JSON.parse(key.slice(prefix.length));return Array.isArray(parsed)&&parsed[0]===userId&&parsed[1]===cropId;}
  catch{return false;}
}
export type PlanChatDraft={version:1;step:number;values:PlanChatValues;recordId:string};
export function readPlanDraft(raw:string|null,defaults:PlanChatValues,fallbackId:string,initialStep=0,resumeMissing=initialStep>0):PlanChatDraft {
  const fallback:PlanChatDraft={version:1,step:initialStep,values:defaults,recordId:fallbackId};
  try{
    const d=JSON.parse(raw??"null");
    if(d?.version!==1||!Number.isInteger(d.step)||d.step<0||d.step>planQuestions.length||!d.values||typeof d.values!=="object")return fallback;
    const values={...defaults};
    for(const k of valueKeys)if(typeof d.values[k]==="string"&&d.values[k].length<=10000)values[k]=d.values[k];
    for(const q of planQuestions)if(q.options&&!q.options.some(o=>o.value===values[q.key]))values[q.key]=defaults[q.key];
    if(!["months","years"].includes(values.age_unit))values.age_unit="months";
    const recordId=typeof d.recordId==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d.recordId)?d.recordId:fallbackId;
    const earliest=resumeMissing?nextIncompletePlanStep(values):-1;
    return {version:1,step:earliest>=0&&earliest<d.step?earliest:d.step,values,recordId};
  }catch{return fallback;}
}
