"use client";
import Link from "next/link";
import { Brand } from "./brand";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { configured, supabase } from "@/lib/supabase";
import { useAuth } from "./auth-provider";
import { Loading, Modal } from "./workspace-ui";
import { isRemoteCourseImage } from "@/lib/course-image";
import { PremiumNotice } from "./premium-notice";

export const landingImages = {
  hero: ["Paisaje principal", "hero-farm.webp"],
  map: ["Vista aérea", "field-aerial.webp"],
  coffee: ["Café y parcela de ejemplo", "cafe.webp"],
  cacao: ["Cacao", "cacao.webp"],
  corn: ["Maíz", "maiz.webp"],
  reports: ["Observación de hojas", "leaf-report.webp"],
  farmer: ["Agricultor del cierre (fondo transparente)", "coffee-grower.webp"],
  cta: ["Imagen del cierre", "cafe.webp"],
  auth: ["Imagen de acceso", "auth-coffee-sunrise.webp"],
  empty_parcel: ["Ilustración de la primera parcela", "first-parcel.webp"],
  empty_apply: ["Ilustración de Aplicar sin parcela", "apply-care.webp"],
} as const;
export type ImageSlot=keyof typeof landingImages;
export type LandingSettings={
  images:Partial<Record<ImageSlot,string>>;
  maintenance:boolean;
  maintenance_message:string;
  download_enabled:boolean;
  release_id:string|null;
  android_version_code:number|null;
  android_version_name:string|null;
  windows_version_code:number|null;
  windows_version_name:string|null;
  windows_download_format:"zip"|"installer";
  landing_url:string|null;
};
export const defaultMaintenanceMessage="AgroCIC está en mantenimiento. Por favor, vuelve más tarde.";
const Status=createContext<{settings:LandingSettings|null;ready:boolean}>({settings:null,ready:false});
export const useLandingStatus=()=>useContext(Status);

declare global {
  interface Window {
    agrocicWindows?: Readonly<{build:number;store:boolean}>;
  }
}

function WindowsUpdateNotice({settings}:{settings:LandingSettings|null}) {
  const [dismissed,setDismissed]=useState<number>();
  const desktop=typeof window==="undefined"?undefined:window.agrocicWindows;
  const available=settings?.windows_version_code;
  if(!desktop||desktop.store||!available||available<=desktop.build||available===dismissed)return null;
  const dismiss=()=>setDismissed(available);
  return <Modal title="Actualización disponible" onClose={dismiss}>
    <p>AgroCIC {settings?.windows_version_name} ya está disponible para Windows.</p>
    <div className="modal-actions">
      <button type="button" className="button button-outline" onClick={dismiss}>Más tarde</button>
      <a className="button button-green" href={`/?actualizacion=${available}&plataforma=windows#contenido`} target="_blank" rel="noopener" onClick={dismiss}>Ver actualización</a>
    </div>
  </Modal>;
}

export function landingImage(slot:ImageSlot,settings:LandingSettings|null) {
  const value=settings?.images?.[slot];
  if(value&&isRemoteCourseImage(value))return value;
  return "/images/"+(value&&/^[a-z0-9-]+\.webp$/.test(value)?value:landingImages[slot][1]);
}

export function PlatformStatusProvider({children}:{children:ReactNode}) {
  const pathname=usePathname();
  const auth=useAuth();
  const [settings,setSettings]=useState<LandingSettings|null>(null);
  const [ready,setReady]=useState(!configured);
  useEffect(()=>{
    if(!configured)return;
    let active=true, revision=0;
    const db=supabase();
    const refresh=async()=>{
      const request=++revision;
      try {
        const {data}=await db.from("landing_settings").select("*").eq("id",true).abortSignal(AbortSignal.timeout(9000)).maybeSingle();
        if(active&&request===revision&&data)setSettings(data as LandingSettings);
      } finally {if(active&&request===revision)setReady(true);}
    };
    const update=()=>{void refresh().catch(()=>{});};
    const channel=db.channel("landing-settings-public").on("postgres_changes",{event:"UPDATE",schema:"public",table:"landing_settings"},update)
      .subscribe(status=>{if(status==="SUBSCRIBED")update();});
    window.addEventListener("online",update);
    const visible=()=>{if(!document.hidden)update();};
    document.addEventListener("visibilitychange",visible);
    update();
    return ()=>{
      active=false;document.removeEventListener("visibilitychange",visible);
      window.removeEventListener("online",update);void db.removeChannel(channel);
    };
  },[]);
  const privatePage=/^\/(app|panel|cuenta)(\/|$)/.test(pathname);
  if(privatePage&&!ready)return <div className="loading-page"><Loading page /></div>;
  if(privatePage&&settings?.maintenance&&auth.profile?.role!=="admin") {
    if(auth.loading||(auth.session&&!auth.profile&&!auth.error)) return <div className="loading-page"><Loading page /></div>;
    return <main className="loading-page site-maintenance-view">
      <Brand linked={false} />
      <h1>Plataforma en mantenimiento</h1>
      <p>{settings.maintenance_message||defaultMaintenanceMessage}</p>
      <Link className="button button-outline" href="/">Volver a la portada</Link>
      {!auth.session&&<Link href="/auth/ingresar?next=/panel">Acceso de administración</Link>}
    </main>;
  }
  return <Status.Provider value={{settings,ready}}>{children}{privatePage&&auth.profile&&<>
    <PremiumNotice key={auth.scope.epoch}/><WindowsUpdateNotice settings={settings}/>
  </>}</Status.Provider>;
}
