"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { LatLngTuple, LayerGroup, Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import {useResource} from "./workspace-ui";
import type { Row } from "@/lib/types";

const tileUrl=process.env.NEXT_PUBLIC_SOIL_MAP_TILES||"https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const attribution='© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';
type Point={color?:string;id:string;label:string;latitude:number;longitude:number;plot:boolean};
type SoilLayer="samples"|"plots";
type LayerVisibility=Record<SoilLayer,boolean>;
type MapLayers={map:LeafletMap;groups:Record<SoilLayer,LayerGroup>};
const controls=[["samples","Muestras"],["plots","Parcelas"]] as const;

function updateLayers({map,groups}:MapLayers,visibility:LayerVisibility) {
  for(const [layer] of controls) {
    if(visibility[layer])map.addLayer(groups[layer]);
    else map.removeLayer(groups[layer]);
  }
}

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
  const plotCount=data.filter(point=>point.plot).length;
  return <><h3>Mapa de muestras y parcelas</h3><div className="soil-inline"><label>Mostrar en el mapa<select value={field} onChange={e=>setField(e.target.value)}><option value="">Todos los puntos</option>{Object.entries(metrics).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
  {field&&<><span>{result.loading?"Cargando valores…":values.length?values.length+" con datos · gris sin dato":"Sin datos para esta selección"}{result.data?.some(row=>row.status==="Por verificar"&&samples.some(s=>s.id===row.id))?" · Incluye muestras por verificar":""}</span>
  {(numbers.length?[...new Set([lo,hi])]:categories).map(v=><span key={String(v)}><b style={{color:color(v)}}>● </b>{String(v)}</span>)}</>}
  {result.error&&<p role="alert">{result.error}</p>}</div>
  <SoilMapView coordinates={JSON.stringify(data)} counts={{samples:data.length-plotCount,plots:plotCount}} open={open} /></>;
}

function SoilMapView({coordinates,counts,open}:{coordinates:string;counts:Record<SoilLayer,number>;open?:(id:string)=>void}) {
  const mapId=useId();
  const container=useRef<HTMLDivElement>(null);
  const layers=useRef<MapLayers>(undefined);
  const openRef=useRef(open);
  const [visibility,setVisibility]=useState<LayerVisibility>({samples:true,plots:true});
  const currentVisibility=useRef(visibility);
  const [tileError,setTileError]=useState(false);
  useEffect(()=>{openRef.current=open;},[open]);
  useEffect(()=>{
    currentVisibility.current=visibility;
    if(layers.current)updateLayers(layers.current,visibility);
  },[visibility]);
  useEffect(()=>{
    let active=true;
    let map:LeafletMap|undefined;
    let observer:ResizeObserver|undefined;
    const points=JSON.parse(coordinates) as Point[];
    setTileError(false);
    void import("leaflet").then(L=>{
      if(!active||!container.current)return;
      map=L.map(container.current,{scrollWheelZoom:false});
      const base=L.tileLayer(tileUrl,{maxZoom:19,attribution,referrerPolicy:"strict-origin-when-cross-origin"});
      base.on("tileerror",()=>setTileError(true));
      base.on("tileload",()=>setTileError(false));
      base.addTo(map);
      const groups={samples:L.layerGroup(),plots:L.layerGroup()};
      const coincident=new Map<string,Point[]>();
      for(const point of points){
        const key=`${point.plot}:${point.latitude}:${point.longitude}`;
        const records=coincident.get(key);
        if(records)records.push(point);
        else coincident.set(key,[point]);
      }
      for(const records of coincident.values()){
        const [point]=records;
        const position:LatLngTuple=[point.latitude,point.longitude];
        const count=records.length;
        const groupLabel=point.plot?"parcelas":"muestras";
        const title=count===1?point.label:`${count} ${groupLabel} en este punto`;
        const size=count>1?24:point.plot?16:20;
        const icon=L.divIcon({className:`soil-map-pin ${point.color?"soil-map-colored ":""}${point.plot?"soil-map-parcel":"soil-map-sample"}`,iconSize:[size,size],html:point.color?'<span style="display:block;width:100%;height:100%;border-radius:50%;background:'+point.color+'">'+(count>1?String(count):"")+'</span>':count>1?String(count):""});
        const popup=document.createElement("div");
        const name=document.createElement("strong");name.textContent=title;popup.append(name);
        const location=document.createElement("p");location.textContent=`${point.latitude}, ${point.longitude}`;popup.append(location);
        const entries=document.createElement("div");entries.className="soil-map-records";
        for(const record of records){
          if(!record.plot&&openRef.current){
            const action=document.createElement("button");action.type="button";action.textContent=count===1?"Abrir análisis":record.label;
            action.setAttribute("aria-label",`Abrir análisis ${record.label}`);
            action.addEventListener("click",()=>openRef.current?.(record.id));entries.append(action);
          }else if(count>1){
            const label=document.createElement("span");label.textContent=record.label;entries.append(label);
          }
        }
        popup.append(entries);
        L.marker(position,{icon,title,zIndexOffset:point.plot?0:1000})
          .bindPopup(popup).addTo(groups[point.plot?"plots":"samples"]);
      }
      if(points.length===1)map.setView([points[0].latitude,points[0].longitude],13);
      else map.fitBounds(points.map(point=>[point.latitude,point.longitude]),{padding:[24,24],maxZoom:15});
      layers.current={map,groups};
      updateLayers(layers.current,currentVisibility.current);
      observer=new ResizeObserver(()=>map?.invalidateSize({pan:false}));
      observer.observe(container.current);
    }).catch(()=>{if(active)setTileError(true);});
    return ()=>{active=false;layers.current=undefined;observer?.disconnect();map?.remove();};
  },[coordinates]);
  return <section className="soil-map-section">
    <div className="soil-map-key" role="group" aria-label="Capas del mapa">
      {controls.map(([layer,title])=><button key={layer} type="button" data-layer={layer} aria-pressed={visibility[layer]} aria-controls={mapId}
        onClick={()=>setVisibility(previous=>({...previous,[layer]:!previous[layer]}))}>
        <span className="soil-map-swatch" aria-hidden/>{title}<span className="soil-map-count">{counts[layer]}</span>
      </button>)}
    </div>
    {counts.samples===0&&<p className="soil-map-note">Las muestras aparecen al confirmar sus coordenadas.</p>}
    <div id={mapId} ref={container} className="soil-map" role="region" aria-label="Mapa interactivo de muestras y parcelas" />
    {tileError&&<p role="status">No se pudo cargar el mapa base. Los puntos conservan sus coordenadas registradas.</p>}
  </section>;
}
