"use client";

import { useState } from "react";
import { useApi } from "./auth-provider";
import { useResource } from "./workspace-ui";
import { FieldEditor, normalizeFields, soilBase, type SoilField } from "./soil-workspace";
import type { Row } from "@/lib/types";

type Preview = { aliases?:Record<string,string>; fingerprint:string; sheets:string[]; sheet:string; form:Row|null; columns:{letter:string;label:string}[];
  duplicates:{id:string;sample_code:string;source_row:string}[];
  fields:[string,string,string|null][]; rows:{row:number;values:Record<string,string|number|null>}[]; truncated:boolean };
const numberKeys = ["depth_cm","latitude","longitude","altitude_m"];
const names:Record<string,string>={sample_code:"Código de muestra",report_code:"Código del informe",department:"Departamento",province:"Provincia",
  district:"Distrito",locality:"Localidad",source:"Institución",sampled_on:"Fecha de muestreo (AAAA-MM-DD)",report_date:"Fecha del informe (AAAA-MM-DD)",
  depth_cm:"Profundidad (cm)",latitude:"Latitud WGS84",longitude:"Longitud WGS84",altitude_m:"Altitud (m)",observations:"Observaciones"};

export function SoilImports({revision,refresh,open}:{revision:number;refresh:()=>void;open:(id:string)=>void}) {
  const {api,post}=useApi();
  const [file,setFile]=useState<File>();
  const [preview,setPreview]=useState<Preview>();
  const [header,setHeader]=useState(1);
  const [mapping,setMapping]=useState<Record<string,string>>({});
  const [recognized,setRecognized]=useState(false);
  const [edits,setEdits]=useState<Record<number,Row>>({});
  const [selected,setSelected]=useState<number[]>([]);
  const [current,setCurrent]=useState<number>();
  const [report,setReport]=useState<Row>();
  const [geo,setGeo]=useState<unknown>();
  const [geoResult,setGeoResult]=useState<Row>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const crops=useResource<Row[]>("/crops",revision);

  async function perform(action:()=>Promise<void>) {
    setBusy(true);setError("");
    try {await action();} catch(failure){setError(failure instanceof Error?failure.message:"No se pudo procesar el archivo.");} finally {setBusy(false);}
  }
  async function inspect(sheet?:string) {
    if(!file) return;
    const body=new FormData();body.set("file",file);body.set("header",String(header));if(sheet)body.set("sheet",sheet);
    const result=await api<Preview>(`${soilBase}/excel/preview`,{method:"POST",body});
    setPreview(result);setRecognized(!!result.form);setEdits({});setCurrent(undefined);setReport(undefined);
    setSelected(result.form?[14]:result.rows.map(row=>row.row));
    const normalize=(s:string)=>s.trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu,"").replace(/\s+/g,"_");
    setMapping(Object.fromEntries(result.fields.map(([key,label])=>{
      const namesForKey=[key,result.aliases?.[key],label,names[key]?.split(" (")[0]].filter((name):name is string=>!!name).map(normalize);
      const candidates=result.columns.filter(col=>namesForKey.includes(normalize(col.label)));
      return [key,candidates.length===1?candidates[0].letter:""];
    })));
  }
  const visibleRows=recognized && preview?.form?[{row:14,values:{}}]:preview?.rows??[];
  function draft(row:number) {
    const original:Row=recognized ? {...preview?.form} : Object.fromEntries((preview?.fields??[]).filter(([, ,unit])=>!unit).map(([key])=>[key,
      visibleRows.find(item=>item.row===row)?.values[mapping[key]]??null]));
    for(const k of ["sampled_on","report_date"]){
      const date=String(original?.[k]??"");
      if(original&&/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(date))original[k]=date.split("/").reverse().map(part=>part.padStart(2,"0")).join("-");
    }
    return {...original,sample_type:"reference",...edits[row]} as Row;
  }
  function fieldsFor(row:number):SoilField[] {
    if(edits[row]?.fields) return edits[row].fields;
    if(recognized) return preview?.form?.fields??[];
    return (preview?.fields??[]).flatMap(([code,label,unit])=>unit&&mapping[code]?[{
      code,label,unit,value:visibleRows.find(item=>item.row===row)?.values[mapping[code]]??null,
      table:`${preview?.sheet}!${mapping[code]}${row}`,kind:code==="sample_crop"?"interpretation":"reported",
    }]:[]);
  }
  const errors=selected.flatMap(row=>{
    const data=draft(row);
    const messages=[];
    if(!String(data.sample_code??"").trim()) messages.push("falta código de muestra");
    if(!data.department && (data.province || data.district || data.locality)) messages.push("falta departamento");
    if((data.latitude==null||data.latitude==="")!==(data.longitude==null||data.longitude==="")) messages.push("completa ambas coordenadas");
    if(data.sample_type==="own"&&!data.crop_id) messages.push("falta parcela comprobada");
    for(const name of numberKeys) if(data[name]!=null && data[name]!=="" && !Number.isFinite(Number(String(data[name]).replace(",",".")))) messages.push(`valor inválido en ${names[name]}`);
    return messages.length?[{row,message:messages.join(", ")}]:[];
  });
  const sameCode=new Set(selected.filter(row=>selected.some(other=>other!==row && draft(row).sample_code && String(draft(row).sample_code)===String(draft(other).sample_code))));
  async function confirm() {
    if(!file||!preview||errors.length||!selected.length) return;
    const body=new FormData();body.set("file",file);
    const records=selected.map(row=>{
      const item=draft(row);
      const overrides={...Object.fromEntries(Object.keys(names).map(key=>{
        const value=String(item[key]??"").trim();
        return [key,value ? numberKeys.includes(key)?Number(value.replace(",",".")):value : null];
      })),sample_type:item.sample_type,crop_id:item.crop_id??null,
        ...(edits[row]?.fields?{fields:normalizeFields(edits[row].fields)}:{})};
      return {row,overrides};
    });
    body.set("import",JSON.stringify({sheet:preview.sheet,fingerprint:preview.fingerprint,form:recognized,
      mapping:Object.fromEntries(Object.entries(mapping).filter(([,value])=>value)),records}));
    setReport(await api<Row>(`${soilBase}/excel/import`,{method:"POST",body}));refresh();
  }
  return <>
    <section><h3>Importar resultados de Excel</h3><p>Selecciona la hoja, vincula sus columnas y corrige las filas antes de confirmar. El libro original se conserva de forma privada.</p>
      <div className="soil-inline"><button type="button" disabled={busy} onClick={()=>void perform(async()=>{
        const blob=await api<Blob>(`${soilBase}/template`);const url=URL.createObjectURL(blob);
        const link=document.createElement("a");link.href=url;link.download="AgroCIC-analisis.xlsx";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      })}>Descargar plantilla</button>
      <label>Archivo XLSX<input type="file" accept=".xlsx" onChange={event=>{setFile(event.target.files?.[0]);setPreview(undefined);setReport(undefined);}} /></label>
      <label>Fila de títulos<input type="number" min="1" max="1500" value={header} onChange={event=>setHeader(Number(event.target.value))} /></label>
      <button type="button" disabled={!file||busy} onClick={()=>void perform(()=>inspect(preview?.sheet))}>Mostrar vista previa</button></div>
      {preview && <>
        <div className="soil-inline"><label>Hoja<select value={preview.sheet} onChange={event=>void perform(()=>inspect(event.target.value))}>{preview.sheets.map(sheet=><option key={sheet}>{sheet}</option>)}</select></label>
        {preview.form&&<label><span><input type="checkbox" checked={recognized} onChange={event=>{setRecognized(event.target.checked);setSelected(event.target.checked?[14]:preview.rows.map(row=>row.row));setEdits({});setCurrent(undefined);}} /> Usar detección del formulario de café</span></label>}</div>
        {!recognized && <details><summary>Relacionar columnas con campos</summary><div className="soil-grid">{preview.fields.map(([key,label,unit])=><label key={key}>{names[key]??label}{unit?` (${unit})`:""}
          <select value={mapping[key]??""} onChange={event=>setMapping({...mapping,[key]:event.target.value})}><option value="">Sin relacionar</option>{preview.columns.map(col=><option value={col.letter} key={col.letter}>{col.letter} · {col.label}</option>)}</select></label>)}</div></details>}
        {preview.truncated && !recognized && <p>Se muestran hasta 250 filas desde el encabezado seleccionado. Usa hojas más pequeñas para revisar el resto.</p>}
        <div className="soil-table"><table><thead><tr><th>Importar</th><th>Fila</th><th>Código</th><th>Localidad</th><th>Revisión previa</th></tr></thead><tbody>
          {visibleRows.map(({row})=><tr key={row}><td><input type="checkbox" checked={selected.includes(row)} aria-label={`Importar fila ${row}`} onChange={event=>setSelected(event.target.checked?[...selected,row]:selected.filter(value=>value!==row))} /></td>
            <td>{row}</td><td>{draft(row).sample_code??"Sin código"}</td><td>{draft(row).locality??draft(row).district??"Pendiente"}</td>
            <td>{errors.find(entry=>entry.row===row)?.message??(preview.duplicates.some(item=>item.source_row?.endsWith(`:${row}`))
              ? "Esta fila ya se importó." : sameCode.has(row)?"Código repetido en este lote. Comprueba que sean muestras distintas.":"Lista para revisar")} <button type="button" onClick={()=>setCurrent(row)}>Revisar fila</button></td></tr>)}
        </tbody></table></div>
        {current!==undefined && <fieldset><legend>Corregir fila {current}</legend><div className="soil-grid">
          {Object.entries(names).map(([key,label])=><label key={key}>{label}<input value={draft(current)[key]??""} onChange={event=>setEdits({...edits,[current]:{...edits[current],[key]:event.target.value}})} /></label>)}
          <label>Tipo<select value={draft(current).sample_type} onChange={event=>setEdits({...edits,[current]:{...edits[current],sample_type:event.target.value}})}><option value="reference">Candidato a referencia</option><option value="own">Propio</option></select></label>
          <label>Parcela comprobada<select value={draft(current).crop_id??""} onChange={event=>setEdits({...edits,[current]:{...edits[current],crop_id:event.target.value||null}})}><option value="">Sin vínculo comprobado</option>{crops.data?.map(crop=><option value={crop.id} key={crop.id}>{crop.name}</option>)}</select></label>
        </div><FieldEditor fields={fieldsFor(current)} onChange={fields=>setEdits({...edits,[current]:{...edits[current],fields}})} /><button type="button" onClick={()=>setCurrent(undefined)}>Cerrar edición de fila</button></fieldset>}
        <button type="button" disabled={busy||!selected.length||errors.length>0} onClick={()=>void perform(confirm)}>Confirmar {selected.length} muestras</button>
      </>}
      {report && <section className="soil-info"><h3>Resultado de la importación</h3><p>{report.added} nuevas · {report.reused} conservadas de una carga anterior.</p>
        {report.rows?.map((row:Row)=><button type="button" key={row.id} onClick={()=>open(row.id)}>{row.sample_code}</button>)}</section>}
    </section>
    <section><h3>Vincular puntos GeoJSON</h3><p>Cada punto WGS84 debe llevar el identificador exacto de la muestra, con longitud y latitud en ese orden.</p>
      <label>Archivo GeoJSON<input type="file" accept=".json,.geojson,application/geo+json" onChange={event=>{
        const document=event.target.files?.[0];setGeo(undefined);setGeoResult(undefined);
        if(document)void perform(async()=>{if(document.size>300_000) throw new Error("Divide el archivo GeoJSON en lotes más pequeños.");setGeo(JSON.parse(await document.text()));});
      }} /></label>
      <button type="button" disabled={!geo||busy} onClick={()=>void perform(async()=>setGeoResult(await post<Row>(`${soilBase}/geojson`,{collection:geo})))}>Comprobar vínculos</button>
      {geoResult && <><p>{geoResult.matched.length} vinculados · {geoResult.unlinked.length} por resolver · {geoResult.saved} guardados</p>
        <ul>{geoResult.matched.map((row:Row)=><li key={row.id}>{row.sample_code??row.id} · {row.latitude}, {row.longitude}</li>)}
        {geoResult.unlinked.map((row:Row,index:number)=><li key={`${row.id}-${index}`}>{row.id} · {row.reason}</li>)}</ul>
        <button type="button" disabled={busy||!geoResult.matched.length} onClick={()=>void perform(async()=>{setGeoResult(await post<Row>(`${soilBase}/geojson`,{collection:geo,confirm:true}));refresh();})}>Guardar los puntos comprobados</button></>}
    </section>
    {error && <p role="alert">{error}</p>}
  </>;
}
