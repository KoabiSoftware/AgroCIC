"use client";

import { LocalGuideImages } from "./local-guide-images";
import { KnowledgeImportPanel } from "./knowledge-import-panel";
import {guideSectionText, type GuideSection} from "@/lib/guide-sections";
import { useState, useEffect, type FormEvent } from "react";
import {ImagePlus, Pencil, Plus, Search, BookOpen, ArrowLeft} from "lucide-react";
import {invalidateResource,resourceKey} from "@/lib/resource-cache";
import {guideEmotions} from "@/lib/guide-emotions";
import {useSoilRevision} from "./soil-live";
import { useApi, useAuth } from "./auth-provider";
import { useResource, useTransientNotice } from "./workspace-ui";
import { label, type CropType, type Row } from "@/lib/types";

export function CoffeeAdministration() {
  const { api, post, patch } = useApi();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [area,setArea]=useState("directory");
  const commercial = useResource<Row>("/admin/commercial",revision);
  const audit = useResource<Row[]>("/admin/audit",revision);

  async function submit(event: FormEvent<HTMLFormElement>, operation: (form: FormData) => Promise<unknown>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      await operation(data);
      form.reset();
      setRevision(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo guardar el registro.");
    } finally {
      setBusy(false);
    }
  }

  const failure = error || commercial.error;
  return <section className="card coffee-services">
    {failure && <p role="alert">{failure}</p>}
    <nav className="suite-switch" aria-label="Configuración">
      <button aria-pressed={area==="directory"} onClick={()=>setArea("directory")}>Proveedores y productos</button>
      <button aria-pressed={area==="audit"} onClick={()=>setArea("audit")}>Historial administrativo</button>
    </nav>
    <section hidden={area!=="audit"} className="suite-audit">
      {audit.error && <p role="alert">{audit.error}</p>}
      {audit.data?.map(row => <p key={row.id}>{new Date(row.created_at).toLocaleString()} · {row.action} · {row.entity_id || "Configuración"}</p>)}
    </section>
    <section hidden={area!=="directory"} className="suite-directory">
      <p>Los productos y convenios se guardan como borradores.</p>
      <h3>Proveedores</h3>
      <form onSubmit={event => submit(event, fields => post("/admin/commercial/suppliers",{name:fields.get("name")}))}>
        <label>Proveedor<input name="name" required /></label><button disabled={busy}>Guardar proveedor</button>
      </form>
      <h3>Productos</h3>
      <form onSubmit={event => submit(event, fields => post("/admin/commercial/products",{
        name:fields.get("name"),supplier_id:fields.get("supplier"),technical_notes:fields.get("technical_notes"),composition:fields.get("composition"),
        technical_sheet_url:fields.get("sheet") || undefined,photo_url:fields.get("photo") || undefined,
        contact_url:fields.get("contact") || undefined,price:fields.get("price") ? Number(fields.get("price")) : undefined,currency:fields.get("currency") || undefined,
      }))}>
        <label>Proveedor<select name="supplier" required><option value="">Seleccionar</option>
          {commercial.data?.suppliers?.map((row:Row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>Producto<input name="name" required /></label>
        <label>Composición técnica<textarea name="composition" required /></label>
        <label>Ficha HTTPS<input type="url" name="sheet" /></label><label>Foto HTTPS<input type="url" name="photo" /></label>
        <label>Contacto HTTPS<input type="url" name="contact" /></label><label>Precio<input type="number" min="0" step="any" name="price" /></label>
        <label>Moneda<input name="currency" maxLength={3} /></label>
        <label>Notas para revisión técnica<textarea name="technical_notes" /></label>
        <button disabled={busy}>Guardar producto</button>
      </form>
      <h3>Convenios</h3>
      <form onSubmit={event => submit(event, fields => post("/admin/commercial/agreements",{
        product_id:fields.get("product"),starts_on:fields.get("start") || undefined,ends_on:fields.get("end") || undefined,sponsored:fields.has("sponsored"),
      }))}>
        <label>Producto<select name="product" required><option value="">Seleccionar</option>
          {commercial.data?.products?.map((row:Row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>Inicio de vigencia<input type="date" name="start" /></label>
        <label>Fin de vigencia<input type="date" name="end" /></label>
        <label><span><input type="checkbox" name="sponsored" /> Patrocinado</span></label>
        <button disabled={busy}>Guardar convenio</button>
      </form>
      {commercial.data?.agreements?.map((row:Row) => <p key={row.id}>{commercial.data?.products?.find((item:Row) => item.id === row.product_id)?.name} · Borrador{row.sponsored ? " · Patrocinado" : ""} · {row.starts_on || "Sin inicio"} a {row.ends_on || "sin fin"}</p>)}
    </section>
  </section>;
}

export function GuideAdministration() {
  const { api, post, patch } = useApi();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice,setNotice] = useTransientNotice();
  const library = useResource<Row[]>("/admin/library",revision);
  const feedbackRevision=useSoilRevision(true,"professional_dashboard_revision");
  const guideFeedback=useResource<Row[]>("/admin/library/feedback",feedbackRevision);
  const [inbox,setInbox]=useState(false);
  const cropTypes = useResource<CropType[]>("/catalog/crop-types");
  const [entry,setEntry] = useState<Row | null>(null);
  const {scope,profile}=useAuth();
  const [editing,setEditing]=useState(false);
  const [query,setQuery]=useState("");
  const [group,setGroup]=useState("");
  const [preview,setPreview]=useState<Row>({});
  const [sections,setSections]=useState<GuideSection[]>([]);
  function changeSection(index:number,change:Partial<GuideSection>){
    setSections(items=>items.map((item,i)=>i===index?{...item,...change}:item));
  }
  const [photos,setPhotos]=useState<string[]>([]);
  const categories:Record<string,string>={pest:"Plaga",disease:"Enfermedad",deficiency:"Deficiencia",work:"Labor del cultivo"};
  const cover=(row:Row)=>row.image_url || (row.image?"/images/"+row.image:null);
  const matches=library.data?.filter(row=>(!group||row.category===group)&&
    [row.title,row.classification,row.symptoms,guideSectionText(row.sections)].join(" ").toLocaleLowerCase("es").includes(query.trim().toLocaleLowerCase("es")));
  function start(row:Row|null){
    setSections(row?.sections??[]);
    setEntry(row);setEditing(true);setError("");setNotice("");setPreview(row??{category:"pest"});setPhotos([]);
  }
  useEffect(()=>()=>photos.forEach(url=>URL.revokeObjectURL(url)),[photos]);
  const photo=photos[0]||cover(preview);
  function updatePreview(form:HTMLFormElement) {
    const data=new FormData(form);
    setPreview({...entry,...Object.fromEntries(data.entries()),image:entry?.image});
  }
  function previewFiles(form:HTMLFormElement){
    const data=new FormData(form);
    setPhotos([data.get("image_file"),...data.getAll("gallery")].map(f=>f instanceof File&&f.size?URL.createObjectURL(f):""));
  }

  async function submit(event: FormEvent<HTMLFormElement>, operation: (form: FormData) => Promise<unknown>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation(data);
      form.reset();
      setRevision(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo guardar el registro.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="ag-guides">
    <div className="ag-intro"><div><h2>{editing?(entry?"Editar guía":"Nueva guía"):"Biblioteca de campo"}</h2>
      <p>{editing?"Completa la ficha y revisa cómo la verá el agricultor.":"Las guías publicadas aparecen en Inicio, en «Descubre y reporta»."}</p></div>
      {editing?<button type="button" className="button button-outline" disabled={busy} onClick={()=>{setEditing(false);setPhotos([]);setError("");}}><ArrowLeft size={17}/>Volver a la biblioteca</button>:
        <button type="button" className="button button-green" onClick={()=>start(null)}><Plus size={17}/>Nueva guía</button>}
    </div>
    {(error||library.error) && <p role="alert">{error||library.error}</p>}
    {notice && <p className="alert alert-success" role="status">{notice}</p>}
    {!editing&&!inbox&&profile?.role==="admin"&&<KnowledgeImportPanel onImported={()=>setRevision(value=>value+1)}/>}
    {!editing&&<nav className="ag-tabs" aria-label="Contenido de guías">
      <button aria-pressed={!inbox} onClick={()=>setInbox(false)}>Fichas</button>
      <button aria-pressed={inbox} onClick={()=>setInbox(true)}>Opiniones de agricultores {guideFeedback.data&&<span>{guideFeedback.data.length}</span>}</button>
    </nav>}
    {!editing?inbox?<section className="card feedback-inbox"><h3>Últimas opiniones</h3>
      {guideFeedback.error&&<p role="alert">{guideFeedback.error}</p>}
      {guideFeedback.loading&&<p role="status">Consultando opiniones…</p>}
      {guideFeedback.data?.length===0&&<p>Aquí recibirás las valoraciones y los comentarios de cada guía.</p>}
      {guideFeedback.data?.map(row=>{
        const [emoji,name]=guideEmotions[row.emotion]??(row.helpful?["😊","Le ayudó"]:["💬","Sugiere mejoras"]);
        return <article key={row.id}><span aria-label={name}>{emoji}</span><div><h4>{row.entry?.title}</h4>
          <small>{name} · {new Date(row.rated_at).toLocaleString("es-PE")}</small>
          {row.feedback&&<p>{row.feedback}</p>}</div></article>;
      })}</section>:<><div className="ag-tools"><label className="ag-search"><Search size={18}/><input type="search" aria-label="Buscar guías" placeholder="Buscar por título o síntoma" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <select aria-label="Categoría de guía" value={group} onChange={e=>setGroup(e.target.value)}><option value="">Todas las categorías</option>
        {Object.entries(categories).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
      <small>{matches?.length??0} fichas</small></div>
      {library.loading&&<p role="status">Cargando biblioteca…</p>}
      {!library.loading&&matches?.length===0&&<p className="card">No hay guías para esta selección.</p>}
      <div className="ag-gallery">{matches?.map(row=><article key={row.id}>
        <div className="ag-cover">{cover(row)?<img loading="lazy" src={cover(row)} alt={row.title}/>:<BookOpen size={38}/>}
          <span className="ag-state" data-live={row.published}>{row.published?"Publicada":"Borrador"}</span></div>
        <div><small>{categories[row.category]} · {row.stages?.length?row.stages.map(label).join(", "):"Todas las etapas"}</small>
          <h3>{row.title}</h3><p>{row.classification||row.body}</p>
          <button className="button button-outline" onClick={()=>start(row)}><Pencil size={16}/>Editar guía</button></div>
      </article>)}</div></>:<div className="ag-editor">
      <form className="card" onChange={e=>updatePreview(e.currentTarget)} onSubmit={event => submit(event, async fields => {
        if(sections.some(part=>!part.title.trim()||!part.content.trim())) throw new Error("Completa el subtítulo y el contenido de cada sección o quítala.");
        const body = {sections:sections.map(({title,content})=>({title:title.trim(),content:content.trim()})),title:fields.get("title"),category:fields.get("category"),source:fields.get("source"),symptoms:fields.get("symptoms"),
          body:fields.get("body"),image:entry?.image || null,published:fields.has("publish"),
          crop_type_id:fields.get("crop_type_id") || null,stages:fields.getAll("stage"),classification:fields.get("classification")};
        const image = fields.get("image_file");
        const gallery = fields.getAll("gallery").filter((file):file is File=>file instanceof File && file.size>0);
        if ((entry?.gallery_paths?.length??0)+gallery.length>5) throw new Error("La galería admite hasta cinco fotos adicionales.");
        if([image,...gallery].some(f=>f instanceof File&&f.size>10*1024*1024))throw new Error("Cada foto debe pesar como máximo 10 MB.");
        if(!String(body.title??"").trim()||!String(body.body??"").trim()||!String(body.source??"").trim())throw new Error("Completa el título, la descripción y la fuente antes de guardar.");
        const attachments = gallery.length>0 || (image instanceof File && image.size>0);
        const draft = attachments ? {...body,published:false} : body;
        const saved = entry ? await patch<Row>(`/admin/library/${entry.id}`,draft) : await post<Row>("/admin/library",draft);
        setEntry({...entry,...saved});
        if (image instanceof File && image.size > 0) {
          const multipart = new FormData();
          multipart.set("file",image);
          try {
            await api(`/admin/library/${saved.id}/image`, {method:"POST",body:multipart});
          } catch {
            setRevision(value => value + 1);
            throw new Error("La guía se guardó. Vuelve a adjuntar la imagen para completar la carga.");
          }
        }
        for (const file of gallery) {
          const multipart = new FormData();
          multipart.set("file",file);
          try { await api(`/admin/library/${saved.id}/image?append=true`,{method:"POST",body:multipart}); }
          catch {
            setRevision(value => value + 1);
            throw new Error("La guía se guardó. Revisa las imágenes cargadas antes de adjuntar las faltantes.");
          }
        }
        if (attachments && body.published) await patch(`/admin/library/${saved.id}`,body);
        setNotice(body.published ? "Guía publicada para los agricultores." : "Borrador guardado.");
        invalidateResource(scope,resourceKey(profile?.role,"/library?q="),true);
        setEntry(null);setEditing(false);setPhotos([]);setGroup("");setQuery("");
      })}>
        <fieldset disabled={busy}><legend>1 · Identificación</legend>
        <label>Título<input name="title" defaultValue={entry?.title} required maxLength={200} /></label>
        <label>Categoría<select name="category" defaultValue={entry?.category}><option value="pest">Plaga</option><option value="disease">Enfermedad</option><option value="deficiency">Deficiencia</option><option value="work">Labor del cultivo</option></select></label>
        <label>Cultivo<select name="crop_type_id" defaultValue={entry?.crop_type_id || ""}><option value="">Todos</option>{cropTypes.data?.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <fieldset className="ag-stages"><legend>Etapas de aplicación</legend>
          {['nursery','growing','productive','harvest'].map(stage=><label key={stage}><span><input type="checkbox" name="stage" value={stage} defaultChecked={entry?.stages?.includes(stage)} /> {label(stage)}</span></label>)}
          <small>Sin selección se muestra en todas las etapas.</small>
        </fieldset>
        <label>Clasificación específica<input name="classification" maxLength={160} defaultValue={entry?.classification}/></label>
        </fieldset>
        <fieldset disabled={busy}><legend>2 · Fotos de campo</legend>
          {entry?.knowledge_import_key&&profile?.role==="admin"&&<LocalGuideImages key={entry.id} entryId={entry.id} onAttached={saved=>{setEntry(previous=>({...previous,...saved}));setRevision(value=>value+1);}}/>}
          <label>Foto de portada<input type="file" name="image_file" accept="image/jpeg,image/png,image/webp" onChange={e=>previewFiles(e.target.form!)}/></label>
          <label>Galería adicional ({entry?.gallery_paths?.length||0} de 5)<input type="file" name="gallery" multiple accept="image/jpeg,image/png,image/webp" onChange={e=>previewFiles(e.target.form!)}/></label>
          <small>JPG, PNG o WebP de hasta 10 MB por imagen. La portada se puede reemplazar.</small>
        </fieldset>
        <fieldset disabled={busy}><legend>3 · Información para el agricultor</legend>
          <label>{preview.category==="work"?"Pasos de la labor":"Síntomas"}<textarea rows={3} placeholder="Una indicación por línea" name="symptoms" defaultValue={entry?.symptoms} maxLength={10000}/></label>
          {sections.map((part,index)=><div key={index} className="guide-section-editor">
            <label>Subtítulo {index+1}
              <input required maxLength={120} placeholder="Ej. Condiciones favorables" value={part.title}
                onChange={e=>changeSection(index,{title:e.target.value})}/>
            </label>
            <label>Contenido {index+1}
              <textarea required rows={3} maxLength={10000} value={part.content}
                onChange={e=>changeSection(index,{content:e.target.value})}/>
            </label>
            <button type="button" className="button button-outline" aria-label={`Quitar subtítulo ${index+1}`}
              onClick={()=>setSections(items=>items.filter((_,i)=>i!==index))}>Quitar subtítulo</button>
          </div>)}
          <button type="button" className="button button-outline" disabled={sections.length>=20}
            onClick={()=>setSections(items=>[...items,{title:"",content:""}])}>
            <Plus size={18} aria-hidden="true"/>{sections.length>=20?"Máximo de 20 subtítulos":"Agregar subtítulo"}
          </button>
          <label>Descripción<textarea name="body" rows={5} defaultValue={entry?.body} required maxLength={50000}/></label>
          <label>Fuente técnica y créditos de las fotos<textarea name="source" rows={3} defaultValue={entry?.source} required maxLength={500}/></label>
        </fieldset>
        <label className="ag-check"><input type="checkbox" name="publish" defaultChecked={entry?.published??true}/>Publicar para los agricultores</label>
        <button className="button button-green" disabled={busy}>{busy?"Guardando…":"Guardar guía"}</button>
        {error&&<p role="alert">{error}</p>}
      </form>
      <aside className="card ag-preview"><small>VISTA PREVIA · {categories[preview.category]}</small>
        <h3>{String(preview.title||"Título de la guía")}</h3><p>{preview.classification}</p>
        <div className="ag-cover">{photo?<img alt="Portada" src={photo}/>:<ImagePlus size={38}/>}</div>
        <div className="ag-thumbs">{[...(entry?.gallery_urls??[]),...photos.slice(1)].filter(Boolean).map(url=><img key={url} src={url} alt="Imagen de galería"/>)}</div>
        {preview.symptoms&&<><strong>{preview.category==="work"?"Pasos":"Síntomas"}</strong><p>{preview.symptoms}</p></>}
        {sections.map((part,index)=><div key={index}><strong>{part.title}</strong><p>{part.content}</p></div>)}
        <p>{preview.body}</p><small>{preview.source}</small>
      </aside></div>}

    </section>;
}
