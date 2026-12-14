"use client";

import { useEffect,useState, type FormEvent } from "react";
import { useApi } from "./auth-provider";
import { useResource } from "./workspace-ui";
import type { Row } from "@/lib/types";

export function CoffeeStaff() {
  const { api, post } = useApi();
  const [revision, setRevision] = useState(0);
  const [previewRule, setPreviewRule] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ruleEvent,setRuleEvent]=useState("transplant");
  const permissions = useResource<string[]>("/me/mvp-permissions");
  const can = (capability:string) => permissions.data?.includes(capability) ?? false;
  const fieldRules = useResource<Row[]>(can("principal_agronomist") ? "/field-rules" : null, revision);
  const [editing,setEditing]=useState<Row>();
  useEffect(()=>{
    if(!editing)return;
    const form=document.getElementById("field-rule-editor") as HTMLFormElement;
    if(!form)return;
    const r=editing;
    const values={...r,...r.observation_conditions,key:r.rule_key,version:1+Math.max(...(fieldRules.data??[]).filter(item=>item.rule_key===r.rule_key).map(item=>item.version),r.version),
      reason:r.explanation,offset:r.offset_days,time:r.work_time?.slice(0,5),required:r.requires_rule_key,review:r.review_only};
    for(const [name,value] of Object.entries(values)){
      const input=form.elements.namedItem(name) as HTMLInputElement|null;
      if(!input||value==null||name==="event")continue;
      if(input.type==="checkbox")input.checked=Boolean(value);
      else input.value=Array.isArray(value)?value.join(name==="result_keys"?",":"\n"):String(value);
    }
    form.scrollIntoView({block:"start"});
  },[editing,fieldRules.data]);
  const questionnaires = useResource<Row[]>(can("principal_agronomist") ? "/agronomic-rules/questionnaires" : null, revision);
  const soilMethods=useResource<Row[]>(can("principal_agronomist") ? "/soil-workspace/methods" : null,revision);
  const observationGuides=useResource<Row[]>(can("principal_agronomist") && ruleEvent==="observation" ? "/admin/library" : null,revision);
  const guidePreview = useResource<Row>(previewRule && can("principal_agronomist") ? `/field-rules/${previewRule}/guide` : null, revision);
  const products = useResource<Row[]>(can("commercial_approval") ? "/commercial/review" : null, revision);

  async function submit(event:FormEvent<HTMLFormElement>, work:(fields:FormData)=>Promise<unknown>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      await work(new FormData(form));
      form.reset();
      setRevision(value=>value+1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }

  if (!permissions.data?.length) return permissions.loading?null:<p>{permissions.error || "Tu cuenta no tiene permisos de edición de reglas."}</p>;
  return <section className="card coffee-services" aria-label="Funciones autorizadas">
    {(error || fieldRules.error || products.error) && <p role="alert">{error || fieldRules.error || products.error}</p>}
    {can("principal_agronomist") && <details><summary>Reglas de labores por etapa</summary>
      {editing&&<p>Se creará otra versión. La anterior se conserva hasta aprobar los cambios. <button type="button" onClick={()=>{setEditing(undefined);setRuleEvent("transplant");}}>Cancelar edición</button></p>}
      <form key={editing?.id??"new"} id="field-rule-editor" onSubmit={event=>submit(event,fields=>post('/field-rules',{
        rule_key:fields.get('key'),version:Number(fields.get('version')),stage:fields.get('stage'),event:fields.get('event'),
        offset_days:Number(fields.get('offset')),work_time:fields.get('time')||null,title:fields.get('title'),category:fields.get('category'),
        explanation:fields.get('reason'),steps:String(fields.get('steps')).split('\n').map(line=>line.trim()).filter(Boolean),
        tip:fields.get('tip')||null,requires_rule_key:fields.get('required')||null,symptom:fields.get('symptom')||null,
        mode:fields.get('mode')||null,review_only:fields.has('review'),
        materials:String(fields.get('materials')||'').split('\n').map(line=>line.trim()).filter(Boolean),
        warnings:String(fields.get('warnings')||'').split('\n').map(line=>line.trim()).filter(Boolean),
        ...(fields.get('event')==='observation' ? {observation_conditions:Object.fromEntries(
          ['soil_condition','rain','vigor','leaf_color','apparent_health','incident_type','library_entry_id'].filter(name=>fields.get(name)).map(name=>[name,fields.get(name)])),
          observation_days:Number(fields.get('observation_days')||1),observation_window_days:Number(fields.get('observation_window_days')||1),} : {}),
        ...(fields.get('event')==='plan_calculated' ? {method_version_id:fields.get('method_version_id'),
          result_keys:String(fields.get('result_keys')||'').split(',').map(key=>key.trim()).filter(Boolean)} : {}),
      }).then(()=>{setEditing(undefined);setRuleEvent('transplant');}))}>
        <label>Clave de regla<input name="key" pattern="[a-z0-9-]{2,80}" required /></label>
        <label>Versión<input name="version" type="number" min="1" step="1" required /></label>
        <label>Etapa<select name="stage"><option value="nursery">Vivero</option><option value="growing">Crecimiento</option><option value="productive">Producción</option><option value="harvest">Cosecha</option></select></label>
        <label>Evento inicial<select name="event" value={ruleEvent} onChange={event=>setRuleEvent(event.target.value)}><option value="transplant">Trasplante</option><option value="preflower">Prefloración</option><option value="fertilization">Última fertilización</option><option value="observation">Observación</option><option value="plan_calculated">Plan inicial calculado</option></select></label>
        {ruleEvent==='plan_calculated' && <label>Método publicado<select name="method_version_id" defaultValue="" required>
          <option value="">Seleccionar un método vigente</option>{soilMethods.data?.filter(row=>row.status==='approved'&&!row.superseded_at).map(row=><option key={row.id} value={row.id}>{row.version}</option>)}
        </select></label>}
        <label>Señal para observación<select name="symptom"><option value="">Cualquiera</option><option value="spots">Manchas</option><option value="yellowing">Amarillamiento</option><option value="insects">Insectos</option><option value="low_vigor">Menor vigor</option><option value="other">Otra</option></select></label>
        {ruleEvent==='observation' && <fieldset><legend>Condiciones observadas</legend>
          <label>Guía vinculada<select name="library_entry_id" defaultValue="">
            <option value="">Cualquier observación</option>
            {observationGuides.data?.filter(row=>row.published && row.reviewed_at && row.category!=="work").map(row=><option key={row.id} value={row.id}>{row.title}</option>)}
          </select></label>
          <label>Días distintos con observaciones<input name="observation_days" type="number" min="1" max="366" defaultValue="1" required/></label>
          <label>Periodo en días<input name="observation_window_days" type="number" min="1" max="366" defaultValue="1" required/></label>
          {Object.entries({soil_condition:["Suelo",{dry:"Seco",moist:"Húmedo",waterlogged:"Encharcado"}],rain:["¿Llovió?",{yes:"Sí",no:"No"}],
            vigor:["Vigor",{low:"Bajo",medium:"Medio",high:"Alto"}],leaf_color:["Hojas",{yellowish:"Amarillentas",light_green:"Verdes claras",dark_green:"Verdes oscuras"}],
            apparent_health:["Sanidad aparente",{poor:"Mala",fair:"Regular",good:"Buena"}],incident_type:["Incidencia",{waterlogging:"Encharcamiento",standing_water:"Acumulación de agua",physical_damage:"Daños físicos",frost:"Helada",strong_wind:"Viento fuerte",other:"Otra"}]}).map(([name,[caption,choices]])=>
              <label key={name}>{String(caption)}<select name={name}><option value="">Cualquiera</option>{Object.entries(choices).map(([value,text])=><option key={value} value={value}>{text}</option>)}</select></label>)}
        </fieldset>}
        <label>Modalidad<select name="mode" required={ruleEvent==='plan_calculated'}><option value="">Cualquiera</option><option value="organic">Orgánica</option><option value="chemical">Química</option></select></label>
        <label>Días desde el evento<input name="offset" type="number" min="0" max="730" step="1" required /></label>
        <label>Hora de la labor (opcional)<input name="time" type="time" /></label>
        <label>Título<input name="title" maxLength={160} required /></label>
        {ruleEvent==='plan_calculated' ? <input type="hidden" name="category" value="fertilization" /> : <label>Tipo<select name="category"><option value="observation">Observación</option><option value="maintenance">Mantenimiento</option><option value="harvest">Cosecha</option><option value="fertilization">Fertilización (requiere revisión individual)</option><option value="other">Otra</option></select></label>}
        {ruleEvent==='plan_calculated' && <p>Los días, pasos e ilustración corresponden a esta regla. Se programará solo con esa versión y un cálculo propio vigente guardado.</p>}
        <label>Motivo y condiciones<textarea name="reason" maxLength={3000} required /></label>
        <label>Pasos establecidos (uno por línea)<textarea name="steps" required /></label>
        <label>Materiales y equipos aprobados (uno por línea)<textarea name="materials" /></label>
        <label>Advertencias aprobadas (una por línea)<textarea name="warnings" /></label>
        {ruleEvent==='plan_calculated' && <label>Claves de resultados que se muestran en esta labor (separadas por coma)<input name="result_keys" /></label>}
        <label>Consejo breve<input name="tip" maxLength={1000} /></label>
        <label>Clave de la labor previa<input name="required" pattern="[a-z0-9-]{2,80}" /></label>
        <label><input name="review" type="checkbox" /> Requiere revisión individual</label>
        <button disabled={busy}>Guardar borrador de regla</button>
      </form>
      {fieldRules.data?.map(rule=><article key={rule.id}>
        <strong>{rule.title} · Versión {rule.version}</strong>
        <p>{rule.stage} · {rule.explanation}</p>
        <button type="button" disabled={busy} onClick={()=>{setRuleEvent(rule.event);setEditing({...rule});}}>Editar como nueva versión</button>
        {!rule.superseded_at&&<form onSubmit={event=>{event.preventDefault();if(window.confirm("¿Retirar esta regla de la agenda? Los resultados anteriores se conservarán."))void submit(event,()=>post("/field-rules/"+rule.id+"/archive",{}));}}><button disabled={busy}>{rule.approved_at?"Retirar regla":"Eliminar borrador"}</button></form>}
        {rule.illustration?.alt_text && <>
          <button type="button" onClick={()=>setPreviewRule(previewRule===rule.id ? null : rule.id)}>{previewRule===rule.id ? 'Ocultar ilustración' : 'Ver ilustración'}</button>
          {previewRule===rule.id && guidePreview.error && <p role="alert">{guidePreview.error}</p>}
          {previewRule===rule.id && guidePreview.data?.id===rule.id && guidePreview.data?.illustration && <img
            src={`data:image/webp;base64,${guidePreview.data.illustration.webp_base64}`}
            alt={guidePreview.data.illustration.alt_text} width={360} style={{maxWidth:'100%',height:'auto'}} />}
        </>}
        {!rule.approved_at && <form onSubmit={event=>submit(event,fields=>api(`/field-rules/${rule.id}/illustration`,{method:'POST',body:fields}))}>
          <label>Ilustración WebP<input type="file" name="file" accept="image/webp" required /></label>
          <label>Descripción de la imagen<input name="alt_text" maxLength={180} required /></label>
          <button disabled={busy}>Guardar ilustración de esta versión</button>
        </form>}
        {rule.approved_at ? <p>{rule.superseded_at?'Reemplazada':'Aprobada'} · {new Date(rule.approved_at).toLocaleString()} · {rule.approved_by}</p> :
          <form onSubmit={event=>submit(event,()=>post(`/field-rules/${rule.id}/approve`,{}))}><button disabled={busy}>Autorizar regla</button></form>}
      </article>)}
    </details>}
    {can("principal_agronomist") && <details open><summary>Cuestionarios de etapa</summary>
      <form onSubmit={event=>submit(event, fields=>post("/agronomic-rules/questionnaires",{
        version:fields.get("version"),definition:JSON.parse(String(fields.get("definition"))),
      }))}>
        <label>Versión del cuestionario<input name="version" required /></label>
        <label>Definición<textarea name="definition" defaultValue="{}" required /></label>
        <p>Incluye las preguntas con su identificador, texto y opciones. Para cada regla indica la etapa y las respuestas que deben coincidir.</p>
        <pre>{'{"questions":[{"id":"identificador","prompt":"Texto de la pregunta","options":[{"id":"opcion_a","label":"Opción A"},{"id":"opcion_b","label":"Opción B"}]}],"rules":[{"stage":"etapa_validada","when":{"identificador":"opcion_a"}}]}'}</pre>
        <button disabled={busy}>Guardar cuestionario</button>
      </form>
      {questionnaires.error && <p role="alert">{questionnaires.error}</p>}
      {questionnaires.data?.map(item=><form key={item.id} onSubmit={event=>submit(event,()=>post(`/agronomic-rules/questionnaires/${item.id}/approve`,{}))}>
        <p>{item.version} · {item.status==='approved' ? 'Publicado' : 'Borrador'}</p>
        {item.status==='draft' && <button disabled={busy}>Aprobar y publicar</button>}
      </form>)}
    </details>}
    {can("commercial_approval") && <details open><summary>Productos por aprobar</summary>
      {products.data?.map(product=><form key={product.id} onSubmit={event=>submit(event,fields=>post("/commercial/review/"+product.id,{basis:fields.get("basis")}))}>
        <strong>{product.name}</strong><p>{product.composition}</p><p>{product.technical_notes}</p>
        <label>Respaldo técnico y compatibilidad<textarea name="basis" required /></label>
        <button disabled={busy}>Autorizar publicación</button>
      </form>)}
    </details>}
  </section>;
}

