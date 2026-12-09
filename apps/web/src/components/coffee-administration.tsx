"use client";

import { useState, type FormEvent } from "react";
import { useApi } from "./auth-provider";
import { useResource, useTransientNotice } from "./workspace-ui";
import { label, type CropType, type Row } from "@/lib/types";

export function CoffeeAdministration() {
  const { api, post, patch } = useApi();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
    <h2>Configuración de AgroCIC</h2>
    {failure && <p role="alert">{failure}</p>}
    <details><summary>Historial administrativo</summary>
      {audit.error && <p role="alert">{audit.error}</p>}
      {audit.data?.map(row => <p key={row.id}>{new Date(row.created_at).toLocaleString()} · {row.action} · {row.entity_id || "Configuración"}</p>)}
    </details>
    <details><summary>Proveedores, productos y convenios</summary>
      <p>Los productos y convenios se guardan como borradores.</p>
      <form onSubmit={event => submit(event, fields => post("/admin/commercial/suppliers",{name:fields.get("name")}))}>
        <label>Proveedor<input name="name" required /></label><button disabled={busy}>Guardar proveedor</button>
      </form>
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
    </details>
  </section>;
}

export function GuideAdministration({admin}:{admin:boolean}) {
  const { api, post, patch } = useApi();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice,setNotice] = useTransientNotice();
  const library = useResource<Row[]>("/admin/library",revision);
  const guideFeedback = useResource<Row[]>(admin ? "/admin/library/feedback" : null,revision);
  const cropTypes = useResource<CropType[]>("/catalog/crop-types");
  const [entry,setEntry] = useState<Row | null>(null);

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

  return <section className="card coffee-services">
    <h2>Guías de campo</h2>
    {(error||library.error) && <p role="alert">{error||library.error}</p>}
    {notice && <p className="alert alert-success" role="status">{notice}</p>}
      <label>Guía para editar<select value={entry?.id ?? ""} onChange={event => setEntry(library.data?.find(row => row.id === event.target.value) ?? null)}>
        <option value="">Nueva guía</option>
        {library.data?.map(row => <option key={row.id} value={row.id}>{row.title} · {row.published ? "Publicada" : "Borrador"}</option>)}
      </select></label>
      <form key={entry?.id ?? "new"} onSubmit={event => submit(event, async fields => {
        const body = {title:fields.get("title"),category:fields.get("category"),source:fields.get("source"),symptoms:fields.get("symptoms"),
          body:fields.get("body"),image:fields.get("image") || null,published:fields.has("publish"),
          crop_type_id:fields.get("crop_type_id") || null,stages:fields.getAll("stage"),classification:fields.get("classification")};
        const image = fields.get("image_file");
        const gallery = fields.getAll("gallery").filter((file):file is File=>file instanceof File && file.size>0);
        if ((entry?.gallery_paths?.length??0)+gallery.length>5) throw new Error("La galería admite hasta cinco fotos adicionales.");
        const attachments = gallery.length>0 || (image instanceof File && image.size>0);
        const draft = attachments ? {...body,published:false} : body;
        const saved = entry ? await patch<Row>(`/admin/library/${entry.id}`,draft) : await post<Row>("/admin/library",draft);
        setEntry(saved);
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
        setEntry(null);
      })}>
        <label>Título<input name="title" defaultValue={entry?.title} required maxLength={200} /></label>
        <label>Categoría<select name="category" defaultValue={entry?.category}><option value="pest">Plaga</option><option value="disease">Enfermedad</option><option value="deficiency">Deficiencia</option><option value="work">Labor del cultivo</option></select></label>
        <label>Cultivo<select name="crop_type_id" defaultValue={entry?.crop_type_id || ""}><option value="">Todos</option>{cropTypes.data?.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <fieldset><legend>Etapas de aplicación</legend>
          {['nursery','growing','productive','harvest'].map(stage=><label key={stage}><span><input type="checkbox" name="stage" value={stage} defaultChecked={entry?.stages?.includes(stage)} /> {label(stage)}</span></label>)}
          <small>Sin selección se muestra en todas las etapas.</small>
        </fieldset>
        <label>Clasificación específica<input name="classification" maxLength={160} defaultValue={entry?.classification}/></label>
        <label>Fuente técnica<input name="source" defaultValue={entry?.source} required /></label>
        <label>Ilustración revisada<input type="file" name="image_file" accept="image/jpeg,image/png,image/webp" /></label>
        <label>Galería ({entry?.gallery_paths?.length || 0} de 5)<input type="file" name="gallery" multiple accept="image/jpeg,image/png,image/webp" /></label>
        <label>WebP incluido en la app<input name="image" defaultValue={entry?.image} pattern="[a-z0-9-]+\.webp" /></label>
        <label>Síntomas<textarea name="symptoms" defaultValue={entry?.symptoms} /></label>
        <label>Contenido<textarea name="body" defaultValue={entry?.body} required /></label>
        <label><span><input type="checkbox" name="publish" defaultChecked={entry?.published} /> Publicar contenido revisado</span></label>
        <button disabled={busy}>Guardar guía</button>
      </form>
      {admin && <details><summary>Opiniones de agricultores</summary>
        {guideFeedback.error && <p role="alert">{guideFeedback.error}</p>}
        {guideFeedback.data?.length === 0 && <p>Todavía no hay opiniones.</p>}
        {guideFeedback.data?.map((row,index)=><article key={`${row.entry_id}:${row.rated_at}:${index}`}>
          <h3>{row.entry?.title}</h3><p>{row.helpful ? "Le ayudó" : "Pide mejoras"} · {new Date(row.rated_at).toLocaleDateString("es-PE")}</p>
          {row.feedback && <p>{row.feedback}</p>}
        </article>)}
      </details>}
    </section>;
}
