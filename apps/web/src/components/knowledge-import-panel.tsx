"use client";
import {useState} from "react";
import {useApi} from "./auth-provider";

type Preview = {
 package_id:string; sha256:string;
 counts:{guides:number;condition_stages:number;images:number;descriptions:number;classification_rules:number};
 guides:Array<{import_key:string;title:string;stages:string[];published:boolean}>;
 warnings:string[];
};

export function KnowledgeImportPanel({onImported}:{onImported:()=>void}) {
 const {post,api}=useApi();
 const [manifest,setManifest]=useState<unknown>(null);
 const [preview,setPreview]=useState<Preview|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 async function loadLocal() {
  setPreview(null);setManifest(null);setError("");setNotice("");setBusy(true);
  try{
   const result=await api<{manifest:unknown;preview:Preview}|null>("/admin/library/knowledge/local");
   if(!result){setError("No hay un paquete local disponible; selecciona el JSON desde tus archivos.");return;}
   setManifest(result.manifest);setPreview(result.preview);
  }catch(failure){setError(failure instanceof Error?failure.message:"No se pudo cargar el paquete local.");}
  finally{setBusy(false);}
 }
 async function select(file:File|null) {
  setPreview(null);setManifest(null);setError("");setNotice("");
  if(!file)return;
  if(file.size>90*1024){setError("El paquete JSON de conocimiento no debe superar 90 KB.");return;}
  setBusy(true);
  try{
   const data:unknown=JSON.parse(await file.text());
   const result=await post<Preview>("/admin/library/knowledge/preview",data);
   setManifest(data);setPreview(result);
  }catch(failure){setError(failure instanceof Error?failure.message:"No se pudo leer el paquete.");}
  finally{setBusy(false);}
 }
 async function confirm() {
  if(!preview || manifest===null || busy)return;
  setBusy(true);setError("");setNotice("");
  try {
   const result=await post<{added:number;reused:number}>("/admin/library/knowledge/import",{manifest,sha256:preview.sha256,confirm:true});
   setNotice(`Importación guardada: ${result.added} fichas nuevas y ${result.reused} ya existentes. El paquete conserva sus referencias originales.`);
   setManifest(null);setPreview(null);onImported();
  }catch(failure){setError(failure instanceof Error?failure.message:"No se pudo guardar el paquete.");}
  finally{setBusy(false);}
 }
 return <section className="card" aria-label="Importar conocimiento del Drive">
  <h3>Fuente oficial de conocimiento de AgroCIC</h3>
  <p>Importa la versión verificada del Drive. Solo se muestran contenidos agronómicos oficiales; los registros anteriores se conservan como historial.</p>
  <button type="button" className="button button-outline" disabled={busy} onClick={()=>void loadLocal()}>Cargar paquete de Drive preparado</button>
  <label>Paquete JSON<input type="file" accept=".json,application/json" disabled={busy} onChange={event=>{void select(event.target.files?.[0]??null);event.target.value="";}}/></label>
  {busy&&<p role="status">Procesando el paquete...</p>}
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {preview&&<div>
   <p><strong>{preview.counts.guides} fichas</strong> · {preview.counts.condition_stages} etapas · {preview.counts.images} referencias de imágenes · {preview.counts.descriptions} descripciones · {preview.counts.classification_rules} reglas de clasificación</p>
   <ul>{preview.guides.map(guide=><li key={guide.import_key}>{guide.title}</li>)}</ul>
   <ul>{preview.warnings.map(warning=><li key={warning}>{warning}</li>)}</ul>
   <button type="button" className="button button-green" disabled={busy} onClick={()=>void confirm()}>Activar fichas oficiales y conservar fuentes</button>
  </div>}
 </section>;
}
