"use client";
import {useId,useState} from "react";

type Day={day:string;people:number;actions:number};
export type Usage={people:number;farmers:number;actions:number;reports:number;work:number;lessons:number;plots:number;tracking_since:string|null;days:Day[]};
const stamp=(day:string)=>new Intl.DateTimeFormat("es-PE",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(day+"T00:00:00Z"));

export function ActivityChart({usage:u}:{usage:Usage}){
  const [day,setDay]=useState("");
  const id=useId().replaceAll(":","");
  const last=u.days.length-1;
  const picked=u.days.find(d=>d.day===day)??u.days[last];
  const max=Math.max(4,4*Math.ceil(Math.max(...u.days.flatMap(d=>[d.people,d.actions]))/4));
  const x=(i:number)=>i*100/last;
  const y=(v:number)=>100-v*100/max;
  const categories=[["Reportes",u.reports],["Labores registradas",u.work],["Lecciones completadas",u.lessons],["Parcelas creadas",u.plots]] as const;
  return <div className="dashboard-graphs usage-charts">
    <section className="card metric-panel">
      <div className="dash-heading"><h2>Participación diaria</h2><small>Últimos 14 días · Perú</small></div>
      <div className="usage-legend"><span><b>{u.people}</b> {u.people===1?"cuenta":"cuentas"} con actividad</span><span><b>{u.actions}</b> {u.actions===1?"acción":"acciones"}</span></div>
      <div className="trend">
        {[0,1,2,3,4].map(n=><div key={n} className="dash-line" style={{bottom:n*25+"%"}}><span>{n*max/4}</span></div>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {(["actions","people"] as const).map((k,i)=>{
            const pts=u.days.map((row,i)=>x(i)+","+y(row[k])).join(" ");
            const color=i?"#1689ed":"#ec8a27";
            return <g key={k}><defs><linearGradient id={id+k} x2="0" y2="1"><stop stopColor={color} stopOpacity=".27"/><stop offset="1" stopColor={color} stopOpacity=".02"/></linearGradient></defs>
              <polygon fill={"url(#"+id+k+")"} points={"0,100 "+pts+" 100,100"}/>
              <polyline points={pts} fill="none" stroke={color} strokeWidth="2.3" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
            </g>;
          })}
        </svg>
        {u.days.map((d,i)=><button type="button" key={d.day} style={{left:x(i)+"%"}} aria-label={stamp(d.day)+", "+d.people+" cuentas, "+d.actions+" acciones"}
          aria-pressed={d.day===picked.day} onPointerEnter={()=>setDay(d.day)} onFocus={()=>setDay(d.day)} onClick={()=>setDay(d.day)}>
          <i style={{top:y(d.actions)+"%"}}/><i style={{top:y(d.people)+"%"}}/>
          {(i%3===0&&i<last-1||i===last)&&<small>{stamp(d.day)}</small>}
        </button>)}
      </div>
      <div className="dash-selection"><strong>{stamp(picked.day)}</strong><span>{picked.people} {picked.people===1?"cuenta":"cuentas"}</span><span>{picked.actions} {picked.actions===1?"acción":"acciones"}</span></div>
    </section>
    <section className="card metric-panel usage-split">
      <h2>Acciones de los últimos 14 días</h2>
      <p className="dash-note">{u.farmers} {u.farmers===1?"cuenta":"cuentas"} de agricultor con actividad</p>
      {categories.map(([name,count])=><div key={name}><span>{name}</span><strong>{count}</strong>
        <div><i style={{width:100*count/Math.max(u.actions,1)+"%"}}/></div></div>)}
      <details><summary>Cómo se mide el uso</summary>
        Cada cuenta se cuenta una vez por período si visitó la plataforma o registró una acción. Las visitas se miden desde {u.tracking_since?stamp(u.tracking_since):"la primera conexión"}. Las acciones se cuentan por fecha de registro.
      </details>
    </section>
  </div>;
}
