import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type {MetricData} from "./professional-dashboard";
import type {Usage} from "./usage-chart";

export async function downloadReport(data:MetricData,usage:Usage|null,places:{label:string;count:number}[]){
  const pdf=await PDFDocument.create();
  const regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink=rgb(.09,.17,.21),soft=rgb(.29,.36,.4),green=rgb(.01,.41,.33),pale=rgb(.93,.96,.96);
  const now=new Date();
  const issued=now.toLocaleString("es-PE",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Lima"});
  const safe=new Set(regular.getCharacterSet());
  let page=pdf.addPage([595,842]),y=0;
  function text(str:string,x:number,sz=10,heavy=false,color=ink,width=515){
    const font=heavy?bold:regular;
    let s=Array.from(str.normalize("NFC"),c=>safe.has(c.codePointAt(0)!)?c:" ").join("");
    if(font.widthOfTextAtSize(s,sz)>width){
      while(s.length&&font.widthOfTextAtSize(s+"...",sz)>width)s=s.slice(0,-1);
      s+="...";
    }
    page.drawText(s,{x,y,size:sz,font,color});
  }
  function header(){
    y=786;text("AgroCIC",40,19,true,green);text("Emitido el "+issued+" (Perú)",340,9,false,soft);
    y=26;text("Fuente: registros de AgroCIC  /  "+(data.role==="admin"?"Plataforma":"Parcelas asignadas"),40,9,false,soft);
    text("Pág. "+pdf.getPageCount(),506,9,true,green);
    y=747;
  }
  function space(height:number){
    if(y-height<44){page=pdf.addPage([595,842]);header();return true;}
    return false;
  }
  function section(title:string){space(66);text(title,40,14,true,green);y-=26;}
  function row(cols:string[],widths:number[],heading=false){
    if(heading)page.drawRectangle({x:40,y:y-6,width:515,height:21,color:pale});
    let x=48;
    cols.forEach((col,i)=>{text(col,x,10,heading,heading?green:ink,widths[i]-12);x+=widths[i];});y-=22;
  }
  function table(head:string[],widths:number[],rows:string[][]){
    row(head,widths,true);
    for(const cols of rows){
      if(space(22))row(head,widths,true);
      row(cols,widths);
    }
    y-=12;
  }
  pdf.setTitle("AgroCIC | Informe de actividad");
  header();
  text("Informe de actividad",40,23,true);y-=32;
  table(["Parcelas activas","Reportes","Por atender","Análisis validados",...(data.users==null?[]:["Cuentas habilitadas"])],[101,77,83,120,134],
    [[data.plots,data.reports,data.open_reviews,data.soil.validated,...(data.users==null?[]:[data.users])].map(String)]);
  if(usage){
    const u=usage;
    section("Participación del "+u.days[0].day+" al "+u.days.at(-1)!.day);
    text(u.people+" cuentas únicas con actividad, incluidas "+u.farmers+" de agricultores. "+u.actions+" acciones registradas.",40,11,true);y-=20;
    text(u.reports+" reportes   /   "+u.work+" labores   /   "+u.lessons+" lecciones completadas   /   "+u.plots+" parcelas creadas",40);y-=25;
    table(["Día","Cuentas con actividad","Acciones registradas"],[130,190,195],u.days.map(d=>[d.day,String(d.people),String(d.actions)]));
    text("Cada cuenta se cuenta una vez por período si visitó AgroCIC o registró una acción.",40,9,false,soft);y-=15;
    text("Visitas medidas desde "+(u.tracking_since??"el primer acceso")+". Los registros anteriores solo incluyen acciones guardadas.",40,9,false,soft);y-=32;
  }
  space(220);section("Actividad mensual");
  table(["Mes","Reportes de parcelas activas","Análisis ingresados"],[110,230,175],data.months.map(m=>[m.month,String(m.reports),String(m.samples)]));
  space(94);section("Estado de los análisis");
  table(["Validados","En revisión","Borradores"],[172,172,171],[[data.soil.validated,data.soil.pending,data.soil.draft].map(String)]);
  space(90);section("Muestras por localidad");
  if(places.length)table(["Localidad","Muestras"],[420,95],places.map(p=>[p.label,String(p.count)]));
  else text("Sin localidades registradas.",40);
  const bytes=await pdf.save();
  const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"application/pdf"}));
  const a=document.createElement("a");a.href=url;a.download="AgroCIC-actividad-"+now.toLocaleDateString("sv-SE",{timeZone:"America/Lima"})+".pdf";
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
