"use client";
import { ChevronDown, LogOut, PanelLeftClose, PanelLeftOpen, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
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

export function AccountMenu({logout,from="field"}:{logout:()=>void;from?:"field"|"manage"}) {
  const {profile}=useAuth();
  if(!profile)return null;
  const name = profile.full_name?.trim();
  const isRoleName = /^(admin(istrador)?|agr[oó]nomo|agricultor)$/i.test(name ?? "");
  return <details className="global-account">
    <summary className="account-trigger"><AccountAvatar /><span><strong>{name && !isRoleName ? name : "Mi cuenta"}</strong><small>{label(profile.role)}</small></span><ChevronDown size={16} /></summary>
    <div className="account-menu-options">
      <Link href={`/cuenta?desde=${from}`}><UserRound size={16} /> Ver perfil</Link>
      <button type="button" onClick={logout}><LogOut size={16} /> Cerrar sesión</button>
    </div>
  </details>;
}

export function SidebarToggle({open,toggle}:{open:boolean;toggle:()=>void}) {
  return <button type="button" className="icon-button sidebar-toggle" onClick={toggle} aria-expanded={open}
    title={open?"Colapsar barra lateral":"Expandir barra lateral"} aria-label={open?"Colapsar barra lateral":"Expandir barra lateral"}>
    {open?<PanelLeftClose size={18}/>:<PanelLeftOpen size={18}/>}
  </button>;
}

export function SidebarHeader({open,toggle}:{open:boolean;toggle:()=>void}) {
  return <div className="sidebar-heading"><Brand dark /><SidebarToggle open={open} toggle={toggle}/></div>;
}

const sidebarViewport="(max-width: 900px)";
const sidebarPreference=(narrow:boolean)=>`agrocic.sidebar.${narrow?"compact":"wide"}`;

export function useSidebar() {
  const [open,setOpen]=useState<boolean|null>(null);
  useEffect(()=>{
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
