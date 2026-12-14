"use client";
import { useState } from "react";
import { FieldMap } from "./soil-map";
import type { Row } from "@/lib/types";
import { useAuth } from "./auth-provider";
import { ActivityChart, type Usage } from "./usage-chart";
import { useSoilRevision } from "./soil-live";
import { ErrorNotice, Loading, useResource } from "./workspace-ui";

export type MetricData={
  role:"admin"|"agronomist";plots:number;reports:number;open_reviews:number;users:number|null;
  soil:{validated:number;pending:number;draft:number};
  months:{month:string;reports:number;samples:number}[];
  field:{plots:number;reports:number;pending_tasks:number};
};
const number=new Intl.NumberFormat("es-PE");
const monthName=new Intl.DateTimeFormat("es-PE",{month:"short",timeZone:"UTC"});

export function ProfessionalDashboard({navigate,openField}:{navigate:(view:string)=>void;openField?:(view:string)=>void}) {
  const revision=useSoilRevision(true,"professional_dashboard_revision");
  const [retry,setRetry]=useState(0);
  const {profile}=useAuth();
  const usage=useResource<Usage>(profile?.role==="admin"?"/admin/usage":null,revision+retry);
  const [saving,setSaving]=useState(false);
  const [pdfError,setPdfError]=useState(false);
  const overview=useResource<{samples:Row[];plots:Row[];localities:Record<string,{label:string;count:number}>}>("/soil-workspace/summary",revision+retry,true);
  const places=Object.entries(overview.data?.localities??{}).sort(([,a],[,b])=>b.count-a.count||a.label.localeCompare(b.label,"es"));
  const [series,setSeries]=useState<"all"|"reports"|"samples">("all");
  const [selected,setSelected]=useState("");
  const {data,loading,error}=useResource<MetricData>("/agronomy/dashboard",revision+retry,true);
  if(error&&!data)return <ErrorNotice message={error} onRetry={()=>setRetry(value=>value+1)} />;
  if(!data)return loading?<Loading />:null;
  const admin=data.role==="admin";
  const metrics=[
    {title:admin?"Parcelas activas":"Parcelas asignadas",value:data.plots,to:"soil"},
    {title:"Reportes registrados",value:data.reports,to:"reports"},
    {title:"Reportes por atender",value:data.open_reviews,to:"reports"},
    {title:"Análisis validados",value:data.soil.validated,to:"soil"},
  ];
  if(admin&&data.users!==null)metrics.push({title:"Cuentas habilitadas",value:data.users,to:"users"});
  const soil=[["Validados",data.soil.validated],["En revisión",data.soil.pending],["Borradores",data.soil.draft]] as const;
  const total=soil.reduce((sum,row)=>sum+row[1],0);
  const peak=Math.max(1,...data.months.flatMap(row=>series==="all"?[row.reports,row.samples]:[row[series]]));
  const maximum=4*Math.ceil(peak/4);
  const chosen=data.months.find(row=>row.month===selected)??data.months.at(-1);
  const validated=total?100*data.soil.validated/total:0;
  const inReview=total?100*data.soil.pending/total:0;
  const totals=data.months.reduce((acc,r)=>({reports:acc.reports+r.reports,samples:acc.samples+r.samples}),{reports:0,samples:0});
  const field=data.field&&[
    {title:"Mis parcelas activas",value:data.field.plots,to:"home"},
    {title:"Mis reportes",value:data.field.reports,to:"home"},
    {title:"Tareas pendientes",value:data.field.pending_tasks,to:"tasks"},
  ];
  const points=[...(overview.data?.samples??[]).map(p=>({id:p.id,label:p.label,latitude:p.latitude,longitude:p.longitude,plot:false})),
    ...(overview.data?.plots??[]).map(p=>({id:p.id,label:p.name,latitude:p.latitude,longitude:p.longitude,plot:true}))];
  return <div className="professional-metrics">
    {error&&<ErrorNotice message={error} onRetry={()=>setRetry(value=>value+1)} />}
    <section className="dashboard-section">
      <header className="dash-heading"><div><h2>{admin?"Actividad de AgroCIC":"Mis parcelas asignadas"}</h2>
      <p>{admin?"Indicadores de campo, participación y análisis de suelo.":"Reportes de las parcelas a tu cargo y estado de los análisis disponibles."}</p></div>
      <button type="button" className="button button-green" disabled={saving||!overview.data||(admin&&!usage.data)} onClick={async()=>{
        setSaving(true);setPdfError(false);
        try{
          const {downloadReport}=await import("./dashboard-report");
          await downloadReport(data,usage.data,places.map(([,p])=>p));
        }catch{setPdfError(true);}finally{setSaving(false);}
      }}>{saving?"Preparando PDF…":"Descargar PDF"}</button></header>
      <MetricCards metrics={metrics} navigate={navigate}/>
    </section>
    {pdfError&&<p role="alert">No se pudo crear el PDF. Revisa tu conexión y vuelve a intentarlo.</p>}
    {usage.error&&<ErrorNotice message={usage.error} onRetry={()=>setRetry(x=>x+1)}/>}
    {usage.data&&<ActivityChart usage={usage.data}/>}
    {usage.loading&&<Loading/>}
    {overview.error&&<ErrorNotice message={overview.error} onRetry={()=>setRetry(x=>x+1)}/>}
    {overview.loading&&<Loading/>}
    {overview.data&&<section className="card coverage">
      <div><h2>Mapa de campo</h2><FieldMap points={points}/></div>
      <div><h2>Muestras por localidad</h2>
        <p className="dash-note">{places.length} localidades · mayor a menor</p>
        <div className="place-bars" tabIndex={0}>{places.map(([id,p])=><div key={id} title={p.label}>
          <span>{p.label.split(",")[0]}<small>{p.label.split(",").slice(1).join(",").trim()}</small></span>
          <div><i style={{width:100*p.count/Math.max(1,places[0][1].count)+"%"}}/></div>
          <strong>{p.count}</strong>
        </div>)}</div>
      </div>
    </section>}
    <div className="dashboard-graphs">
      <section className="card metric-panel">
        <header className="dash-heading"><div><h2>Actividad mensual</h2><p>Últimos seis meses · {totals.reports} reportes y {totals.samples} análisis</p></div>
          <select aria-label="Serie del gráfico" value={series} onChange={e=>setSeries(e.target.value as typeof series)}>
            <option value="all">Comparar</option><option value="reports">Reportes</option><option value="samples">Análisis</option>
          </select></header>
        <div className="dash-keys">{series!=="samples"&&<span>Reportes</span>}{series!=="reports"&&<span className="sample-key">Análisis ingresados</span>}</div>
        <div className="dash-plot">
          {[0,.25,.5,.75,1].map(p=><div key={p} className="dash-line" style={{bottom:(p*100)+"%"}}><span>{number.format(maximum*p)}</span></div>)}
          {data.months.map(row=>{
            const month=monthName.format(new Date(row.month+"-01T00:00:00Z"));
            return <button key={row.month} type="button" className="dash-month" onClick={()=>setSelected(row.month)}
              aria-pressed={chosen?.month===row.month} aria-label={month+", "+row.reports+" reportes y "+row.samples+" análisis"}>
              {(["reports","samples"] as const).filter(k=>series==="all"||series===k).map(k=>row[k]>0?
                <span className={"dash-bar "+k} style={{height:row[k]/maximum*100+"%"}} key={k}><b>{row[k]}</b></span>:
                <span className="dash-zero" key={k}/>)}
              <small>{month}</small>
            </button>;
          })}
        </div>
        {chosen&&<div className="dash-selection" aria-live="polite"><strong>{new Intl.DateTimeFormat("es-PE",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(chosen.month+"-01T00:00:00Z"))}</strong>
          <span>{chosen.reports} reportes</span><span>{chosen.samples} análisis</span></div>}
      </section>
      <section className="card metric-panel">
        <h2>Estado de los análisis</h2>
        <div className="dash-donut" role="img" aria-label={data.soil.validated+" de "+total+" validados"} style={{background:total?
          "conic-gradient(#108366 0 "+validated+"%, #e99b34 0 "+(validated+inReview)+"%, #889ca5 0)":"var(--app-raised)"}}>
          <div><strong>{total?Math.round(validated)+"%":"—"}</strong><span>Validados</span></div>
        </div>
        <div className="dash-breakdown">{soil.map(([name,count])=><div key={name}><span>{name}</span><strong>{number.format(count)}</strong></div>)}</div>
        <button type="button" className="dash-link" onClick={()=>navigate("soil")}>Ver los {total} análisis</button>
      </section>
    </div>
    {field&&openField&&<section className="dashboard-section own-field"><h2>Mi campo</h2><MetricCards metrics={field} navigate={openField}/></section>}
  </div>;
}

function MetricCards({metrics,navigate}:{metrics:{title:string;value:number;to:string}[];navigate:(view:string)=>void}) {
  return <div className="metric-grid">{metrics.map(({title,value,to})=><button type="button" key={title} className="card metric-card" onClick={()=>navigate(to)}>
    <span>{title}</span><strong>{number.format(value)}</strong>
  </button>)}</div>;
}
