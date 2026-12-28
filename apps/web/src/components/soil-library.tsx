"use client";
import {DriveSourcesPanel} from "./drive-sources-panel";
import {Folder,FolderOpen} from "lucide-react";
import {useState} from "react";
import {useApi} from "./auth-provider";
import {Loading,useResource} from "./workspace-ui";
import type {Row} from "@/lib/types";

export function SoilLibrary({revision,refresh}:{revision:number;refresh:()=>void}){
 const {api}=useApi();
 const list=useResource<Row[]>("/soil-workspace/sources",revision);
 const [file,setFile]=useState<File>();
 const [prefix,setPrefix]=useState("GEO26");
 const [preview,setPreview]=useState<Row>();
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 async function run(work:()=>Promise<void>){
  setBusy(true);setMessage("");
  try{await work();}catch(e){setMessage(e instanceof Error?e.message:"Operación pendiente.");}finally{setBusy(false);}
 }
 async function inspect(confirm=false){
  if(!file)return;
  const data=new FormData();data.set("file",file);data.set("prefix",prefix);
  if(confirm)data.set("confirm",preview?.hash);
  const result=await api<Row>("/soil-workspace/sources",{method:"POST",body:data});
  if(confirm){setMessage("Original conservado en privado. Nuevas muestras en borrador · "+result.added);setPreview(undefined);refresh();}
  else setPreview(result);
 }
 return <>
  <section><h2>Fuentes y muestreos</h2>
   <p>Respalda informes y libros de cálculo. Los GeoJSON de análisis también permiten crear muestras. Para cargar filas de Excel usa Análisis de suelo → Importar archivos y ubicaciones.</p>
   <DriveSourcesPanel refresh={refresh}/>
   <div className="soil-inline">
    <label>Archivo privado<input disabled={busy} type="file" accept=".xlsx,.geojson,.pdf" onChange={e=>{setFile(e.target.files?.[0]);setPreview(undefined);setMessage("");}}/></label>
    {file?.name.toLowerCase().endsWith(".geojson")&&<label>Prefijo del lote<input value={prefix} disabled={busy} onChange={e=>{setPrefix(e.target.value);setPreview(undefined);}}/></label>}
    <button type="button" disabled={busy||!file} onClick={()=>run(()=>inspect())}>Revisar archivo</button></div>
   {preview&&<section>
    {preview.known&&<p>El original ya está en el archivo privado.</p>}
    {!!preview.rows.length&&<><p>Solo se agregarán códigos nuevos. Coteja los puntos con el informe antes de habilitarlos.</p>
    <div className="soil-table"><table><thead><tr><th>Código</th><th>Cultivo</th><th>Distrito del mapa</th><th>Control</th></tr></thead>
    <tbody>{preview.rows.map((r:Row)=><tr key={r.code}><td>{r.code}</td><td>{r.crop}</td><td>{r.place}</td><td>{r.exists?"Se conserva el existente":r.warnings.join(" · ")||"Por verificar"}</td></tr>)}</tbody></table></div></>}
    <button type="button" disabled={busy} onClick={()=>run(()=>inspect(true))}>{preview.rows.length?"Guardar original y agregar "+preview.rows.filter((r:Row)=>!r.exists).length+" muestras":"Guardar original"}</button>
   </section>}
   {(message||list.error)&&<p role="status">{message||list.error}</p>}
  </section>
  {list.loading?<Loading/>:<h3>Originales privados · {list.data?.length??0}</h3>}
  {list.data?.map(item=><section className="ag-file" key={item.sha256}>
    <div className="soil-inline"><strong>{item.filename}</strong><button disabled={busy} onClick={()=>run(async()=>{
      const r=await api<Row>("/soil-workspace/sources/"+item.sha256);
      const link=document.createElement("a");link.href=r.signedUrl;link.rel="noreferrer";link.click();
    })}>Descargar original</button></div>
    {item.summary.archive_only&&<p role="status">{item.summary.issue}</p>}
    {!!item.summary.count&&<p>{item.summary.count} puntos · {item.summary.alerts} con datos pendientes o diferencias de ubicación</p>}
    {(["extraction","products"] as const).map(key=>item.summary[key]?.length>0&&<details key={key}>
      <summary>{key==="extraction"?"Extracción por rendimiento":"Fuentes de nutrientes"} · {item.summary[key].length} filas</summary>
      <p>Valores de la hoja Formula de abonamiento. Requieren revisión antes de usarlos para calcular un plan.</p>
      <div className="soil-table"><table><thead><tr>{(key==="extraction"?["qq/ha","N","P","K"]:["Grupo","Fuente","N %","P %","K %","Mg %"]).map(label=><th key={label}>{label}</th>)}</tr></thead>
      <tbody>{item.summary[key].map((line:string[],i:number)=><tr key={i}>{line.map((value,k)=><td key={k}>{value||"—"}</td>)}</tr>)}</tbody></table></div>
    </details>)}
    {item.summary.sheets?.map((sheet:Row)=><details key={sheet.name}><summary>{sheet.name} · {sheet.formulas} fórmulas {sheet.errors.length>0&&" · Corregir "+sheet.errors.join(", ")}</summary>
     <p>Vista documental de las primeras condiciones del libro. Su publicación se gestiona en Métodos y reglas.</p>
     {sheet.rules.map((r:Row)=><p key={r.cell} style={{overflowWrap:"anywhere"}}><strong>{r.cell}</strong> <code>{r.expression}</code></p>)}
    </details>)}
  </section>)}
 </>;
}

