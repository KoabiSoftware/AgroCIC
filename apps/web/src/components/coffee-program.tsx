"use client";
import {useState} from "react";
import {useApi} from "./auth-provider";
import type {Row} from "@/lib/types";

const fmt=(value:number)=>value.toLocaleString("es-PE",{maximumFractionDigits:3});
export function Readings({rows}:{rows:Row[]}){
 return <details><summary>Interpretación de suelo</summary>
  {rows.map(r=><p key={r.label}><strong>{r.label}</strong> · {r.value==null?"—":fmt(r.value)+" "+r.unit} · {r.reading}</p>)}
 </details>;
}

export function ProgramSummary({program}:{program:Row}){
 return <div className="coffee-program">
  <h3>{program.system==="organic"?"Orgánico":"Convencional"} · {program.applications} abonamientos{program.version==="AgroCIC 1.9.1"?" · versión 1.9.1":""}</h3>
  {program.warnings.map((text:string)=><p key={text}>{text}</p>)}
  {Array.from({length:program.applications},(_,index)=><details key={index} open={index===0}>
   <summary>Abonamiento {index+1}</summary>
   {program.rows.filter((r:Row)=>Array.isArray(r.perApplication)?r.perApplication[index]>0:index<r.rounds).map((r:Row)=><p key={r.name}>
     <strong>{r.name}</strong> · {fmt(r.perApplication?.[index]??r.kgEach)} kg por parcela · {fmt(r.perApplication? r.perApplication[index]*1000/(program.area*program.density):r.gramsPlant)} g/planta
   </p>)}
  </details>)}
  <details><summary>Totales del programa</summary>
   {program.rows.map((r:Row)=><p key={r.name}>{r.name} · {fmt(r.kgHa)} kg/ha · {fmt(r.kgPlot)} kg por parcela</p>)}
  </details>
 </div>;
}

export function CoffeeProgram({sample}:{sample:Row}){
 const {post}=useApi();
 const {products,organic,targets,current,previous}=sample.workbook;
 const last=previous?.settings;
 const prior=[...products,'Magnocal','Ulexita','Sulfato de cobre','Sulfato de zinc'];
 const [system,setSystem]=useState(current?.system??last?.system??"chemical");
 const [sources,setSources]=useState<string[]>(last?.products??(current?.system==="organic"?organic:products.slice(0,3)));
 const [result,setResult]=useState<Row>();
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [published,setPublished]=useState(false);
 const [confirm,setConfirm]=useState(false);
 const invalid=system==="organic"&&!organic.every((n:string)=>sources.includes(n));
 function reset(){setResult(undefined);setError("");setPublished(false);setConfirm(false);}
 return <section className="coffee-program">
  <h3>Programa de café · Excel 1.9.0</h3>
  <p>Usa los datos validados de esta muestra y la superficie de la parcela. Para corregirlos, edita la muestra y vuelve a validarla.</p>
  <form onChange={e=>{if(e.target.getAttribute("name")!=="confirm")reset();}} onSubmit={async e=>{
   e.preventDefault();
   const fields=new FormData(e.currentTarget);
   const publish=(e.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="publish";
   setBusy(true);setError("");
   try{
    const saved=await post<Row>("/soil-workspace/samples/"+sample.id+"/program",{
     applied:Object.fromEntries(prior.map(name=>[name,Number(fields.get("applied:"+name))]).filter(([,kg])=>Number(kg)>0)),
     revision:sample.revision,system,products:sources,applications:Number(fields.get("applications")),
     years:Number(fields.get("years")),density:Number(fields.get("density")),target:Number(fields.get("target")),confirm,publish
    });
    setResult(saved);setPublished(publish);
   }catch(err){setError(err instanceof Error?err.message:"No se pudo calcular el programa.");}finally{setBusy(false);}
  }}>
   <fieldset disabled={busy}>
    <legend>Parámetros de la plantación</legend>
    {previous&&<p>Última aprobación · {new Date(previous.approved_at).toLocaleString("es-PE")}</p>}
    <label>Sistema de producción<select name="system" value={system} onChange={e=>setSystem(e.target.value)}>
     <option value="chemical">Convencional</option><option value="organic">Orgánico</option><option disabled>Especial · pendiente</option>
    </select></label>
    <label>Número de abonamientos<select name="applications" defaultValue={last?.applications??4}>{[2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>
    <label>Edad en años<input name="years" defaultValue={last?.years} type="number" min="1" max="100" required/></label>
    <label>Plantas por hectárea<input name="density" defaultValue={current?.density??last?.density} type="number" min="1" max="100000" required/></label>
    <label>Meta en qq/ha<select name="target" required defaultValue={current?.target??last?.target??""}><option value="">Seleccionar</option>{targets.map((n:string)=><option key={n}>{n}</option>)}</select></label>
    {sources.map((name,i)=><label key={i}>Fertilizante principal {i+1}
     <select name={"source"+i} value={name} onChange={e=>setSources(sources.map((n,j)=>j===i?e.target.value:n))}>
      {products.map((n:string)=><option key={n}>{n}</option>)}
     </select>
    </label>)}
    <details open={!!current?.previous}><summary>Aportes previos de la campaña</summary>
     <p>Indica los kg realmente aplicados en toda la parcela, incluidas sustituciones. Una omisión no suma aportes. Verifica composición y unidades antes de continuar.</p>
     {prior.map(name=><label key={name}>{name} · kg<input name={"applied:"+name} type="number" step="any" min="0" defaultValue={last?.applied?.[name]||""}/></label>)}
    </details>
   </fieldset>
   {invalid&&<div role="alert" className="program-conflict">
    <strong>Recomendación bloqueada</strong>
    <p>Para el sistema orgánico elige guano de isla, roca fosfórica y sulfato de potasio, o cambia de sistema.</p>
    <button type="button" disabled={busy} onClick={()=>{reset();setSources(organic);}}>Usar las tres fuentes orgánicas</button>
   </div>}
   <button type="submit" disabled={invalid||busy}>Calcular y revisar</button>
   {result&&!invalid&&<>
    <h3>Cálculos y fórmula de abonamiento</h3>
    <p>Masa del suelo · {fmt(result.mass)} kg/ha · Mineralización · {fmt(result.mineralization)} %</p>
    {["N","P₂O₅","K₂O"].map((name,i)=><p key={name}>{name} · Asimilable {fmt(result.available[i])} · Requerido {fmt(result.need[i])} · Ya aportado {fmt(result.credited[i])} · Déficit restante {fmt(result.remaining[i])} kg/ha</p>)}
    <ProgramSummary program={result}/>
    <label><input type="checkbox" name="confirm" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>
      Verifiqué el método de laboratorio, la representatividad de la muestra, el manejo previo, los aportes, las fuentes y las advertencias.</label>
    <button disabled={busy||!confirm||published} type="submit" value="publish">Aprobar y enviar a la parcela</button>
    {published&&<p role="status">Programa aprobado para la parcela.</p>}
   </>}
   {error&&<p role="alert">{error}</p>}
  </form>
 </section>;
}
