"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import {useResource} from "./workspace-ui";
import type { Row } from "@/lib/types";

const tileUrl=process.env.NEXT_PUBLIC_SOIL_MAP_TILES||"https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const attribution='© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';
type Point={color?:string;id:string;label:string;latitude:number;longitude:number;plot:boolean};
type SoilLayer="samples"|"plots";
export function SoilMap({samples,plots,open}:{samples:Row[];plots:Row[];open?:(id:string)=>void}) {
  const [field,setField]=useState("");
  const metrics:Record<string,string>={ph:"pH",cec:"CIC (meq/100 g)",organic_matter:"Materia orgánica (%)",nitrogen:"N (%)",phosphorus:"P (ppm)",potassium_available:"K (ppm)",altitude_m:"Altitud (m)",riesgo_aluminio:"Riesgo de aluminio",texture:"Textura",sample_crop:"Cultivo"};
  const result=useResource<Row[]>(field?"/soil-workspace/map-values":null,0,true);
  const byId=new Map(result.data?.map(r=>[r.id,r]));
  const values=samples.map(s=>byId.get(s.id)?.values[field]).filter(v=>v!=null);
  const numbers=values.filter(v=>typeof v==="number");
  const categories=[...new Set(values)].sort();
  const lo=Math.min(...numbers),hi=Math.max(...numbers);
  const color=(v:unknown)=>v==null?"#727982":typeof v==="number"?"hsl("+Math.round(210-175*(v-lo)/Math.max(hi-lo,0.0001))+",70%,40%)":"hsl("+((categories.indexOf(v)*137+170)%360)+",60%,35%)";
  const data=[...samples.map(row=>{
    const meta=byId.get(row.id),v=meta?.values[field];
    return {id:String(row.id),label:String(row.label)+(field?" · "+metrics[field]+" · "+(v??"Sin dato")+" · "+(meta?.status??""):""),color:field?color(v):undefined,latitude:row.latitude,longitude:row.longitude,plot:false};
  }),
    ...plots.map(row=>({id:String(row.id),label:String(row.name),latitude:row.latitude,longitude:row.longitude,plot:true}))]
    .filter(row=>Number.isFinite(row.latitude)&&Math.abs(row.latitude)<=90&&Number.isFinite(row.longitude)&&Math.abs(row.longitude)<=180);
  if(!data.length)return <p>No hay puntos confirmados para estos filtros.</p>;
  return <><h3>Mapa de muestras y parcelas</h3><div className="soil-inline"><label>Mostrar en el mapa<select value={field} onChange={e=>setField(e.target.value)}><option value="">Todos los puntos</option>{Object.entries(metrics).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
  {field&&<><span>{result.loading?"Cargando valores…":values.length?values.length+" con datos · gris sin dato":"Sin datos para esta selección"}{result.data?.some(row=>row.status==="Por verificar"&&samples.some(s=>s.id===row.id))?" · Incluye muestras por verificar":""}</span>
  {(numbers.length?[...new Set([lo,hi])]:categories).map(v=><span key={String(v)}><b style={{color:color(v)}}>● </b>{String(v)}</span>)}</>}
  {result.error&&<p role="alert">{result.error}</p>}</div>
  <FieldMap points={data} open={open} /></>;
}

export function FieldMap({points,open}:{points:Point[];open?:(id:string)=>void}){
  const host=useRef<HTMLDivElement>(null);
  const mapRef=useRef<LeafletMap|null>(null);
  const action=useRef(open);
  const [layer,setLayer]=useState<"all"|"plots"|"samples">("all");
  const [failed,setFailed]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const reset=useRef(()=>{});
  const valid=points.filter(p=>Number.isFinite(p.latitude)&&Math.abs(p.latitude)<=90&&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180);
  const plots=valid.filter(p=>p.plot).length;
  const samples=valid.length-plots;
  const filter=plots&&samples?layer:"all";
  const coordinates=JSON.stringify(valid.filter(p=>filter==="all"||p.plot===(filter==="plots")));
  useEffect(()=>{action.current=open;},[open]);
  useEffect(()=>{
    if(!expanded)return;
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.stopPropagation();setExpanded(false);}};
    window.addEventListener("keydown",escape,true);
    return ()=>window.removeEventListener("keydown",escape,true);
  },[expanded]);
  useEffect(()=>{
    const el=host.current;
    if(!el)return;
    let disposed=false;
    let observer:ResizeObserver|undefined;
    const data=JSON.parse(coordinates) as Point[];
    if(!data.length)return;
    setFailed(false);
    void import("leaflet").then(L=>{
      if(disposed)return;
      const map=L.map(el,{scrollWheelZoom:false,preferCanvas:true,zoomControl:false});
      mapRef.current=map;
      L.control.zoom({position:"topright",zoomInTitle:"Acercar",zoomOutTitle:"Alejar"}).addTo(map);
      L.control.scale({imperial:false}).addTo(map);
      L.tileLayer(tileUrl,{maxZoom:19,attribution,keepBuffer:1,updateWhenIdle:true,referrerPolicy:"strict-origin-when-cross-origin"})
        .on("tileerror",()=>setFailed(true)).on("tileload",()=>setFailed(false)).addTo(map);
      const markers=L.layerGroup().addTo(map);
      const fit=()=>map.fitBounds(data.map(p=>[p.latitude,p.longitude]),{padding:[36,36],maxZoom:15,animate:false});
      reset.current=fit;
      fit();
      // Group adjacent screen positions, including identical plot and sample coordinates.
      function draw(){
        markers.clearLayers();
        type Group={x:number;y:number;items:Point[]};
        const cells=new Map<string,Group[]>(),groups:Group[]=[];
        const bounds=map.getBounds().pad(.2);
        const radius=44;
        for(const point of data){
          if(!bounds.contains([point.latitude,point.longitude]))continue;
          const {x,y}=map.project([point.latitude,point.longitude]);
          const a=Math.floor(x/radius),b=Math.floor(y/radius);
          let match:Group|undefined;
          for(let i=a-1;i<=a+1&&!match;i++)for(let j=b-1;j<=b+1&&!match;j++){
            match=cells.get(i+","+j)?.find(g=>Math.hypot(x-g.x,y-g.y)<radius);
          }
          if(match){match.items.push(point);continue;}
          const g={x,y,items:[point]},key=a+","+b;
          cells.set(key,[...(cells.get(key)??[]),g]);groups.push(g);
        }
        for(const {items} of groups){
          const count=items.length,point=items[0];
          const box=L.latLngBounds(items.map(p=>[p.latitude,p.longitude]));
          const zoomable=count>1&&!box.getNorthEast().equals(box.getSouthWest())&&map.getZoom()<map.getMaxZoom();
          const mixed=items.some(p=>p.plot!==point.plot);
          const title=count===1?point.label:count+(mixed?" ubicaciones":point.plot?" parcelas":" muestras");
          const size=count>1?36:point.plot?23:17;
          const badge=document.createElement("span");
          if(count>1)badge.textContent=String(count);
          else if(point.color)badge.style.background=point.color;
          const icon=L.divIcon({iconSize:[size,size],className:"geo-pin "+(mixed?"mixed":point.plot?"plot":"sample"),html:badge});
          const marker=L.marker([point.latitude,point.longitude],{title,alt:title,icon,riseOnHover:true}).addTo(markers);
          if(zoomable){
            marker.on("click",()=>map.fitBounds(box,{maxZoom:19,padding:[35,35]}));
            continue;
          }
          const popup=document.createElement("div");popup.className="geo-details";
          const heading=document.createElement("strong");heading.textContent=title;popup.append(heading);
          const location=document.createElement("small");
          location.textContent=point.latitude.toFixed(5)+", "+point.longitude.toFixed(5);
          popup.append(location);
          const list=document.createElement("div");
          list.className="soil-map-records";popup.append(list);
          for(const record of items){
            if(!record.plot&&action.current){
              const button=document.createElement("button");
              button.textContent=count===1?"Abrir análisis":record.label;
              button.onclick=()=>action.current?.(record.id);list.append(button);
            }else if(count>1){
              const text=document.createElement("span");text.textContent=record.label;list.append(text);
            }
          }
          marker.bindPopup(popup,{maxWidth:230});
        }
      }
      map.on("zoomend dragend resize",draw);draw();
      observer=new ResizeObserver(()=>map.invalidateSize({pan:false}));
      observer.observe(el);
    }).catch(()=>{if(!disposed)setFailed(true);});
    return ()=>{disposed=true;observer?.disconnect();mapRef.current?.remove();mapRef.current=null;reset.current=()=>{};};
  },[coordinates]);
  if(!valid.length)return <p>Sin coordenadas registradas.</p>;
  return <div className={"geo-frame"+(expanded?" geo-expanded":"")}>
    <div className="geo-toolbar">
      {samples>0&&plots>0&&<button type="button" aria-pressed={filter==="all"} onClick={()=>setLayer("all")}>Todo</button>}
      {samples>0&&<button type="button" disabled={!plots} aria-pressed={filter==="samples"} onClick={()=>setLayer("samples")}><i/> Muestras · {samples}</button>}
      {plots>0&&<button type="button" disabled={!samples} aria-pressed={filter==="plots"} onClick={()=>setLayer("plots")}><i className="plot"/> Parcelas · {plots}</button>}
      <button type="button" className="geo-reset" onClick={()=>reset.current()}>Centrar</button>
      <button type="button" aria-pressed={expanded} onClick={()=>setExpanded(x=>!x)}>{expanded?"Reducir":"Ampliar"}</button>
    </div>
    <div className="soil-map geo-map" ref={host} role="region" aria-label="Mapa interactivo de ubicaciones"/>
    {failed&&<p role="status">No se pudo cargar parte del mapa base. Se conservan las coordenadas registradas.</p>}
  </div>;
}
