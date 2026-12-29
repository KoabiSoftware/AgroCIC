"use client";

import "./soil-workspace.css";
import {MapPinned,FlaskConical,FolderOpen,ClipboardCheck,Activity,FilePenLine,Calculator,Clock3,Plus,FileUp,Search,SlidersHorizontal} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useApi } from "./auth-provider";
import { Loading, useResource, useResourceWarmup } from "./workspace-ui";
import { useSoilRevision } from "./soil-live";
import { SoilLibrary, GuidanceHistory } from "./soil-library";
import { SoilMethods } from "./soil-methods";
import { SoilImports } from "./soil-imports";
import {CoffeeProgram,Readings} from "./coffee-program";
import { SoilIssues } from "./soil-issues";
import { SoilMap } from "./soil-map";
import type { Row } from "@/lib/types";

export const soilBase = "/soil-workspace";
export type SoilField = { code?: string; label: string; value: number | string | null; unit: string; table: string; kind: string };
export const valueOf = (form: FormData, key: string) => String(form.get(key) ?? "").trim() || null;
export const numeric = (form: FormData, key: string) => { const value = valueOf(form, key); return value == null ? null : Number(value.replace(",", ".")); };
const statuses: Record<string, string> = { draft: "Borrador", pending: "En revisión", validated: "Validado" };
const availability: Record<string, string> = { own: "Análisis propio utilizable", reference: "Referencia elegible", weak_reference: "Referencia débil", no_reference: "Evaluada sin referencia elegible", pending: "Pendiente de evaluar" };
const headings: Record<string, string> = { department: "Departamento", province: "Provincia", district: "Distrito", locality: "Localidad" };
const categories = ["department", "province", "district", "locality"];
const localityLabel = (row?: Row) => row ? [row.locality,row.district,row.province,row.department].filter(Boolean).join(", ") : "";
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "No se pudo completar la operación.";

