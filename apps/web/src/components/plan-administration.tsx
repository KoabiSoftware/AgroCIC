import { useState, type FormEvent } from "react";
import { parcelLimitLabel, usePlanLimits } from "./account-plans";
import { useApi } from "./auth-provider";
import { ErrorNotice, Loading, useResource } from "./workspace-ui";

type AccountModality = { code: "free" | "premium"; parcel_limit: number | null; benefits: string };

export function PlanAdministration() {
  const { patch } = useApi();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const modes = useResource<AccountModality[]>("/admin/modalities", revision);
  const limits = usePlanLimits();

  async function save(event: FormEvent<HTMLFormElement>, mode: AccountModality) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const value = form.get("parcel_limit");
    const benefits = form.get("benefits");
    const body = {
      ...(value ? { parcel_limit: Number(value) } : {}),
      ...(benefits !== mode.benefits ? { benefits } : {}),
    };
    if (!Object.keys(body).length) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await patch(`/admin/modalities/${mode.code}`, body);
      setRevision((previous) => previous + 1);
      setNotice("Plan actualizado.");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card coffee-services">
      <p>Si reduces un cupo, las parcelas existentes se conservan. Las altas y reactivaciones quedan disponibles cuando la cuenta esté por debajo del nuevo límite.</p>
      {(error || modes.error) && <ErrorNotice message={error || modes.error} />}
      {notice && <p role="status">{notice}</p>}
      {modes.loading && <Loading />}
      <div className="account-plan-grid">
        {modes.data?.map((mode) => (
          <form key={`${mode.code}-${revision}`} className="account-plan-editor" onSubmit={(event) => void save(event, mode)}>
            <h3>{mode.code === "free" ? "Gratuito" : "Premium"}</h3>
            <p aria-live="polite">Cupo actual · {parcelLimitLabel(limits[mode.code] === undefined ? mode.parcel_limit : limits[mode.code])}</p>
            <label>Nuevo cupo de parcelas activas<input name="parcel_limit" type="number" min={1} max={2147483647} step={1} placeholder="Conservar cupo actual" /></label>
            <label>Beneficios<textarea name="benefits" maxLength={5000} defaultValue={mode.benefits} /></label>
            <button className="button button-green" disabled={busy}>Guardar plan</button>
          </form>
        ))}
      </div>
    </section>
  );
}
