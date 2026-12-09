import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { Check, Sprout } from "lucide-react";
import { configured, supabase } from "@/lib/supabase";
import { Modal } from "./workspace-ui";
import "./account-plans.css";

type Plan = "free" | "premium";
type PlanLimits = Partial<Record<Plan, number | null>>;
const publishedBaseline: PlanLimits = { free: 1, premium: 5 };
type PublishedOffer = {
  slug: string; name: string; price: number; periodicity: "monthly" | "yearly" | "one_time" | null;
  benefits: string[]; parcel_limit: number; message_limit: number; analysis_limit: number; archived?: true;
};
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

function usePublishedOffers() {
  const [offers, setOffers] = useState<PublishedOffer[]>([]);
  useEffect(() => {
    if (!configured) return;
    let active = true;
    void supabase().rpc("list_published_account_offers").then(({ data, error }) => {
      if (active && !error && Array.isArray(data)) setOffers(data);
    });
    return () => { active = false; };
  }, []);
  return offers;
}

export function AccountPlans({ current, landing = false, onSelectFree }: { current?: Plan; landing?: boolean; onSelectFree?:()=>void }) {
  const limits = usePlanLimits();
  const offers = usePublishedOffers();
  return <PlanCards current={current} landing={landing} limits={landing ? publishedBaseline : limits} onSelectFree={onSelectFree} offers={offers} />;
}

function PlanCards({ current, limits, landing = false, onSelectFree, offers = [] }: {
  current?: Plan;
  limits: PlanLimits;
  landing?: boolean;
  onSelectFree?:()=>void;
  offers?: PublishedOffer[];
}) {
  const free = offers.find(offer => offer.slug === "free");
  const premium = offers.find(offer => offer.slug === "premium");
  if (!landing) return <div className="account-plans"><div className="account-plan-grid">
    {(["free", "premium"] as const).map(plan => {
      const published = plan === "free" ? free : premium;
      const offer = published?.archived ? undefined : published;
      const active = current === plan;
      const benefits = offer?.benefits ?? (plan === "free"
        ? ["Registro de observaciones", "Historial y capacitaciones"]
        : ["Todo lo del plan Gratuito", "Soporte agronómico"]);
      return <article className={`account-plan-card${active ? " account-plan-selected" : ""}`} key={plan} aria-current={active || undefined}>
        <h3>{offer?.name ?? (plan === "free" ? "Gratuito" : "Premium")} {active && <small>Plan actual</small>}</h3>
        <strong>{offer ? offerPrice(offer) : plan === "free" ? "S/ 0" : "Precio por publicar"}</strong>
        <p>{parcelLimitLabel((!active ? offer?.parcel_limit : undefined) ?? limits[plan])}</p>
        <ul>{benefits.map((benefit, index) => <li key={index}><Check size={16} aria-hidden="true"/> {benefit}</li>)}</ul>
        {plan === "premium" && !active && <Link href="/planes/premium?desde=cuenta" className="button button-green">Obtener</Link>}
        {plan === "free" && !active && onSelectFree && <button type="button" className="button button-outline" onClick={onSelectFree}>Cambiar al plan Gratuito</button>}
      </article>;
    })}
  </div></div>;
  return (
    <div className="account-plans">
      <div className="account-plan-grid">
        {!free && <article className="account-plan-card">
          <h3>Gratuito</h3>
          <strong>{parcelLimitLabel(limits.free)}</strong>
          <ul>
            <li><Check size={16} /> Registro de labores y observaciones</li>
            <li><Check size={16} /> Historial y capacitaciones</li>
          </ul>
          <Link href="/auth/registro" className="button button-green" aria-label="Obtener prueba gratuita del plan Gratuito">Obtener prueba gratuita</Link>
        </article>}
        {free && !free.archived && <OfferCard offer={free} />}
        {!premium && <article className="account-plan-card account-plan-premium">
          <h3>Premium</h3>
          <strong>{parcelLimitLabel(limits.premium)}</strong>
          <ul>
            <li><Check size={16} /> Todo lo del plan Gratuito</li>
            <li><Check size={16} /> Análisis de suelo propio y soporte agronómico</li>
          </ul>
          <Link href="/planes/premium" className="button button-outline" aria-label="Obtener prueba gratuita de Premium">Obtener prueba gratuita</Link>
        </article>}
        {premium && !premium.archived && <OfferCard offer={premium} />}
        {offers.filter(offer => !offer.archived && !["free", "premium"].includes(offer.slug)).map(offer =>
          <OfferCard key={offer.slug} offer={offer} />)}
      </div>
    </div>
  );
}

function offerPrice(offer: PublishedOffer) {
  const periods = { monthly: " al mes", yearly: " al año", one_time: " · pago único" };
  if (offer.price === 0) return "S/ 0";
  const price = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(offer.price);
  return price + (offer.periodicity ? periods[offer.periodicity] : "");
}

function OfferCard({ offer }: { offer: PublishedOffer }) {
  return <article className={`account-plan-card${offer.slug === "premium" ? " account-plan-premium" : ""}`}>
    <h3>{offer.name}</h3>
    <strong>{offer.price === 0 ? "Sin costo" : offerPrice(offer)}</strong>
    <p>{parcelLimitLabel(offer.parcel_limit)}</p>
    <ul>{offer.benefits.map((benefit, index) => <li key={index}><Check size={16} /> {benefit}</li>)}</ul>
    <p>{offer.message_limit} {offer.message_limit === 1 ? "mensaje" : "mensajes"} de soporte · {offer.analysis_limit} {offer.analysis_limit === 1 ? "análisis incluido" : "análisis incluidos"}</p>
    {offer.slug === "free" && <Link href="/auth/registro" className="button button-green">Obtener prueba gratuita</Link>}
    {offer.slug === "premium" && <Link href="/planes/premium" className="button button-outline">Conocer el plan</Link>}
  </article>;
}

export function ParcelLimitNotice({ code, plan, checkedLimit, onClose }: {
  code: ParcelLimitCode;
  plan: Plan;
  checkedLimit?: number | null;
  onClose: () => void;
}) {
  const [details, setDetails] = useState(false);
  const limits = usePlanLimits();
  const offers = usePublishedOffers();
  const limit = checkedLimit === undefined ? limits[plan] : checkedLimit;
  const pending = code === "PARCEL_LIMIT_PENDING";
  const name = plan === "premium" ? "Premium" : "Gratuito";
  return (
    <Modal title={details ? "Planes de AgroCIC" : pending ? "Cupo de parcelas en configuración" : "Límite de parcelas alcanzado"} onClose={onClose}>
      {details ? (
        <PlanCards current={plan} limits={limits} offers={offers} />
      ) : (
        <div className="parcel-limit-message">
          <Sprout size={28} aria-hidden="true" />
          <p>{pending ? `El cupo del plan ${name} está pendiente de configuración.` : `Ya ocupaste el cupo de tu plan ${name}.${typeof limit === "number" ? ` ${limit === 1 ? "Puedes tener 1 parcela activa" : `Puedes tener hasta ${limit} parcelas activas`}.` : ""}`}</p>
          {!pending && <p>Puedes cambiar de plan o archivar una parcela activa para liberar espacio y conservar su historial.</p>}
          <div className="modal-actions">
            <button type="button" className="button button-outline" onClick={onClose}>Entendido</button>
            <button type="button" className="button button-green" onClick={() => setDetails(true)}>Cambiar plan</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
