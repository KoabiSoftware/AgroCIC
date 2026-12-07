import ProfessionalPanel from "@/components/professional-panel";

export default async function AccountPage({searchParams}:{searchParams:Promise<{desde?:string}>}) {
  const {desde}=await searchParams;
  return <ProfessionalPanel accountPage initialModule={desde==="field"?"field":"manage"} />;
}
