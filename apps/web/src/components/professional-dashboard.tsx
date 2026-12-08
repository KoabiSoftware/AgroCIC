"use client";
import { useState } from "react";
import { ArrowUpRight, ClipboardList, FlaskConical, Leaf, Users, Inbox, CalendarDays, ListChecks } from "lucide-react";
import { useSoilRevision } from "./soil-live";
import { ErrorNotice, Loading, useResource } from "./workspace-ui";

type MetricData={
  role:"admin"|"agronomist";plots:number;reports:number;open_reviews:number;users:number|null;
  soil:{validated:number;pending:number;draft:number};
  months:{month:string;reports:number;samples:number}[];
  field:{plots:number;reports:number;activities:number;pending_tasks:number};
};
const number=new Intl.NumberFormat("es-PE");
const monthName=new Intl.DateTimeFormat("es-PE",{month:"short",timeZone:"UTC"});

export function ProfessionalDashboard({navigate,openField}:{navigate:(view:string)=>void;openField?:(view:string)=>void}) {
  const revision=useSoilRevision(true,"professional_dashboard_revision");
  const [retry,setRetry]=useState(0);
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
  const maximum=Math.max(1,...data.months.flatMap(row=>[row.reports,row.samples]));
  const field=data.field&&[
    {title:"Mis parcelas activas",value:data.field.plots,icon:Leaf,to:"crops"},
    {title:"Mis reportes",value:data.field.reports,icon:ClipboardList,to:"reports"},
    {title:"Labores registradas",value:data.field.activities,icon:ListChecks,to:"history"},
    {title:"Tareas pendientes",value:data.field.pending_tasks,icon:CalendarDays,to:"tasks"},
  ];
  return <div className="professional-metrics">
    {error&&<ErrorNotice message={error} onRetry={()=>setRetry(value=>value+1)} />}
    <section className="dashboard-section"><h2>Gestionar</h2><MetricCards metrics={metrics} navigate={navigate}/></section>
    {field&&openField&&<section className="dashboard-section"><h2>Mi campo</h2><MetricCards metrics={field} navigate={openField}/></section>}
    <div className="dashboard-graphs">
      <section className="card metric-panel">
        <h2>Actividad de los últimos seis meses</h2>
        <div className="chart-legend"><span>Reportes</span><span>Análisis ingresados</span></div>
        <div className="monthly-chart">
          {data.months.map(row=>{
            const month=monthName.format(new Date(`${row.month}-01T00:00:00Z`));
            return <div className="chart-month" key={row.month}>
              <div className="chart-columns" role="group" tabIndex={0} aria-label={`${month}, reportes ${row.reports}, análisis ${row.samples}`}>
                <div className="chart-bar reports" style={{height:`${row.reports/maximum*100}%`}} />
                <div className="chart-bar samples" style={{height:`${row.samples/maximum*100}%`}} />
                <div className="chart-tooltip" aria-hidden="true"><strong>{month}</strong><span>Reportes <b>{row.reports}</b></span><span>Análisis ingresados <b>{row.samples}</b></span></div>
              </div><small>{month}</small>
            </div>;
          })}
        </div>
      </section>
      <section className="card metric-panel">
        <h2>Estado de los análisis</h2>
        <p>{number.format(total)} muestras en tu ámbito</p>
        <div className="metric-breakdown">{soil.map(([name,count])=><div key={name}>
          <div><span>{name}</span><strong>{number.format(count)}</strong></div>
          <progress max={Math.max(1,total)} value={count} aria-label={name} />
        </div>)}</div>
        <button type="button" className="button button-outline" onClick={()=>navigate("soil")}>Ver Suelo y fertilización</button>
      </section>
    </div>
  </div>;
}

function MetricCards({metrics,navigate}:{metrics:{title:string;value:number;icon:typeof Leaf;to:string}[];navigate:(view:string)=>void}) {
  return <div className="metric-grid">{metrics.map(({title,value,icon:Icon,to})=><button type="button" key={title} className="card metric-card" onClick={()=>navigate(to)}>
    <span className="metric-icon"><Icon size={18}/></span><ArrowUpRight className="metric-link" size={16} aria-hidden />
    <span>{title}</span><strong>{number.format(value)}</strong>
  </button>)}</div>;
}
