"use client";

import { useState, type FormEvent } from "react";
import { useApi, useAuth } from "./auth-provider";
import { useResource, useTransientNotice } from "./workspace-ui";
import { numeric, soilBase, valueOf } from "./soil-workspace";
import type { Row } from "@/lib/types";

const operations:Record<string,string>={add:"Sumar",subtract:"Restar",multiply:"Multiplicar",divide:"Dividir",min:"Mínimo",max:"Máximo"};
const parcelFields:Record<string,string>={area_ha:"Superficie (ha)",density_plants_ha:"Densidad (plantas/ha)",altitude_m:"Altitud (m)",target_yield_qq_ha:"Rendimiento objetivo (qq/ha)"};
const stages:Record<string,string>={nursery:"Vivero",growing:"Crecimiento",productive:"Producción",harvest:"Cosecha"};
type Definition={inputs:Row[];constants:Row[];operations:Row[];conditions:Row[];interpretations:Row[];examples:Row[];stages:string[];references:Row|null};
const empty:Definition={inputs:[],constants:[],operations:[],conditions:[],interpretations:[],examples:[],stages:[],references:null};
const stateLabels:Record<string,string>={draft:"Borrador",review:"En revisión",approved:"Publicada"};
const reviewLabels:Record<string,string>={draft:"Borrador",pending:"Pendiente de revisión",validated:"Validada"};

function CoffeePilotParcel({revision,published}:{revision:number;published:boolean}) {
  const [selected,setSelected]=useState("");
  const crops=useResource<Row[]>("/crops",revision);
  const comparison=useResource<Row>(selected?`${soilBase}/methods/coffee-pilot/parcels/${selected}`:null,revision);
  const result=comparison.data;
  const active=result?.parcel.id===selected ? result : null;
  return <details>
    <summary>Comprobar el alcance del piloto en una parcela</summary>
    <p>Elige la parcela cuando su propietario confirme que participará. Conserva las mediciones de su informe y los datos del plan tal como se registraron.</p>
    <label>Parcela que quieres comprobar<select value={selected} onChange={event=>setSelected(event.target.value)}>
      <option value="">Seleccionar parcela</option>
      {crops.data?.filter(crop=>crop.crop_type?.slug==="cafe").map(crop=><option key={crop.id} value={crop.id}>
        {crop.name} · {crop.location_label??"Sin localidad"}
      </option>)}
    </select></label>
    {(crops.error||comparison.error) && <p role="alert">{crops.error||comparison.error}</p>}
    {selected && comparison.loading && <p role="status">Consultando parcela y análisis…</p>}
    {active && <>
      <p><strong>{active.parcel.name}</strong> · {stages[active.parcel.stage]??"Etapa por confirmar"} · {active.parcel.locality??"Localidad pendiente"}</p>
      <p>Modalidad del plan · {active.modality==="chemical"?"Química":active.modality==="organic"?"Orgánica":"Sin modalidad registrada"}</p>
      {active.sample && <p>Análisis propio · {active.sample.code} · {reviewLabels[active.sample.review_status]} · {active.sample.source??"Procedencia pendiente"}</p>}
      <p>{active.compatible?`Los datos cumplen el alcance documentado de V1. ${published?"El agricultor puede solicitar el cálculo desde Aplicar.":"La emisión requiere la publicación técnica del método."}`:
        "V1 solo cubre el punto comprobado en Lamas. Para incorporar otras mediciones se necesitan reglas de aplicación y casos comprobados para ese alcance."}</p>
      {active.scope_issues?.length>0 && <ul>{active.scope_issues.map((issue:string)=><li key={issue}>{issue}</li>)}</ul>}
      <div className="soil-table"><table><thead><tr><th>Entrada variable</th><th>Parcela y análisis</th><th>Ejemplo del Excel</th><th>Condición de uso de V1</th></tr></thead>
        <tbody>{active.inputs.map((input:Row)=><tr key={input.key}><th>{input.key.replaceAll("_"," ")}</th>
          <td>{input.actual==null?"Pendiente":`${input.actual} ${input.unit}`}</td><td>{input.expected} {input.unit}</td>
          <td>{input.status==="missing"?`Falta ${input.from==="soil"?"una medición validada":"un dato del plan"} en la unidad indicada.`:
            input.scope_reason??(input.within_scope??(input.status==="matches")?"Dentro del alcance documentado.":"Fuera del alcance documentado.")}</td></tr>)}</tbody></table></div>
    </>}
  </details>;
}