export function FieldReviewQueue() {
  const reviews=useResource<Row[]>('/agronomy/field-reviews');
  const [selected,setSelected]=useState('');
  const context=useResource<Row>(selected ? `/agronomy/field-reviews/${selected}` : null);
  const {api}=useApi();
  const [image,setImage]=useState<{review:string;url:string}|null>(null);
  const [imageError,setImageError]=useState('');
  if(reviews.loading)return <p role="status">Cargando labores…</p>;
  if(reviews.error)return <p role="alert">{reviews.error}</p>;
  if(!reviews.data?.length) return <section className="card">No hay labores que requieran revisión.</section>;
  return <section className="card coffee-services"><h2>Labores que requieren revisión</h2>
    {reviews.data.map(row=><article key={row.id}>
      <h3>{row.rule?.title} · {row.crop?.name}</h3>
      <p>{row.reason}</p>
      {row.report && <p>Observación · {row.report.title} · {new Date(row.report.observed_at).toLocaleDateString('es-PE',{timeZone:'America/Lima'})}</p>}
      <button onClick={()=>{setSelected(selected===row.id?'':row.id);setImage(null);setImageError('');}}>{selected===row.id?'Cerrar contexto':'Consultar contexto de la parcela'}</button>
      {selected===row.id && <div>
        {context.error && <p role="alert">{context.error}</p>}
        {context.loading && <p>Cargando antecedentes…</p>}
        {context.data?.application && <p>Última aplicación · {new Date(context.data.application.performed_at).toLocaleDateString('es-PE',{timeZone:'America/Lima'})} · {context.data.application.details?.product??'Producto desconocido'} · {context.data.application.details?.quantity??'Cantidad desconocida'} {context.data.application.details?.unit??''}</p>}
        {context.data?.reports?.map((report:Row)=><details key={report.id}>
          <summary>{new Date(report.observed_at).toLocaleDateString('es-PE',{timeZone:'America/Lima'})} · {report.title}</summary>
          <p>{report.notes}</p>
          {report.photo_paths?.map((path:string,index:number)=><button key={path} onClick={async()=>{
            setImageError('');
            try {const response=await api<{signed_url:string}>(`/uploads/url?path=${encodeURIComponent(path)}`);setImage({review:row.id,url:response.signed_url});}
            catch(failure){setImageError((failure as Error).message);}
          }}>Ver foto {index+1}</button>)}
        </details>)}
        {image && image.review===row.id && <img src={image.url} alt="Fotografía privada del reporte" />}
        {imageError && <p role="alert">{imageError}</p>}
      </div>}
    </article>)}
  </section>;
}
