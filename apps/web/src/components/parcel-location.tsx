"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, LocateFixed, MapPin } from "lucide-react";
import type { CircleMarker, Map as LeafletMap } from "leaflet";
import type { Crop } from "@/lib/types";
import { useApi } from "./auth-provider";
import "leaflet/dist/leaflet.css";

type Point={latitude:number;longitude:number};
type LocationResult={locality:string|null};
const tileUrl=process.env.NEXT_PUBLIC_SOIL_MAP_TILES||"https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export function ParcelLocation({crop,showMap=false}:{crop?:Partial<Crop>;showMap?:boolean}) {
  const {api}=useApi();
  const [latitude,setLatitude]=useState(String(crop?.latitude??""));
  const [longitude,setLongitude]=useState(String(crop?.longitude??""));
  const [locality,setLocality]=useState(crop?.location_label??"");
  const [suggestion,setSuggestion]=useState("");
  const [accuracy,setAccuracy]=useState<number>();
  const [locating,setLocating]=useState(false);
  const [looking,setLooking]=useState(false);
  const [mapOpen,setMapOpen]=useState(showMap);
  const mapPanelId=useId();
  const [note,setNote]=useState("");
  const active=useRef(false);
  const fixRequest=useRef(0);
  const search=useRef<AbortController>(undefined);
  const lastSuggestion=useRef("");
  useEffect(()=>{
    active.current=true;
    return ()=>{active.current=false;fixRequest.current++;search.current?.abort();};
  },[]);
  const position=finitePoint(latitude,longitude);

  function updatePoint(point:Point,meters?:number) {
    if(!active.current)return;
    fixRequest.current++;setLocating(false);
    const controller=new AbortController();
    search.current?.abort();search.current=controller;
    setLatitude(point.latitude.toFixed(6));setLongitude(point.longitude.toFixed(6));
    setAccuracy(meters);setLooking(true);setMapOpen(true);setNote("");setSuggestion("");
    const previousSuggestion=lastSuggestion.current;
    void api<LocationResult>(`/geography/parcel-location?${new URLSearchParams({latitude:String(point.latitude),longitude:String(point.longitude)})}`,{signal:controller.signal})
      .then(({locality:label})=>{
        if(controller.signal.aborted||!active.current)return;
        if(!label){setNote("Punto seleccionado. Escribe la localidad o referencia que lo identifica.");return;}
        setSuggestion(label);lastSuggestion.current=label;
        setLocality(current=>!current.trim()||current===previousSuggestion?label:current);
      }).catch(()=>{
        if(!controller.signal.aborted&&active.current)setNote("Punto seleccionado. Escribe la localidad si no se pudo identificar.");
      }).finally(()=>{if(!controller.signal.aborted&&active.current)setLooking(false);});
  }

  function locate() {
    if(locating)return;
    if(!window.isSecureContext||!navigator.geolocation){
      setNote("Para usar tu ubicación, abre AgroCIC por HTTPS o desde localhost. También puedes elegir un punto en el mapa.");return;
    }
    const request=++fixRequest.current;
    setLocating(true);setNote("");
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(!active.current||fixRequest.current!==request)return;
      updatePoint(coords,Math.round(coords.accuracy));
    },problem=>{
      if(!active.current||fixRequest.current!==request)return;
      setLocating(false);setNote(problem.code===1?"Concede permiso de ubicación en el navegador o elige el punto en el mapa.":"El dispositivo no pudo obtener su ubicación. Vuelve a intentar o elige el punto en el mapa.");
    },{enableHighAccuracy:true,timeout:12000,maximumAge:0});
  }

  function editCoordinate(setValue:(value:string)=>void,value:string) {
    fixRequest.current++;setLocating(false);search.current?.abort();
    setLooking(false);setAccuracy(undefined);setSuggestion("");setNote("");setValue(value);
  }

  return <fieldset className="parcel-location">
    <legend>Ubicación de la parcela</legend>
    <label className="field">Localidad<input name="location_label" maxLength={180} value={locality} onChange={event=>setLocality(event.target.value)} placeholder="Distrito o caserío" /></label>
    <button type="button" className="parcel-location-toggle" aria-expanded={mapOpen} aria-controls={mapPanelId} onClick={()=>setMapOpen(value=>!value)}>
      <MapPin size={17} aria-hidden="true"/> {position?"Ver o ajustar en el mapa":"Marcar en el mapa"} <ChevronDown size={17} aria-hidden="true"/>
    </button>
    <div id={mapPanelId} className="parcel-location-panel" hidden={!mapOpen}>
      <div className="parcel-location-toolbar">
        <p className="notice-small">Toca el mapa para marcar tu parcela.</p>
        <button type="button" className="button button-outline" disabled={locating} onClick={locate}>
          <LocateFixed size={17} aria-hidden="true"/>{locating?"Buscando…":"Usar mi ubicación"}
        </button>
      </div>
      {mapOpen&&<ParcelPointMap point={position} onPick={updatePoint}/>}
      {accuracy!==undefined&&<p role="status" className="notice-small">Precisión estimada de ±{accuracy} m.</p>}
      {note&&<p role="status" className="notice-small">{note}</p>}
      {looking&&<p role="status" className="notice-small">Identificando la localidad…</p>}
      {suggestion&&suggestion!==locality&&<button type="button" className="button button-outline" onClick={()=>setLocality(suggestion)}>Usar {suggestion}</button>}
      <details onInvalidCapture={event=>{event.currentTarget.open=true;setMapOpen(true);}}>
        <summary>Ingresar coordenadas</summary>
        <div className="field-inline">
          <label className="field">Latitud<input name="latitude" type="number" min={-90} max={90} step="any" value={latitude} onChange={event=>editCoordinate(setLatitude,event.target.value)} /></label>
          <label className="field">Longitud<input name="longitude" type="number" min={-180} max={180} step="any" value={longitude} onChange={event=>editCoordinate(setLongitude,event.target.value)} /></label>
        </div>
        <button type="button" className="button button-outline" disabled={!position||looking} onClick={()=>{if(position)updatePoint(position);}}>Identificar localidad</button>
      </details>
    </div>
  </fieldset>;
}

