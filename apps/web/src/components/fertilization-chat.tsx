"use client";
import "./fertilization-chat.css";
import {useContext,useEffect,useRef,useState,type FormEvent} from "react";
import {CheckCircle2,ChevronLeft,WifiOff} from "lucide-react";
import {AssistantAvatar} from "./apply-conversation";
import {TypingBubble,ApplyHistoryContext,type ChatHistoryLine} from "./assistant-sequence";
import {coffee191Names,coffee191Organic} from "@/lib/coffee-191-catalog";
import type {Crop,Row} from "@/lib/types";
import {answerText,initialPlanChat,nextIncompletePlanStep,planDraftKey,planQuestions,readPlanDraft,updatePlanAnswer,valueKeys,type PlanChatDraft} from "@/lib/fertilization-chat";

const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Lima",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());

export function FertilizationChat({crop,previous,userId,recordId,busy,onClose,onSubmit,inline=false,phGuidance}:{
  crop:Crop;previous?:Row;userId:string;recordId:string;busy:boolean;onClose:()=>void;onSubmit:(event:FormEvent<HTMLFormElement>)=>Promise<boolean>;inline?:boolean;phGuidance?:Row|null;
}){
  const [storageKey]=useState(()=>planDraftKey(userId,crop.id,previous?.id??"new"));
  const [initial]=useState(()=>initialPlanChat({...crop},previous));
  const [startStep]=useState(()=>previous?nextIncompletePlanStep(initial):-1);
  const upgrading=startStep>=0;
  const [draft,setDraft]=useState<PlanChatDraft>(()=>readPlanDraft(null,initial,recordId,Math.max(0,startStep),upgrading));
  const [typing,setTyping]=useState(true);
  const [online,setOnline]=useState(true);
  const [localSaved,setLocalSaved]=useState(true);
  const [sending,setSending]=useState(false);
  const completed=useRef(false);
  const sources=(()=>{try{const a=JSON.parse(draft.values.fertilizer_sources||"[]");return Array.isArray(a)?a:[]}catch{return []}})();
  const applied:Array<{name:string;kg:string|number}>=(()=>{try{const a=JSON.parse(draft.values.applied_fertilizers||"[]");return Array.isArray(a)?a:[]}catch{return []}})();
  const phKey=(name:string)=>name.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu,"").replace(/[^a-z0-9]/g,"").replace("sullfato","sulfato");
  const phFit=(name:string)=>phGuidance?.products?.find((item:Row)=>phKey(item.name)===phKey(name))?.fit;
  const phLabel=(name:string)=>phFit(name)==="no"?" · no recomendado":phFit(name)==="caution"?" · con cuidado":phFit(name)==="review"?" · verificar":phFit(name)==="yes"?" · compatible":"";
  const priorNames=[...new Set([...coffee191Names.flat(),"Magnocal","Ulexita","Sulfato de Cobre","Sulfato de Zinc","Sulfato de Manganeso"])];
  const viewport=useRef<HTMLDivElement>(null);
  const editor=useRef<HTMLDivElement>(null);
  const question=planQuestions[draft.step];
  const recordTranscript=useContext(ApplyHistoryContext);
  useEffect(()=>{
    if(!recordTranscript)return;
    const lines:ChatHistoryLine[]=[];
    for(const q of planQuestions.slice(0,draft.step)){
      lines.push({side:"bot",text:q.prompt},{side:"farmer",text:answerText(q,draft.values)});
    }
    if(question&&!typing)lines.push({side:"bot",text:question.prompt});
    recordTranscript(lines);
  },[draft.step,draft.values,question,typing,recordTranscript]);
  const save=(next:PlanChatDraft)=>{
    setDraft(next);
    try{localStorage.setItem(storageKey,JSON.stringify(next));setLocalSaved(true);}
    catch{setLocalSaved(false);}
  };
  const setValue=(key:string,value:string)=>save({...draft,values:updatePlanAnswer(draft.values,key,value)});
  useEffect(()=>{
    try{setDraft(readPlanDraft(localStorage.getItem(storageKey),initial,recordId,Math.max(0,startStep),upgrading));}
    catch{setLocalSaved(false);}
  },[storageKey,initial,recordId,startStep,upgrading]);
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine);
    update();
    window.addEventListener("online",update);window.addEventListener("offline",update);
    return ()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);};
  },[]);
  useEffect(()=>{
    setTyping(true);
    const timer=window.setTimeout(()=>setTyping(false),window.matchMedia("(prefers-reduced-motion: reduce)").matches?0:650);
    return ()=>window.clearTimeout(timer);
  },[draft.step]);
  useEffect(()=>{
    const el=inline?viewport.current?.closest(".apply-chat-transcript"):viewport.current;if(el&&(!inline||(el as HTMLElement).dataset.followLatest!=="false"))el.scrollTop=el.scrollHeight;
  },[draft.step,typing,inline]);
  const advance=(chosen?:string)=>{
    if(!question||typing||busy||sending)return;
    if(chosen===undefined&&editor.current&&Array.from(editor.current.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>("input,textarea,select")).some(el=>!el.reportValidity()))return;
    let values=chosen===undefined?draft.values:updatePlanAnswer(draft.values,question.key,chosen);
    if(question.type==="sources"&&values.fertilization_mode==="organic")values={...values,fertilizer_sources:JSON.stringify(coffee191Organic)};
    if(question.type==="prior"&&values.application_history==="previous"&&chosen===undefined){try{values={...values,applied_fertilizers:JSON.stringify(applied.filter(a=>a.name&&Number(a.kg)>0).map(a=>({name:a.name,kg:Number(a.kg)})))};}catch{}}
    if(question.type==="prior"&&chosen==="[]")values={...values,completed_applications:""};
    setTyping(true);
    let next=draft.step+1;if(upgrading){const missing=nextIncompletePlanStep(values,next);next=missing<0?planQuestions.length:missing;}else if(planQuestions[next]?.type==="prior"&&values.application_history!=="previous")next++;
    if(next>=planQuestions.length&&!planQuestions.find(q=>q.key==='target_yield_qq_ha')?.options?.some(o=>o.value===values.target_yield_qq_ha))next=planQuestions.findIndex(q=>q.key==='target_yield_qq_ha');
    save({...draft,values,step:Math.min(planQuestions.length,next)});
  };
  const back=(step:number)=>{if(planQuestions[step]?.type==="prior"&&draft.values.application_history!=="previous")step--;if(step!==draft.step)setTyping(true);save({...draft,step:Math.max(0,step)});};
  const final=!question;
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(!final){advance();return;}
    if(!online||busy||sending||completed.current)return;
    if(!planQuestions.find(q=>q.key==='target_yield_qq_ha')?.options?.some(o=>o.value===draft.values.target_yield_qq_ha)){back(planQuestions.findIndex(q=>q.key==='target_yield_qq_ha'));return;}
    setSending(true);
    try{
      if(await onSubmit(event)){
        completed.current=true;
        try{localStorage.removeItem(storageKey);}catch{}
      }
    }finally{setSending(false);}
  };
  return <form className={"plan-chat"+(inline?" plan-chat-inline":"")} onSubmit={submit}>
    {valueKeys.map(key=><input key={key} type="hidden" name={key} value={draft.values[key]??""}/>)}
    <input type="hidden" name="plan_record_id" value={draft.recordId}/>
    {!inline&&<header className="plan-chat-header">
      <AssistantAvatar/>
      <div><strong>Asistente de campo</strong></div>
      <span className="plan-chat-count">{Math.min(draft.step+1,planQuestions.length)} de {planQuestions.length}</span>
    </header>}
    {inline&&<small className="plan-chat-count">Pregunta {Math.min(draft.step+1,planQuestions.length)} de {planQuestions.length}</small>}
    <div className="plan-chat-progress" role="progressbar" aria-label="Avance del plan" aria-valuemin={0} aria-valuemax={planQuestions.length} aria-valuenow={draft.step}><span style={{width:(draft.step/planQuestions.length*100)+"%"}}/></div>
    {(!online||!localSaved)&&<div className="plan-chat-status" role="status">
      {!online?<><WifiOff size={15}/> Sin conexión. {localSaved?"Borrador guardado en este dispositivo.":"No se pudo guardar el borrador."}</>:"No se pudo guardar el borrador. Mantén abierto el formulario."}
    </div>}
    <div className="plan-chat-transcript" ref={viewport} role="log" aria-label="Conversación del plan">
      <div className="plan-chat-bubble bot"><strong>{inline?"Preparemos tu plan":"¡Hola!"}</strong><p>{upgrading?"Tus respuestas anteriores se conservan. Completemos únicamente los datos que faltan.":"Te haré unas preguntas cortas. Si no sabes algo, puedes dejarlo para después."}</p></div>
      {planQuestions.slice(0,draft.step).map((q,index)=><div className="plan-chat-turn" key={q.key}>
        <div className="plan-chat-bubble bot">{q.prompt}</div>
        <div className="plan-chat-bubble farmer"><span>{answerText(q,draft.values)}</span><button type="button" className="plan-chat-edit" disabled={busy||sending} onClick={()=>back(index)} aria-label={"Editar: "+q.prompt}>Editar</button></div>
      </div>)}
      {typing?<TypingBubble/>:question?<div className="plan-chat-bubble bot" key={question.key}><strong>{question.prompt}</strong>{question.hint&&<p>{question.hint}</p>}</div>:<div className="plan-chat-bubble bot"><CheckCircle2 size={19}/><strong>¡Ya tenemos tus datos!</strong><p>Revisa tus respuestas y guarda la configuración. AgroCIC usará tu información y las referencias disponibles. Subir un análisis de suelo propio es opcional.</p></div>}
    <div className="plan-chat-composer">
      {!typing&&question&&<div ref={editor} className="plan-chat-editor plan-chat-bubble bot">
        {question.type==="sources"?<div className="plan-chat-inputs plan-chat-source-fields">{draft.values.fertilization_mode==="organic"?<><p>Fuentes orgánicas registradas: {coffee191Organic.join(", ")}. El equipo está preparando la fórmula orgánica independiente; tus datos se guardarán.</p><button type="button" className="button button-green" onClick={()=>advance()}>Confirmar</button></>:draft.values.fertilization_mode==="chemical"?<>{phGuidance?.ph!=null&&phGuidance?.band!=="undetermined"&&<small>pH {Number(phGuidance.ph).toLocaleString("es-PE")} ({phGuidance.basis==="own"?"análisis propio":"referencia regional"}). Las opciones indican compatibilidad general según la guía oficial.</small>}{coffee191Names.map((group,i)=><label key={i}>{["Fuente nitrogenada","Fuente fosforada","Fuente potásica"][i]}<select value={sources[i]||""} onChange={e=>setValue("fertilizer_sources",JSON.stringify(Array.from({length:3},(_,j)=>i===j?e.target.value:sources[j]||"")))}><option value="">Elegir</option>{group.map(n=><option key={n} value={n}>{n}{phLabel(n)}</option>)}</select></label>)}<button type="button" className="button button-green" disabled={sources.length!==3||sources.some((n:string)=>!n)||new Set(sources).size!==3} onClick={()=>advance()}>Confirmar</button><button type="button" className="plan-chat-skip" onClick={()=>advance("[]")}>Elegir después</button></>:<button type="button" className="button button-green" onClick={()=>advance("[]")}>Elegir después</button>}</div>:question.type==="prior"?<div className="plan-chat-inputs plan-chat-prior-fields"><label>Abonamientos ya realizados<input type="number" min={1} max={Math.max(1,Number(draft.values.application_count||5)-1)} value={draft.values.completed_applications} onChange={e=>setValue("completed_applications",e.target.value)}/></label><small>Registra kg reales aplicados en toda la parcela, por producto.</small>{applied.map((a,i)=><div key={i}><select aria-label={"Fertilizante aplicado "+(i+1)} value={a.name} onChange={e=>setValue("applied_fertilizers",JSON.stringify(applied.map((v,j)=> j===i?{...v,name:e.target.value}:v)))}><option value="">Seleccionar</option>{priorNames.map(n=><option key={n}>{n}</option>)}</select><input aria-label={"Kilogramos aplicados "+(i+1)} type="number" min="0.001" step="any" value={a.kg} onChange={e=>setValue("applied_fertilizers",JSON.stringify(applied.map((v,j)=>j===i?{...v,kg:e.target.value}:v)))}/><button type="button" className="plan-chat-skip" onClick={()=>setValue("applied_fertilizers",JSON.stringify(applied.filter((_,j)=>i!==j)))}>Quitar</button></div>)}<button type="button" className="button button-outline" disabled={applied.length>=50} onClick={()=>setValue("applied_fertilizers",JSON.stringify([...applied,{name:"",kg:""}]))}>Agregar producto</button><button type="button" className="button button-green" disabled={!draft.values.completed_applications||applied.length===0||applied.some(a=>!a.name||!(Number(a.kg)>0))} onClick={()=>advance()}>Confirmar</button><button type="button" className="plan-chat-skip" onClick={()=>advance("[]")}>No recuerdo cantidades</button></div>:question.options?<div className="plan-chat-options">{question.options.map(option=><button key={option.value} type="button" className={"plan-chat-option"+(draft.values[question.key]===option.value?" selected":"")} onClick={()=>advance(option.value)}>{option.label}</button>)}</div>:
        <div className="plan-chat-inputs">
          {question.type==="notes"?<textarea aria-label={question.prompt} rows={3} maxLength={10000} value={draft.values[question.key]} onChange={e=>setValue(question.key,e.target.value)} placeholder="Escribe tu respuesta…"/>:
            <input aria-label={question.prompt} type={question.type==="age"?"number":question.type} min={question.min} max={question.type==="date"?today():question.max} step={question.step} maxLength={question.type==="text"?question.key==="variety"?120:180:undefined} value={draft.values[question.key]} onChange={e=>setValue(question.key,e.target.value)} placeholder="Escribe tu respuesta…"/>}
          {question.type==="age"&&<select aria-label="Unidad de edad" value={draft.values.age_unit} onChange={e=>setValue("age_unit",e.target.value)}><option value="months">Meses</option><option value="years">Años</option></select>}
          {question.unit&&<small>{question.unit}</small>}
          <button type="button" className="button button-green" onClick={()=>advance()}>Confirmar</button>
          <button type="button" className="plan-chat-skip" onClick={()=>advance("")}>No lo sé / Omitir</button>
        </div>}
      </div>}
      {final&&!typing&&<button className="button button-green plan-chat-save" disabled={!online||busy||sending} type="submit">{busy||sending?"Guardando…":online?"Guardar mi plan":"Esperando conexión para guardar"}</button>}
      <div className="plan-chat-footer">
        {draft.step>0?<button className="button button-outline" type="button" disabled={busy||sending} onClick={()=>back(draft.step-1)}><ChevronLeft size={16}/> Atrás</button>:<span/>}
        {!inline&&<button type="button" className="button button-outline" disabled={busy||sending} onClick={onClose}>Continuar después</button>}
      </div>
    </div>
    </div>
  </form>;
}
