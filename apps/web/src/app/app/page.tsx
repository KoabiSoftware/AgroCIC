import ProfessionalPanel from "@/components/professional-panel";

export default async function AppPage({searchParams}:{searchParams:Promise<{section?:string}>}) {
  return <ProfessionalPanel initialModule="field" standaloneFieldRoute initialSection={(await searchParams).section} />;
}
