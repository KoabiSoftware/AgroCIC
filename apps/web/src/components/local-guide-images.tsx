"use client";
import {useState} from "react";
import {useApi} from "./auth-provider";
import {useResource} from "./workspace-ui";
import type {Row} from "@/lib/types";

type ReferenceImage={id:string;filename:string;stage:string;mime_type:string;size:number};
export function LocalGuideImages({entryId,onAttached}:{entryId:string;onAttached:(row:Row)=>void}) {
 const {post}=useApi();
 const sources=useResource<ReferenceImage[]>("/admin/library/"+entryId+"/local-images");
 const [selected,setSelected]=useState("");
 const [rights,setRights]=useState(false);
 const [append,setAppend]=useState(true);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 async function attach(){
  if(!selected||!rights||busy)return;
  setBusy(true);setMessage("");
  try{const result=await post<Row>("/admin/library/"+entryId+"/local-image",{source_id:selected,append,confirm_rights:true});onAttached(result);setMessage("Imagen incorporada a la ficha.");setSelected("");setRights(false);}
  catch(e){setMessage(e instanceof Error?e.message:"No se pudo incorporar la imagen.");}
  finally{setBusy(false);}
 }
 if(!sources.data?.length)return <p>{sources.loading?"Buscando imágenes originales...":"No hay imágenes locales de esta ficha."}</p>;
 const current=sources.data.find(image=>image.id===selected);
 return <section className="card"><h4>Imágenes de referencia del Drive ({sources.data.length})</h4>
 <p>Selecciona las imágenes con permiso de uso para la portada y el carrusel. El paquete privado conserva las demás.</p>
 <label>Imagen de referencia<select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setRights(false);}}><option value="">Selecciona una imagen</option>{sources.data.map(image=><option value={image.id} key={image.id}>{image.stage.replaceAll("_"," ")} · {image.filename}</option>)}</select></label>
 {current&&<a href={"https://drive.google.com/file/d/"+current.id+"/view"} target="_blank" rel="noreferrer">Ver original en Drive</a>}
 <label>Destino<select value={append?"gallery":"cover"} disabled={busy} onChange={e=>setAppend(e.target.value==="gallery")}><option value="gallery">Galería adicional</option><option value="cover">Portada (reemplaza la actual)</option></select></label>
 <label><span><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)} disabled={busy}/> Confirmo que se puede utilizar esta imagen y que verifiqué su referencia.</span></label>
 <button type="button" className="button button-outline" disabled={busy||!rights||!selected} onClick={()=>void attach()}>Incorporar imagen</button>
 {message&&<p role="status">{message}</p>}
 </section>;
}