export function SoilWorkspace() {
  const live = useSoilRevision();
  const warm=useResourceWarmup();
  useEffect(()=>{
    const timer=setTimeout(()=>warm(["/soil-workspace/methods","/soil-workspace/sources","/soil-workspace/samples?page=1","/agronomy/guidance/folders?page=0","/me/mvp-permissions"]),450);
    return ()=>clearTimeout(timer);
  },[warm]);
  const [revision,setRevision] = useState(0);
  const [tab,setTab] = useState("summary");
  const [filters,setFilters] = useState<Record<string,string>>({});
  const [search,setSearch] = useState("");
  const [advancedFilters,setAdvancedFilters] = useState(false);
  const [page,setPage] = useState(1);
  const [selected,setSelected] = useState<string>();
  const [mode,setMode] = useState<"list" | "new" | "import" | "detail">("list");
  const refresh = () => setRevision(value => value+1);
  const version = live+revision;
  const localityNeeded=tab!=="methods"&&(advancedFilters||(tab==="analyses"&&(mode==="new"||mode==="detail"||mode==="import")));
  const localities = useResource<Row[]>(localityNeeded ? `${soilBase}/localities` : null,version,true);
  const query = new URLSearchParams(Object.entries(filters).filter(([,value])=>value));
  const summary = useResource<Row>(tab==="summary" ? `${soilBase}/summary${query.size?`?${query}`:""}` : null,version,true);
  query.set("page",String(page));
  const list = useResource<{rows:Row[];total:number;size:number}>(tab==="analyses" && mode==="list" ? `${soilBase}/samples?${query}` : null,version,true);
  const detail = useResource<Row>(tab==="analyses" && mode==="detail" && selected ? `${soilBase}/samples/${selected}` : null,version,true);
  useEffect(()=>{
    if(search===(filters.q??""))return;
    const task=setTimeout(()=>{
      setPage(1);setFilters(previous=>({...previous,q:search}));
    },280);
    return ()=>clearTimeout(task);
  },[search,filters.q]);
  function filter(key:string,value:string) {
    setPage(1);
    setFilters(previous=>{
      const next={...previous,[key]:value};
      const index=categories.indexOf(key);
      if(index>=0) for(const descendant of categories.slice(index+1)) delete next[descendant];
      return next;
    });
  }
  function open(id:string) { setSelected(id); setMode("detail"); setTab("analyses"); }
  function showList(status?:string) { if(status!==undefined) {filter("status",status);setAdvancedFilters(!!status);} setMode("list"); setTab("analyses"); }
  const sections=[
    {id:"summary",name:"Resumen",icon:MapPinned},{id:"analyses",name:"Análisis de suelo",icon:FlaskConical},
    {id:"methods",name:"Métodos y reglas",icon:Calculator},{id:"sources",name:"Fuentes y muestreos",icon:FolderOpen},
    {id:"tracking",name:"Seguimiento",icon:Activity}
  ];
  return <section className="coffee-services soil-workspace">
    <nav className="ag-tabs" aria-label="Suelo y fertilización">{sections.map(item=>
      <button type="button" key={item.id} aria-pressed={tab===item.id} onClick={()=>{setTab(item.id);setMode("list");}}>
        <item.icon size={17}/>{item.name}</button>)}</nav>
    {tab==="sources"&&<SoilLibrary revision={version} refresh={refresh} />}
    {tab==="tracking"&&<GuidanceHistory revision={version} />}
    {(tab==="summary"||tab==="analyses")&&<div className="ag-intro"><div>
      <h2>{tab==="summary"?"Panorama del suelo":({list:"Registro de muestras",new:"Nuevo análisis",detail:"Ficha de la muestra",import:"Importar muestras"} as Record<string,string>)[mode]}</h2>
      <p>{tab==="summary"?"Explora el mapa o selecciona un estado para ver sus análisis.":"Consulta resultados, ubicación y documentos de cada muestra."}</p></div>
      <div className="soil-inline">
        {tab==="analyses"&&mode!=="list"&&<button type="button" onClick={()=>showList()}>Volver al listado</button>}
        {(tab==="summary"||mode==="list")&&<>
          <button type="button" onClick={()=>{setPage(1);setSearch("");setFilters({status:"pending",type:"own",channel:"farmer"});setTab("analyses");setMode("list");}}>
            <ClipboardCheck size={17}/>Envíos de agricultores
          </button>
          <button type="button" onClick={()=>{setTab("analyses");setMode("import");}}><FileUp size={17}/>Importar archivos y ubicaciones</button>
          <button type="button" className="button button-green" onClick={()=>{setTab("analyses");setMode("new");}}><Plus size={17}/>Registrar análisis</button>
        </>}
      </div></div>}
    {(tab==="summary" || tab==="analyses"&&mode==="list") && <div className="soil-grid soil-search">
      {filters.channel==="farmer"&&<button type="button" onClick={()=>{setFilters({});setPage(1);}}>Ver todos los análisis</button>}
      <label className="ag-search"><Search size={18}/><input aria-label="Buscar por código o institución" placeholder="Buscar por código o institución" type="search" value={search} onChange={event=>setSearch(event.target.value)} /></label>
      <div className="soil-inline"><button type="button" aria-expanded={advancedFilters} onClick={()=>setAdvancedFilters(value=>!value)}><SlidersHorizontal size={16}/>{advancedFilters?"Ocultar filtros":"Más filtros"}</button>
        {!!Object.values(filters).some(Boolean)&&<button type="button" onClick={()=>{setSearch("");setFilters({});setPage(1);}}>Limpiar filtros</button>}</div>
      {advancedFilters&&<>
      {categories.map((name,index)=>{
        const options=[...new Set(localities.data?.filter(row=>categories.slice(0,index).every(parent=>!filters[parent] || row[parent]===filters[parent]))
          .map(row=>row[name]).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),"es"));
        return <label key={name}>{headings[name]}<select value={filters[name]??""} onChange={event=>filter(name,event.target.value)}>
          <option value="">Todos</option>{options.map(value=><option value={value} key={value}>{value}</option>)}
        </select></label>;
      })}
      <label>Muestreo desde<input type="date" value={filters.from??""} onChange={event=>filter("from",event.target.value)} /></label>
      <label>Muestreo hasta<input type="date" value={filters.to??""} onChange={event=>filter("to",event.target.value)} /></label>
      <label>Tipo<select value={filters.type??""} onChange={event=>filter("type",event.target.value)}><option value="">Todos</option><option value="own">Propio</option><option value="reference">Referencia</option></select></label>
      <label>Estado<select value={filters.status??""} onChange={event=>filter("status",event.target.value)}><option value="">Todos</option>{Object.entries(statuses).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>
      </>}
    </div>}
    {(localities.error || summary.error || list.error || detail.error) && <p role="alert">{localities.error || summary.error || list.error || detail.error}</p>}
    {tab==="summary" && (summary.loading&&!summary.data ? <Loading /> : summary.data && <SoilSummary data={summary.data} open={open} showList={showList} refresh={refresh} />)}
    {tab==="methods" && <SoilMethods revision={version} refresh={refresh} />}
    {tab==="analyses" && <>

      {mode==="new" && <SampleEditor localities={localities.data??[]} saved={id=>{refresh();open(id);}} />}
      {mode==="import" && <SoilImports revision={version} refresh={refresh} open={open} />}
      {mode==="detail" && detail.data?.id===selected && <SampleDetail key={selected+":"+detail.data?.revision} row={detail.data!} localities={localities.data??[]} refresh={refresh} />}
      {mode==="detail"&&detail.loading&&!detail.data&&<Loading />}
      {mode==="list" && <>
        <div className="soil-inline"><label>Ordenar<select value={filters.sort??"updated_at"} onChange={event=>filter("sort",event.target.value)}>
          <option value="updated_at">Última actualización</option><option value="sampled_on">Fecha de muestreo</option><option value="sample_code">Código</option>
        </select></label><button type="button" onClick={()=>filter("ascending",filters.ascending==="true"?"false":"true")}>{filters.ascending==="true"?"Ascendente":"Descendente"}</button></div>
        {list.loading&&!list.data ? <Loading /> : list.data&&<div className="soil-table"><table className="ag-samples"><caption>{list.data.total} análisis</caption><thead><tr>
          {["Muestra","Localidad","Parcela","Muestreo","Institución","Tipo","Revisión","Ubicación","Actualización"].map(label=><th key={label}>{label}</th>)}
        </tr></thead><tbody>{list.data?.rows.map(row=><tr key={row.id}>
          <td><button type="button" onClick={()=>open(row.id)}>{row.sample_code??row.id.slice(0,8)}</button></td>
          <td>{localityLabel(row.location)||"Pendiente"}</td><td>{row.crop?.name??"—"}</td><td>{row.sampled_on?row.sampled_on.split("-").reverse().join("/"):"—"}</td><td>{row.source??"—"}</td>
          <td>{row.sample_type==="own"?(row.origin==="upload"?"Enviado por agricultor":"Propio"):row.retired_at?"Referencia retirada":row.automatic_coffee_reference?"Referencia automática · café":row.reference_authorized_at?"Referencia habilitada":row.review_status==="validated"?"Orientativa · sin dosis":"Referencia"}</td><td><span className="ag-state" data-live={row.review_status==="validated"}>{statuses[row.review_status]}</span></td>
          <td>{row.latitude==null?"Sin punto":row.review_status==="validated"?"Registrada":"Por verificar"}</td><td>{new Date(row.updated_at).toLocaleString("es-PE")}</td>
        </tr>)}</tbody></table></div>}
        <div className="soil-inline"><button type="button" disabled={page<=1} onClick={()=>setPage(value=>value-1)}>Anterior</button>
          <span>Página {page} de {Math.max(1,Math.ceil((list.data?.total??0)/(list.data?.size??20)))}</span><button type="button" disabled={page*(list.data?.size??20)>=(list.data?.total??0)} onClick={()=>setPage(value=>value+1)}>Siguiente</button></div>
        <RegisteredSamples revision={version} refresh={refresh} open={open} />
      </>}
    </>}
  </section>;
}

