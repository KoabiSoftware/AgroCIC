"use client";
import { ChevronDown, Download, Images, Pencil, RotateCcw, Save, Upload, Wrench } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { courseImagePath } from "@/lib/course-image";
import { supabase } from "@/lib/supabase";
import { useApi, useAuth } from "./auth-provider";
import { defaultMaintenanceMessage, landingImage, landingImages, useLandingStatus, type ImageSlot, type LandingSettings } from "./platform-status";
import { ErrorNotice, Loading, Modal, useResource } from "./workspace-ui";

type Release={id:string;version_code:number;version_name:string;byte_size:number;pushed_at:string|null};
type Platform={settings:LandingSettings;releases:Release[];push_configured:boolean};
type Resource={id:string;name:string;url:string};
const apkMime="application/vnd.android.package-archive";
const messages:Record<string,string>={
  sent:"Se envió el aviso al canal de Android.",
  already_sent:"Esta versión ya tiene un aviso enviado.",
  not_configured:"La descarga está activa. El aviso externo requiere configurar Firebase.",
  failed:"La descarga está activa. Firebase rechazó el aviso, puedes reintentarlo.",
  sending:"Ya hay un envío en curso para esta versión.",
  disabled:"Habilita primero la descarga de una versión.",
};

export function LandingAdmin() {
  const {api,patch,post}=useApi();
  const {scope}=useAuth();
  const {settings:publicSettings}=useLandingStatus();
  const [revision,setRevision]=useState(0);
  const platform=useResource<Platform>("/admin/platform",revision,true);
  const settings=publicSettings??platform.data?.settings;
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [feedbackAction,setFeedbackAction]=useState("");
  const [editing,setEditing]=useState<ImageSlot|null>(null);
  const [uploadedRelease,setUploadedRelease]=useState<Release>();
  const [releaseChoice,setReleaseChoice]=useState<string>();
  const listedReleases=platform.data?.releases??[];
  const releases=uploadedRelease&&!listedReleases.some(item=>item.id===uploadedRelease.id)
    ? [uploadedRelease,...listedReleases] : listedReleases;

  async function action(key:string,fn:()=>Promise<{push?:string}|unknown>,success:string) {
    setBusy(key);setFeedbackAction(key);setError("");setNotice("");
    try {
      const result=await fn() as {push?:string};
      setNotice([success,result?.push&&messages[result.push]].filter(Boolean).join(" "));
      setRevision(value=>value+1);
      return true;
    } catch(failure) {setError(failure instanceof Error?failure.message:"No se pudo guardar el cambio.");}
    finally {setBusy(null);}
    return false;
  }
  function saveMaintenance(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    void action("maintenance",()=>patch("/admin/platform",{maintenance:data.has("maintenance"),maintenance_message:data.get("message")}),"Mantenimiento actualizado.");
  }
  function saveDownload(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const release=form.get("release_id");
    void action("download",()=>patch("/admin/platform",{download_enabled:form.has("enabled"),
      landing_url:String(form.get("landing_url")??"").trim()||null,...(release?{release_id:release}:{})}),"Descarga actualizada.");
  }
  function uploadApk(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedbackAction("apk");setNotice("");
    const file=new FormData(event.currentTarget).get("apk");
    if(!(file instanceof File)||!file.size||!/\.apk$/i.test(file.name)){
      setError("Selecciona un archivo APK.");return;
    }
    if(file.size>50000000){setError("El APK supera los 50 MB.");return;}
    void action("apk",async()=>{
      const {id,path,token}=await post<{id:string;path:string;token:string}>("/admin/platform/android/uploads",{filename:file.name,size:file.size});
      if(!scope.isCurrent())throw new Error("La sesión cambió. Inicia sesión para continuar.");
      const apk=new File([file],file.name,{type:apkMime});
      const stored=await supabase().storage.from("agrocic-apk").uploadToSignedUrl(path,token,apk,{contentType:apkMime});
      if(stored.error)throw new Error(`No se pudo subir el APK a Supabase. ${stored.error.message}`);
      const verified=await post<Release>(`/admin/platform/android/uploads/${id}/verify`,{});
      setUploadedRelease(verified);
      setReleaseChoice(verified.id);
    },"APK verificado y seleccionado. Guarda la publicación para habilitar la descarga.");
  }
  async function saveImage(slot:ImageSlot,selected:File|string) {
    const path=`/admin/platform/images/${slot}`;
    const ok=await action(slot,()=>{
      if(typeof selected==="string")return patch(path,{resource_id:selected});
      const form=new FormData();form.set("file",selected);
      return api(path,{method:"POST",body:form});
    },"Imagen de portada actualizada.");
    if(ok)setEditing(null);
  }
  if(platform.loading&&!platform.data)return <Loading />;
  if(platform.error&&!platform.data)return <ErrorNotice message={platform.error} onRetry={()=>setRevision(value=>value+1)} />;
  if(!settings)return null;
  const feedback=<>{error&&<ErrorNotice message={error} />}{notice&&<div role="status" className="alert alert-success">{notice}</div>}</>;
  const androidFeedback=["apk","download","push"].includes(feedbackAction);

  return <div className="platform-admin">
    {!androidFeedback&&feedback}
    <div className="platform-settings-grid">
      <section className="card">
        <h2><Wrench size={19}/> Mantenimiento</h2>
        <form className="form-stack" key={String(settings.maintenance)+settings.maintenance_message} onSubmit={saveMaintenance}>
          <label className="check-label"><input type="checkbox" name="maintenance" defaultChecked={settings.maintenance}/> Pausar el acceso a la plataforma</label>
          <label className="field">Mensaje de mantenimiento<textarea name="message" maxLength={300} rows={3}
            defaultValue={settings.maintenance_message||defaultMaintenanceMessage}/></label>
          <button className="button button-green" disabled={!!busy}>Guardar mantenimiento</button>
        </form>
      </section>
      <section className="card">
        <h2><Download size={19}/> Descarga de Android</h2>
        <form className="form-stack" onSubmit={uploadApk}>
          <label className="field">APK compilado y firmado<input name="apk" type="file" accept=".apk,application/vnd.android.package-archive" required disabled={!!busy}/></label>
          <button className="button button-outline" disabled={!!busy}>{busy==="apk"?"Subiendo y verificando…":"Subir APK"}</button>
          {feedbackAction==="apk"&&feedback}
        </form>
        <form className="form-stack release-settings" onSubmit={saveDownload} key={`${settings.release_id}:${settings.download_enabled}:${settings.landing_url}`}>
          <label className="field">Versión que se descarga<select name="release_id" value={releaseChoice??settings.release_id??""} onChange={event=>setReleaseChoice(event.target.value)}>
            <option value="">Seleccionar APK</option>
            {releases.map(release=><option key={release.id} value={release.id} disabled={release.version_code<(settings.android_version_code??0)}>
              {release.version_name} · código {release.version_code} · {(release.byte_size/1000000).toFixed(1)} MB</option>)}
          </select></label>
          <label className="field">URL pública HTTPS de la portada<input type="url" name="landing_url" maxLength={512} placeholder="https://…" defaultValue={settings.landing_url??""} /></label>
          <label className="check-label"><input type="checkbox" name="enabled" defaultChecked={settings.download_enabled} /> Mostrar «Descargar APK Android»</label>
          {!platform.data?.push_configured&&<p className="notice-small">El aviso fuera de la app requiere Firebase Cloud Messaging. La app conectada recibe las versiones desde Supabase.</p>}
          <button className="button button-green" disabled={!!busy}>Guardar publicación</button>
          {androidFeedback&&feedbackAction!=="apk"&&feedback}
          {platform.data?.push_configured&&settings.download_enabled&&!releases.find(row=>row.id===settings.release_id)?.pushed_at&&
            <button className="button button-outline" type="button" disabled={!!busy}
              onClick={()=>void action("push",()=>post("/admin/platform/android/push"),"")}>Reintentar aviso de Android</button>}
        </form>
      </section>
    </div>
    <h2>Imágenes de la portada</h2>
    <div className="platform-images-grid">
      {(Object.keys(landingImages) as ImageSlot[]).map(slot=><section key={slot} className="card">
        <img src={landingImage(slot,settings)} alt={landingImages[slot][0]} />
        <div className="platform-image-label"><h3>{landingImages[slot][0]}</h3>
          <div className="account-actions">
            <button type="button" className="icon-button" title="Editar imagen" aria-label={`Editar ${landingImages[slot][0]}`} disabled={!!busy}
              onClick={()=>{setError("");setEditing(slot);}}><Pencil size={16}/></button>
            {settings.images[slot]&&<button type="button" className="icon-button" title="Restaurar original" aria-label={`Restaurar ${landingImages[slot][0]}`} disabled={!!busy}
              onClick={()=>void action(slot,()=>patch(`/admin/platform/images/${slot}`,{reset:true}),"Imagen original restaurada.")}><RotateCcw size={16}/></button>}
          </div></div>
      </section>)}
    </div>
    {editing&&<LandingImageEditor key={editing} slot={editing} busy={busy===editing} error={error}
      onSave={selected=>void saveImage(editing,selected)} onClose={()=>{setError("");setEditing(null);}} />}
  </div>;
}

