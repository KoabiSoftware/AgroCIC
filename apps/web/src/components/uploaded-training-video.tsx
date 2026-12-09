"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Play } from "lucide-react";
import { useApi } from "./auth-provider";
import { LearningCover } from "./learning-media";

export function UploadedTrainingVideo({id,path,title,image,initialFinished,initialMarked,onSeen}:{
  id:string;path:string;title:string;image?:string;initialFinished:boolean;initialMarked:boolean;onSeen:()=>void;
}) {
  const {api,post}=useApi();
  const player=useRef<HTMLVideoElement>(null);
  const [url,setUrl]=useState("");
  const [pending,setPending]=useState<"play"|"download"|"seen"|null>(null);
  const [finished,setFinished]=useState(initialFinished);
  const [marked,setMarked]=useState(initialMarked);
  const [message,setMessage]=useState("");

  useEffect(()=>{
    if(!url||finished)return;
    const element=player.current;
    if(!element)return;
    let active=true,sending=false,endPending=false;
    const send=async(ended=false)=>{
      if(!active||!Number.isFinite(element.duration)||element.duration<=0)return;
      if(sending){endPending||=ended;return;}
      sending=true;
      try{
        const result=await post<{finished:boolean}>(`/learning/courses/${id}/watch`,{
          video_path:path,position:element.currentTime,duration:element.duration,ended,
        });
        if(active){
          if(result.finished)setFinished(true);
          if(ended&&!result.finished)setMessage("Quedaron tramos pendientes. Reproduce el video desde el inicio sin adelantar.");
        }
      }catch{
        if(active)setMessage("No se pudo registrar el avance. Puedes descargar el video para verlo sin conexión.");
      }finally{
        sending=false;
        if(endPending){endPending=false;void send(true);}
      }
    };
    const play=()=>void send();
    const end=()=>void send(true);
    element.addEventListener("play",play);
    element.addEventListener("ended",end);
    const timer=window.setInterval(()=>{if(!element.paused&&!element.ended)void send();},2500);
    return ()=>{
      active=false;window.clearInterval(timer);
      element.removeEventListener("play",play);element.removeEventListener("ended",end);
    };
  },[url,finished,id,path,post]);

  async function openVideo(download:boolean) {
    setPending(download?"download":"play");
    setMessage("");
    try{
      const result=await api<{url:string}>(`/learning/courses/${id}/video${download?"?download=1":""}`);
      if(download)window.location.assign(result.url);
      else setUrl(result.url);
    }catch(error){setMessage((error as Error).message);}
    finally{setPending(null);}
  }
  async function markSeen() {
    setPending("seen");
    try{
      const result=await post<{points:number}>(`/learning/courses/${id}/seen`,{});
      setMarked(true);setMessage(result.points>0?`Ganaste ${result.points} puntos.`:"Capacitación marcada como vista.");
      onSeen();
    }catch(error){setMessage((error as Error).message);}
    finally{setPending(null);}
  }
  return <div className="learning-video">
    {url ? <video ref={player} src={url} controls playsInline preload="metadata" aria-label={title}
      onError={()=>{setUrl("");setMessage("No se pudo reproducir el video. Vuelve a cargarlo o descárgalo.");}}/>
      : <LearningCover image={image} title={title}/>}
    <div className="course-video-actions">
      {!url && <button className="button button-green" type="button" onClick={()=>void openVideo(false)} disabled={pending!==null}><Play size={17}/> {pending==="play"?"Cargando…":"Ver video"}</button>}
      <button className="button button-outline" type="button" onClick={()=>void openVideo(true)} disabled={pending!==null}><Download size={17}/> {pending==="download"?"Preparando descarga…":"Descargar para ver sin conexión"}</button>
    </div>
    {message && <p className="notice-small" role="status">{message}</p>}
    {marked ? <p className="badge badge-green">Visto</p> : finished
      ? <button type="button" className="button button-green" onClick={markSeen} disabled={pending!==null}>Marcar como visto</button>
      : <p className="notice-small">Para sumar puntos, termina de ver el video en AgroCIC con conexión.</p>}
  </div>;
}