function SoilSummary({data,open,showList,refresh}:{data:Row;open:(id:string)=>void;showList:(status:string)=>void;refresh:()=>void}) {
  const [availabilityFilter,setAvailabilityFilter]=useState("");
  const {post}=useApi();
  const [error,setError]=useState("");
  const dated=Object.entries(data.timeline as Record<string,{registered:number;reviewed:number}>).sort(([a],[b])=>b.localeCompare(a));
  return <>
    <div className="soil-stats">{[
      {id:"",name:"Total de análisis",icon:FlaskConical,count:data.counts.draft+data.counts.pending+data.counts.validated},
      {id:"validated",name:"Validados",icon:ClipboardCheck,count:data.counts.validated},
      {id:"pending",name:"En revisión",icon:Clock3,count:data.counts.pending},
      {id:"draft",name:"Borradores",icon:FilePenLine,count:data.counts.draft}
    ].map(item=><button key={item.id} type="button" onClick={()=>showList(item.id)}>
      <item.icon size={21}/><span>{item.name}</span><strong>{item.count}</strong>
    </button>)}</div>
    <section className="ag-map">
      <SoilMap samples={data.samples} plots={data.plots} open={open} />
    </section>
    <div className="soil-pair">
      <section><h3>Análisis disponibles en {data.counts.parcels} {data.counts.parcels === 1 ? "parcela" : "parcelas"}</h3>{!data.counts.parcels&&<p>Aún no tienes parcelas asignadas. Cuando recibas una asignación, podrás consultar sus análisis aquí.</p>}<div className="soil-chart">
        {data.counts.parcels>0&&Object.entries(availability).map(([key,label])=><div key={key}><button type="button" aria-pressed={availabilityFilter===key} onClick={()=>setAvailabilityFilter(value=>value===key?"":key)}>{label} · {data.availability[key]}</button><progress aria-label={label} value={data.availability[key]} max={Math.max(1,data.counts.parcels)} /></div>)}
      </div>{availabilityFilter && <ul>{data.plots.filter((row:Row)=>row.soil_status===availabilityFilter || availabilityFilter==="pending"&&["pending_criteria","missing_data"].includes(row.soil_status)).map((row:Row)=><li key={row.id}>{row.name} · {row.location_label??"Localidad pendiente"}</li>)}</ul>}</section>
      <section><h3>Muestras por localidad</h3><div className="soil-chart">
        {(Object.entries(data.localities) as [string,{label:string;count:number}][]).map(([id,row])=><div key={id}>{row.label} · {row.count}<progress aria-label={row.label} value={row.count} max={Math.max(1,data.counts.validated+data.counts.pending+data.counts.draft)} /></div>)}
      </div></section>
    </div>

    <details><summary>Altitud comprobada de las parcelas</summary>
      {!data.plots.length&&<p>No hay parcelas para actualizar.</p>}
      {error&&<p role="alert">{error}</p>}
      {data.plots.map((row:Row)=><form key={row.id} onSubmit={event=>{
        event.preventDefault();const fields=new FormData(event.currentTarget);setError("");
        void post(`${soilBase}/parcels/${row.id}/altitude`,{altitude_m:numeric(fields,"altitude")}).then(refresh)
          .catch(failure=>setError(errorMessage(failure)));
      }}><label>{row.name} · Altitud (m s. n. m.)<input name="altitude" type="number" step="any" min="-500" max="9000" defaultValue={row.soil_altitude_m??""} /></label><button>Guardar altitud</button></form>)}
    </details>
    <details><summary>Evolución por fecha</summary><div className="soil-table"><table><thead><tr><th>Fecha</th><th>Registradas</th><th>Revisadas</th></tr></thead>
      <tbody>{dated.map(([day,row])=><tr key={day}><th>{day}</th><td>{row.registered} <progress aria-label={`Registradas ${day}`} value={row.registered} max={Math.max(1,...dated.map(([,item])=>item.registered))} /></td><td>{row.reviewed} <progress aria-label={`Revisadas ${day}`} value={row.reviewed} max={Math.max(1,...dated.map(([,item])=>item.reviewed))} /></td></tr>)}</tbody></table></div></details>
  </>;
}