function finitePoint(latitude:string,longitude:string):Point|undefined {
  if(!latitude.trim()||!longitude.trim())return;
  const lat=Number(latitude),lon=Number(longitude);
  if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)return {latitude:lat,longitude:lon};
}

function ParcelPointMap({point,onPick}:{point?:Point;onPick:(point:Point)=>void}) {
  const container=useRef<HTMLDivElement>(null);
  const current=useRef<{point?:Point;onPick:typeof onPick}>({point,onPick});
  const map=useRef<LeafletMap>(undefined);
  const marker=useRef<CircleMarker>(undefined);
  const [ready,setReady]=useState(false);
  const [unavailable,setUnavailable]=useState(false);
  useEffect(()=>{current.current={point,onPick};},[point,onPick]);
  useEffect(()=>{
    let mounted=true;
    void import("leaflet").then(L=>{
      if(!mounted||!container.current)return;
      const start=current.current.point;
      const view=L.map(container.current,{scrollWheelZoom:false}).setView(start?[start.latitude,start.longitude]:[-9.2,-75.2],start?16:5);
      L.tileLayer(tileUrl,{maxZoom:19,referrerPolicy:"strict-origin-when-cross-origin",attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(view);
      marker.current=L.circleMarker([0,0],{radius:8,color:"#173923",fillColor:"#adf47d",fillOpacity:1});
      view.on("click",event=>current.current.onPick({latitude:event.latlng.lat,longitude:event.latlng.lng}));
      map.current=view;setReady(true);
    }).catch(()=>{if(mounted)setUnavailable(true);});
    return ()=>{mounted=false;map.current?.remove();map.current=undefined;};
  },[]);
  const lat=point?.latitude,lon=point?.longitude;
  useEffect(()=>{
    if(!ready||!map.current||!marker.current)return;
    if(lat===undefined||lon===undefined){marker.current.remove();return;}
    marker.current.setLatLng([lat,lon]).addTo(map.current);
    map.current.setView([lat,lon],Math.max(15,map.current.getZoom()));
  },[ready,lat,lon]);
  if(unavailable)return <p role="status">El mapa no está disponible. Puedes conservar el punto y escribir una referencia.</p>;
  return <div ref={container} className="parcel-picker-map" role="region" aria-label="Mapa para ubicar la parcela" />;
}
