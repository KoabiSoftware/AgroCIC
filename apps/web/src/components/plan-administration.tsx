import { useState, type FormEvent } from "react";
import { parcelLimitLabel, usePlanLimits } from "./account-plans";
import { useApi } from "./auth-provider";
import { ErrorNotice, Loading, useResource, useTransientNotice } from "./workspace-ui";

type AccountModality = { code: "free" | "premium"; parcel_limit: number | null; message_limit: number | null; benefits: string };
type Offer = {
  id: string; slug: string; name: string; price: number | null;
  periodicity: "monthly" | "yearly" | "one_time" | null; benefits: string[];
  parcel_limit: number; message_limit: number; analysis_limit: number;
  revision: number; published_snapshot: Record<string, unknown> | null;
  edited_at: string; published_at: string | null; archived_at: string | null;
};

export function PlanAdministration() {
  const { patch, post } = useApi();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useTransientNotice();
  const [tab,setTab]=useState("limits");
  const modes = useResource<AccountModality[]>("/admin/modalities", revision);
  const offers = useResource<Offer[]>("/admin/plan-offers", revision);
  const [editing, setEditing] = useState<Offer | "new" | null>(null);
  const [preset, setPreset] = useState<AccountModality | undefined>();
  const limits = usePlanLimits();

  async function save(event: FormEvent<HTMLFormElement>, mode: AccountModality) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const value = form.get("parcel_limit");
    if (!value) return;
    const body = { parcel_limit: Number(value) };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await patch<AccountModality>(`/admin/modalities/${mode.code}`, body);
      formElement.reset();
      setRevision((previous) => previous + 1);
      setNotice(`Plan ${mode.code === "free" ? "Gratuito" : "Premium"} guardado. Cupo vigente · ${parcelLimitLabel(updated.parcel_limit)}.`);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function changeOffer(work: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
      setEditing(null);
      setRevision(current => current + 1);
      setNotice(message);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo actualizar la oferta.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card coffee-services">
      <nav className="suite-switch" aria-label="Planes de cuenta">
        <button aria-pressed={tab==="limits"} onClick={()=>setTab("limits")}>Cupos por plan</button>
        <button aria-pressed={tab==="offers"} onClick={()=>setTab("offers")}>Ofertas y precios</button>
      </nav>
      {tab==="limits"&&<><h2>Cupos de las cuentas activas</h2>
      <p>Si reduces un cupo, las parcelas existentes se conservan. Las altas y reactivaciones quedan disponibles cuando la cuenta esté por debajo del nuevo límite.</p>
      </>}
      {(error || modes.error) && <ErrorNotice message={error || modes.error} />}
      {notice && <p role="status">{notice}</p>}
      {modes.loading && <Loading />}
      <div hidden={tab!=="limits"} className="account-plan-grid">
        {modes.data?.map((mode) => (
          <form key={`${mode.code}-${revision}`} className="account-plan-editor" onSubmit={(event) => void save(event, mode)}>
            <h3>{mode.code === "free" ? "Gratuito" : "Premium"}</h3>
            <p aria-live="polite">Cupo actual · {parcelLimitLabel(limits[mode.code] === undefined ? mode.parcel_limit : limits[mode.code])}</p>
            <label>Nuevo cupo de parcelas activas<input name="parcel_limit" type="number"
              min={mode.code === "premium" ? modes.data?.find(item => item.code === "free")?.parcel_limit ?? 1 : 1}
              max={mode.code === "free" ? modes.data?.find(item => item.code === "premium")?.parcel_limit ?? 2147483647 : 2147483647}
              step={1} placeholder="Conservar cupo actual" /></label>
            <button className="button button-green" disabled={busy}>Guardar cupo</button>
          </form>
        ))}
      </div>
      <section hidden={tab!=="offers"} className="plan-offers">
        <div className="card-header"><h2>Ofertas de planes</h2>
          <button className="button button-green" disabled={busy} type="button" onClick={() => { setPreset(undefined); setEditing("new"); }}>Crear oferta</button></div>
        <p>Guarda los cambios como borrador. La revisión y publicación requieren un motivo. Las asignaciones y condiciones de las cuentas vigentes se mantienen.</p>
        {offers.error && <ErrorNotice message={offers.error} />}
        {offers.loading && <Loading />}
        {offers.data && <div className="coffee-offer-actions">
          {modes.data?.filter(mode => !offers.data?.some(offer => offer.slug === mode.code)).map(mode =>
            <button key={mode.code} type="button" disabled={busy} onClick={() => { setPreset(mode); setEditing("new"); }}>
              Preparar oferta {mode.code === "free" ? "Gratuito" : "Premium"}
            </button>)}
        </div>}
        {editing && <OfferEditor key={editing === "new" ? preset?.code ?? editing : editing.id}
          draft={editing === "new" ? undefined : editing} busy={busy} close={() => setEditing(null)}
          preset={editing === "new" ? preset : undefined}
          save={data => void changeOffer(
            () => editing === "new" ? post("/admin/plan-offers", data)
              : patch(`/admin/plan-offers/${editing.id}`, { ...data, revision: editing.revision }),
            `Borrador guardado · ${data.name}.`
          )} />}
        <div className="account-plan-grid">
          {offers.data?.map(offer => <article className="account-plan-editor" key={offer.id}>
            <h3>{offer.name}</h3>
            <p>{offer.archived_at ? "Archivada" : offer.published_at
              ? new Date(offer.edited_at) > new Date(offer.published_at) ? "Publicada · cambios sin publicar" : "Publicada"
              : "Borrador"}</p>
            <p>{offer.price === null ? "Precio por confirmar" : `S/ ${Number(offer.price).toFixed(2)}`}
              {offer.periodicity ? ` · ${periodNames[offer.periodicity]}` : ""}</p>
            <ul>{offer.benefits.map((benefit, index) => <li key={index}>{benefit}</li>)}</ul>
            <p>{parcelLimitLabel(offer.parcel_limit)} · {offer.message_limit} mensajes de soporte · {offer.analysis_limit} análisis</p>
            {!offer.archived_at && <>
              <button type="button" disabled={busy} onClick={() => setEditing(offer)}>Editar borrador</button>
              <details><summary>Revisar publicación</summary>
                <form onSubmit={event => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
                  const action = String(data.get("action") ?? "");
                  if (busy || !["publish", "archive"].includes(action)) return;
                  void changeOffer(() => post(`/admin/plan-offers/${offer.id}/state`, {
                    action, revision: offer.revision, reason: data.get("reason"),
                  }), `${offer.name} · ${action === "publish" ? "Oferta publicada" : "Oferta archivada"}.`);
                }}>
                  <label>Motivo de la decisión<textarea name="reason" required minLength={5} maxLength={1500} /></label>
                  <button name="action" value="publish" disabled={busy}>Aprobar y publicar</button>
                  <button name="action" value="archive" disabled={busy}>Archivar oferta</button>
                </form>
              </details>
            </>}
          </article>)}
        </div>
      </section>
    </section>
  );
}

