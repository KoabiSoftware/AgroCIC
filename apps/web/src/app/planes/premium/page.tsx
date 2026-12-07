import Link from "next/link";
import { CreditCard } from "lucide-react";
import { Brand } from "@/components/brand";
import "@/components/account-plans.css";

export default async function PremiumPage({searchParams}:{searchParams:Promise<{desde?:string}>}) {
  const {desde}=await searchParams;
  const account=desde==="cuenta";
  return <main className="premium-checkout">
    <Brand dark />
    <section aria-labelledby="premium-title">
      <CreditCard size={26} aria-hidden />
      <h1 id="premium-title">Plan Premium</h1>
      <p>Próximamente habilitaremos la pasarela de pago. Podrás elegir tu plan cuando esté disponible.</p>
      <Link className="button button-green" href={account?"/cuenta#planes":"/#planes"}>{account?"Volver a mi cuenta":"Volver a los planes"}</Link>
    </section>
  </main>;
}
