"use client";
import {useEffect,useRef,type ReactNode} from "react";
import {CheckCircle2,ChevronLeft,Sprout} from "lucide-react";
import type {Crop} from "@/lib/types";
import "./fertilization-chat.css";

export function ApplyConversation({crop,crops,onSelect,active,menu,children,onBack,busy,notice,error}:{
  crop:Crop;crops:Crop[];onSelect:(crop:Crop)=>void;active?:{key:string;label:string};menu:ReactNode;children?:ReactNode;
  onBack:()=>void;busy:boolean;notice?:string;error?:string;
}){
  const transcript=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const el=transcript.current;if(el)el.scrollTop=active||notice||error?el.scrollHeight:0;
  },[active?.key,notice,error]);
  return <section className="apply-conversation" aria-label="Chat de Aplicar">
    <header className="apply-conversation-header">
      <span className="plan-chat-avatar"><Sprout size={25}/></span>
      <div className="apply-conversation-name"><strong>Asistente de campo</strong><small>Guía automática de AgroCIC · Sin IA</small></div>
      <label className="apply-conversation-parcel"><span>Mi parcela</span><select aria-label="Seleccionar parcela" value={crop.id} disabled={busy} onChange={e=>{const next=crops.find(c=>c.id===e.target.value);if(next)onSelect(next);}}>{crops.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
    </header>
    <div className="apply-chat-transcript" ref={transcript} role="region" aria-label="Conversación de Aplicar">
      <div className="plan-chat-bubble bot"><strong>¡Hola! Soy tu asistente de campo.</strong><p>Estamos en <b>{crop.name}</b>. Te acompaño a preparar tu plan, revisar tu suelo y las labores de tu parcela.</p></div>
      {active?<><div className="plan-chat-bubble farmer">{active.label}</div>
        <div className="apply-chat-content" key={active.key}>{children}</div>
        <button type="button" className="apply-chat-back" disabled={busy} onClick={onBack}><ChevronLeft size={16}/> Volver al menú del chat</button>
      </>:menu}
      {notice&&<div className="plan-chat-bubble bot apply-chat-success" role="status"><CheckCircle2 size={19}/>{notice}</div>}
      {error&&<div className="plan-chat-bubble bot apply-chat-error" role="alert">{error}</div>}
    </div>
  </section>;
}
