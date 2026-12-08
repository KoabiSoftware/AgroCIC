"use client";
import { ChevronDown, Download, Images, Pencil, RotateCcw, Save, Upload, Wrench } from "lucide-react";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { courseImagePath } from "@/lib/course-image";
import { API_URL } from "@/lib/api";
import { useApi, useAuth } from "./auth-provider";
import { defaultMaintenanceMessage, landingImage, landingImages, useLandingStatus, type ImageSlot, type LandingSettings } from "./platform-status";
import { ErrorNotice, Loading, Modal, useResource } from "./workspace-ui";

type Release={id:string;version_code:number;version_name:string;byte_size:number;pushed_at:string|null};
type ApkTicket={release:Release}|{id:string;signedUrl:string};
type Platform={settings:LandingSettings;releases:Release[];push_configured:boolean};
type Resource={id:string;name:string;url:string};
const apkMime="application/vnd.android.package-archive";
const messages:Record<string,string>={
  sent:"Se envió el aviso al canal de Android.",
  already_sent:"Esta versión ya tiene un aviso enviado.",
  failed:"La descarga está activa. Firebase rechazó el aviso, puedes reintentarlo.",
  sending:"Ya hay un envío en curso para esta versión.",
  disabled:"Habilita primero la descarga de una versión.",
};