export function SoilMethods({revision,refresh}:{revision:number;refresh:()=>void}) {
  const {api,post}=useApi();
  const {profile}=useAuth();
  const methods=useResource<Row[]>(`${soilBase}/methods`,revision);
  const permissions=useResource<string[]>("/me/mvp-permissions",revision);
  const authorizers=useResource<Row[]>(profile?.role==="admin"?`${soilBase}/methods/authorizers`:null,revision);
  const types=useResource<Row[]>("/catalog/crop-types");
  const can=permissions.data?.includes("principal_agronomist")??false;
  const coffeeWorkbook=useResource<Row>(profile?.role==="admin"||can?`${soilBase}/methods/coffee-workbook`:null,revision);
  const pilot=coffeeWorkbook.data?.pilot;
  const savedPilot=methods.data?.find(row=>row.version===pilot?.version);
  const [previous,setPrevious]=useState<Row>();
  const [definition,setDefinition]=useState<Definition>(empty);
  const [references,setReferences]=useState(false);
  const [workbook,setWorkbook]=useState<File>();
  const [workbookReview,setWorkbookReview]=useState<Row>();
  const [error,setError]=useState("");
  const [notice,setNotice]=useTransientNotice();
  const [busy,setBusy]=useState(false);
  const [editor,setEditor]=useState(false);
  const [formKey,setFormKey]=useState(0);

  async function perform(action:()=>Promise<void>) {
    setBusy(true);setError("");setNotice("");
    try {await action();} catch(failure) {setError(failure instanceof Error?failure.message:"No se pudo guardar la versión.");} finally {setBusy(false);}
  }
  function start(row?:Row) {
    setPrevious(row);setDefinition(row?.managed_definition?.workbook_only ? empty : row?.managed_definition??empty);setReferences(!!row?.managed_definition?.references);setWorkbook(undefined);setWorkbookReview(undefined);setEditor(true);setFormKey(value=>value+1);
  }
  async function inspect(sheet?:string) {
    if(!workbook) return;
    const body=new FormData();body.set("file",workbook);body.set("mode","method");if(sheet)body.set("sheet",sheet);
    setWorkbookReview(await api<Row>(`${soilBase}/excel/preview`,{method:"POST",body}));
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();const form=new FormData(event.currentTarget);
    const workbookOnly=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("data-workbook-only")==="true";
    void perform(async()=>{
      const input=(name:string)=>numeric(form,name)??undefined;
      const validationCases=definition.examples.map((entry,index)=>({name:entry.name,tolerance:input(`tolerance-${index}`),
        input:Object.fromEntries(definition.inputs.map(row=>[row.key,input(`case-${index}-${row.key}`)])),
        expected:Object.fromEntries(definition.operations.filter(row=>row.output).map(row=>[row.key,input(`expected-${index}-${row.key}`)]))}));
      const selectedStages=Object.keys(stages).filter(stage=>form.has(`stage-${stage}`));
      const referencesConfig=references?{
        strong:{max_km:input("strong-km"),max_altitude_m:input("strong-m")},
        weak:form.get("weak-mode")?{max_km:input("weak-km"),max_altitude_m:input("weak-m")}:undefined,
        weak_behavior:valueOf(form,"weak-mode")??undefined,max_age_days:input("age"),
        required_fields:definition.inputs.filter(row=>row.from==="soil").map(row=>({code:row.field,unit:row.unit})),
        excluded_departments:String(form.get("excluded")??"").split(",").map(item=>item.trim()).filter(Boolean),
      }:null;
      const body=new FormData();
      body.set("method",JSON.stringify({version:valueOf(form,"version"),crop_type_id:valueOf(form,"crop_type"),modality:valueOf(form,"modality"),
        previous_version_id:previous?.id,justification:valueOf(form,"justification"),definition:{...definition,examples:validationCases,stages:selectedStages,references:referencesConfig}}));
      if(workbook){body.set("file",workbook);if(workbookReview?.sheet)body.set("sheet",workbookReview.sheet);}
      const saved=await api<Row>(`${soilBase}/methods${workbookOnly?"/workbook-draft":""}`,{method:"POST",body});
      refresh();setEditor(false);setNotice(`Borrador ${saved.version} guardado. Comprueba los resultados antes de solicitar revisión.`);
    });
  }
  return <>
    <div className="ag-intro"><div><h2>Métodos de fertilización</h2>
      <p>Consulta el alcance de cada versión. Abre un método para revisar sus fórmulas y pruebas.</p></div></div>
    <div className="ag-versions">{methods.data?.map(row=><button key={row.id} type="button" onClick={()=>{
      const detail=document.getElementById("method-"+row.id) as HTMLDetailsElement|null;
      if(detail){detail.open=true;detail.scrollIntoView({block:"start"});detail.querySelector("summary")?.focus({preventScroll:true});}
    }}><span className="ag-state" data-live={row.status==="approved"&&!row.superseded_at}>{row.superseded_at?"Histórica":stateLabels[row.status]}</span>
      <strong>{row.modality==="organic"?"Orgánica":"Química"}</strong><small>{row.version}</small></button>)}</div>
    {coffeeWorkbook.error && <p role="alert">{coffeeWorkbook.error}</p>}
    {pilot && <details className="soil-info">
      <summary>Piloto químico de café · {pilot.version}</summary>
      <p>{savedPilot ? stateLabels[savedPilot.status] : "Propuesta lista para guardar"} · Producción · Análisis propio revisado · 80 qq/ha · 3333 plantas/ha</p>
      {savedPilot?.status!=="approved" && <p>La publicación requiere permiso técnico, coincidencia con el libro y las cinco decisiones del cálculo inicial. Cualquier cambio de fórmula requiere otra versión.</p>}
      <details><summary>Entradas variables de la parcela y su análisis</summary><ul>{pilot.definition.inputs.map((row:Row)=><li key={row.key}>
        {row.field.replaceAll("_"," ")} · {row.unit} · {row.from==="soil"?"Análisis propio revisado":"Datos del plan"}
      </li>)}</ul><p>Las mediciones y los datos del plan se toman de cada parcela. V1 limita el cálculo al punto documentado. El caso del Excel sirve para comprobar las fórmulas.</p></details>
      <details><summary>Parámetros y fórmulas de la propuesta</summary>
        <ul>{pilot.definition.constants.map((row:Row)=><li key={row.key}>{row.key.replaceAll("_"," ")} · {row.value} {row.unit} · {row.note}</li>)}</ul>
        <ol>{pilot.definition.operations.map((row:Row)=><li key={row.key}>{row.key} · {row.left} · {operations[row.operation]} · {row.right}{row.output?` · ${row.unit}`:""}</li>)}</ol>
      </details>
      <details><summary>Comparar cálculo de la propuesta con los valores del Excel</summary>
        {pilot.checks.cases.map((entry:Row)=><div className="soil-table" key={entry.name}><table><caption>{entry.name}</caption><thead><tr><th>Salida</th><th>Excel</th><th>Reproducción</th><th>Unidad</th></tr></thead><tbody>
          {Object.entries(entry.expected).map(([output,value])=><tr key={output}><th>{output.replaceAll("_"," ")}</th><td>{String(value)}</td>
            <td>{entry.next?.result?.[output]?.value??"Pendiente"}</td><td>{entry.next?.result?.[output]?.unit}</td></tr>)}
        </tbody></table></div>)}
      </details>
      <h4>Decisiones del cálculo inicial</h4>
      <ul>{pilot.decisions.map((item:Row)=><li key={item.id}><strong>{item.cells}</strong> · {item.effect}<p>{item.evidence}</p><p>{item.decision}</p>
        {savedPilot?.checks?.pilot_decisions?.[item.id] && <p>Decisión registrada · {savedPilot.checks.pilot_decisions[item.id]}</p>}</li>)}</ul>
      <CoffeePilotParcel revision={revision} published={savedPilot?.status==="approved"&&!savedPilot.superseded_at} />
      <details><summary>Decisiones de otros recorridos</summary><ul>{pilot.separate.map((item:Row)=><li key={item.cells}>{item.cells} · {item.effect}<p>{item.decision}</p></li>)}</ul></details>
      {can&&!savedPilot&&<button type="button" disabled={busy||methods.loading||!pilot.checks.passed} onClick={()=>void perform(async()=>{
        await post(`${soilBase}/methods/coffee-pilot`,{});refresh();setNotice("Borrador técnico del piloto guardado.");
      })}>Guardar borrador del piloto</button>}
      {!can&&!savedPilot&&<p>El agrónomo designado con permiso técnico puede guardar el borrador y enviarlo a revisión.</p>}
    </details>}
    {coffeeWorkbook.data && <details className="soil-info">
      <summary>Metodología de café · Caso Lamas</summary>
      <p>Cotejo documental del libro privado de la muestra {coffeeWorkbook.data.sample_code}. Consulta la publicación de cada modalidad en su versión.</p>
      <WorkbookComparison data={coffeeWorkbook.data} />
      <h4>Qué habilita cada aprobación</h4>
      <ul>
        <li><strong>Cálculo inicial.</strong> El agrónomo con permiso publica por cultivo y modalidad una versión operativa con etapas aplicables, variables, unidades, fórmulas y casos que pasan. Puede usar un análisis propio revisado con los datos exigidos por esa versión.</li>
        <li><strong>Recálculo posterior.</strong> El agrónomo aprueba cómo incorporar aplicaciones realizadas, parciales, omitidas y sustituciones, con casos y resultados esperados.</li>
        <li><strong>Referencias territoriales.</strong> El agrónomo aprueba los criterios de selección y el equipo autorizado confirma la ubicación, calidad y habilitación de cada muestra.</li>
      </ul>
    </details>}
    {can ? <button type="button" onClick={()=>start()}>Crear borrador</button> : <p>La edición y publicación requieren el permiso técnico del agrónomo principal.</p>}
    {profile?.role==="admin"&&<details><summary>Permisos de publicación técnica</summary>
      {authorizers.error&&<p role="alert">{authorizers.error}</p>}
      {authorizers.data?.map(row=><div className="soil-inline" key={row.id}><span>{row.full_name} · {row.enabled?"Con permiso":"Sin permiso"}</span>
        <button type="button" disabled={busy} onClick={()=>void perform(async()=>{
          await post(`${soilBase}/methods/authorizers/${row.id}`,{enabled:!row.enabled});refresh();
        })}>{row.enabled?"Retirar permiso técnico":"Conceder permiso técnico"}</button></div>)}
    </details>}
    {(error||methods.error) && <p role="alert">{error||methods.error}</p>}{notice&&<p role="status">{notice}</p>}
    {editor && can && <form key={formKey} onSubmit={submit}>
      <label>Versión<input name="version" required maxLength={80} /></label>
      <label>Cultivo<select name="crop_type" required defaultValue={previous?.crop_type_id??""}><option value="">Seleccionar</option>{types.data?.map(row=><option value={row.id} key={row.id}>{row.name}</option>)}</select></label>
      <label>Modalidad<select name="modality" defaultValue={previous?.modality??"organic"}><option value="organic">Orgánica</option><option value="chemical">Química</option></select></label>
      <label>Justificación<textarea name="justification" minLength={5} required /></label>
      {previous && <p className="soil-wide">Comparación con la versión {previous.version}.</p>}
      <fieldset className="soil-wide"><legend>Etapas en que se aplica</legend><div className="soil-inline">
        {Object.entries(stages).map(([id,label])=><label key={id}><span><input type="checkbox" name={`stage-${id}`} defaultChecked={definition.stages.includes(id)} /> {label}</span></label>)}
      </div></fieldset>
      <fieldset className="soil-wide"><legend>Libro de fórmulas de respaldo</legend>
        <label>Archivo XLSX<input type="file" accept=".xlsx" onChange={event=>{setWorkbook(event.target.files?.[0]);setWorkbookReview(undefined);}} /></label>
        <button type="button" disabled={busy||!workbook} onClick={()=>void perform(()=>inspect(workbookReview?.sheet))}>Inspeccionar fórmulas</button>
        {workbookReview && <><label>Hoja<select value={workbookReview.sheet} onChange={event=>void perform(()=>inspect(event.target.value))}>{workbookReview.sheets.map((sheet:string)=><option key={sheet}>{sheet}</option>)}</select></label>
          <WorkbookComparison data={workbookReview} />
        </>}
      </fieldset>
      <RuleRows title="Variables de entrada" rows={definition.inputs} add={{key:"",from:"soil",field:"",unit:""}} change={inputs=>setDefinition({...definition,inputs})}
        fields={[["key","Nombre de variable"],["from","Procedencia",{soil:"Análisis de suelo",parcel:"Parcela"}],["field","Código de origen"],["unit","Unidad"]]} />
      <p className="soil-wide">Campos de parcela admitidos: {Object.entries(parcelFields).map(([key,label])=>`${key} · ${label}`).join(" · ")}</p>
      <RuleRows title="Coeficientes, composiciones y parámetros" rows={definition.constants} add={{key:"",unit:"",value:0,note:""}} change={constants=>setDefinition({...definition,constants})}
        fields={[["key","Nombre"],["value","Valor","number"],["unit","Unidad"],["note","Procedencia o motivo"]]} />
      <RuleRows title="Fórmulas en orden de cálculo" rows={definition.operations} add={{key:"",unit:"",operation:"multiply",left:"",right:"",output:false}} change={items=>setDefinition({...definition,operations:items})}
        fields={[["key","Resultado de la operación"],["left","Primera variable"],["operation","Operación",operations],["right","Segunda variable"],["unit","Unidad de salida"],["output","Mostrar como resultado","checkbox"]]} />
      <RuleRows title="Condiciones de aplicación" rows={definition.conditions} add={{key:"",reason:""}} change={conditions=>setDefinition({...definition,conditions})}
        fields={[["key","Variable"],["min","Desde inclusive","optional-number"],["max","Hasta inclusive","optional-number"],["reason","Mensaje si no se cumple"]]} />
      <RuleRows title="Interpretaciones" rows={definition.interpretations} add={{key:"",label:""}} change={interpretations=>setDefinition({...definition,interpretations})}
        fields={[["key","Variable"],["lower_exclusive","Mayor que","optional-number"],["upper_inclusive","Hasta inclusive","optional-number"],["label","Interpretación"]]} />
      <fieldset className="soil-wide soil-grid"><legend>Criterios de referencias</legend>
        <label className="soil-wide"><span><input type="checkbox" checked={references} onChange={event=>setReferences(event.target.checked)} /> Configurar criterios aprobados</span></label>
        {references && <>
          <label>Distancia representativa máxima (km)<input name="strong-km" type="number" step="any" min="0" required defaultValue={definition.references?.strong?.max_km} /></label>
          <label>Diferencia representativa de altitud máxima (m)<input name="strong-m" type="number" step="any" min="0" required defaultValue={definition.references?.strong?.max_altitude_m} /></label>
          <label>Antigüedad máxima (días)<input name="age" type="number" min="1" required defaultValue={definition.references?.max_age_days} /></label>
          <label>Referencia débil<select name="weak-mode" defaultValue={definition.references?.weak_behavior??""}><option value="">Excluir</option><option value="warn_only">Advertir y retener la dosis</option><option value="warn_and_calculate">Advertir y permitir cálculo</option></select></label>
          <label>Distancia débil máxima (km)<input name="weak-km" type="number" step="any" min="0" defaultValue={definition.references?.weak?.max_km} /></label>
          <label>Diferencia débil de altitud máxima (m)<input name="weak-m" type="number" step="any" min="0" defaultValue={definition.references?.weak?.max_altitude_m} /></label>
          <label>Departamentos excluidos (separados por coma)<input name="excluded" defaultValue={definition.references?.excluded_departments?.join(", ")??""} /></label>
          <p>La selección exige las variables de suelo con sus unidades y valores inequívocos.</p>
        </>}
      </fieldset>
      <fieldset className="soil-wide"><legend>Casos de comprobación aprobables</legend>
        {definition.examples.map((example,index)=><fieldset className="soil-grid" key={index}>
          <label>Nombre del caso<input value={example.name} required onChange={event=>setDefinition({...definition,examples:definition.examples.map((row,i)=>i===index?{...row,name:event.target.value}:row)})} /></label>
          <label>Tolerancia absoluta<input name={`tolerance-${index}`} type="number" step="any" min="0" max="1" defaultValue={example.tolerance??0} required /></label>
          {definition.inputs.filter(row=>row.key).map((row,i)=><label key={`${i}-${row.key}`}>Entrada {row.key} ({row.unit})<input name={`case-${index}-${row.key}`} type="number" step="any" required defaultValue={example.input?.[row.key]} /></label>)}
          {definition.operations.filter(row=>row.output&&row.key).map((row,i)=><label key={`${i}-${row.key}`}>Esperado {row.key} ({row.unit})<input name={`expected-${index}-${row.key}`} type="number" step="any" required defaultValue={example.expected?.[row.key]} /></label>)}
          <button type="button" onClick={()=>setDefinition({...definition,examples:definition.examples.filter((_,i)=>i!==index)})}>Quitar caso</button>
        </fieldset>)}
        <button type="button" onClick={()=>setDefinition({...definition,examples:[...definition.examples,{name:""}]})}>Añadir caso</button>
      </fieldset>
      <button disabled={busy}>Guardar borrador y comparar</button>
      {workbookReview && <button data-workbook-only="true" disabled={busy} formNoValidate>Guardar propuesta del libro para revisión</button>}
      <button type="button" onClick={()=>setEditor(false)}>Cerrar formulario</button>
    </form>}
    {methods.data?.map(row=><details key={row.id} id={"method-"+row.id}>
      <summary>{row.version} · {row.modality==="organic"?"Orgánica":"Química"} · {row.superseded_at?"Histórica":stateLabels[row.status]}</summary>
      <p>{row.justification} · {row.approved_at?new Date(row.approved_at).toLocaleString("es-PE"):"Aún sin publicación"}</p>
      {row.approved_by && <p>Autorizada por {row.approved_by}</p>}
      {row.checks?.cases?.map((entry:Row,index:number)=><section key={index}><h4>{entry.name} · {entry.passed?"Coincide":"Revisar"}</h4>
        <div className="soil-table"><table><thead><tr><th>Salida</th><th>Anterior</th><th>Nueva</th><th>Esperada</th></tr></thead><tbody>
          {Object.entries(entry.expected).map(([key,value])=><tr key={key}><th>{key}</th><td>{entry.before?.result?.[key]?.value??"Sin resultado"}</td><td>{entry.next?.result?.[key]?.value??"Sin resultado"} {entry.next?.result?.[key]?.unit}</td><td>{String(value)}</td></tr>)}
        </tbody></table></div>
      </section>)}
      {row.source_path&&<button type="button" onClick={()=>void perform(async()=>{
        const file=await api<{signed_url:string}>(`${soilBase}/methods/${row.id}/original`);
        const link=document.createElement("a");link.href=file.signed_url;link.target="_blank";link.rel="noopener noreferrer";link.click();
      })}>Abrir libro privado</button>}
      {can&&row.version!==pilot?.version&&<button type="button" onClick={()=>start(row)}>Crear versión a partir de esta</button>}
      {row.managed_definition?.workbook_only&&<p>Propuesta importada. Completa la metodología y los casos antes de solicitar revisión.</p>}
      {row.checks?.workbook?.known_case?.operations_for_review?.map((item:Row)=><p key={item.cells}>{item.cells} · {item.reason}</p>)}
      {can&&row.status!=="approved"&&!row.managed_definition?.workbook_only&&<form onSubmit={event=>{
        event.preventDefault();const form=new FormData(event.currentTarget);
        void perform(async()=>{const action=row.status==="draft"?"review":"publish";
          const decisions=row.version===pilot?.version&&action==="publish" ? Object.fromEntries(pilot.decisions.map((item:Row)=>[item.id,valueOf(form,`decision-${item.id}`)])) : undefined;
          await post(`${soilBase}/methods/${row.id}/state`,{action,reason:valueOf(form,"reason"),decisions});refresh();setNotice(action==="publish"?"Método publicado.":"Versión enviada a revisión.");});
      }}><label>Justificación técnica<textarea name="reason" minLength={5} required /></label>
        {row.version===pilot?.version&&row.status==="review"&&pilot.decisions.map((item:Row)=><label key={item.id}>
          {item.cells} · {item.effect}<textarea name={`decision-${item.id}`} placeholder={item.decision} maxLength={2000} required />
        </label>)}
        <button disabled={busy||(row.status==="review"&&!row.checks?.passed)}>{row.status==="draft"?"Pasar a revisión":"Autorizar y publicar"}</button></form>}
    </details>)}
    {methods.data?.length===0&&<p>Todavía no hay versiones gestionadas desde este apartado.</p>}
  </>;
}

