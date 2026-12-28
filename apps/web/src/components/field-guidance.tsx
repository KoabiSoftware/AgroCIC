"use client";
import {useState} from "react";
import type {Row} from "@/lib/types";
import type {PendingFieldRecord} from "@/lib/farmer-offline";
import {useApi} from "./auth-provider";

export function FieldGuidance({data,queue,results,refresh,open,selected,checking=false}:{checking?:boolean;data?:Row;queue:PendingFieldRecord[];results:Row[];refresh:()=>void;open:(t:Row)=>void;selected:string}){
 const {post}=useApi();
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const g=data?.guidance;
 const local=queue.filter(r=>r.collection==="reports"&&r.cropId===selected);
 const now=Date.now();
 const latest=[...local.map(r=>({at:r.body.observed_at??new Date(r.createdAt).toISOString(),answers:r.body.details})),...(g?.history??[])]
   .filter(r=>Date.parse(r.at)<=now).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 const previews:Row[]=local.length?(g?.offline??[]).filter((r:Row)=>Object.entries(r.observation_conditions).every(([key,value])=>{
  const last=latest.find(item=>item.answers?.[key]);
  return last?.answers[key]===value&&Date.parse(last.at)>=Math.max(Date.parse(r.approved_at),now-86400000*r.observation_window_days);
 } )&&local.some(item=>Object.keys(r.observation_conditions).some(k=>(item.body.details as Row)?.[k]))):[];
 const last=results.filter(t=>t.status==="completed"&&!t.followup).sort((a,b)=>String(b.due_at).localeCompare(String(a.due_at)))[0];
 const task=data?.tasks?.find((t:Row)=>t.id===g?.task_id&&!queue.some(r=>r.body.task_id===t.id));
 async function save(outcome:string){
  setBusy(true);
  try{await post("/tasks/"+last.id+"/followup",{outcome});setMessage(outcome==="better"?"Evolución registrada.":"Enviado a revisión agronómica.");refresh();}
  catch{setMessage("No se pudo guardar el seguimiento. Comprueba la conexión y vuelve a intentarlo.");}
  finally{setBusy(false);}
 }
 if(!g&&!last&&!local.length)return null;
 return <section className="card field-guidance">
  <div className="field-card-title"><h2>{local.length?"Revisión pendiente de sincronizar":g?.priority?"Revisar primero":"Seguimiento de tu parcela"}</h2></div>
  {local.length>0?<><p>Hay reportes guardados en este dispositivo. Al sincronizar se actualizará la agenda.</p>
    {previews.map(r=><details key={r.id}><summary>{r.title} · orientación local</summary>{r.steps.map((step:string,i:number)=><p key={i}>{step}</p>)}</details>)}</>:g&&<>
   <small>{g.reports} reportes en 7 días · {["gemini","openai"].includes(g.source)?"Priorizado con IA y reglas":"Reglas de seguimiento"}</small>
   <p>{g.note}</p>
   {g.soil&&<p>Referencia de la zona · pH {g.soil.ph??"—"} · CIC {g.soil.cec??"—"} meq/100 g</p>}
   {task&&<button className="button button-green" type="button" disabled={checking} onClick={()=>open(task)}>{task.title}</button>}
  </>}
  {last&&<div><p>¿Cómo evolucionó el cultivo después de «{last.title}»?</p>
   {Object.entries({better:"Mejoró",same:"Sigue igual",worse:"Empeoró"}).map(([k,v])=><button key={k} className="button button-outline" disabled={busy||checking} type="button" onClick={()=>save(k)}>{v}</button>)}
  </div>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
