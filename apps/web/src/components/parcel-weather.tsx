"use client";
import { useEffect, useState } from "react";
import { CloudRain, CloudSun, Droplets, RefreshCw, Wind } from "lucide-react";
import { offlineDownload, saveOfflineDownload } from "@/lib/farmer-offline";
import type { Crop, Row } from "@/lib/types";
import { useAuth } from "./auth-provider";
import { useResource } from "./workspace-ui";

const maxAge=24*60*60_000;
const freshFor=10*60_000;

function usable(reading:Row|null|undefined):reading is Row {
  if(typeof reading?.fetched_at!=="string")return false;
  const age=Date.now()-Date.parse(reading.fetched_at);
  return Number.isFinite(reading?.current?.temperature_2m)&&age>=-60_000&&age<maxAge;
}

function latest(previous:Row|undefined,next:Row) {
  return usable(previous)&&previous.fetched_at>=next.fetched_at ? previous : next;
}

export function ParcelWeather({crop,revision,onEditLocation}:{crop:Crop;revision:number;onEditLocation:()=>void}) {
  const {scope}=useAuth();
  const hasLocation=crop.latitude!=null&&crop.longitude!=null;
  const path=hasLocation ? `/crops/${crop.id}/weather?location=${crop.latitude},${crop.longitude}` : null;
  const [attempt,setAttempt]=useState(0);
  const [saved,setSaved]=useState<Row>();
  const weather=useResource<Row>(path,revision+attempt);

  useEffect(()=>{
    const user=scope.userId;
    if(!user||!path)return;
    let active=true;
    void offlineDownload<Row>(user,path).then(reading=>{
      if(active&&scope.isCurrent()&&usable(reading))setSaved(previous=>latest(previous,reading));
    }).catch(()=>{});
    return ()=>{active=false;};
  },[scope,path]);

  useEffect(()=>{
    const data=weather.data;
    if(!scope.userId||!scope.isCurrent()||!path||!usable(data))return;
    let active=true;
    void saveOfflineDownload(scope.userId,path,data).catch(()=>{}).then(()=>{
      if(active&&scope.isCurrent())setSaved(previous=>latest(previous,data));
    });
    return ()=>{active=false;};
  },[scope,path,weather.data]);

  const reading=usable(weather.data)?latest(saved,weather.data):usable(saved)?saved:undefined;
  const stale=!!reading&&(!!weather.error||reading.stale===true||Date.now()-Date.parse(reading.fetched_at)>=freshFor);
  useEffect(()=>{
    if(!path||weather.loading)return;
    const timer=window.setInterval(()=>{
      if(navigator.onLine&&document.visibilityState==="visible")setAttempt(value=>value+1);
    },!reading||stale?45_000:freshFor);
    return ()=>window.clearInterval(timer);
  },[path,weather.loading,reading,stale,attempt]);

  const measure=(key:string,unit:string)=>reading?.current[key]==null ? "—" : `${reading.current[key]} ${reading.units?.[key]??unit}`;
  return <section className={`card field-weather${reading ? " field-weather-has-reading" : ""}`} aria-label="Clima de la parcela">
    <div className="field-weather-heading">
      <div className="field-card-title"><CloudSun size={24} aria-hidden="true"/><h2>Clima de la parcela</h2></div>
      {hasLocation&&(!reading||stale)&&<button type="button" className="icon-button" aria-label="Actualizar clima" title="Actualizar clima"
        onClick={()=>setAttempt(value=>value+1)} disabled={weather.loading}><RefreshCw size={17}/></button>}
    </div>
    {!hasLocation ? <>
      <p>Añade la ubicación para consultar el clima de tu parcela.</p>
      <button className="button button-outline" type="button" onClick={onEditLocation}>Completar ubicación</button>
    </> : reading ? <>
      <div className="field-weather-temperature">
        <CloudSun className="field-mobile-only" size={25} aria-hidden="true"/>
        <strong>{measure("temperature_2m","°C")}</strong><span>{stale?"Última lectura disponible":"Temperatura actual"}</span>
      </div>
      <dl className="field-weather-readings">
        <div><dt><CloudRain size={16} aria-hidden="true"/> Lluvia</dt><dd>{measure("precipitation","mm")}</dd></div>
        <div><dt><Wind size={16} aria-hidden="true"/> Viento</dt><dd>{measure("wind_speed_10m","km/h")}</dd></div>
        <div><dt><Droplets size={16} aria-hidden="true"/> Humedad</dt><dd>{measure("relative_humidity_2m","%")}</dd></div>
      </dl>
      <p className="notice-small">Open-Meteo · {new Intl.DateTimeFormat("es-PE",{timeStyle:"short",timeZone:"America/Lima"}).format(new Date(reading.fetched_at))}{stale&&" · Última lectura disponible"}</p>
    </> : <p role="status">El clima aparecerá cuando se reciba una lectura de la parcela.</p>}
  </section>;
}