const flags: Record<string,string> = {reported:"Reportado",calculated:"Calculado",interpretation:"Interpretación"};
export function SoilResults({fields,title}:{fields:SoilField[];title:string}) {
  return <div className="soil-table"><table><caption>{title}</caption><thead><tr><th>Campo</th><th>Valor</th><th>Unidad</th><th>Procedencia</th><th>Tipo</th></tr></thead>
    <tbody>{fields.map((field,index)=><tr key={index}><th>{field.label}</th><td>{field.value??"No informado"}</td><td>{field.unit??"Por confirmar"}</td><td>{field.table??"—"}</td><td>{flags[field.kind]??"Reportado"}</td></tr>)}</tbody></table>{!fields.length && <p>Sin datos registrados.</p>}</div>;
}

export function FieldEditor({fields,onChange}:{fields:SoilField[];onChange:(next:SoilField[])=>void}) {
  return <fieldset className="soil-wide"><legend>Resultados</legend>
    <div className="soil-table"><table><thead><tr><th>Código técnico</th><th>Campo</th><th>Valor</th><th>Unidad</th><th>Tabla o celda</th><th>Tipo</th><th /></tr></thead>
      <tbody>{fields.map((field,index)=><tr key={index}>
        {(["code","label","value","unit","table"] as const).map(key=><td key={key}><input aria-label={`${key} del resultado ${index+1}`} required={["label","unit","table"].includes(key)}
          value={field[key]??""} onChange={event=>{
            const raw=event.target.value;
            onChange(fields.map((row,i)=>i===index?{...row,[key]:raw}:row));
          }} /></td>)}
        <td><select aria-label={`Tipo del resultado ${index+1}`} value={field.kind??"reported"} onChange={event=>onChange(fields.map((row,i)=>i===index?{...row,kind:event.target.value}:row))}>
          {Object.entries(flags).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></td><td><button type="button" onClick={()=>onChange(fields.filter((_,i)=>i!==index))} aria-label={`Quitar resultado ${index+1}`}>Quitar</button></td>
      </tr>)}</tbody></table></div>
    <button type="button" onClick={()=>onChange([...fields,{label:"",value:null,unit:"",table:"",kind:"reported"}])}>Añadir resultado</button>
  </fieldset>;
}

export function normalizeFields(fields:SoilField[]) {
  return fields.map(field=>{
    const value=typeof field.value==="string"?field.value.trim():field.value;
    const numericValue=typeof value==="string" && /^[-+]?\d+(?:[.,]\d+)?$/.test(value) ? Number(value.replace(",",".")) : value;
    return {...field,code:field.code?.trim()||undefined,value:numericValue===""?null:numericValue};
  });
}

function SampleEditor({row,localities,saved}:{row?:Row;localities:Row[];saved:(id:string)=>void}) {
  const {api}=useApi();
  const crops=useResource<Row[]>("/crops");
  const [fields,setFields]=useState<SoilField[]>(row?.review_status==="validated"?row.validated_parameters:row?.proposed_parameters??[]);
  const [location,setLocation]=useState<Row>(row?.location??{});
  const [file,setFile]=useState<File>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form=new FormData(event.currentTarget);
    const metadata=Object.fromEntries(["sample_code","report_code","sampled_on","report_date","crop_id","sample_type","source","observations","reason"].map(key=>[key,valueOf(form,key)]));
    const numbers=Object.fromEntries(["latitude","longitude","altitude_m","depth_cm"].map(key=>[key,numeric(form,key)]));
    const system=valueOf(form,"system");
    const coordinates_origin=system ? {system,raw:valueOf(form,"raw"),zone:numeric(form,"zone"),hemisphere:valueOf(form,"hemisphere"),datum:valueOf(form,"datum")} : null;
    const payload={...metadata,...numbers,...Object.fromEntries(categories.map(key=>[key,location[key]||null])),coordinates_origin,
      fields:normalizeFields(fields),id:row?.id,revision:row?.revision};
    const body=new FormData(); body.set("sample",JSON.stringify(payload)); if(file) body.set("file",file);
    setBusy(true);setError("");
    try {const result=await api<Row>(`${soilBase}/samples`,{method:"POST",body});saved(result.id);} catch(failure) {setError(errorMessage(failure));} finally {setBusy(false);}
  }
  return <form onSubmit={save}>
    <label>Código interno de muestra<input name="sample_code" required defaultValue={row?.sample_code??row?.id} /></label>
    <label>Código del informe<input name="report_code" defaultValue={row?.report_code} /></label>
    <label>Tipo<select name="sample_type" defaultValue={row?.sample_type??"own"}><option value="own">Propio de parcela</option><option value="reference">Candidato a referencia</option></select></label>
    <label>Parcela comprobada<select name="crop_id" defaultValue={row?.crop_id??""}>
      <option value="">Sin vínculo comprobado</option>{row?.crop_id&&!crops.data?.some(crop=>crop.id===row.crop_id) && <option value={row.crop_id}>{row.crop?.name??row.crop_id}</option>}
      {crops.data?.map(crop=><option key={crop.id} value={crop.id}>{crop.name} · {crop.location_label??"Sin localidad"}</option>)}
    </select></label>
    <label>Institución o laboratorio<input name="source" defaultValue={row?.source} /></label>
    <label>Fecha de muestreo<input name="sampled_on" type="date" defaultValue={row?.sampled_on} /></label>
    <label>Fecha del informe<input name="report_date" type="date" defaultValue={row?.report_date} /></label>
    <label>Profundidad (cm)<input name="depth_cm" type="number" step="any" min="0" defaultValue={row?.depth_cm} /></label>
    <fieldset className="soil-wide soil-grid"><legend>Ubicación comprobada</legend>
      <label>Localidad del catálogo<select value={location.id??""} onChange={event=>setLocation(localities.find(item=>item.id===event.target.value)??{})}>
        <option value="">Registrar localidad o dejar pendiente</option>{localities.map(item=><option key={item.id} value={item.id}>{localityLabel(item)}</option>)}
      </select></label>{categories.map(key=><label key={key}>{headings[key]}<input value={location[key]??""} onChange={event=>setLocation({...location,id:null,[key]:event.target.value})} /></label>)}
      <label>Latitud WGS84<input type="number" step="any" min="-90" max="90" name="latitude" defaultValue={row?.latitude} /></label>
      <label>Longitud WGS84<input type="number" step="any" min="-180" max="180" name="longitude" defaultValue={row?.longitude} /></label>
      <label>Altitud (m s. n. m.)<input type="number" step="any" name="altitude_m" defaultValue={row?.altitude_m} /></label>
      <label>Sistema de origen<select name="system" defaultValue={row?.coordinates_origin?.system??""}><option value="">Sin indicar</option><option>WGS84</option><option>UTM</option></select></label>
      <label>Coordenadas de origen<input name="raw" defaultValue={row?.coordinates_origin?.raw} /></label>
      <label>Zona UTM<input type="number" min="1" max="60" name="zone" defaultValue={row?.coordinates_origin?.zone} /></label>
      <label>Hemisferio<select name="hemisphere" defaultValue={row?.coordinates_origin?.hemisphere??""}><option value="">Por confirmar</option><option value="N">Norte</option><option value="S">Sur</option></select></label>
      <label>Datum<input name="datum" defaultValue={row?.coordinates_origin?.datum} /></label>
    </fieldset>
    {!row?.original_path && !row?.evidence_path && <label>Original privado (PDF o foto)<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={event=>setFile(event.target.files?.[0])} /></label>}
    <label>Observaciones<textarea name="observations" defaultValue={row?.observations} /></label>
    {row && <label>Justificación del cambio<textarea name="reason" required /></label>}
    <FieldEditor fields={fields} onChange={setFields} />
    {(error || crops.error) && <p className="soil-wide" role="alert">{error||crops.error}</p>}
    <button disabled={busy}>{row?"Guardar revisión de la muestra":"Guardar borrador"}</button>
  </form>;
}

