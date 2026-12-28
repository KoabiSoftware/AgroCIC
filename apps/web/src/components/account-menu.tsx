"use client";
import { Check, ChevronDown, ChevronsLeft, ChevronsRight, Eye, EyeOff, LogOut, ShieldCheck, UserRound, UserRoundPlus, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { label } from "@/lib/types";
import { useAuth } from "./auth-provider";
import { Brand } from "./brand";
import { activeSlot } from "@/lib/supabase";
import type { Account } from "@/lib/account-directory";
import { removeAccount, switchAccount, type Login } from "@/lib/account-switch";

type AccountPrompt = { kind: "add"; email?: string } | { kind: "remove"; account: Account };

function AccountDialog({prompt, busy, error, close, submit}:{
  prompt: AccountPrompt; busy: boolean; error: string; close: () => void;
  submit: (login?: Login) => void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [visible,setVisible]=useState(false);
  useEffect(()=>{
    const element=dialog.current!;
    element.showModal();
    return ()=>element.close();
  },[]);
  const adding=prompt.kind==="add";
  return <dialog ref={dialog} aria-labelledby="account-dialog-title" className="account-dialog"
    onCancel={event=>{event.preventDefault();if(!busy)close();}}>
    <form className="form-stack" onSubmit={event=>{
      event.preventDefault();
      if(busy)return;
      const data=new FormData(event.currentTarget);
      submit(adding ? {email:String(data.get("email")).trim(),password:String(data.get("password"))} : undefined);
    }}>
      <div className="account-dialog-heading">
        <h2 id="account-dialog-title">{adding ? prompt.email ? "Volver a iniciar sesión" : "Agregar cuenta" : "Quitar cuenta"}</h2>
        <button type="button" className="icon-button" aria-label="Cerrar" disabled={busy} onClick={close}><X size={18}/></button>
      </div>
      {adding ? <>
        <p>Inicia sesión con tu otra cuenta de AgroCIC. Podrás cambiar entre cuentas en este navegador.</p>
        <label className="field">Correo electrónico
          <input type="email" name="email" autoComplete="username" required defaultValue={prompt.email} readOnly={busy}/>
        </label>
        <div className="field account-password">
          <label htmlFor="account-password">Contraseña</label>
          <input id="account-password" type={visible?"text":"password"} name="password" autoComplete="current-password" required readOnly={busy}/>
          <button type="button" className="icon-button" aria-label={visible?"Ocultar contraseña":"Ver contraseña"} onClick={()=>setVisible(!visible)}>
            {visible?<EyeOff size={18}/>:<Eye size={18}/>}
          </button>
        </div>
        <small>Usa esta opción solo en un dispositivo de confianza. Las sesiones quedarán abiertas en las pestañas de AgroCIC.</small>
      </> : <p>Se cerrará la sesión de <strong>{prompt.account.email}</strong> en este navegador. Podrás agregarla nuevamente cuando quieras.</p>}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className={adding?"button button-green":"button button-danger"} disabled={busy}>
        {busy?"Un momento…":adding?"Iniciar sesión":"Quitar de este navegador"}
      </button>
    </form>
  </dialog>;
}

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

export function AccountMenu({logout,from="field",onProfile,presentation="menu"}:{logout:()=>void;from?:"field"|"manage";onProfile?:()=>void;presentation?:"menu"|"profile"}) {
  const {profile,session,otherAccounts}=useAuth();
  const [prompt,setPrompt]=useState<AccountPrompt|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const menu=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    const closeOutside=(event:PointerEvent)=>{
      if(menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open=false;
    };
    document.addEventListener("pointerdown",closeOutside);
    return ()=>document.removeEventListener("pointerdown",closeOutside);
  },[]);
  if(!profile||!session)return null;
  const name = profile.full_name?.trim();
  const isRoleName = /^(admin(istrador)?|agr[oó]nomo|agricultor)$/i.test(name ?? "");
  const current={slot:activeSlot,id:profile.id,email:session.user.email??"",name:name||"",role:profile.role};
  const close=()=>{if(menu.current)menu.current.open=false;};
  function show(next:AccountPrompt|null){
    close(); setError(""); setPrompt(next);
    menu.current?.querySelector("summary")?.focus();
  }
  async function change(account?:Account|Login){
    if(busy)return;
    setBusy(true);setError("");
    try {
      if(account) await switchAccount(current,account);
      else if(prompt?.kind==="remove") {
        await removeAccount(current.id,prompt.account);
        show(null);setBusy(false);
      }
    } catch(e) {
      if(account && "slot" in account)show({kind:"add",email:account.email});
      setError(e instanceof Error ? e.message : "No se pudo cambiar de cuenta.");
      setBusy(false);
    }
  }
  const multiple=otherAccounts.length>0;
  const accountList=<div className="account-list">
        {multiple&&<div className="account-list-title">Cambiar de cuenta</div>}
        {otherAccounts.map(account=><div key={account.slot} className="account-choice">
          <button type="button" disabled={busy} onClick={()=>change(account)} aria-label={`Cambiar a ${account.email}`}>
            <span className="account-avatar" aria-hidden>{(account.name||account.email).trim().slice(0,1).toUpperCase()}</span>
            <span><strong>{account.name||label(account.role)}</strong><small>{label(account.role)}</small><small>{account.email}</small></span>
          </button>
          <button type="button" aria-label={`Quitar ${account.email} de este navegador`} title="Quitar cuenta" disabled={busy}
            onClick={()=>show({kind:"remove",account})}><X size={16}/></button>
        </div>)}
        {busy&&!prompt&&<small role="status">Cambiando de cuenta…</small>}
        <button type="button" disabled={busy} onClick={()=>show({kind:"add"})}><UserRoundPlus size={17}/> Agregar cuenta</button>
      </div>;
  if(presentation==="profile")return <>
    <div className="profile-accounts-current"><AccountAvatar/><span><strong>{name||label(profile.role)}</strong><small>{current.email}</small><small>{label(profile.role)}</small></span><Check size={17} aria-label="Cuenta activa"/></div>
    <div className="profile-accounts-list">{accountList}{error&&!prompt&&<p role="alert">{error}</p>}</div>
    {prompt&&<AccountDialog prompt={prompt} busy={busy} error={error} close={()=>show(null)} submit={change}/>}
  </>;
  return <><details className="global-account" ref={menu} onKeyDown={event=>{
    if(event.key==="Escape" && menu.current?.open){close();menu.current.querySelector("summary")?.focus();}
  }}>
    <summary className="account-trigger" aria-label={`Mi cuenta, ${label(profile.role)}`}><AccountAvatar /><span><strong>{name && !isRoleName ? name : "Mi cuenta"}</strong><small>{label(profile.role)}</small></span><ChevronDown size={16} /></summary>
    <div className="account-menu-options">
      <div className="account-current">
        <AccountAvatar/>
        <span><strong>{name || label(profile.role)}</strong><small>{current.email}</small></span>
        <Check size={17} aria-label="Cuenta activa"/>
      </div>
      {onProfile ? <button type="button" onClick={()=>{close();onProfile();}}><UserRound size={16} /> Ver perfil</button> :
        <Link href={`/cuenta?desde=${from}`} onClick={close}><UserRound size={16} /> Ver perfil</Link>}
      {profile.role === "admin" && from === "field" && <Link href="/panel" onClick={close}><ShieldCheck size={16}/> Volver a Gestionar</Link>}
      {accountList}
      <button type="button" disabled={busy} onClick={()=>{close();logout();}}><LogOut size={16} /> {multiple?"Cerrar todas las sesiones":"Cerrar sesión"}</button>
    </div>
  </details>
  {prompt&&<AccountDialog prompt={prompt} busy={busy} error={error} close={()=>show(null)} submit={change}/>}
  </>;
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
