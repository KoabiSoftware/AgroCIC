"use client";

import { useState } from "react";
import { label, type Row } from "@/lib/types";
import { Modal, ErrorNotice, Loading, useResource } from "./workspace-ui";
import { useSoilRevision } from "./soil-live";
import { FieldMap } from "./soil-map";

const dateTime=new Intl.DateTimeFormat("es-PE",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Lima"});
export function AccountUsage({user,close}:{user:Row;close:()=>void}){
  const revision=useSoilRevision(true,"professional_dashboard_revision");
  const [retry,setRetry]=useState(0);
  const {data,loading,error}=useResource<Row>("/admin/users/"+user.id+"/usage",revision+retry);
  const times=[data?.sign_in,data?.visit,data?.last_action].filter(Boolean).map(t=>Date.parse(t));
  const plots:Row[]=data?.plots??[];
  return <Modal title="Actividad de la cuenta" onClose={close}>
    <div className="account-usage">
      <header><h3>{user.full_name||user.email}</h3><span>{label(user.role)} · {user.account_status==="active"?"Cuenta habilitada":"Cuenta pausada"}</span></header>
      {error&&<ErrorNotice message={error} onRetry={()=>setRetry(x=>x+1)}/>}
      {loading&&<Loading/>}
      {data&&<>
        <div className="usage-last"><strong>Última actividad registrada</strong><b>{times.length?dateTime.format(Math.max(...times)):"Sin registro"}</b>
          <small>Último inicio de sesión · {data.sign_in?dateTime.format(new Date(data.sign_in)):"Sin registro"} · Hora de Perú</small>
        </div>
        <dl className="usage-counts">{[["Puntos",data.points],["Reportes",data.reports],["Labores",data.activities],["Lecciones",data.lessons]].map(([title,value])=>
          <div key={title}><dt>{title}</dt><dd>{value}</dd></div>)}</dl>
        <h3>Parcelas activas · {plots.length}</h3>
        {plots.length>0&&<FieldMap points={plots.map(p=>({id:p.id,label:p.name+" · "+p.type,latitude:p.latitude,longitude:p.longitude,plot:true}))}/>}
        {plots.map(p=><article key={p.id}><strong>{p.name} · {p.type}</strong>
          <span>{[label(p.stage),p.area?p.area+" ha":null,p.reports+(p.reports===1?" reporte":" reportes")].filter(Boolean).join(" · ")}</span>
          <small>{p.location||""}{p.latitude==null?" · Sin coordenadas":""}</small></article>)}
        <small>Los totales incluyen el historial de la cuenta. La última actividad considera accesos, visitas y registros guardados.</small>
      </>}
    </div>
  </Modal>;
}
