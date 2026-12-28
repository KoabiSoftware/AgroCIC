"use client";
import {useState} from "react";
import {useApi,useAuth} from "./auth-provider";
import type {Row} from "@/lib/types";
import {useResource} from "./workspace-ui";
type LocalSource={sha256:string;filename:string;folder:string;size:number};
type Preview={source:LocalSource;result?:Row;error?:string};

export function DriveSourcesPanel({refresh}:{refresh:()=>void}) {
 const {post,api}=useApi();const {profile}=useAuth();
 const list=useResource<LocalSource[]>(profile?.role==="admin"?"/soil-workspace/drive-sources":null);
 const assets=useResource<Array<LocalSource & {relative_path:string;mime_type:string}>>(profile?.role==="admin"?"/soil-workspace/official-drive-assets":null);
 const [selected,setSelected]=useState<string[]|null>(null);
 const [previews,setPreviews]=useState<Preview[]>([]);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [checks,setChecks]=useState<Record<string,string>>({});
 if(profile?.role!=="admin")return null;
 const files=list.data??[];
 async function openOriginal(hash:string){try{const item=await api<{signedUrl:string}>("/soil-workspace/official-drive-assets/"+hash);window.open(item.signedUrl,"_blank","noopener,noreferrer");}catch(e){setMessage(e instanceof Error?e.message:"No se pudo abrir el original.");}}
 const ids=selected??files.map(item=>item.sha256);
 async function previewAll(){
  setBusy(true);setMessage("");setPreviews([]);
  try{
   for(const source of files.filter(item=>ids.includes(item.sha256))){
    try{const result=await post<Row>("/soil-workspace/drive-sources/"+source.sha256,{});setPreviews(rows=>[...rows,{source,result}]);}
    catch(e){setPreviews(rows=>[...rows,{source,error:e instanceof Error?e.message:"No se pudo preparar."}]);}
   }
  }finally{setBusy(false);}
 }
 async function verify(source:LocalSource){
  setChecks(rows=>({...rows,[source.sha256]:"Comprobando fórmulas del original..."}));
  try{
   const result=await api<{sheets:Array<{sheet:number;total:number;matches:number}>}>("/soil-workspace/drive-sources/"+source.sha256+"/formulas");
   const total=result.sheets.reduce((n,row)=>n+row.total,0),matches=result.sheets.reduce((n,row)=>n+row.matches,0);
   setChecks(rows=>({...rows,[source.sha256]:matches+" de "+total+" fórmulas reproducidas en "+result.sheets.length+" hojas. Es una comprobación técnica del libro, no una dosis nueva."}));
  }catch(e){setChecks(rows=>({...rows,[source.sha256]:e instanceof Error?e.message:"No se pudo verificar."}));}
 }
 async function saveAll(){
  if(!previews.length)return;setBusy(true);setMessage("");
  let added=0,filesSaved=0,failed=0;
  try{
   for(const item of previews.filter(item=>item.result&&!item.error)){
    try{const data=await post<Row>("/soil-workspace/drive-sources/"+item.source.sha256,{confirm:item.result!.hash});added+=Number(data.added??0);filesSaved++;}
    catch(e){failed++;setPreviews(rows=>rows.map(row=>row.source.sha256===item.source.sha256?{...row,error:e instanceof Error?e.message:"No se pudo conservar el archivo."}:row));}
   }
   setMessage(`Originales conservados: ${filesSaved}. Muestras nuevas: ${added}. Errores: ${failed}. Los puntos siguen sujetos a las comprobaciones de identidad, ubicación y muestra.`);refresh();
  }finally{setBusy(false);}
 }
 if(!files.length)return <p>{list.loading?"Buscando el paquete local de Drive...": "No hay fuentes privadas de Drive disponibles en esta instalación."}</p>;
 return <section className="card" aria-label="Fuentes de Drive">
  <h3>Fuentes originales del Drive de AgroCIC</h3>
  {!!assets.data?.length&&<details><summary>Archivo oficial privado ({assets.data.length} originales)</summary>{assets.data.map(a=><p key={a.relative_path}>{a.filename} · {a.folder} <button type="button" onClick={()=>void openOriginal(a.sha256)}>Descargar</button></p>)}</details>}
  <p>{files.length} informes, GeoJSON y libros de cálculo disponibles en el paquete privado. Prepara e importa varios sin volver a descargarlos.</p>
  <label><input type="checkbox" checked={ids.length===files.length} disabled={busy} onChange={e=>{setSelected(e.target.checked?null:[]);setPreviews([]);}}/> Seleccionar todos</label>
  <details><summary>Ver archivos y seleccionar</summary>{files.map(file=><label key={file.sha256}><input type="checkbox" checked={ids.includes(file.sha256)} disabled={busy} onChange={e=>{setSelected(e.target.checked?[...new Set([...ids,file.sha256])]:ids.filter(id=>id!==file.sha256));setPreviews([]);}}/> {file.filename} — {file.folder}</label>)}</details>
  <details><summary>Comprobar las fórmulas oficiales</summary>{files.filter(f=>/^FORMATO (CAFE|CACAO|ARROZ)\.xlsx$/i.test(f.filename)).map(f=><div key={f.sha256}><button type="button" disabled={busy} onClick={()=>void verify(f)}>Comprobar {f.filename}</button>{checks[f.sha256]&&<p role="status">{checks[f.sha256]}</p>}</div>)}</details>
  <button type="button" disabled={busy||!ids.length} onClick={()=>void previewAll()}>Preparar {ids.length} archivos</button>
  {busy&&<p role="status">Procesando fuentes...</p>}
  {!!previews.length&&<><ul>{previews.map(item=><li key={item.source.sha256}>{item.source.filename}: {item.error??(item.result?.summary?.archive_only?"Solo archivo documental":item.result?.rows?.length?`${item.result.rows.length} puntos de suelo`:item.result?.known?"Ya conservado":"Listo para guardar")}</li>)}</ul>
  <button type="button" className="button button-green" disabled={busy||!previews.some(item=>item.result&&!item.error)} onClick={()=>void saveAll()}>Guardar originales y agregar muestras pendientes</button></>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
