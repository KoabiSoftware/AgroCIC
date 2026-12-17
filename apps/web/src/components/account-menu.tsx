"use client";
import { ChevronDown, ChevronsLeft, ChevronsRight, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { label } from "@/lib/types";
import { useAuth } from "./auth-provider";
import { Brand } from "./brand";

export function AccountAvatar() {
  const {profile}=useAuth();
  const source=profile?.avatar_url||(profile?.avatar_path?.startsWith("https://")?profile.avatar_path:null);
  return <PersonAvatar source={source} />;
}

export function PersonAvatar({source}:{source?:string|null}) {
  const [failed,setFailed]=useState<string>();
  useEffect(()=>{
    if(!failed)return;
    const retry=()=>setFailed(undefined);
    window.addEventListener("online",retry);
    return ()=>window.removeEventListener("online",retry);
  },[failed]);
  return <span className="account-avatar">{source&&source!==failed ? <img key={source} src={source} loading="eager" alt="" onError={()=>setFailed(source)} /> : null}<UserRound size={18} aria-hidden /></span>;
}

export function AccountMenu({logout,from="field",onProfile}:{logout:()=>void;from?:"field"|"manage";onProfile?:()=>void}) {
  const {profile}=useAuth();
  const menu=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    const closeOutside=(event:PointerEvent)=>{
      if(menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open=false;
    };
    document.addEventListener("pointerdown",closeOutside);
    return ()=>document.removeEventListener("pointerdown",closeOutside);
  },[]);
  if(!profile)return null;
  const name = profile.full_name?.trim();
  const isRoleName = /^(admin(istrador)?|agr[oó]nomo|agricultor)$/i.test(name ?? "");
  const close=()=>{if(menu.current)menu.current.open=false;};
  return <details className="global-account" ref={menu} onKeyDown={event=>{
    if(event.key==="Escape" && menu.current?.open){close();menu.current.querySelector("summary")?.focus();}
  }}>
    <summary className="account-trigger" aria-label={`Mi cuenta, ${label(profile.role)}`}><AccountAvatar /><span><strong>{name && !isRoleName ? name : "Mi cuenta"}</strong><small>{label(profile.role)}</small></span><ChevronDown size={16} /></summary>
    <div className="account-menu-options">
      {onProfile ? <button type="button" onClick={()=>{close();onProfile();}}><UserRound size={16} /> Ver perfil</button> :
        <Link href={`/cuenta?desde=${from}`} onClick={close}><UserRound size={16} /> Ver perfil</Link>}
      {profile.role === "admin" && from === "field" && <Link href="/panel" onClick={close}><ShieldCheck size={16}/> Volver a Gestionar</Link>}
      <button type="button" onClick={()=>{close();logout();}}><LogOut size={16} /> Cerrar sesión</button>
    </div>
  </details>;
}

function SidebarToggle({open,toggle}:{open:boolean;toggle:()=>void}) {
  return <button type="button" className="icon-button sidebar-toggle" onClick={toggle} aria-expanded={open}
    title={open?"Colapsar barra lateral":"Expandir barra lateral"} aria-label={open?"Colapsar barra lateral":"Expandir barra lateral"}>
    {open?<ChevronsLeft size={18}/>:<ChevronsRight size={18}/>}
  </button>;
}

export function SidebarHeader({open,toggle}:{open:boolean;toggle:()=>void}) {
  return (
    <div className="sidebar-heading">
      <span>Menú</span>
      <SidebarToggle open={open} toggle={toggle} />
    </div>
  );
}

export function SidebarBrand() {
  return <div className="sidebar-signature"><Brand /></div>;
}

const sidebarViewport="(max-width: 900px)";
const sidebarPreference=(narrow:boolean)=>`agrocic.sidebar.${narrow?"compact":"wide"}`;

export function useSidebar() {
  const [open,setOpen]=useState<boolean|null>(null);
  useLayoutEffect(()=>{
    const narrow=matchMedia(sidebarViewport);
    const change=()=>{
      let saved:string|null=null;
      try{saved=sessionStorage.getItem(sidebarPreference(narrow.matches));}catch{}
      setOpen(saved===null?!narrow.matches:saved==="expanded");
    };
    change();
    narrow.addEventListener("change",change);
    return ()=>narrow.removeEventListener("change",change);
  },[]);
  const setSidebar=(expanded:boolean)=>{
    setOpen(expanded);
    try{sessionStorage.setItem(sidebarPreference(matchMedia(sidebarViewport).matches),expanded?"expanded":"collapsed");}catch{}
  };
  return {open:open??true,expand:()=>setSidebar(true),toggle:()=>setSidebar(!(open??true)),className:open===null?"":open?"sidebar-expanded":"sidebar-collapsed"};
}