function uploadSignedApk(url:string,file:File,signal:AbortSignal,onProgress:(percent:number)=>void) {
  return new Promise<void>((resolve,reject)=>{
    const interrupted="La sesión cambió. Inicia sesión para continuar.";
    if(signal.aborted){reject(new Error(interrupted));return;}
    const request=new XMLHttpRequest();
    const abort=()=>request.abort();
    request.open("PUT",url);
    request.setRequestHeader("Content-Type",apkMime);
    request.upload.onprogress=event=>{
      if(event.lengthComputable)onProgress(Math.round(event.loaded/event.total*100));
    };
    request.onload=()=>{
      if(request.status>=200&&request.status<300)resolve();
      else reject(new Error(`No se pudo subir el APK (${request.status}). Vuelve a seleccionar el archivo.`));
    };
    request.onerror=()=>reject(new Error("Se interrumpió la carga. Comprueba tu conexión y vuelve a seleccionar el APK."));
    request.onabort=()=>reject(new Error(interrupted));
    request.onloadend=()=>signal.removeEventListener("abort",abort);
    signal.addEventListener("abort",abort,{once:true});
    request.send(file);
  });
}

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
  const [apkProgress,setApkProgress]=useState<{text:string;percent?:number}>();
  const listedReleases=platform.data?.releases??[];
  const releases=uploadedRelease&&!listedReleases.some(item=>item.id===uploadedRelease.id)
    ? [uploadedRelease,...listedReleases] : listedReleases;
  const selectedReleaseId=releaseChoice??settings?.release_id??"";
  const selectedRelease=releases.find(release=>release.id===selectedReleaseId);

  async function action(key:string,fn:()=>Promise<unknown>,success:string) {
    setBusy(key);setFeedbackAction(key);setError("");setNotice("");
    try {
      const result=await fn() as {push?:string;message?:string};
      setNotice([result?.message??success,result?.push&&messages[result.push]].filter(Boolean).join(" "));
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
    void action("download",()=>patch("/admin/platform",{download_enabled:form.has("enabled"),
      landing_url:String(form.get("landing_url")??"").trim()||null,...(selectedReleaseId?{release_id:selectedReleaseId}:{})}),"Descarga actualizada.");
  }
  function uploadApk(event:ChangeEvent<HTMLInputElement>) {
    const file=event.currentTarget.files?.[0];
    event.currentTarget.value="";
    if(!file)return;
    void action("apk",async()=>{
      if(!file.size||!/\.apk$/i.test(file.name))throw new Error("Selecciona un archivo APK.");
      if(file.size>50000000)throw new Error("El APK supera los 50 MB.");
      setApkProgress({text:"Comprobando archivo…"});
      const digest=crypto.subtle&&await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
      const sha256=digest&&Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
      const ticket=await post<ApkTicket>("/admin/platform/android/uploads",{filename:file.name,size:file.size,sha256});
      if("release" in ticket){
        if(ticket.release.version_code<(settings?.android_version_code??0)){
          return {message:`La versión ${ticket.release.version_name} ya estaba verificada. La descarga tiene una versión más reciente.`};
        }
        setUploadedRelease(ticket.release);
        setReleaseChoice(ticket.release.id);
        return {message:`La versión ${ticket.release.version_name} ya estaba verificada y quedó seleccionada.`};
      }
      setApkProgress({text:"Subiendo APK",percent:0});
      await uploadSignedApk(ticket.signedUrl,file,scope.signal,percent=>setApkProgress({text:"Subiendo APK",percent}));
      setApkProgress({text:"Verificando firma…"});
      const release=await post<Release>(`/admin/platform/android/uploads/${ticket.id}/verify`,{});
      setUploadedRelease(release);
      setReleaseChoice(release.id);
    },"APK verificado y seleccionado.").finally(()=>setApkProgress(undefined));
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
        <form className="form-stack" onSubmit={saveDownload} key={`${settings.release_id}:${settings.download_enabled}:${settings.landing_url}`}>
          <div className="apk-selection">
            <p>{selectedRelease?<>Versión seleccionada <strong>{selectedRelease.version_name}</strong><br />
              <span>Código {selectedRelease.version_code} · {(selectedRelease.byte_size/1000000).toFixed(1)} MB</span></>:"Selecciona un APK firmado."}</p>
            <label className="button button-outline apk-file-picker" data-busy={!!busy}>
              <Upload size={17}/> Elegir APK<input name="apk" type="file" accept=".apk,application/vnd.android.package-archive" disabled={!!busy} onChange={uploadApk}/>
            </label>
          </div>
          {apkProgress&&<div className="apk-progress" role="status">
            <span>{apkProgress.text}{apkProgress.percent!==undefined&&` · ${apkProgress.percent}%`}</span>
            {apkProgress.percent!==undefined&&<progress value={apkProgress.percent} max={100} aria-label="Progreso de carga del APK" />}
          </div>}
          {feedbackAction==="apk"&&feedback}
          <label className="check-label"><input type="checkbox" name="enabled" defaultChecked={settings.download_enabled} disabled={!!busy}/> Mostrar la descarga en la portada</label>
          <details className="apk-options" open={!settings.landing_url||(!selectedRelease&&releases.length>0)?true:undefined}>
            <summary>Opciones de descarga</summary>
            <div className="form-stack">
              {releases.length>0&&<label className="field">Versiones verificadas<select name="release_id" value={selectedReleaseId} disabled={!!busy} onChange={event=>setReleaseChoice(event.target.value)}>
                <option value="" disabled>Seleccionar APK</option>
                {releases.map(release=><option key={release.id} value={release.id} disabled={release.version_code<(settings.android_version_code??0)}>
                  {release.version_name} · código {release.version_code}</option>)}
              </select></label>}
              <label className="field">URL pública de la portada<input type="url" name="landing_url" maxLength={512} placeholder="https://…" defaultValue={settings.landing_url??""} /></label>
              {platform.data?.push_configured&&settings.download_enabled&&!releases.find(row=>row.id===settings.release_id)?.pushed_at&&
                <button className="button button-outline" type="button" disabled={!!busy}
                  onClick={()=>void action("push",()=>post("/admin/platform/android/push"),"")}>Reintentar aviso de Android</button>}
            </div>
          </details>
          <button className="button button-green" disabled={!!busy}>{busy==="download"?"Guardando…":"Guardar descarga"}</button>
          {androidFeedback&&feedbackAction!=="apk"&&feedback}
        </form>
      </section>
      <section className="card">
        <h2><Download size={19}/> Descarga de Windows</h2>
        {settings.windows_version_name?<p>Versión publicada <strong>{settings.windows_version_name}</strong> ·{" "}
          <a href={`${API_URL}/platform/windows/download`}>{settings.windows_download_format === "installer" ? "Descargar instalador" : "Descargar ZIP"}</a></p>:<p>Aún no hay una versión pública para Windows.</p>}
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
