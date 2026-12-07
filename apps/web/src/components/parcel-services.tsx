"use client";

import "./coffee-services.css";
import { FormEvent, useState } from "react";
import { useApi, useAuth } from "./auth-provider";
import { Loading, useResource } from "./workspace-ui";
import { createUuid } from "@/lib/uuid";
import { useSoilRevision } from "./soil-live";
import { SoilIssues } from "./soil-issues";

type Row = Record<string, any>;

function values(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

export function ParcelServices({ cropId, professional }: { cropId: string; professional: boolean }) {
  const { api, post } = useApi();
  const { session, profile } = useAuth();
  const premium = profile?.modality === "premium";
  const [sampleRequest, setSampleRequest] = useState<string>();
  const [tab, setTab] = useState("calculations");
  const [localRevision, setRevision] = useState(0);
  const revision = localRevision + useSoilRevision(tab === "soil" || tab === "calculations");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/crops/${cropId}`;
  const paths: Record<string, string> = { calculations: "calculations", soil: "soil-analyses", messages: "case/messages", proposals: "case/proposals", production: "production", activities: "activities", plans: "plans" };
  const data = useResource<Row | Row[]>(`${base}/${paths[tab]}`, revision);
  const planVersions = useResource<Row[]>(tab === "plans" ? `${base}/plan-versions` : null, revision);
  const expenses = useResource<Row[]>(tab === "production" ? `${base}/expenses` : null,revision);
  const labDrafts = useResource<Row[]>(tab === "soil" ? `${base}/laboratory-followups` : null,revision);
  const samples = useResource<Row[]>(tab === "soil" && !professional ? `${base}/lab-samples` : null,revision);
  const corrections = useResource<Row[]>(tab === "proposals" ? `${base}/activity-corrections` : null,revision);
  const correctionActivities = useResource<Row[]>(tab === "proposals" && professional ? `${base}/activities` : null,revision);
  const correctionPlans = useResource<Row[]>(tab === "proposals" && professional ? `${base}/plan-versions` : null,revision);
  const sales = useResource<Row[]>(tab === "production" && premium && !professional ? `${base}/sales` : null,revision);
  const catalog = useResource<Row[]>(tab === "calculations" ? "/commercial/catalog" : null,revision);
  const totals = useResource<Row>(tab === "production" ? `${base}/record-totals` : null, revision);
  const result = data.data;
  const rows = Array.isArray(result) ? result : [];
  const analysisForCalculation = useResource<Row[]>(!professional && tab === "calculations" ? `${base}/soil-analyses` : null, revision);

  async function perform(operation: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await operation();
      setRevision(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo completar la operación.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>, operation: (data: FormData) => Promise<unknown>) {
    const form = event.currentTarget;
    const fields = values(event);
    void perform(async () => {
      await operation(fields);
      form.reset();
    });
  }

  return <section className="card coffee-services">
    <h2>Servicios de la parcela</h2>
    <nav aria-label="Servicios de la parcela">
      {Object.entries({ calculations: "Abonamiento", soil: "Suelo", messages: "Soporte", proposals: "Revisiones", production: "Producción y gastos", activities: "Aplicaciones", plans: "Planes históricos" }).map(([id, label]) =>
        <button type="button" key={id} aria-pressed={tab === id} onClick={() => { setTab(id); setError(""); }}>{label}</button>)}
    </nav>
    {(error || data.error || totals.error || expenses.error || labDrafts.error) && <p role="alert">{error || data.error || totals.error || expenses.error || labDrafts.error}</p>}
    {data.loading && <Loading />}
    {tab === "calculations" && <>
      {catalog.data?.length ? <details><summary>Información comercial</summary>
        {catalog.data.map(row => <article key={row.id}>
          <strong>{row.sponsored ? row.name + " · Patrocinado" : row.composition}</strong>
          {row.sponsored && <><p>{row.composition}</p>
            {row.photo_url && <a href={row.photo_url} target="_blank" rel="noreferrer">Ver foto</a>}
            {row.technical_sheet_url && <a href={row.technical_sheet_url} target="_blank" rel="noreferrer">Ficha técnica</a>}
            {row.price != null && <p>{row.price} {row.currency}</p>}
            {row.contact_url && <a href={row.contact_url} target="_blank" rel="noreferrer">Contacto externo</a>}
          </>}
        </article>)}
      </details> : null}
      {!Array.isArray(result) && result && <>
        <p>{result.message}</p><p>{result.source_message}</p>
        {result.saved_plan && <p>Plan guardado · {result.method?.version} · {new Date(result.saved_plan.created_at).toLocaleString("es-PE")}</p>}
        {result.own_reviewed_analysis && <button type="button" onClick={()=>setTab("soil")}>Consultar análisis de la parcela</button>}
        {result.source?.sampled_on && <p>Muestreo {result.source.sampled_on}{result.source.distance_km!=null?` · ${result.source.distance_km.toFixed(2)} km · ${result.source.difference_m.toFixed(0)} m de diferencia de altitud`:""}</p>}
        {result.diagnostics ? <SoilIssues issues={result.diagnostics} /> : result.missing?.length>0 && <ul>{result.missing.map((item:string)=><li key={item}>{item}</li>)}</ul>}
        {result.recalculation && <details open={!!result.requires_recalculation}><summary>Recálculo posterior</summary><SoilIssues issues={[result.recalculation]} /></details>}
        {result.needs_plan_review && <p>Cambió el método o el análisis utilizado. Guarda otra solicitud para crear una revisión. El cálculo anterior sigue disponible en el historial.</p>}
        {result.result && <ul>{Object.entries(result.result as Record<string,{value:number;unit:string}>).map(([name,item])=><li key={name}>{name} · {item.value} {item.unit}</li>)}</ul>}
      </>}
      {!professional && <form onSubmit={event => submit(event, fields => post(`${base}/calculations`, {
        analysis_id: fields.get("analysis_id") || undefined,
        parent_id: fields.get("parent_id") || undefined,
      }))}>
        <label>Análisis de la parcela<select name="analysis_id"><option value="">Sin seleccionar</option>
          {analysisForCalculation.data?.filter(row=>row.review_status==="validated").map(row => <option key={row.id} value={row.id}>{row.sample_code || row.source || row.created_at}</option>)}</select></label>
        <label>Solicitud anterior<select name="parent_id"><option value="">Primera solicitud</option>
          {!Array.isArray(result) && result?.runs?.map((row: Row) => <option key={row.id} value={row.id}>{new Date(row.created_at).toLocaleString()}</option>)}</select></label>
        <button disabled={busy}>{!Array.isArray(result)&&result?.status==="ready_to_calculate"?"Generar plan de fertilización":"Guardar solicitud"}</button>
      </form>}
      {!Array.isArray(result) && result?.runs?.map((row: Row) => <details key={row.id}><summary>{new Date(row.created_at).toLocaleString()} · {row.status==="calculated"?"Calculado":"Pendiente de configuración"}</summary>
        {row.input_snapshot?.method?.version && <p>Versión {row.input_snapshot.method.version}</p>}{row.input_snapshot?.source?.message&&<p>{row.input_snapshot.source.message}</p>}
        {row.result && <ul>{Object.entries(row.result as Record<string,{value:number;unit:string}>).map(([name,item])=><li key={name}>{name} · {item.value} {item.unit}</li>)}</ul>}</details>)}
    </>}
    {tab === "soil" && <>
      {!professional && !premium && <p>Los análisis propios requieren Premium. Las referencias esperan criterios aprobados.</p>}
      {!professional && premium && <form onSubmit={event => submit(event, fields => {
        if (!fields.get("sampled_on")) fields.delete("sampled_on");
        return api(`${base}/soil-analyses`, {method:"POST",body:fields});
      })}>
        <label>Archivo original<input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" required /></label>
        <label>Fuente<input name="source" maxLength={300} /></label>
        <label>Fecha del análisis<input name="sampled_on" type="date" /></label>
        <button disabled={busy}>Subir análisis</button>
      </form>}
      {!professional && <form onSubmit={event => submit(event, fields => post(`${base}/laboratory-followups`, {analysis_id:fields.get("analysis") || undefined}))}>
        <label>Análisis vinculado<select name="analysis"><option value="">Por adjuntar</option>
          {rows.map(row => <option key={row.id} value={row.id}>{row.source || row.created_at}</option>)}</select></label>
        <button disabled={busy}>Guardar borrador de laboratorio</button>
      </form>}
      {labDrafts.data?.map(draft => <p key={draft.id}>Seguimiento de laboratorio · Borrador · {new Date(draft.created_at).toLocaleDateString()}</p>)}
      {!professional && premium && <button type="button" disabled={busy} onClick={() => void perform(async()=>{
        const id=sampleRequest ?? createUuid();
        setSampleRequest(id);
        await post(`${base}/lab-samples`,{id});
        setSampleRequest(undefined);
      })}>Registrar muestra de laboratorio</button>}
      {samples.data?.map(sample => <p key={sample.id}>{sample.id} · {sample.analysis_id ? "Resultado recibido" : "Esperando resultado"}</p>)}
      {rows.map(row => <details key={row.id}>
        <summary>{row.source || "Fuente sin registrar"} · {row.sampled_on || "Fecha sin registrar"} · {row.review_status === "validated" ? "Datos validados" : row.review_status === "draft" ? "Borrador" : "Revisión pendiente"}</summary>
        <SoilIssues issues={row.issues??[]} />
        {row.validated_parameters?.map((field:Row,index:number)=><p key={index}>{field.label} · {field.value} {field.unit} · {field.table}</p>)}
        {!professional && row.review_status === "validated" && <button type="button" disabled={busy} onClick={() => {
          const consent = !row.reference_consent_at;
          if (consent && !window.confirm("¿Autorizas usar los datos validados como referencia? El original seguirá privado.")) return;
          void perform(() => post(`${base}/soil-analyses/${row.id}/consent`,{consent}));
        }}>{row.reference_consent_at ? "Retirar autorización" : "Autorizar datos como referencia"}</button>}
        <p>{({ extracted: "Texto recuperado, requiere revisión", unreadable: "No se obtuvo texto legible", unavailable: "Extractor no disponible", pending: "Extracción pendiente" } as Row)[row.extraction_status]}</p>
        {row.extracted_parameters?.map((parameter:Row,index:number) => <p key={index}>{parameter.label} · {parameter.value} {parameter.unit}</p>)}
        {row.extracted_text && <pre>{row.extracted_text}</pre>}
        {row.original_path && <button type="button" onClick={() => void perform(async () => {
          const file = await api<{signed_url:string}>(`${base}/soil-analyses/${row.id}/url`);
          const link = document.createElement("a");
          link.href = file.signed_url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.click();
        })}>Abrir original</button>}
        <form onSubmit={event => submit(event, fields => post(`${base}/case/proposals`, {
          kind:"correction", analysis_id:row.id, justification:fields.get("justification"),
          proposed_values:{parameter:fields.get("parameter"), value:fields.get("value"), unit:fields.get("unit")},
        }))}>
          <label>Parámetro<input name="parameter" required /></label>
          <label>Valor original o corregido<input name="value" required /></label>
          <label>Unidad original<input name="unit" /></label>
          <label>Justificación<textarea name="justification" required /></label>
          <button disabled={busy}>Guardar propuesta de revisión</button>
        </form>
      </details>)}
    </>}
    {tab === "messages" && <>
      {rows.map(row => <article key={row.id}><strong>{row.author_id === session?.user.id ? "Tú" : ({ farmer:"Agricultor", agronomist:"Agrónomo", admin:"Administrador" } as Row)[row.author_role] || "Participante del caso"}</strong>
        <small> · {new Date(row.created_at).toLocaleString()} · {row.receipts?.some((receipt: Row) => receipt.reader_id !== row.author_id) ? "Leído" : "Enviado"}</small>
        <p>{row.body}</p></article>)}
      {rows.some(row => row.author_id !== session?.user.id && !row.receipts?.some((receipt: Row) => receipt.reader_id === session?.user.id)) &&
        <button type="button" disabled={busy} onClick={() => void perform(() => post(`${base}/case/read`, {
          ids:rows.filter(row => row.author_id !== session?.user.id).map(row => row.id),
        }))}>Marcar mensajes como leídos</button>}
      {(professional || premium) ? <form onSubmit={event => submit(event, fields => post(`${base}/case/messages`, {body:fields.get("body")}))}>
        <label>Mensaje<textarea name="body" required maxLength={10000} /></label><button disabled={busy}>Enviar</button>
      </form> : <p>Enviar mensajes de soporte requiere Premium. Tu historial se conserva.</p>}
    </>}
    {tab === "proposals" && <>
      {profile?.role === "agronomist" && <form onSubmit={event=>submit(event,fields=>{
        const [kind,id]=String(fields.get("record")).split(":");
        return post(`${base}/activity-corrections`,{
          activity_id:kind==="activity"?id:undefined,plan_version_id:kind==="plan"?Number(id):undefined,
          proposed_values:JSON.parse(String(fields.get("proposal"))),
          justification:fields.get("reason"),technical_basis:fields.get("basis"),
        });
      })}>
        <label>Registro a corregir<select name="record" required><option value="">Seleccionar</option>
          {correctionActivities.data?.map(row=><option key={row.id} value={"activity:"+row.id}>{row.title}</option>)}
          {correctionPlans.data?.map(row=><option key={row.revision} value={"plan:"+row.revision}>Plan · revisión {row.revision} · {row.snapshot?.notes}</option>)}
        </select></label>
        <label>Cantidades, productos, fechas o frecuencias propuestas<textarea name="proposal" required /></label>
        <label>Justificación<textarea name="reason" required /></label>
        <label>Respaldo técnico<textarea name="basis" required /></label>
        <button disabled={busy}>Guardar corrección pendiente</button>
      </form>}
      {corrections.data?.map(row => <details key={row.id}><summary>Corrección pendiente · {row.justification}</summary>
        <p>{row.technical_basis} · {new Date(row.created_at).toLocaleString()} · {row.author_id}</p>
        <pre>{JSON.stringify({anterior:row.before_values,propuesta:row.proposed_values},null,2)}</pre>
      </details>)}
      {professional && <form onSubmit={event => submit(event, fields => post(`${base}/case/proposals`, {
        kind:fields.get("kind"), justification:fields.get("justification"), proposed_values:{change:fields.get("change")},
      }))}>
        <label>Tipo<select name="kind"><option value="observation">Observación</option><option value="correction">Propuesta de corrección</option></select></label>
        <label>Cambio propuesto<textarea name="change" /></label>
        <label>Justificación<textarea name="justification" required /></label>
        <button disabled={busy}>Guardar para revisión</button>
      </form>}
      {rows.map(row => <article key={row.id}><strong>{row.kind === "observation" ? "Observación" : "Corrección"} · Pendiente</strong>
        <small> · {new Date(row.created_at).toLocaleString()}</small>
        <p>{row.justification}</p><pre>{JSON.stringify(row.proposed_values,null,2)}</pre></article>)}
    </>}
    {tab === "production" && <>
      <p>Totales por unidad y moneda de los registros de esta parcela.</p>
      {premium && totals.data?.expenses?.map((row: Row) => <p key={row.currency+":"+row.origin+":"+row.campaign}>
        {row.origin === "fertilization" ? "Fertilización" : row.origin === "other_activity" ? "Otras labores" : "Gastos independientes"} · {row.total} {row.currency}{row.campaign ? " · "+row.campaign : ""}
      </p>)}
      {totals.data?.production?.map((row: Row) => <p key={row.unit}>Producción registrada · {row.total} {row.unit}</p>)}
      {!professional && <form onSubmit={event => submit(event, fields => post(`${base}/production`, {
        harvested_on:fields.get("date"),quantity:Number(fields.get("quantity")),unit:fields.get("unit"),notes:fields.get("notes"),
      }))}>
        <label>Fecha<input type="date" name="date" required /></label>
        <label>Cantidad<input type="number" name="quantity" min="0.000001" step="any" required /></label>
        <label>Unidad original<select name="unit"><option value="kg">kg</option><option value="quintal">Quintal</option></select></label>
        <label>Notas<textarea name="notes" /></label>
        <button disabled={busy}>Guardar producción</button>
      </form>}
      {!professional && <form onSubmit={event => submit(event, fields => post(`${base}/expenses`, {
        incurred_on:fields.get("date"),description:fields.get("description"),amount:Number(fields.get("amount")),currency:fields.get("currency"),
        campaign:fields.get("campaign") || undefined,
      }))}>
        <label>Fecha del gasto<input type="date" name="date" required /></label>
        <label>Concepto<input name="description" required maxLength={200} /></label>
        <label>Campaña<input name="campaign" maxLength={120} required /></label>
        <label>Importe<input type="number" name="amount" min="0" step="0.01" required /></label>
        <label>Moneda<input name="currency" defaultValue="PEN" pattern="[A-Z]{3}" required /></label>
        <button disabled={busy}>Guardar gasto independiente</button>
      </form>}
      {expenses.data?.map(row => <p key={row.id}>{row.incurred_on} · {row.description} · {row.amount} {row.currency}{row.campaign ? " · "+row.campaign : ""}</p>)}
      {rows.map(row => <p key={row.id}>{row.harvested_on} · {row.quantity} {row.unit} · {row.notes}</p>)}
      {premium && !professional && <>
        <h3>Ventas de café cereza</h3>
        <p>Los indicadores de rentabilidad esperan el Excel financiero.</p>
        <form onSubmit={event => submit(event,fields=>post(`${base}/sales`,{
          sold_on:fields.get("date"),quantity:Number(fields.get("quantity")),unit:fields.get("unit"),
          unit_price:Number(fields.get("price")),currency:fields.get("currency"),
        }))}>
          <label>Fecha<input type="date" name="date" required /></label>
          <label>Cantidad<input type="number" name="quantity" min="0.000001" step="any" required /></label>
          <label>Unidad<select name="unit"><option value="kg">kg</option><option value="quintal">Quintal</option></select></label>
          <label>Precio por unidad<input type="number" name="price" min="0" step="any" required /></label>
          <label>Moneda<input name="currency" defaultValue="PEN" pattern="[A-Z]{3}" required /></label>
          <button disabled={busy}>Guardar venta</button>
        </form>
        {sales.data?.map(sale=><p key={sale.id}>{sale.sold_on} · {sale.quantity} {sale.unit} · {sale.unit_price} {sale.currency} por unidad</p>)}
      </>}
    </>}
    {tab === "activities" && rows.filter(row => row.category === "fertilization").map(row => <article key={row.id}>
      <strong>{row.title} · {({completed:"Completa",partial:"Parcial",skipped:"No realizada"} as Row)[row.status]}</strong>
      <p>{new Date(row.performed_at).toLocaleDateString()} · {row.details?.product} {row.details?.quantity} {row.details?.unit}</p>
      {row.details?.expense != null && <p>Gasto · {row.details.expense} {row.details.currency}</p>}
      <p>{row.notes}</p>
    </article>)}
    {tab === "plans" && rows.map(row => <article key={row.id}><strong>{row.details?.goal || "Plan histórico"}</strong>
      <p>{new Date(row.created_at).toLocaleDateString()} · {row.notes}</p><p>{row.review_notes}</p>
      {planVersions.data?.filter(version => version.plan_id === row.id).map(version => <details key={version.revision}><summary>{new Date(version.recorded_at).toLocaleString()} · {version.snapshot.status}</summary><p>{version.snapshot.notes}</p></details>)}
    </article>)}
    {Array.isArray(result) && !rows.length && <p>Todavía no hay registros.</p>}
    <button type="button" disabled={busy} onClick={() => setRevision(value => value + 1)}>Actualizar</button>
  </section>;
}

export function AssignedParcels() {
  const crops = useResource<Row[]>("/crops");
  const [selected, setSelected] = useState("");
  const plot = crops.data?.find(row => row.id === selected);
  return <>
    {crops.error && <p role="alert">{crops.error}</p>}
    <label className="field">Parcela<select value={selected} onChange={event => setSelected(event.target.value)}>
      <option value="">Seleccionar</option>
      {crops.data?.map(row => <option key={row.id} value={row.id}>{row.name} · {row.location_label || "Ubicación pendiente"}</option>)}
    </select></label>
    {plot && <><p>{plot.variety || "Variedad pendiente"} · {plot.area_ha ? `${plot.area_ha} ha` : "Área pendiente"}</p>
      <ParcelServices key={plot.id} cropId={plot.id} professional /></>}
  </>;
}

export function FarmerLibrary() {
  const [query,setQuery] = useState("");
  const library = useResource<Row[]>(`/library?q=${encodeURIComponent(query)}`);
  return <section className="card coffee-services">
    <h2>Biblioteca técnica</h2>
    <label>Buscar guías<input value={query} onChange={event => setQuery(event.target.value)} /></label>
    {library.loading && <Loading />}
    {library.error && <p role="alert">{library.error}</p>}
    {library.data?.length === 0 && <p>No se encontraron guías revisadas.</p>}
    {library.data?.map(entry => <details key={entry.id}><summary>{entry.title}</summary>
      {(entry.image_url || entry.image) && <img src={entry.image_url || `/images/${entry.image}`} alt={`Ilustración de ${entry.title}`} />}
      <p>{entry.symptoms}</p><p>{entry.body}</p><small>{entry.source}</small>
    </details>)}
  </section>;
}
