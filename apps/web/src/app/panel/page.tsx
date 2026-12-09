import ProfessionalPanel from "@/components/professional-panel";
export default async function Panel({searchParams}:{searchParams:Promise<{area?:string;section?:string}>}) {
  const {area,section}=await searchParams;
  return <ProfessionalPanel initialModule={area==="campo" ? "field" : "manage"} initialSection={section} />;
}
