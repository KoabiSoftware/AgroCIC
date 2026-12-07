import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { Check, Sprout } from "lucide-react";
import { configured, supabase } from "@/lib/supabase";
import { Modal } from "./workspace-ui";
import "./account-plans.css";

type Plan = "free" | "premium";
type PlanLimits = Partial<Record<Plan, number | null>>;
export type ParcelLimitCode = "PARCEL_LIMIT_REACHED" | "PARCEL_LIMIT_PENDING";

export function usePlanLimits() {
  const channelId = useId();
  const [limits, setLimits] = useState<PlanLimits>({});
  useEffect(() => {
    if (!configured) return;
    const client = supabase();
    let active = true;
    let request = 0;
    const refresh = async () => {
      const version = ++request;
      const { data, error } = await client.from("plan_limits").select("code,parcel_limit");
      if (!active || version !== request || error) return;
      const next: PlanLimits = {};
      for (const plan of data) {
        if (plan.code === "free" || plan.code === "premium") next[plan.code as Plan] = plan.parcel_limit;
      }
      setLimits(next);
    };
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const channel = client.channel(`plan-limits-${channelId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "plan_limits" }, () => void refresh())
      .subscribe((status) => { if (status === "SUBSCRIBED") void refresh(); });
    void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      void client.removeChannel(channel);
    };
  }, [channelId]);
  return limits;
}

export function parcelLimitLabel(limit: number | null | undefined) {
  if (limit === undefined) return "Consulta el cupo vigente al conectarte";
  if (limit === null) return "Cupo pendiente de configuración";
  return limit === 1 ? "1 parcela activa" : `Hasta ${limit} parcelas activas`;
}

export function AccountPlans({ current, landing = false, onSelectFree }: { current?: Plan; landing?: boolean; onSelectFree?:()=>void }) {
  const limits = usePlanLimits();
  return <PlanCards current={current} landing={landing} limits={limits} onSelectFree={onSelectFree} />;
}

function PlanCards({ current, limits, landing = false, onSelectFree }: {
  current?: Plan;
  limits: PlanLimits;
  landing?: boolean;
  onSelectFree?:()=>void;
}) {
  return (
    <div className="account-plans">
      <div className="account-plan-grid">
        <article className="account-plan-card">
          <h3>Gratuito {current === "free" && <small>Tu plan</small>}</h3>
          <strong>{parcelLimitLabel(limits.free)}</strong>
          <ul>
            <li><Check size={16} /> Registro de labores y observaciones</li>
            <li><Check size={16} /> Historial y capacitaciones</li>
          </ul>
          {landing && <Link href="/auth/registro" className="button button-green" aria-label="Obtener prueba gratuita del plan Gratuito">Obtener prueba gratuita</Link>}
          {current==="premium"&&onSelectFree&&<button type="button" className="button button-outline" onClick={onSelectFree}>Cambiar al plan Gratuito</button>}
        </article>
        <article className="account-plan-card account-plan-premium">
          <h3>Premium {current === "premium" && <small>Tu plan</small>}</h3>
          <strong>{parcelLimitLabel(limits.premium)}</strong>
          <ul>
            <li><Check size={16} /> Todo lo del plan Gratuito</li>
            <li><Check size={16} /> Análisis de suelo propio y soporte agronómico</li>
          </ul>
          {landing ? <Link href="/planes/premium" className="button button-outline" aria-label="Obtener prueba gratuita de Premium">Obtener prueba gratuita</Link>
            : current==="free"&&onSelectFree ? <Link href="/planes/premium?desde=cuenta" className="button button-green">Cambiar a Premium</Link>
            : <p>Precio y contratación pendientes de confirmación.</p>}
        </article>
      </div>
    </div>
  );
}

export function ParcelLimitNotice({ code, plan, onClose }: {
  code: ParcelLimitCode;
  plan: Plan;
  onClose: () => void;
}) {
  const [details, setDetails] = useState(false);
  const limits = usePlanLimits();
  const limit = limits[plan];
  const pending = limit === null || (limit === undefined && code === "PARCEL_LIMIT_PENDING");
  const name = plan === "premium" ? "Premium" : "Gratuito";
  return (
    <Modal title={details ? "Planes de AgroCIC" : pending ? "Cupo de parcelas en configuración" : "Límite de parcelas alcanzado"} onClose={onClose}>
      {details ? (
        <>
          <PlanCards current={plan} limits={limits} />
          <div className="modal-actions">
            <Link className="button button-outline" href="/#planes" target="_blank" rel="noopener noreferrer">Ver planes en la portada</Link>
            <button type="button" className="button button-green" onClick={onClose}>Entendido</button>
          </div>
        </>
      ) : (
        <div className="parcel-limit-message">
          <Sprout size={28} aria-hidden="true" />
          <p>{pending ? `El cupo del plan ${name} está pendiente de configuración.` : `Tu cuenta alcanzó el cupo al enviar el formulario.${typeof limit === "number" ? ` Cupo actual del plan ${name}: ${parcelLimitLabel(limit).toLowerCase()}.` : ""}`}</p>
          {!pending && <p>Si sigues sin cupo, puedes archivar una parcela activa y conservar su historial.</p>}
          <div className="modal-actions">
            <button type="button" className="button button-outline" onClick={onClose}>Entendido</button>
            <button type="button" className="button button-green" onClick={() => setDetails(true)}>Ver más información</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
