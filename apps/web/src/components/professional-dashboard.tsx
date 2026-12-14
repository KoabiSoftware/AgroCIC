"use client";
import { useState } from "react";
import { ArrowUpRight, ClipboardList, FlaskConical, Leaf, Users, Inbox, CalendarDays } from "lucide-react";
import { useSoilRevision } from "./soil-live";
import { ErrorNotice, Loading, useResource } from "./workspace-ui";

type MetricData={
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
  const [group,setGroup]=useState<"location"|"time">("location");
  const overview=useResource<{localities:Record<string,{label:string;count:number}>}>("/soil-workspace/summary",revision+retry,true);
  const places=Object.entries(overview.data?.localities??{}).sort(([,a],[,b])=>b.count-a.count||a.label.localeCompare(b.label,"es"));
  const [series,setSeries]=useState<"all"|"reports"|"samples">("all");
  const [selected,setSelected]=useState("");
  const {data,loading,error}=useResource<MetricData>("/agronomy/dashboard",revision+retry,true);
  if(error&&!data)return <ErrorNotice message={error} onRetry={()=>setRetry(value=>value+1)} />;
  if(!data)return loading?<Loading />:null;
  const admin=data.role==="admin";
  const metrics=[
    {title:admin?"Parcelas activas":"Parcelas asignadas",value:data.plots,icon:Leaf,to:"soil"},
    {title:"Reportes registrados",value:data.reports,icon:ClipboardList,to:"reports"},
    {title:"Reportes por atender",value:data.open_reviews,icon:Inbox,to:"reports"},
    {title:"Análisis validados",value:data.soil.validated,icon:FlaskConical,to:"soil"},
  ];
  if(admin&&data.users!==null)metrics.push({title:"Cuentas activas",value:data.users,icon:Users,to:"users"});
  const soil=[["Validados",data.soil.validated],["En revisión",data.soil.pending],["Borradores",data.soil.draft]] as const;
  const total=soil.reduce((sum,row)=>sum+row[1],0);
  const peak=Math.max(1,...data.months.flatMap(row=>series==="all"?[row.reports,row.samples]:[row[series]]));
  const magnitude=10**Math.floor(Math.log10(peak));
  const maximum=Math.max(4,Math.ceil(peak/(magnitude/2))*(magnitude/2));
  const chosen=data.months.find(row=>row.month===selected)??data.months.at(-1);
  const validated=total?100*data.soil.validated/total:0;
  const inReview=total?100*data.soil.pending/total:0;
  const totals=data.months.reduce((acc,r)=>({reports:acc.reports+r.reports,samples:acc.samples+r.samples}),{reports:0,samples:0});
  const field=data.field&&[
    {title:"Mis parcelas activas",value:data.field.plots,icon:Leaf,to:"home"},
    {title:"Mis reportes",value:data.field.reports,icon:ClipboardList,to:"home"},
    {title:"Tareas pendientes",value:data.field.pending_tasks,icon:CalendarDays,to:"tasks"},
  ];
  return <div className="professional-metrics">
    {error&&<ErrorNotice message={error} onRetry={()=>setRetry(value=>value+1)} />}
    <section className="dashboard-section">
      <header className="dash-heading"><div><h2>{admin?"Resumen de la plataforma":"Resumen de mis parcelas asignadas"}</h2>
      <p>{admin?"Actividad de todas las cuentas y del laboratorio.":"Reportes de las parcelas a tu cargo y estado de los análisis disponibles."}</p></div>
      <button type="button" className="button button-outline" onClick={()=>setRetry(x=>x+1)}>Actualizar</button></header>
      <MetricCards metrics={metrics} navigate={navigate}/>
    </section>
    <div className="dashboard-graphs">
      <section className="card metric-panel">
        <nav className="suite-switch" aria-label="Gráfico de actividad">
          <button aria-pressed={group==="location"} onClick={()=>setGroup("location")}>Por localidad</button>
          <button aria-pressed={group==="time"} onClick={()=>setGroup("time")}>Por mes</button>
        </nav>
        {group==="location"?<>
          <h2>Muestras por localidad</h2>
          <p className="dash-note">{places.length?places.length+" localidades registradas · ordenadas por cantidad":"Distribución de los análisis registrados"}</p>
          {overview.loading&&<Loading/>}
          {overview.error&&<ErrorNotice message={overview.error} onRetry={()=>setRetry(x=>x+1)}/>}
          {overview.data&&!places.length&&<p>No hay muestras con localidad registrada.</p>}
          <div className="place-bars">{places.map(([id,p])=><div key={id} title={p.label}>
            <span>{p.label.split(",")[0]}<small>{p.label.split(",").slice(1).join(",").trim()}</small></span>
            <div><i style={{width:100*p.count/Math.max(1,places[0][1].count)+"%"}}/></div>
            <strong>{p.count}</strong>
          </div>)}</div>
        </>:<>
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
        </>}
      </section>
      <section className="card metric-panel">
        <h2>Estado de los análisis</h2>
        <div className="dash-donut" role="img" aria-label={data.soil.validated+" de "+total+" validados"} style={{background:total?
          "conic-gradient(#108366 0 "+validated+"%, #e99b34 0 "+(validated+inReview)+"%, #889ca5 0)":"var(--app-raised)"}}>
          <div><strong>{total?Math.round(validated)+"%":"—"}</strong><span>Validados</span></div>
        </div>
        <div className="dash-breakdown">{soil.map(([name,count])=><div key={name}><span>{name}</span><strong>{number.format(count)}</strong></div>)}</div>
        <button type="button" className="dash-link" onClick={()=>navigate("soil")}>Ver los {total} análisis <ArrowUpRight size={17}/></button>
      </section>
    </div>
    {field&&openField&&<section className="dashboard-section own-field"><h2>Mi campo</h2><MetricCards metrics={field} navigate={openField}/></section>}
  </div>;
}

function MetricCards({metrics,navigate}:{metrics:{title:string;value:number;icon:typeof Leaf;to:string}[];navigate:(view:string)=>void}) {
  return <div className="metric-grid">{metrics.map(({title,value,icon:Icon,to})=><button type="button" key={title} className="card metric-card" onClick={()=>navigate(to)}>
    <span className="metric-icon"><Icon size={18}/></span><ArrowUpRight className="metric-link" size={16} aria-hidden />
    <span>{title}</span><strong>{number.format(value)}</strong>
  </button>)}</div>;
}