function WorkbookComparison({data}:{data:Row}) {
  const item=data.known_case;
  const number=new Intl.NumberFormat("es-PE",{maximumFractionDigits:10});
  const format=(value:unknown)=>typeof value==="number"?number.format(value):String(value??"Vacío");
  const checks:Row[]=item?.checks??[];
  return <>
    {item && <>
      <p>Escenario del libro · {item.extraction_qq_ha} qq/ha · {number.format(item.density_plants_ha)} plantas/ha · {checks.filter(row=>row.passed).length} de {checks.length} celdas coinciden.</p>
      <details><summary>Comparar valores del Excel y la reproducción</summary>
        <div className="soil-table"><table><thead><tr><th>Rama</th><th>Celda</th><th>Guardado</th><th>Reproducido</th><th>Unidad</th><th>Cotejo</th></tr></thead>
          <tbody>{checks.map(row=><tr key={row.cell}><td>{row.group}</td><th>{row.cell}</th><td>{format(row.stored)}</td><td>{format(row.calculated)}</td><td>{row.unit}</td><td>{row.passed?"Coincide":"Revisar"}</td></tr>)}</tbody>
        </table></div>
      </details>
      <h4>Operaciones pendientes de aclaración</h4>
      <ul>{item.operations_for_review.map((row:Row)=><li key={row.cells}><strong>{row.cells}</strong> · {row.reason}
        {row.impact && <p>Resultado afectado · {row.impact}</p>}
      </li>)}</ul>
    </>}
    <details><summary>Fórmulas y valores guardados en la hoja</summary><div className="soil-table"><table><thead><tr><th>Celda</th><th>Fórmula</th><th>Valor guardado</th></tr></thead>
      <tbody>{data.formulas?.map((row:Row)=><tr key={row.cell}><th>{row.cell}</th><td>{row.expression}</td><td>{format(row.cached)}</td></tr>)}</tbody>
    </table></div></details>
  </>;
}

