"use client";
import {useEffect,useId,useRef,useState,type ReactNode} from "react";
import {CheckCircle2,ChevronLeft,ChevronRight,MapPin,X} from "lucide-react";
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
  const trigger=useRef<HTMLButtonElement>(null);
  const closeButton=useRef<HTMLButtonElement>(null);
  const profileId=useId();
  const [profileOpen,setProfileOpen]=useState(false);
  const closeProfile=()=>{setProfileOpen(false);trigger.current?.focus();};
  useEffect(()=>{
    const el=transcript.current;if(el)el.scrollTop=active||notice||error?el.scrollHeight:0;
  },[active?.key,notice,error]);
  useEffect(()=>{
    if(!profileOpen)return;
    closeButton.current?.focus();
    const keydown=(event:KeyboardEvent)=>{if(event.key==="Escape"){event.preventDefault();setProfileOpen(false);trigger.current?.focus();}};
    window.addEventListener("keydown",keydown);
    return ()=>window.removeEventListener("keydown",keydown);
  },[profileOpen]);
  return <section className="apply-conversation" aria-label="Chat de Aplicar">
    <div className={"apply-conversation-grid"+(profileOpen?" profile-open":"")}>
      <div className="apply-chat-main">
        <header className="apply-conversation-header">
          <button type="button" ref={trigger} className="apply-profile-trigger" aria-expanded={profileOpen} aria-controls={profileId}
            aria-label={profileOpen?"Cerrar perfil del asistente":"Abrir perfil del asistente"} onClick={()=>profileOpen?closeProfile():setProfileOpen(true)}>
            <img className="apply-floating-mascot" src="/images/gallito.webp" alt="" draggable={false}/>
            <span>Asistente de campo <ChevronRight size={15} aria-hidden="true"/></span>
          </button>
        </header>
        <div className="apply-chat-transcript" ref={transcript} role="region" aria-label="Conversación de Aplicar">
          <div className="apply-chat-thread">
            <div className="plan-chat-bubble bot apply-intro-bubble"><strong>¡Hola!</strong><p>¿Qué te gustaría hacer hoy en <b>{crop.name}</b>?</p></div>
            {active?<><div className="plan-chat-bubble farmer">{active.label}</div>
              <div className="apply-chat-content" key={active.key}>{children}</div>
              <button type="button" className="apply-chat-back" disabled={busy} onClick={onBack}><ChevronLeft size={16}/> Volver al menú</button>
            </>:menu}
            {notice&&<div className="plan-chat-bubble bot apply-chat-success" role="status"><CheckCircle2 size={19}/>{notice}</div>}
            {error&&<div className="plan-chat-bubble bot apply-chat-error" role="alert">{error}</div>}
          </div>
        </div>
      </div>
      {profileOpen&&<>
      <button type="button" className="apply-profile-backdrop" aria-label="Cerrar perfil" tabIndex={-1} onClick={closeProfile}/>
      <aside id={profileId} className="apply-assistant-profile" aria-label="Perfil del asistente">
        <div className="apply-profile-tools"><button type="button" ref={closeButton} onClick={closeProfile} aria-label="Cerrar perfil del asistente"><X size={21}/></button></div>
        <div className="apply-profile-identity">
          <img className="apply-profile-mascot" src="/images/gallito.webp" alt="Mascota de AgroCIC" draggable={false}/>
          <h2>Asistente de campo</h2>
          <p>AgroCIC</p>
        </div>
        <div className="apply-profile-section">
          <h3><MapPin size={17} aria-hidden="true"/> Mi parcela</h3>
          <label className="apply-conversation-parcel"><span className="apply-visually-hidden">Seleccionar parcela</span><select aria-label="Seleccionar parcela" value={crop.id} disabled={busy} onChange={e=>{const next=crops.find(c=>c.id===e.target.value);if(next)onSelect(next);}}>{crops.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
          <dl className="apply-profile-details">
            <div><dt>Cultivo</dt><dd>{crop.crop_type?.name||"Cultivo registrado"}</dd></div>
            <div><dt>Superficie</dt><dd>{crop.area_ha!=null?crop.area_ha+" ha":"Por completar"}</dd></div>
            <div><dt>Etapa</dt><dd>{label(crop.stage||"unknown")}</dd></div>
            {crop.location_label&&<div><dt>Localidad</dt><dd>{crop.location_label}</dd></div>}
          </dl>
        </div>
      </aside>
      </>}
    </div>
  </section>;
}
