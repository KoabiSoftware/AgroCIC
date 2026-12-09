"use client";

import "./coffee-services.css";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useApi, useAuth } from "./auth-provider";
import { invalidateResource, resourceKey } from "@/lib/resource-cache";
import { Empty, Loading, Modal, useResource, useTransientNotice } from "./workspace-ui";
import { useSoilRevision } from "./soil-live";
import { SoilIssues } from "./soil-issues";
import { label, type Crop } from "@/lib/types";
import { ArrowLeft, Bug, ChevronLeft, ChevronRight, FlaskConical, Leaf, Search, Share2, Shovel, Star } from "lucide-react";

type Row = Record<string, any>;

function values(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

export function ParcelServices({ cropId, professional, onOpenPlan, initialTab = "calculations" }: { cropId: string; professional: boolean; onOpenPlan?: () => void; initialTab?: "calculations" | "soil" | "messages" | "production" }) {
  const { api, post } = useApi();
  const { session, profile } = useAuth();
  const premium = profile?.modality === "premium";
  const [tab, setTab] = useState<string>(professional ? initialTab : "production");
  const [localRevision, setRevision] = useState(0);
  const revision = localRevision + useSoilRevision(tab === "soil" || tab === "calculations");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const base = `/crops/${cropId}`;
  const paths: Record<string, string> = { calculations: "calculations", soil: "soil-analyses", messages: "case/messages", proposals: "case/proposals", production: "production", activities: "activities", plans: "plans" };
  const data = useResource<Row | Row[]>(`${base}/${paths[tab]}`, revision);
  const planVersions = useResource<Row[]>(tab === "plans" ? `${base}/plan-versions` : null, revision);
  const expenses = useResource<Row[]>(tab === "production" ? `${base}/expenses` : null,revision);
  const labDrafts = useResource<Row[]>(tab === "soil" ? `${base}/laboratory-followups` : null,revision);
  const corrections = useResource<Row[]>(tab === "proposals" ? `${base}/activity-corrections` : null,revision);
  const correctionActivities = useResource<Row[]>(tab === "proposals" && professional ? `${base}/activities` : null,revision);
  const correctionPlans = useResource<Row[]>(tab === "proposals" && professional ? `${base}/plan-versions` : null,revision);
  const sales = useResource<Row[]>(tab === "production" && premium && !professional ? `${base}/sales` : null,revision);
  const catalog = useResource<Row[]>(tab === "calculations" ? "/commercial/catalog" : null,revision);
  const totals = useResource<Row>(tab === "production" ? `${base}/record-totals` : null, revision);
  const result = data.data;
  const calculation = tab === "calculations" && !Array.isArray(result) ? result : null;
  const issues: Row[] = calculation?.diagnostics ?? [];
  const actionNeeded = issues.some(issue => issue.code === "modality_missing");
  const ready = calculation?.status === "ready_to_calculate" || calculation?.status === "calculated" && !calculation?.saved_plan;
  const history: Row[] = calculation?.runs ?? [];
  const rows = Array.isArray(result) ? result : [];

  async function perform(operation: () => Promise<unknown>) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await operation();
      setRevision(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo completar la operación.");
    } finally {
      saving.current = false;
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

  return <section className="card coffee-services" id="servicios">
    {professional && <><h2>Servicios de la parcela</h2>
    <nav aria-label="Servicios de la parcela">
      {Object.entries({ calculations: "Abonamiento", soil: "Suelo", messages: "Soporte", proposals: "Revisiones", production: "Producción y gastos", activities: "Aplicaciones", plans: "Planes históricos" }).map(([id, label]) =>
        <button type="button" key={id} aria-pressed={tab === id} onClick={() => { setTab(id); setError(""); }}>{label}</button>)}
    </nav></>}
    {(error || data.error || totals.error || expenses.error || labDrafts.error) && <p role="alert">{error || data.error || totals.error || expenses.error || labDrafts.error}</p>}
    {data.loading && <Loading />}
    {tab === "calculations" && <>
      {calculation && <section className="fertilization-status" aria-labelledby="fertilization-title">
        <h3 id="fertilization-title">{calculation.saved_plan ? "Plan de fertilización guardado" : ready ? "Tu plan está listo para generar"
          : actionNeeded ? "Elige cómo vas a fertilizar" : calculation.needs_plan_review ? "Tu plan necesita revisión" : "Tu plan está pendiente"}</h3>
        {actionNeeded && onOpenPlan && <button type="button" onClick={onOpenPlan}>Ir a Aplicar</button>}
        {professional && <><p>{calculation.message} · {calculation.source_message}</p>
          <SoilIssues issues={issues} />
          {calculation.recalculation && <details open={!!calculation.requires_recalculation}><summary>Recálculo posterior</summary><SoilIssues issues={[calculation.recalculation]} /></details>}
        </>}
      </section>}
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
      {calculation && <>
        {calculation.saved_plan && <p>{calculation.source_message} · {new Date(calculation.saved_plan.created_at).toLocaleString("es-PE")}</p>}
        {calculation.source?.sampled_on && <p>Muestreo {calculation.source.sampled_on}{calculation.source.distance_km!=null?` · ${calculation.source.distance_km.toFixed(2)} km · ${calculation.source.difference_m.toFixed(0)} m de diferencia de altitud`:""}</p>}
        {calculation.result && <CalculationAmounts result={calculation.result} />}
      </>}
      {history.length > 0 && <details className="fertilization-history"><summary>Historial de solicitudes ({history.length})</summary>
        {history.map(row => <details key={row.id}><summary>{new Date(row.created_at).toLocaleString("es-PE")} · {row.status==="calculated" ? "Plan calculado" : "Pendiente"}</summary>
          {professional && row.input_snapshot?.method?.version && <p>Versión {row.input_snapshot.method.version}</p>}
          {row.input_snapshot?.source?.message && <p>{row.input_snapshot.source.message}</p>}
          {row.result && <CalculationAmounts result={row.result} />}
        </details>)}
      </details>}
    </>}
    {tab === "soil" && <>
      {labDrafts.data?.map(draft => <p key={draft.id}>Seguimiento de laboratorio · Borrador · {new Date(draft.created_at).toLocaleDateString()}</p>)}
      {rows.map(row => <details key={row.id}>
        <summary>{row.source || "Fuente sin registrar"} · {row.sampled_on || "Fecha sin registrar"} · {row.review_status === "validated" ? "Datos validados" : row.review_status === "draft" ? "Borrador" : "Revisión pendiente"}</summary>
        <SoilIssues issues={row.issues??[]} />
        {row.validated_parameters?.map((field:Row,index:number)=><p key={index}>{field.label} · {field.value} {field.unit} · {field.table}</p>)}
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

const correctionLabels = {
  product: "Producto",
  quantity: "Cantidad y unidad",
  application_date: "Fecha de aplicación",
  frequency: "Frecuencia",
};

export function PlanCorrections({ cropId, planId, onChange }: { cropId: string; planId: string; onChange: () => void }) {
  const { post } = useApi();
  const { profile } = useAuth();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useTransientNotice();
  const path = `/crops/${cropId}`;
  const versions = useResource<Row[]>(`${path}/plan-versions`);
  const corrections = useResource<Row[]>(`${path}/activity-corrections`, revision);
  const planVersions = versions.data?.filter(version => version.plan_id === planId) ?? [];
  const latest = planVersions[0];
  const history = corrections.data?.filter(row => planVersions.some(version => version.revision === row.plan_version_id)) ?? [];

  async function save(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const fields = values(event);
    if (busy || !latest) return;
    const changes = Object.fromEntries(Object.keys(correctionLabels).flatMap(key => {
      const value = String(fields.get(key) ?? "").trim();
      return value ? [[key, value]] : [];
    }));
    if (!Object.keys(changes).length) return setError("Indica al menos un cambio en el plan.");
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await post(`${path}/activity-corrections`, {
        plan_version_id: latest.revision,
        proposed_values: changes,
        justification: fields.get("justification"),
        technical_basis: fields.get("technical_basis"),
      });
      form.reset();
      setRevision(current => current + 1);
      setNotice("Corrección guardada para revisión.");
      onChange();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo guardar la corrección.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="plan-correction-fields">
    <h3>Correcciones del plan</h3>
    {(error || versions.error || corrections.error) && <p role="alert">{error || versions.error || corrections.error}</p>}
    {notice && <p role="status">{notice}</p>}
    {(versions.loading || corrections.loading) && <Loading />}
    {latest && profile?.role === "agronomist" && <form className="form-stack" onSubmit={save}>
      <p>Propón los cambios necesarios para la revisión {latest.revision}.</p>
      <label>Producto<input name="product" maxLength={200} /></label>
      <label>Cantidad y unidad<input name="quantity" maxLength={120} /></label>
      <label>Fecha de aplicación<input name="application_date" type="date" /></label>
      <label>Frecuencia<input name="frequency" maxLength={160} /></label>
      <label>Justificación<textarea name="justification" maxLength={10000} required /></label>
      <label>Respaldo técnico<textarea name="technical_basis" maxLength={10000} required /></label>
      <button type="submit" className="button button-green" disabled={busy}>{busy ? "Guardando…" : "Guardar corrección"}</button>
    </form>}
    {!corrections.loading && !corrections.error && history.length === 0 && <p>Aún no hay correcciones para este plan.</p>}
    {history.map(row => <details key={row.id}>
      <summary>Pendiente · {new Date(row.created_at).toLocaleString("es-PE")}</summary>
      <p>Responsable · {row.author?.full_name || (profile && row.author_id === profile.id ? profile.full_name : row.author_id ?? "Cuenta retirada")}</p>
      <p><strong>Justificación</strong> {row.justification}</p>
      <p><strong>Respaldo técnico</strong> {row.technical_basis}</p>
      <ul>{Object.entries(row.proposed_values ?? {}).map(([key, value]) =>
        <li key={key}>{correctionLabels[key as keyof typeof correctionLabels] ?? key} · {String(value)}</li>)}</ul>
    </details>)}
  </section>;
}

const guideCategories = [
  {id:"pests",title:"Plagas y enfermedades",description:"Consulta síntomas y registra lo que ves",icon:Bug},
  {id:"deficiency",title:"Deficiencias de nutrientes",description:"Reconoce señales en tus plantas",icon:FlaskConical},
  {id:"work",title:"Labores del cultivo",description:"Aprende cómo realizar cada labor",icon:Shovel},
];

function guideClassification(entry:Row) {
  return entry.classification || ({pest:"Plaga",disease:"Enfermedad",deficiency:"Deficiencia",work:"Labor"} as Row)[entry.category];
}

type GuideView = "pests" | "deficiency" | "work" | "search" | "favorites" | "all";

export function FarmerLibrary({crop,onReport}: {crop:Crop;onReport:(entry:Row)=>void}) {
  const [view,setView] = useState<GuideView>();
  const [detail,setDetail] = useState<string>();
  const [query,setQuery] = useState("");
  const [filter,setFilter] = useState("");
  const [reactions,setReactions] = useState<Record<string,Row>>({});
  const browserPanel=useRef<HTMLDivElement>(null);
  const library = useResource<Row[]>(view ? "/library?q=" : null);
  const title = view === "all" ? "Guías de campo" : view === "search" ? "Buscar guías" : view === "favorites" ? "Guías favoritas" :
    guideCategories.find(category=>category.id===view)?.title;
  const cropEntries = library.data?.filter(entry=>!entry.crop_type_id || entry.crop_type_id===crop.crop_type_id);
  const current = detail ? cropEntries?.find(entry=>entry.id===detail) : undefined;
  useEffect(()=>{
    if(!view) return;
    const cancel=requestAnimationFrame(()=>{
      const panel=browserPanel.current;
      panel?.closest(".modal")?.scrollTo({top:0});
      if(view==="search" && !detail) panel?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
      else if(detail) panel?.querySelector<HTMLButtonElement>(".guide-back")?.focus();
    });
    return ()=>cancelAnimationFrame(cancel);
  },[view,detail]);
  const normalize = (value:string) => value.toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  const search = normalize(query.trim());
  const searchable = view === "search" || view === "all";
  const groups = new Map<string,Row[]>();
  function open(next:GuideView) {
    setQuery(""); setFilter(""); setDetail(undefined); setView(next);
  }
  for (const entry of cropEntries ?? []) {
    const category = searchable || view === "favorites" ? filter : view;
    if (category && (category === "pests" ? !["pest","disease"].includes(entry.category) : category !== entry.category)) continue;
    if (view === "favorites" && !(reactions[entry.id] ?? entry.engagement)?.favorite) continue;
    if (searchable && search && !normalize([entry.title,entry.classification,entry.symptoms,entry.body].join(" ")).includes(search)) continue;
    const stages:string[]=entry.stages??[];
    const stage=stages.includes(crop.stage) ? crop.stage : stages[0] || "";
    const group=groups.get(stage)??[];
    group.push(entry);
    groups.set(stage,group);
  }
  const stages=[...new Set([crop.stage,"nursery","growing","productive","harvest",...groups.keys()])].filter(stage=>groups.has(stage));
  return <section className="card coffee-services field-discovery" id="biblioteca">
    <button type="button" className="card field-history-link field-mobile-only" onClick={()=>open("all")}>
      <span className="list-icon"><Leaf size={20} aria-hidden="true"/></span>
      <span><strong>Guías de campo</strong><small>Consultas prácticas y fichas técnicas</small></span>
      <ChevronRight size={18} aria-hidden="true"/>
    </button>
    <div className="field-discovery-heading">
      <h2 className="farmer-section-title">Descubre y reporta</h2>
      <div>
        <button type="button" className="icon-button" aria-label="Buscar guías" title="Buscar guías" onClick={()=>open("search")}><Search size={20}/></button>
        <button type="button" className="icon-button" aria-label="Guías favoritas" title="Guías favoritas" onClick={()=>open("favorites")}><Star size={20}/></button>
      </div>
    </div>
    <div className="field-category-list" aria-label="Categorías de guías">
      {guideCategories.map(item=><button key={item.id} type="button" className="field-category" onClick={()=>open(item.id as GuideView)}>
        <span className={`field-guide-mark${item.id === "pests" ? " field-guide-mark-incident" : ""}`}><item.icon size={22} aria-hidden="true"/></span>
        <span><strong>{item.title}</strong><small>{item.description}</small></span><ChevronRight size={18} aria-hidden="true"/>
      </button>)}
    </div>
    {view && <Modal title={current?.title ?? title ?? "Guías"} onClose={()=>setView(undefined)}>
      <div className="guide-browser" ref={browserPanel} key={current?.id ?? view}>
        {current ? <>
          <button type="button" className="guide-back" onClick={()=>setDetail(undefined)}><ArrowLeft size={17}/> {title}</button>
          <GuideDetail entry={current} engagement={reactions[current.id] ?? current.engagement}
            onReaction={saved=>setReactions(previous=>({...previous,[current.id]:saved}))}
            onReport={entry=>{setView(undefined);onReport(entry);}}/>
        </> : <>
          {searchable && <label className="field">Enfermedad, síntoma o labor
            <input type="search" placeholder="Ej. roya o deshierbo" value={query} onChange={event=>setQuery(event.target.value)}/>
          </label>}
          {searchable && <button type="button" className="button button-outline field-mobile-only" onClick={()=>open("favorites")}><Star size={16} aria-hidden="true"/> Favoritas</button>}
          {(searchable || view==="favorites") && <label className="field">Categoría
            <select value={filter} onChange={event=>setFilter(event.target.value)}><option value="">Todas</option>
              {guideCategories.map(category=><option value={category.id} key={category.id}>{category.title}</option>)}
            </select>
          </label>}
          {library.loading && <Loading/>}
          {library.error && <p role="alert">{library.error}</p>}
          {cropEntries && !stages.length && <Empty
            title={view==="favorites" ? "Sin guías favoritas" : "Sin guías para mostrar"}
            description={view==="favorites" ? "Usa la estrella de una ficha para guardarla aquí." :
              searchable && (search || filter) ? "Prueba con otro término o categoría." : "Las guías aparecerán cuando el equipo técnico las publique."}/>}
          <div className="field-guide-groups">
            {stages.map(stage=><section className="field-guide-group" key={stage}>
              <h3>{stage ? label(stage) : "Todas las etapas"}</h3>
              {groups.get(stage)?.map(entry=>{
                const icon=guideCategories.find(category=>category.id===(["pest","disease"].includes(entry.category) ? "pests" : entry.category))?.icon ?? Leaf;
                const Icon=icon;
                return <button type="button" className="guide-result" key={entry.id} onClick={()=>setDetail(entry.id)}>
                  <span className={`field-guide-mark${["pest","disease"].includes(entry.category) ? " field-guide-mark-incident" : ""}`}><Icon size={20}/></span>
                  <span><strong>{entry.title}</strong><small>{guideClassification(entry)}</small></span>
                  {(reactions[entry.id]??entry.engagement)?.favorite && <Star size={16} fill="currentColor" aria-label="Favorita"/>}
                  <ChevronRight size={18} aria-hidden="true"/>
                </button>;
              })}
            </section>)}
          </div>
        </>}
      </div>
    </Modal>}
  </section>;
}

function GuideDetail({entry,engagement,onReaction,onReport}: {entry:Row;engagement?:Row;onReaction:(saved:Row)=>void;onReport:(entry:Row)=>void}) {
  const {patch} = useApi();
  const {scope,profile} = useAuth();
  const [image,setImage] = useState(0);
  const [negative,setNegative] = useState(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useTransientNotice();
  const images:string[] = [entry.image_url || (entry.image ? `/images/${entry.image}` : null),...(entry.gallery_urls || [])].filter(Boolean);
  const galleryIndex = Math.min(image, images.length-1);
  const favorite=!!engagement?.favorite;
  const stages=(entry.stages??[]).map(label);
  const symptoms=String(entry.symptoms??"").split("\n").map(line=>line.trim().replace(/^[-•]\s*/,"")).filter(Boolean);
  async function save(fields:Row) {
    if (busy) return;
    setBusy(true);
    try {
      const saved=await patch<Row>(`/library/${entry.id}/engagement`,fields);
      invalidateResource(scope,resourceKey(profile?.role,"/library?q="));
      onReaction(saved);
      if (fields.helpful != null) {setNegative(false);setMessage("Gracias por tu opinión.");}
    } catch {setMessage("No se pudo guardar. Vuelve a intentarlo cuando tengas conexión.");}
    finally {setBusy(false);}
  }
  async function share() {
    const text = `${entry.title}\n${entry.symptoms || entry.body}\n${entry.source}`;
    try {
      if (navigator.share) await navigator.share({title:entry.title,text});
      else {await navigator.clipboard.writeText(text);setMessage("Texto copiado para compartir.");}
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setMessage("No se pudo compartir la ficha.");
    }
  }
  return <article className="guide-detail">
    <header className="guide-detail-actions">
      <p><strong>{guideClassification(entry)}</strong>{stages.length ? ` · ${stages.join(", ")}` : ""}</p>
      <button type="button" className="icon-button" disabled={busy} aria-pressed={favorite} aria-label={favorite?"Quitar de favoritas":"Guardar en favoritas"} title={favorite?"Quitar de favoritas":"Guardar en favoritas"}
        onClick={()=>save({favorite:!favorite})}><Star size={20} fill={favorite?"currentColor":"none"}/></button>
      <button type="button" className="icon-button" onClick={share} aria-label="Compartir guía" title="Compartir guía"><Share2 size={20}/></button>
    </header>
    {images.length > 0 && <figure className="guide-gallery">
      <img src={images[galleryIndex]} alt={`Foto ${galleryIndex+1} de ${entry.title}`}/>
      {images.length > 1 && <figcaption>
        <button type="button" className="icon-button" aria-label="Foto anterior" onClick={()=>setImage((galleryIndex+images.length-1)%images.length)}><ChevronLeft size={20}/></button>
        <span aria-live="polite">{galleryIndex+1} de {images.length}</span>
        <button type="button" className="icon-button" aria-label="Foto siguiente" onClick={()=>setImage((galleryIndex+1)%images.length)}><ChevronRight size={20}/></button>
      </figcaption>}
    </figure>}
    {symptoms.length > 0 && <section><h3>Síntomas</h3><ul>{symptoms.map((symptom,index)=><li key={index}>{symptom}</li>)}</ul></section>}
    <p className="field-guide-body">{entry.body}</p>
    {entry.source && <small>Fuente técnica · {entry.source}</small>}
    <div className="form-actions">
      {entry.category !== "work" && <button type="button" className="button button-green" onClick={()=>onReport(entry)}>Ocurre en mi parcela</button>}
    </div>
    <p>¿Te ayudó esta ficha?</p>
    <div className="form-actions">
      <button type="button" disabled={busy} aria-pressed={engagement?.helpful === true} onClick={()=>save({helpful:true})}>Sí</button>
      <button type="button" disabled={busy} aria-pressed={engagement?.helpful === false} onClick={()=>setNegative(!negative)}>No</button>
    </div>
    {negative && <form onSubmit={event => {
      const data=values(event);
      void save({helpful:false,feedback:[data.get("reason"),String(data.get("feedback") || "").trim()].filter(Boolean).join("\n")});
    }}>
      <h3>¿En qué podemos mejorar?</h3>
      <label>Motivo (opcional)<select name="reason"><option value="">Seleccionar</option>
        {["No encontré lo que buscaba","El texto no es claro","Faltan imágenes","Otro motivo"].map(reason=><option key={reason}>{reason}</option>)}
      </select></label>
      <label>Tu comentario (opcional)<textarea name="feedback" maxLength={900} defaultValue={engagement?.feedback} /></label>
      <button disabled={busy}>Enviar opinión</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </article>;
}

export function CalculationAmounts({ result }: { result: Record<string, { value: number; unit: string }> }) {
  return <dl className="fertilization-amounts">{Object.entries(result).map(([name, item]) =>
    <div key={name}><dt>{name.replaceAll("_", " ")}</dt>
      <dd>{new Intl.NumberFormat("es-PE", { maximumFractionDigits: 3 }).format(item.value)} {item.unit}</dd></div>)}</dl>;
}