function observationText(answers:Row) {
 const fields:Record<string,string>={soil_condition:"Suelo",rain:"Lluvia",vigor:"Vigor",leaf_color:"Hojas",apparent_health:"Salud",incident_type:"Incidencia"};
 const values:Record<string,string>={dry:"seco",moist:"húmedo",wet:"mojado",waterlogged:"encharcado",low:"bajo",medium:"medio",high:"alto",yes:"sí",no:"no",yellowish:"amarillentas",light_green:"verdes claras",dark_green:"verdes oscuras",poor:"mala",good:"buena",fair:"regular",pest:"plaga",disease:"enfermedad",other:"otra"};
 return Object.entries(answers).filter(([key])=>key in fields).map(([key,v])=>[fields[key],values[v]??String(v).replaceAll("_"," ")].join(" ")).join(" · ") || "Observación registrada";
}

function HistoryPages({page,setPage,more}:{page:number;setPage:(page:number)=>void;more:boolean}){
 if(!page&&!more)return null;
 return <div className="history-pages">
  <button type="button" className="button button-outline" disabled={!page} onClick={()=>setPage(page-1)}>Anterior</button>
  <span>Página {page+1}</span>
  <button type="button" className="button button-outline" disabled={!more} onClick={()=>setPage(page+1)}>Siguiente</button>
 </div>;
}

function ParcelFolder({folder,revision}:{folder:Row;revision:number}){
 const [open,setOpen]=useState(false);
 const [page,setPage]=useState(0);
 const log=useResource<Row[]>(open?`/agronomy/guidance/parcel/${folder.crop_id}?page=${page}`:null,revision);
 const Icon=open?FolderOpen:Folder;
 return <details className="parcel-folder" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary><Icon size={22} aria-hidden="true"/>
   <span>{folder.name}<small>{folder.location_label || "Sin ubicación"} · Última evaluación {new Date(folder.latest).toLocaleDateString("es-PE")}</small></span>
   <span>{folder.evaluations} {folder.evaluations===1?"evaluación":"evaluaciones"}</span>
  </summary>
  {open&&<div>
  {log.loading&&<Loading/>}
  {log.error&&<p role="alert">{log.error}</p>}
  {log.data?.map(({id,created_at,recommendation:r,evidence:e})=><details key={id}>
   <summary>{new Date(created_at).toLocaleString("es-PE")} · {["gemini","openai"].includes(r.source)?"IA y reglas":"Reglas"} · {r.reports} {r.reports===1?"reporte":"reportes"}</summary>
   <p>{r.note}</p><strong>{r.title||"Seguimiento sin tarea priorizada"}</strong>
   {r.rule&&<p>{r.rule} · versión {r.version}</p>}
   <p>{e.activities.length} labores recientes · {r.dry_count} reportes de suelo seco · {e.method||"Sin método aplicable"}</p>
   {e.soil&&<p>Referencia regional · pH {e.soil.ph??"—"} · CIC {e.soil.cec??"—"} meq/100 g</p>}
   {e.history.map((h:Row,i:number)=><p key={i}>{new Date(h.at).toLocaleDateString("es-PE")} · {observationText(h.answers)}</p>)}
  </details>)}
  <HistoryPages page={page} setPage={setPage} more={(page+1)*20<folder.evaluations}/>
  </div>}
 </details>;
}

export function GuidanceHistory({revision}:{revision:number}){
 const [page,setPage]=useState(0);
 const folders=useResource<Row[]>("/agronomy/guidance/folders?page="+page,revision);
 return <section><h2>Seguimiento de parcelas</h2>
  <p>Abre una carpeta para consultar sus evaluaciones, desde la más reciente. Las incidencias sin mejoría pasan a revisión.</p>
  {folders.loading&&<Loading/>}
  {folders.error&&<p role="alert">{folders.error}</p>}
  {folders.data?.length===0&&<p>Aún no hay evaluaciones con reportes.</p>}
  {folders.data?.slice(0,50).map(folder=><ParcelFolder key={folder.crop_id} folder={folder} revision={revision}/>)}
  <HistoryPages page={page} setPage={setPage} more={(folders.data?.length??0)>50}/>
 </section>;
}
