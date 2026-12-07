import ProfessionalPanel from "@/components/professional-panel";
export default async function Panel({searchParams}:{searchParams:Promise<{section?:string}>}) {
  return <ProfessionalPanel initialSection={(await searchParams).section} />;
}
