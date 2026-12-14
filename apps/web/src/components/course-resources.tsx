"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useApi } from "./auth-provider";
import { useLearningRevision } from "./learning-media";
import { ErrorNotice, FormActions, Loading, Modal, useResource } from "./workspace-ui";
import { courseImagePath, isRemoteCourseImage } from "@/lib/course-image";

type Resource={id:string;name:string;url:string};
export function CourseResourcePicker({initial,fallback}:{initial?:string;fallback?:string}) {
  const revision=useLearningRevision(true);
  const resources=useResource<Resource[]>("/admin/course-resources",revision,true);
  const [selected,setSelected]=useState(initial??"");
  const [previewing,setPreviewing]=useState(false);
  const chosen=resources.data?.find(row=>row.id===selected);
  return <div className="course-resource-picker">
    <input type="hidden" name="cover_resource_id" value={selected} />
    <details>
      <summary>Fotografía de portada · {chosen?.name??(fallback?"Portada actual":"Seleccionar imagen")}</summary>
      {previewing&&chosen&&<img className="resource-preview" src={courseImagePath(chosen.url)} alt={chosen.name} />}
      {resources.error && <ErrorNotice message={resources.error} />}
      {resources.loading && !resources.data && <Loading />}
      <div className="resource-grid" role="group" aria-label="Portadas disponibles">
        {resources.data?.map(row=><button className="resource-option" key={row.id} type="button"
          aria-pressed={selected===row.id} onClick={()=>{setSelected(row.id);setPreviewing(true);}}>
          <img src={courseImagePath(row.url)} alt="" /><span>{row.name}</span>
        </button>)}
      </div>
    </details>
  </div>;
}

export function CourseResources() {
  const {api,patch,post}=useApi();
  const revision=useLearningRevision(true);
  const [query,setQuery]=useState("");
  const [local,setLocal]=useState(0);
  const resources=useResource<Resource[]>("/admin/course-resources",revision+local,true);
  const [editor,setEditor]=useState<{row?:Resource;remove?:boolean}>();
  const [preview,setPreview]=useState("");
  const [source,setSource]=useState<"url"|"file">("url");
  const [file,setFile]=useState<File>();
  const [filePreview,setFilePreview]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const validUrl=(value:string)=>isRemoteCourseImage(value)||/^[a-z0-9-]+\.webp$/.test(value);
  const open=(row?:Resource,remove=false)=>{
    setError("");setPreview(row?.url??"");setFile(undefined);setSource("url");setEditor({row,remove});
  };
  useEffect(()=>{
    if(!file){setFilePreview("");return;}
    const url=URL.createObjectURL(file);
    setFilePreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!editor || busy)return;
    const data=new FormData(event.currentTarget);
    const body={name:String(data.get("name")??"").trim(),url:preview.trim()};
    try {
      setBusy(true);setError("");
      if(editor.remove && editor.row) await api(`/admin/course-resources/${editor.row.id}`,{method:"DELETE"});
      else if(source==="file") {
        if(!file?.size)throw new Error("Selecciona una imagen de tu dispositivo.");
        const upload=new FormData();
        upload.set("name",body.name);upload.set("file",file);
        await api(editor.row?`/admin/course-resources/${editor.row.id}/upload`:"/admin/course-resources/upload",{method:"POST",body:upload});
      }
      else {
        if(!validUrl(body.url))throw new Error("Indica una URL HTTPS de una imagen.");
        if(editor.row) await patch(`/admin/course-resources/${editor.row.id}`,body);
        else await post("/admin/course-resources",body);
      }
      setLocal(value=>value+1);
      setEditor(undefined);
    } catch(failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo guardar el recurso.");
    } finally {setBusy(false);}
  }
  return <>
    <div className="resource-toolbar"><input type="search" placeholder="Buscar imagen" aria-label="Buscar imagen" value={query} onChange={e=>setQuery(e.target.value)}/><button className="button button-green" onClick={()=>open()}><Plus size={16}/> Agregar imagen</button></div>
    {resources.error && <ErrorNotice message={resources.error} />}
    {resources.loading && !resources.data && <Loading />}
    {resources.data&&!resources.data.some(row=>row.name.toLowerCase().includes(query.trim().toLowerCase()))&&<p>No hay imágenes para esta búsqueda.</p>}
    <div className="resource-grid resource-library">
      {resources.data?.filter(row=>row.name.toLowerCase().includes(query.trim().toLowerCase())).map(row=><article key={row.id} className="card resource-card">
        <img src={courseImagePath(row.url)} alt={row.name} loading="lazy" />
        <h3>{row.name}</h3>
        <div className="account-actions">
          <button className="icon-button" title="Editar recurso" aria-label={`Editar ${row.name}`} onClick={()=>open(row)}><Pencil size={16}/></button>
          <button className="icon-button destructive-icon" title="Eliminar recurso" aria-label={`Eliminar ${row.name}`} onClick={()=>open(row,true)}><Trash2 size={16}/></button>
        </div>
      </article>)}
    </div>
    {editor && <Modal title={editor.remove?"Eliminar imagen":editor.row?"Editar imagen":"Agregar imagen"} onClose={()=>setEditor(undefined)}>
      <form className="form-stack" onSubmit={save}>
        {editor.remove ? <p>Se retirará «{editor.row?.name}». Las capacitaciones asociadas recuperarán su portada anterior.</p> : <>
          <label className="field">Nombre<input name="name" defaultValue={editor.row?.name} maxLength={100} required /></label>
          <fieldset className="image-source"><legend>Origen</legend>
            <label><input type="radio" name="source" checked={source==="url"} onChange={()=>setSource("url")}/> URL de la imagen</label>
            <label><input type="radio" name="source" checked={source==="file"} onChange={()=>setSource("file")}/> Desde mi dispositivo</label>
          </fieldset>
          {source==="url"?<label className="field">URL<input name="url" value={preview} onChange={event=>setPreview(event.target.value)}
            maxLength={2048} required /></label>
           : <label className="field">Archivo de imagen<input type="file" accept="image/jpeg,image/png,image/webp" required={!file}
             onChange={event=>setFile(event.target.files?.[0])}/></label>}
          {source==="file"&&filePreview&&<img className="resource-preview" src={filePreview} alt="Vista previa del archivo" />}
          {source==="url"&&validUrl(preview)&&<img className="resource-preview" src={courseImagePath(preview)} alt="Vista previa" />}
        </>}
        {error && <ErrorNotice message={error} />}
        <FormActions busy={busy} onClose={()=>setEditor(undefined)} label={editor.remove?"Eliminar imagen":"Guardar imagen"} />
      </form>
    </Modal>}
  </>;
}
