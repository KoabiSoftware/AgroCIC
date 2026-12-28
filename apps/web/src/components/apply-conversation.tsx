"use client";
import {useEffect,useRef,type ReactNode} from "react";
import {CheckCircle2,ChevronLeft,ChevronRight,MapPin,ShieldCheck} from "lucide-react";
import {label,type Crop} from "@/lib/types";
import "./fertilization-chat.css";
import "./apply-conversation.css";

export function AssistantAvatar({large=false}:{large?:boolean}){
  return <span className={"apply-mascot-avatar"+(large?" large":"")}><img src="/images/gallito.webp" alt="Mascota de AgroCIC" draggable={false}/></span>;
}

export function ApplyAction({title,description,icon,onClick,disabled,primary=false}:{title:string;description?:string;icon?:ReactNode;onClick:()=>void;disabled?:boolean;primary?:boolean}){
  return <button type="button" className={"apply-action"+(primary?" primary":"")} disabled={disabled} onClick={onClick}>
    {icon&&<span className="apply-action-icon" aria-hidden="true">{icon}</span>}
    <span className="apply-action-text"><strong>{title}</strong>{description&&<small>{description}</small>}</span>
    <ChevronRight size={18} className="apply-action-arrow" aria-hidden="true"/>
  </button>;
}

export function ApplyConversation({crop,crops,onSelect,active,menu,children,onBack,busy,notice,error}:{
  crop:Crop;crops:Crop[];onSelect:(crop:Crop)=>void;active?:{key:string;label:string};menu:ReactNode;children?:ReactNode;
  onBack:()=>void;busy:boolean;notice?:string;error?:string;
}){
  const transcript=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const el=transcript.current;if(el)el.scrollTop=active||notice||error?el.scrollHeight:0;
  },[active?.key,notice,error]);
  const parcelSelect=(className:string)=> <label className={className}><span>Mi parcela</span><select aria-label="Seleccionar parcela" value={crop.id} disabled={busy} onChange={e=>{const next=crops.find(c=>c.id===e.target.value);if(next)onSelect(next);}}>{crops.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>;
  return <section className="apply-conversation" aria-label="Chat de Aplicar">
    <div className="apply-conversation-grid">
      <div className="apply-chat-main">
        <header className="apply-conversation-header">
          <AssistantAvatar/>
          <div className="apply-conversation-name"><strong>Asistente de campo</strong><small>Guía de AgroCIC <span aria-hidden="true">·</span> Sin IA</small></div>
          <span className="apply-header-badge"><span/> Guía automática</span>
          {parcelSelect("apply-conversation-parcel mobile-select")}
        </header>
        <div className="apply-chat-transcript" ref={transcript} role="region" aria-label="Conversación de Aplicar">
          <div className="apply-chat-thread">
            <div className="apply-chat-day">Tu asistente de campo</div>
            <div className="plan-chat-bubble bot apply-intro-bubble"><strong>¡Hola! Soy tu asistente de campo.</strong><p>Estamos en <b>{crop.name}</b>. ¿Qué te gustaría hacer hoy?</p></div>
            {active?<><div className="plan-chat-bubble farmer">{active.label}</div>
              <div className="apply-chat-content" key={active.key}>{children}</div>
              <button type="button" className="apply-chat-back" disabled={busy} onClick={onBack}><ChevronLeft size={16}/> Volver al menú del chat</button>
            </>:menu}
            {notice&&<div className="plan-chat-bubble bot apply-chat-success" role="status"><CheckCircle2 size={19}/>{notice}</div>}
            {error&&<div className="plan-chat-bubble bot apply-chat-error" role="alert">{error}</div>}
          </div>
        </div>
        <footer className="apply-chat-bottom"><ShieldCheck size={15} aria-hidden="true"/><span>Guía predefinida. Puedes responder sin conexión; el envío requiere señal.</span></footer>
      </div>
      <aside className="apply-assistant-profile" aria-label="Perfil del asistente">
        <div className="apply-profile-identity">
          <AssistantAvatar large/>
          <h2>Asistente de campo</h2>
          <p>Tu compañero para cuidar tus cultivos</p>
          <span className="apply-profile-pill">Guía automática</span>
        </div>
        <div className="apply-profile-section">
          <h3><MapPin size={17} aria-hidden="true"/> Tu parcela</h3>
          {parcelSelect("apply-conversation-parcel desktop-select")}
          <dl className="apply-profile-details">
            <div><dt>Cultivo</dt><dd>{crop.crop_type?.name||"Cultivo registrado"}</dd></div>
            <div><dt>Superficie</dt><dd>{crop.area_ha!=null?crop.area_ha+" ha":"Por completar"}</dd></div>
            <div><dt>Etapa</dt><dd>{label(crop.stage||"unknown")}</dd></div>
            {crop.location_label&&<div><dt>Localidad</dt><dd>{crop.location_label}</dd></div>}
          </dl>
        </div>
      </aside>
    </div>
  </section>;
}