function LandingImageEditor({slot,busy,error,onSave,onClose}:{slot:ImageSlot;busy:boolean;error:string;onSave:(image:File|string)=>void;onClose:()=>void}) {
  const [source,setSource]=useState<"device"|"library">("device");
  const [file,setFile]=useState<File>();
  const [preview,setPreview]=useState("");
  const [resource,setResource]=useState("");
  const [expanded,setExpanded]=useState(false);
  const assets=useResource<Resource[]>(source==="library"?"/admin/course-resources":null);
  const selected=assets.data?.find(asset=>asset.id===resource);
  useEffect(()=>{
    if(!file){setPreview("");return;}
    const url=URL.createObjectURL(file);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  const image=source==="device"?file:selected?.id;
  const previewUrl=source==="device"?preview:selected&&courseImagePath(selected.url);
  return <Modal title={landingImages[slot][0]} onClose={()=>{if(!busy)onClose();}}>
    <form className="form-stack" onSubmit={event=>{event.preventDefault();if(image&&!busy)onSave(image);}}>
      <div className="account-actions" role="group" aria-label="Origen de la imagen">
        <button className="button button-outline" type="button" aria-pressed={source==="device"} onClick={()=>setSource("device")} disabled={busy}><Upload size={16}/> Dispositivo</button>
        <button className="button button-outline" type="button" aria-pressed={source==="library"} onClick={()=>setSource("library")} disabled={busy}><Images size={16}/> Recursos</button>
      </div>
      {source==="device"?<label className="field">Archivo de imagen<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={event=>setFile(event.target.files?.[0])}/></label>
        : <div className="resource-select field">
          <span>Imagen de Recursos</span>
          <button type="button" className="resource-select-trigger" aria-expanded={expanded} aria-controls={`resource-options-${slot}`}
            disabled={busy} onClick={()=>setExpanded(value=>!value)}>{selected?.name||"Seleccionar imagen"}<ChevronDown size={16}/></button>
          {expanded&&<div className="resource-select-options" id={`resource-options-${slot}`}>
            {assets.loading&&<Loading />}
            {assets.data?.length===0&&<p>No hay imágenes en Recursos.</p>}
            {assets.data?.map(asset=><button type="button" key={asset.id} aria-pressed={asset.id===resource} onClick={()=>{setResource(asset.id);setExpanded(false);}}>
              <img src={courseImagePath(asset.url)} alt="" /><span>{asset.name}</span>
            </button>)}
          </div>}
        </div>}
      {previewUrl&&<img className="resource-preview" src={previewUrl} alt="Vista previa de la portada" />}
      {(error||assets.error)&&<ErrorNotice message={error||assets.error} />}
      <div className="modal-actions">
        <button className="button button-green" type="submit" title="Guardar imagen" aria-label="Guardar imagen" disabled={!image||busy}>
          <Save size={18}/>{busy&&<span>Guardando…</span>}
        </button>
      </div>
    </form>
  </Modal>;
}
