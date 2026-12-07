import ProfessionalPanel from "@/components/professional-panel";

export default async function AppPage({searchParams}:{searchParams:Promise<{section?:string}>}) {
  return <ProfessionalPanel initialModule="field" initialSection={(await searchParams).section} />;
}
