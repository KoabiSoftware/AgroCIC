"use client";
import type {ReactNode} from "react";
import {ChartNoAxesCombined,ChevronRight,GraduationCap,Pencil,ShieldCheck,UsersRound} from "lucide-react";
import "./profile-overview.css";
type Props={name:string;email?:string;phone?:string|null;role:string;plan:string;avatar:ReactNode;accounts:ReactNode;onEdit:()=>void;progress?:{title:string;description:string;onClick:()=>void};onLearning?:()=>void};
export function ProfileOverview({name,email,phone,role,plan,avatar,accounts,onEdit,progress,onLearning}:Props){
 return <div className="profile-dashboard">
  <div className="profile-dashboard-main">
   <section className="card profile-cover-card" aria-label="Mi perfil">
    <div className="profile-cover-art" aria-hidden="true"><span>AgroCIC</span><small>Centro de Inteligencia del Cultivo</small></div>
    <div className="profile-cover-identity"><div className="profile-cover-avatar">{avatar}</div><div className="profile-cover-name"><h2>{name}</h2><p>{phone||email||role}</p><span className="profile-role-label">{role}</span></div><button type="button" className="button button-outline" onClick={onEdit}><Pencil size={16} aria-hidden="true"/> Editar perfil</button></div>
   </section>
   {(progress||onLearning)&&<section className="card profile-quick-card"><h2>Accesos rápidos</h2><div className="profile-quick-list">
    {progress&&<button type="button" onClick={progress.onClick}><span className="profile-quick-icon"><ChartNoAxesCombined size={20} aria-hidden="true"/></span><span><strong>{progress.title}</strong><small>{progress.description}</small></span><ChevronRight aria-hidden="true" size={18}/></button>}
    {onLearning&&<button type="button" onClick={onLearning}><span className="profile-quick-icon"><GraduationCap size={20} aria-hidden="true"/></span><span><strong>Capacitaciones</strong><small>Ver cursos y canjes</small></span><ChevronRight aria-hidden="true" size={18}/></button>}
   </div></section>}
  </div>
  <div className="profile-dashboard-side">
   <section className="card profile-account-summary"><h2><ShieldCheck aria-hidden="true" size={19}/> Mi cuenta</h2><dl><div><dt>Correo electrónico</dt><dd>{email||"Sin correo registrado"}</dd></div><div><dt>Modalidad</dt><dd>{plan}</dd></div></dl></section>
   <section className="card profile-linked-card"><h2><UsersRound size={19} aria-hidden="true"/> Cuentas en este dispositivo</h2>{accounts}</section>
  </div>
 </div>;
}
