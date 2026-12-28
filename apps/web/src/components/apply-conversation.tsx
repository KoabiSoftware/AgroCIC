"use client";
import {useCallback,useEffect,useId,useRef,useState,type ReactNode} from "react";
import {CheckCircle2,ChevronRight,MapPin,MessagesSquare,X} from "lucide-react";
import {label,type Crop} from "@/lib/types";
import {AssistantSequence,ApplyHistoryContext,flattenChatMessages,type ChatHistoryLine} from "./assistant-sequence";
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

export function ApplyConversation({crop,crops,onSelect,active,menu,actions,children,busy,notice,error}:{
  crop:Crop;crops:Crop[];onSelect:(crop:Crop)=>void;active?:{key:string;label:string;summary?:string};menu:ReactNode;actions?:ReactNode;children?:ReactNode;
  busy:boolean;notice?:string;error?:string;
}){
  const transcript=useRef<HTMLDivElement>(null);
  const followLatest=useRef(true);
  const trigger=useRef<HTMLButtonElement>(null);
  const closeButton=useRef<HTMLButtonElement>(null);
  const optionsTrigger=useRef<HTMLButtonElement>(null);
  const lastOpener=useRef<HTMLButtonElement|null>(null);
  const profileId=useId();
  const [profileOpen,setProfileOpen]=useState(false);
  const [profileTab,setProfileTab]=useState<"options"|"parcel">("options");
  const closeProfile=useCallback(()=>{setProfileOpen(false);lastOpener.current?.focus({preventScroll:true});},[]);
  const openProfile=(opener:HTMLButtonElement|null)=>{lastOpener.current=opener;if(opener===optionsTrigger.current)setProfileTab("options");setProfileOpen(true);};
  const scrollToLatest=()=>{const el=transcript.current;if(el&&followLatest.current)el.scrollTop=el.scrollHeight;};
  const greeting=<div className="plan-chat-bubble bot apply-intro-bubble"><strong>¡Hola!</strong><p>¿Qué te gustaría hacer hoy en <b>{crop.name}</b>?</p></div>;
  const [initialMessages,setInitialMessages]=useState<ReactNode[]>(()=>flattenChatMessages(menu));
  const [history,setHistory]=useState<(ChatHistoryLine&{id:number;animate?:boolean})[]>([]);
  const nextId=useRef(0);
  const previous=useRef<typeof active>(undefined);
  const latestNotice=useRef("");
  const started=useRef(false);
  const snapshots=useRef(new Map<string,ChatHistoryLine[]>());
  const recordTranscript=useCallback((lines:ChatHistoryLine[])=>{
    if(active?.key)snapshots.current.set(active.key,lines);
  },[active?.key]);
  useEffect(()=>{
    if(!started.current&&!active&&!initialMessages.length){
      const messages=flattenChatMessages(menu);
      if(messages.length)setInitialMessages(messages);
    }
  },[active,initialMessages.length,menu]);
  useEffect(()=>{
    const additions:(ChatHistoryLine&{animate?:boolean})[]=[];
    const prior=previous.current;
    if(prior&&prior.key!==active?.key){
      additions.push({side:"farmer",text:prior.label});
      const recorded=snapshots.current.get(prior.key);
      if(recorded?.length)additions.push(...recorded);
      else if(prior.summary)additions.push({side:"bot",text:prior.summary});
      snapshots.current.delete(prior.key);
    }
    if(active)started.current=true;
    previous.current=active;
    if(notice&&notice!==latestNotice.current){
      additions.push({side:"bot",text:notice,animate:true});
    }
    latestNotice.current=notice??"";
    if(additions.length){
      const records=additions.map(entry=>({...entry,id:++nextId.current}));
      setHistory(current=>[...current,...records]);
    }
  },[active?.key,active?.label,active?.summary,notice]);
  useEffect(()=>{followLatest.current=true;if(transcript.current)transcript.current.dataset.followLatest="true";scrollToLatest();},[active?.key]);
  useEffect(()=>{if(active||history.length||notice||error)scrollToLatest();},[history.length,notice,error]);
  useEffect(()=>{
    if(!profileOpen)return;
    closeButton.current?.focus();
    const keydown=(event:KeyboardEvent)=>{if(event.key==="Escape"){event.preventDefault();closeProfile();}};
    window.addEventListener("keydown",keydown);
    return ()=>window.removeEventListener("keydown",keydown);
  },[profileOpen,closeProfile]);
  return <section className="apply-conversation" aria-label="Chat de Aplicar">
    <div className={"apply-conversation-grid"+(profileOpen?" profile-open":"")}>
      <div className="apply-chat-main">
        <header className="apply-conversation-header">
          <button type="button" ref={trigger} className="apply-profile-trigger" aria-expanded={profileOpen} aria-controls={profileId}
            aria-label={profileOpen?"Cerrar perfil del asistente":"Abrir perfil del asistente"} onClick={()=>profileOpen?closeProfile():openProfile(trigger.current)}>
            <img className="apply-floating-mascot" src="/images/gallito.webp" alt="" draggable={false}/>
            <span>Asistente de campo <ChevronRight size={15} aria-hidden="true"/></span>
          </button>
        </header>
        <div className="apply-chat-transcript" ref={transcript} onScroll={event=>{const e=event.currentTarget;followLatest.current=e.scrollHeight-e.clientHeight-e.scrollTop<48;e.dataset.followLatest=String(followLatest.current);}} role="region" aria-label="Conversación de Aplicar">
          <div className="apply-chat-thread">
            <AssistantSequence key="welcome" messages={[greeting,...initialMessages]} onProgress={scrollToLatest}/>
            {history.map(message=>message.animate?
              <AssistantSequence key={message.id} messages={[<div className="plan-chat-bubble bot apply-chat-success" role="status"><CheckCircle2 size={18}/>{message.text}</div>]} onProgress={scrollToLatest}/>:
              <div key={message.id} className={"plan-chat-bubble "+message.side}>{message.text}</div>)}
            {active&&<><div className="plan-chat-bubble farmer">{active.label}</div>
              <AssistantSequence key={active.key} messages={[<ApplyHistoryContext.Provider value={recordTranscript}><div className="apply-chat-content">{children}</div></ApplyHistoryContext.Provider>]} onProgress={scrollToLatest}/>
            </>}
            {error&&<div className="plan-chat-bubble bot apply-chat-error" role="alert">{error}</div>}
          </div>
        </div>
        {actions&&<button type="button" ref={optionsTrigger} className="apply-open-options" aria-expanded={profileOpen} aria-controls={profileId} onClick={()=>profileOpen?closeProfile():openProfile(optionsTrigger.current)}><span>{profileOpen?"Ocultar opciones":"Abrir opciones"}</span><ChevronRight size={18} aria-hidden="true"/></button>}
      </div>
      {profileOpen&&<>
      <aside id={profileId} className="apply-assistant-profile" aria-label="Perfil del asistente">
        <div className="apply-profile-tools">
          <div className="apply-profile-identity">
            <img className="apply-profile-mascot" src="/images/gallito.webp" alt="Mascota de AgroCIC" draggable={false}/>
            <div><h2>Asistente de campo</h2><p>AgroCIC</p></div>
          </div>
          <button type="button" ref={closeButton} onClick={closeProfile} aria-label="Cerrar perfil del asistente"><X size={19}/></button>
        </div>
        <nav className="apply-profile-tabs" aria-label="Secciones del asistente">
          {actions&&<button type="button" aria-pressed={profileTab==="options"} onClick={()=>setProfileTab("options")}><MessagesSquare size={16} aria-hidden="true"/> Opciones</button>}
          <button type="button" aria-pressed={profileTab==="parcel"||!actions} onClick={()=>setProfileTab("parcel")}><MapPin size={16} aria-hidden="true"/> Mi parcela</button>
        </nav>
        <div className="apply-profile-panel-content">
          {actions&&profileTab==="options"?<section className="apply-profile-section apply-profile-options" aria-label="Opciones del chat">{actions}</section>:
          <section className="apply-profile-section" aria-label="Mi parcela">
          <label className="apply-conversation-parcel"><span className="apply-visually-hidden">Seleccionar parcela</span><select aria-label="Seleccionar parcela" value={crop.id} disabled={busy} onChange={e=>{const next=crops.find(c=>c.id===e.target.value);if(next)onSelect(next);}}>{crops.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
          <dl className="apply-profile-details">
            <div><dt>Cultivo</dt><dd>{crop.crop_type?.name||"Cultivo registrado"}</dd></div>
            <div><dt>Superficie</dt><dd>{crop.area_ha!=null?crop.area_ha+" ha":"Por completar"}</dd></div>
            <div><dt>Etapa</dt><dd>{label(crop.stage||"unknown")}</dd></div>
            {crop.location_label&&<div><dt>Localidad</dt><dd>{crop.location_label}</dd></div>}
          </dl>
          </section>}
        </div>
      </aside>
      </>}
    </div>
  </section>;
}