function SampleDetail({row,localities,refresh}:{row:Row;localities:Row[];refresh:()=>void}) {
  const {api,post}=useApi();
  const [url,setUrl]=useState("");
  const [error,setError]=useState("");
  const [editing,setEditing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [reviewFields,setReviewFields]=useState<SoilField[]>(row.review_status==="validated"?row.validated_parameters:row.proposed_parameters??[]);
  async function review(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form=new FormData(event.currentTarget);
    setBusy(true);setError("");
    try {await post(`${soilBase}/samples/${row.id}/review`,{revision:row.revision,action:valueOf(form,"action"),notes:valueOf(form,"notes"),fields:normalizeFields(reviewFields)});refresh();}
    catch(failure){setError(errorMessage(failure));} finally {setBusy(false);}
  }
  return <>
    <div className="soil-info"><h3>Muestra {row.sample_code??row.id}</h3><p>{statuses[row.review_status]} · Revisión {row.revision} · {localityLabel(row.location)||"Localidad pendiente"}</p>
      <p>{row.source??"Institución sin registrar"} · Informe {row.report_code??"sin código"} · Muestreo {row.sampled_on??"sin fecha"} · Informe {row.report_date??"sin fecha"}</p>
      <p>{row.crop?.name??"Sin parcela vinculada"} · {row.latitude==null?"Sin punto geográfico verificado":`${row.latitude}, ${row.longitude}`} · {row.altitude_m==null?"Sin altitud registrada":`${row.altitude_m} m s. n. m.`}</p>
      {row.source_identity && <p>Solicitante del documento · {row.source_identity.applicant} <small>({row.source_identity.citation})</small></p>}
      {row.automatic_coffee_reference ? <p><strong>Referencia oficial disponible para café.</strong> Puede utilizarse automáticamente cuando coincide la ubicación y altitud de una parcela y el plan convencional está completo.</p> : row.documentary ? <p><strong>Referencia institucional para consulta.</strong> Esta muestra no se utiliza para recomendar dosis.</p> :
        <p>Cuenta propietaria en AgroCIC · {row.owner_id??"Sin asignar"}</p>}
      {row.review_notes && <p><strong>Notas de revisión</strong> · {row.review_notes}</p>}
      {row.coordinates_origin?.system==="UTM" && <p>UTM {row.coordinates_origin.raw} · {row.coordinates_origin.zone??"Zona pendiente"} · {row.coordinates_origin.hemisphere??"Hemisferio pendiente"} · {row.coordinates_origin.datum??"Datum pendiente"}</p>}
      <SoilIssues issues={row.issues??[]} />
      {row.comparison?.length>0&&<details><summary>Comparar con el Excel de interpretación de café</summary>
       <p>Lectura de referencia para revisión técnica. Se conservan los resultados de origen y los intervalos sin definir.</p>
       <div className="soil-table"><table><thead><tr><th>Indicador</th><th>Valor</th><th>Origen</th><th>Excel</th><th>Celda</th></tr></thead>
       <tbody>{row.comparison.map((r:Row)=><tr key={r.cell}><td>{r.label}</td><td>{r.value??"—"} {r.unit}</td><td>{r.original??"—"}</td><td>{r.reading}</td><td>{r.cell}</td></tr>)}</tbody></table></div>
      </details>}
      {row.retired_at && <p>Retirada del uso referencial futuro.</p>}{row.observations && <p>{row.observations}</p>}
      <button type="button" onClick={()=>setEditing(value=>!value)}>{editing?"Cerrar formulario":"Editar identificación, ubicación o resultados"}</button>
    </div>
    {row.readings&&<Readings rows={row.readings}/>}
    {editing && <SampleEditor key={row.revision} row={row} localities={localities} saved={()=>{setEditing(false);refresh();}} />}
    {row.latitude!=null && <SoilMap samples={[{...row,label:row.sample_code}]} plots={[]} />}
    <div className="soil-pair">
      <section><h3>Documento de respaldo</h3>
        {!row.original_path&&!row.evidence_path ? <p>Sin archivo adjunto.</p> : <button type="button" onClick={()=>void api<{signed_url:string}>(`${soilBase}/samples/${row.id}/original`).then(result=>setUrl(result.signed_url)).catch(failure=>setError(errorMessage(failure)))}>Abrir original privado</button>}
        {url && <><p><a href={url} target="_blank" rel="noreferrer">Abrir en otra pestaña o descargar</a></p>{row.original_path && <iframe title="Original del análisis" src={url} referrerPolicy="no-referrer" />}</>}
        {row.extracted_text && <details><summary>Texto extraído · requiere cotejo</summary><pre>{row.extracted_text}</pre></details>}
        {!!row.extracted_parameters?.length && <SoilResults fields={row.extracted_parameters.map((field:SoilField)=>({...field,table:"Extracción automática"}))} title="Campos extraídos" />}
      </section>
      <section><SoilResults fields={row.proposed_parameters??[]} title="Datos registrados o importados" />
        <SoilResults fields={row.validated_parameters??[]} title={row.review_status==="validated"?"Resultados revisados vigentes":"Últimos resultados revisados"} />
        <form onSubmit={review}>
          {row.workbook&&<button type="button" onClick={()=>setReviewFields(items=>[...items,...row.workbook.catalog
            .filter(([code]:string[])=>!items.some(item=>item.code===code))
            .map(([code,label,unit]:string[])=>({code,label,unit,table:"Informe de suelo",value:null,kind:"reported"}))])}>Completar campos de Interpretación 1.9.0</button>}
          <FieldEditor fields={reviewFields} onChange={setReviewFields} />
          <label>Acción<select name="action"><option value="validate">Aceptar análisis y validar datos</option>{row.sample_type==="reference" && <><option value="enable">Habilitar como referencia</option><option value="retire">Retirar del uso futuro</option></>}</select></label>
          <label>Justificación<textarea name="notes" required /></label>
          <button disabled={busy}>Guardar revisión</button>
        </form>
      </section>
    </div>
    {error && <p role="alert">{error}</p>}
    {row.workbook&&row.review_status==="validated"&&row.sample_type==="own"&&row.crop_id&&
      <CoffeeProgram key={row.id+":"+row.revision} sample={row}/>}
    <details><summary>Historial de cambios</summary>{row.history?.length ? row.history.map((entry:Row)=><details key={entry.revision}>
      <summary>Revisión {entry.revision} · {new Date(entry.changed_at).toLocaleString("es-PE")} · {entry.reason??"Actualización"}</summary>
      <p>Autor: {entry.actor_id??"Proceso de extracción"} · {entry.snapshot.source??"Institución pendiente"} · {entry.snapshot.sampled_on??"Sin fecha"}</p>
      <SoilResults title="Datos en esa revisión" fields={entry.snapshot.validated_parameters??entry.snapshot.proposed_parameters??[]} />
    </details>) : <p>Primera revisión.</p>}</details>
  </>;
}

function RegisteredSamples({revision,open,refresh}:{revision:number;open:(id:string)=>void;refresh:()=>void}) {
  const {api}=useApi();
  const [enabled,setEnabled]=useState(false);
  const [search,setSearch]=useState("");
  const [error,setError]=useState("");
  const data=useResource<Row[]>(enabled?`${soilBase}/qr-samples`:null,revision);
  return <details onToggle={event=>setEnabled(event.currentTarget.open)}><summary>Muestras con QR</summary><label>Código QR<input value={search} onChange={event=>setSearch(event.target.value)} /></label>
    {(error||data.error) && <p role="alert">{error||data.error}</p>}
    {data.data?.filter(row=>row.id.includes(search.trim().toLowerCase().replace(/^agrocic:sample:/,""))).map(row=><article key={row.id}>
      <strong>{row.crop?.name} · {row.id}</strong>
      {row.analysis_id ? <button type="button" onClick={()=>open(row.analysis_id)}>Consultar resultado</button> : <form onSubmit={event=>{
        event.preventDefault();const body=new FormData(event.currentTarget);
        void api<Row>(`${soilBase}/qr-samples/${row.id}/result`,{method:"POST",body}).then(saved=>{refresh();open(saved.id);}).catch(failure=>setError(errorMessage(failure)));
      }}><label>Informe emitido<input name="file" type="file" required accept="application/pdf,image/jpeg,image/png,image/webp" /></label><button>Adjuntar y revisar</button></form>}
    </article>)}
  </details>;
}
