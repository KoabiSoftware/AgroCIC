"use client";

import { useState, type FormEvent } from "react";
import { useApi } from "./auth-provider";
import { useResource } from "./workspace-ui";
import type { Row } from "@/lib/types";

export function CoffeeAdministration() {
  const { api, post, patch } = useApi();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const library = useResource<Row[]>("/admin/library",revision);
  const commercial = useResource<Row>("/admin/commercial",revision);
  const audit = useResource<Row[]>("/admin/audit",revision);
  const [entry,setEntry] = useState<Row | null>(null);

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

  const failure = error || library.error || commercial.error;
  return <section className="card coffee-services">
    <h2>Configuración de AgroCIC</h2>
    {failure && <p role="alert">{failure}</p>}
    <details><summary>Historial administrativo</summary>
      {audit.error && <p role="alert">{audit.error}</p>}
      {audit.data?.map(row => <p key={row.id}>{new Date(row.created_at).toLocaleString()} · {row.action} · {row.entity_id || "Configuración"}</p>)}
    </details>
    <details><summary>Biblioteca técnica</summary>
      <label>Guía para editar<select value={entry?.id ?? ""} onChange={event => setEntry(library.data?.find(row => row.id === event.target.value) ?? null)}>
        <option value="">Nueva guía</option>
        {library.data?.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}
      </select></label>
      <form key={entry?.id ?? "new"} onSubmit={event => submit(event, async fields => {
        const body = {title:fields.get("title"),category:fields.get("category"),source:fields.get("source"),symptoms:fields.get("symptoms"),
          body:fields.get("body"),image:fields.get("image") || null,published:fields.has("publish")};
        const saved = entry ? await patch<Row>(`/admin/library/${entry.id}`,body) : await post<Row>("/admin/library",body);
        setEntry(saved);
        const image = fields.get("image_file");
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
        setEntry(null);
      })}>
        <label>Título<input name="title" defaultValue={entry?.title} required maxLength={200} /></label>
        <label>Categoría<select name="category" defaultValue={entry?.category}><option value="pest">Plaga</option><option value="disease">Enfermedad</option><option value="deficiency">Deficiencia</option></select></label>
        <label>Fuente técnica<input name="source" defaultValue={entry?.source} required /></label>
        <label>Ilustración revisada<input type="file" name="image_file" accept="image/jpeg,image/png,image/webp" /></label>
        <label>WebP incluido en la app<input name="image" defaultValue={entry?.image} pattern="[a-z0-9-]+\.webp" /></label>
        <label>Síntomas<textarea name="symptoms" defaultValue={entry?.symptoms} /></label>
        <label>Contenido<textarea name="body" defaultValue={entry?.body} required /></label>
        <label><span><input type="checkbox" name="publish" defaultChecked={entry?.published} /> Publicar contenido revisado</span></label>
        <button disabled={busy}>Guardar guía</button>
      </form>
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
