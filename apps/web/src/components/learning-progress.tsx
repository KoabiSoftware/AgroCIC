"use client";

import { useState } from "react";
import { BookOpen, Check, CircleHelp, Coins, Lock, Sprout, MapPin, ClipboardList, CalendarCheck, GraduationCap, TrendingUp, Gift, Wrench } from "lucide-react";
import type { Row } from "@/lib/types";
import { Modal } from "./workspace-ui";
import "./learning-progress.css";

export function CourseRewardAction({course,onRedeem,onOpen}:{course:Row;onRedeem:(course:Row)=>void;onOpen:(course:Row)=>void}) {
  if(!course.locked)return <button type="button" className="button button-outline" onClick={()=>onOpen(course)}>
    <BookOpen size={16} aria-hidden="true"/>{course.redeemed ? "Abrir capacitación canjeada" : "Abrir capacitación"}
  </button>;
  if(course.points_needed>0)return <p className="reward-locked"><Lock size={15} aria-hidden="true"/> Desde {course.required_level} · faltan {course.points_needed} puntos</p>;
  if(course.coins_needed>0)return <p className="reward-locked"><Coins size={16} aria-hidden="true"/> {course.coin_cost} monedas · te faltan {course.coins_needed}</p>;
  return <button type="button" className="button button-green" onClick={()=>onRedeem(course)}>
    <Coins size={16} aria-hidden="true"/> Canjear por {course.coin_cost} monedas
  </button>;
}