const periodNames = { monthly: "Mensual", yearly: "Anual", one_time: "Pago único" } as const;
type OfferInput = Omit<Offer, "id" | "revision" | "published_snapshot" | "published_at" | "archived_at" | "edited_at">;

function OfferEditor({ draft, preset, busy, close, save }: { draft?: Offer; preset?: AccountModality; busy: boolean; close: () => void; save: (offer: OfferInput) => void }) {
  const [benefits, setBenefits] = useState(draft?.benefits ?? (preset?.benefits ? preset.benefits.split(/\r?\n/).filter(Boolean) : [""]));
  function move(index: number, offset: number) {
    const next = [...benefits];
    const value = next[index];
    next[index] = next[index + offset];
    next[index + offset] = value;
    setBenefits(next);
  }
  return <form className="account-plan-editor offer-editor" onSubmit={event => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    save({
      slug: draft?.slug ?? preset?.code ?? String(data.get("slug")),
      name: String(data.get("name")).trim(),
      price: data.get("price") === "" ? null : Number(data.get("price")),
      periodicity: (data.get("periodicity") || null) as OfferInput["periodicity"],
      benefits: benefits.map(benefit => benefit.trim()).filter(Boolean),
      parcel_limit: Number(data.get("parcel_limit")),
      message_limit: Number(data.get("message_limit")),
      analysis_limit: Number(data.get("analysis_limit")),
    });
  }}>
    <h3>{draft ? `Editar ${draft.name}` : "Crear oferta"}</h3>
    {!draft && !preset && <label>Identificador en la portada<input name="slug" required maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="Ej. cafe-plus" /></label>}
    <label>Nombre<input name="name" minLength={2} maxLength={100} required defaultValue={draft?.name ?? (preset ? preset.code === "free" ? "Gratuito" : "Premium" : "")} /></label>
    <label>Precio confirmado en soles<input name="price" type="number" min="0" max="99999999.99" step=".01" defaultValue={draft?.price ?? (preset?.code === "free" ? 0 : "")} placeholder="Por confirmar" /></label>
    <label>Periodicidad<select name="periodicity" defaultValue={draft?.periodicity ?? ""}>
      <option value="">Sin definir</option>
      {Object.entries(periodNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    <label>Parcelas activas<input name="parcel_limit" required type="number" min={1} max={2147483647} defaultValue={draft?.parcel_limit ?? preset?.parcel_limit ?? ""} /></label>
    <label>Mensajes de soporte incluidos<input name="message_limit" required type="number" min={0} max={2147483647} defaultValue={draft?.message_limit ?? preset?.message_limit ?? ""} /></label>
    <label>Análisis incluidos<input name="analysis_limit" required type="number" min={0} max={2147483647} defaultValue={draft?.analysis_limit} /></label>
    <fieldset><legend>Beneficios</legend>
      {benefits.map((benefit, index) => <div className="offer-benefit" key={index}>
        <label>Beneficio {index + 1}<input value={benefit} maxLength={220}
          onChange={event => setBenefits(benefits.map((item, i) => i === index ? event.target.value : item))} /></label>
        <button type="button" aria-label={`Subir beneficio ${index + 1}`} disabled={index === 0} onClick={() => move(index, -1)}>Subir</button>
        <button type="button" aria-label={`Bajar beneficio ${index + 1}`} disabled={index === benefits.length - 1} onClick={() => move(index, 1)}>Bajar</button>
        <button type="button" aria-label={`Quitar beneficio ${index + 1}`} onClick={() => setBenefits(benefits.filter((_, i) => i !== index))}>Quitar</button>
      </div>)}
      <button type="button" disabled={benefits.length >= 20} onClick={() => setBenefits([...benefits, ""])}>Agregar beneficio</button>
    </fieldset>
    <div className="modal-actions">
      <button type="button" disabled={busy} onClick={close}>Cancelar</button>
      <button className="button button-green" disabled={busy}>Guardar borrador</button>
    </div>
  </form>;
}