function RuleRows({title,rows,add,change,fields}:{title:string;rows:Row[];add:Row;change:(rows:Row[])=>void;fields:[string,string,(string|Record<string,string>)?][]}) {
  function edit(index:number,key:string,value:unknown) { change(rows.map((row,i)=>i===index?{...row,[key]:value}:row)); }
  return <fieldset className="soil-wide"><legend>{title}</legend>
    {rows.map((row,index)=><fieldset key={index} className="soil-grid" aria-label={`Fila ${index+1} de ${title}`}>
      {fields.map(([key,label,control])=><label key={key}>{label}{typeof control==="object" ? <select value={row[key]??""} onChange={event=>edit(index,key,event.target.value)}>
        {Object.entries(control).map(([value,option])=><option key={value} value={value}>{option}</option>)}
      </select> : control==="checkbox" ? <input type="checkbox" checked={!!row[key]} onChange={event=>edit(index,key,event.target.checked)} /> :
        <input type={control?.includes("number")?"number":"text"} step={control?.includes("number")?"any":undefined} required={control!=="optional-number"}
          value={row[key]??""} onChange={event=>edit(index,key,control?.includes("number")?(event.target.value===""?undefined:Number(event.target.value)):event.target.value)} />}</label>)}
      <button type="button" onClick={()=>change(rows.filter((_,i)=>i!==index))}>Quitar fila {index+1}</button>
    </fieldset>)}
    <button type="button" onClick={()=>change([...rows,{...add}])}>Añadir fila</button>
  </fieldset>;
}