export function LearningProgress({data,courses,onRedeem,onOpen,onCatalog}:{
  data:Row;courses:Row[];onRedeem:(course:Row)=>void;onOpen:(course:Row)=>void;onCatalog:()=>void;
}) {
  const [tab,setTab]=useState("levels");
  const [help,setHelp]=useState(false);
  const [bonus,setBonus]=useState<Row>();
  const [copied,setCopied]=useState(false);
  const points=Number(data.points??0);
  const current=data.level;
  const next=data.next_level;
  const floor=Number(current?.minimum_points??0);
  const target=next ? Number(next.minimum_points) : floor;
  const levels:Row[]=data.levels??[];
  const count=(value:number)=>value.toLocaleString("es-PE");
  const rewards=courses.filter(course=>course.coin_cost>0 || course.redeemed);
  const percent=next?Math.max(0,Math.min(100,Math.floor((points-floor)*100/Math.max(1,target-floor)))):100;
  return <div className="learning-progress" data-tab={tab}>
    <section className="card reward-overview" aria-labelledby="reward-level">
      <div className="card-header">
        <div>
          <span className="reward-eyebrow">Nivel {current?.tier??1} · {next?percent+"% del camino al siguiente nivel":"Nivel máximo"}</span>
          <h2 id="reward-level">{current?.label??"Productor inicial"}</h2>
        </div>
        <button type="button" className="button button-outline" onClick={()=>setHelp(true)}><CircleHelp size={17} aria-hidden="true"/> ¿Cómo funciona?</button>
      </div>
      <dl className="reward-balance">
        <div><dt><Coins size={19} aria-hidden="true"/> Monedas disponibles</dt><dd>{count(Number(data.available_coins??points))}</dd></div>
        <div><dt><TrendingUp size={19} aria-hidden="true"/> Puntos acumulados</dt><dd>{count(points)}</dd></div>
      </dl>
      {next ? <div className="reward-distance">
        <progress value={Math.min(target-floor,Math.max(0,points-floor))} max={Math.max(1,target-floor)} aria-label="Avance al siguiente nivel"/>
        <p>Te faltan <strong>{count(Math.max(0,target-points))} puntos</strong> para {next.label}.</p>
      </div> : <p className="reward-distance">Alcanzaste el nivel más alto.</p>}
    </section>
    {data.totals&&<section className="card progress-activity">
      <h2>Mi actividad</h2>
      <dl>{[{id:"plots",name:"Parcelas registradas",Icon:MapPin},{id:"reports",name:"Reportes",Icon:ClipboardList},{id:"activities",name:"Labores",Icon:CalendarCheck},{id:"lessons",name:"Lecciones completadas",Icon:GraduationCap}].map(({id,name,Icon})=>
        <div key={id}><span className="progress-metric-icon"><Icon size={18} aria-hidden="true"/></span><dt>{name}</dt><dd>{count(Number(data.totals[id]??0))}</dd></div>)}</dl>
      <button type="button" className="button button-outline" onClick={onCatalog}>Ir a capacitaciones</button>
    </section>}
    <nav className="profile-panes" aria-label="Detalles de progreso">
      {[{id:"levels",name:"Niveles",Icon:Sprout},{id:"courses",name:"Canjes",Icon:Gift},{id:"tools",name:"Herramientas",Icon:Wrench}].map(({id,name,Icon})=>
        <button key={id} type="button" aria-pressed={tab===id} onClick={()=>setTab(id)}><Icon size={16} aria-hidden="true"/>{name}</button>)}
    </nav>
    <section className="card" aria-labelledby="reward-levels">
      <h2 id="reward-levels">Niveles</h2>
      <ol className="reward-levels">
        {levels.map(level=><li key={level.id} aria-current={level.tier===current?.tier ? "step" : undefined}>
          <span className="reward-level-icon">{level.tier===1 ? <Sprout size={17} aria-hidden="true"/> : level.tier}</span>
          <div><strong>{level.label}</strong><small>{count(Number(level.minimum_points))} puntos</small></div>
          {points>=level.minimum_points && <Check className="reward-level-check" size={17} aria-label="Alcanzado"/>}
        </li>)}
      </ol>
    </section>
    <section className="card reward-section" aria-labelledby="reward-courses">
      <div className="card-header"><h2 id="reward-courses">Capacitaciones para canjear</h2>
        <button type="button" className="button button-outline" onClick={onCatalog}>Ver catálogo</button>
      </div>
      {rewards.length ? <ul className="reward-items">{rewards.map(course=><li key={course.id}>
        <div><strong>{course.title}</strong><p>{course.description}</p></div>
        <CourseRewardAction course={course} onRedeem={onRedeem} onOpen={onOpen}/>
      </li>)}</ul> : <p>Las capacitaciones para canjear aparecerán aquí cuando se publiquen.</p>}
    </section>
    <section className="card reward-section" aria-labelledby="reward-bonuses">
      <h2 id="reward-bonuses">Herramientas por nivel</h2>
      <ul className="reward-items">{data.bonuses?.map((item:Row)=><li key={item.id}>
        <div><strong>{item.title}</strong><p>{item.description}</p></div>
        {item.items ? <button type="button" className="button button-outline" onClick={()=>{setCopied(false);setBonus(item);}}>Ver herramienta</button>
          : <span className="reward-locked"><Lock size={15} aria-hidden="true"/> Nivel {item.tier}</span>}
      </li>)}</ul>
    </section>
    {help && <Modal title="¿Cómo funciona Progreso?" onClose={()=>setHelp(false)}>
      <ol className="reward-help">
        <li><strong>Gana puntos y monedas.</strong> Completa actividades como registrar observaciones en días distintos, responder tareas recomendadas y ver capacitaciones.</li>
        <li><strong>Sube de nivel.</strong> Tus puntos acumulados abren nuevos niveles y sus herramientas de campo.</li>
        <li><strong>Canjea tus monedas.</strong> Elige una capacitación, revisa su costo y confirma el canje. Tu nivel conserva todos los puntos acumulados.</li>
        <li><strong>Vuelve al material.</strong> Encuentra tus capacitaciones canjeadas en el catálogo y las herramientas en Progreso.</li>
      </ol>
    </Modal>}
    {bonus && <Modal title={bonus.title} onClose={()=>setBonus(undefined)}>
      <ol className="reward-help">{bonus.items.map((item:string)=><li key={item}>{item}</li>)}</ol>
      <button type="button" className="button button-outline" onClick={()=>{
        const text=[bonus.title,...bonus.items.map((item:string,index:number)=>`${index+1}. ${item}`)].join("\n");
        void navigator.clipboard.writeText(text).then(()=>setCopied(true)).catch(()=>setCopied(false));
      }}>{copied ? "Copiado" : "Copiar herramienta"}</button>
    </Modal>}
  </div>;
}
