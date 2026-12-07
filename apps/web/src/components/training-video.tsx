"use client";
import { useEffect, useRef, useState } from "react";
import { useApi } from "./auth-provider";
import { LearningCover, videoId } from "./learning-media";
import { ErrorNotice, Loading } from "./workspace-ui";

type Player={getCurrentTime:()=>number;getDuration:()=>number;getPlayerState:()=>number;destroy:()=>void};
type PlayerOptions={events:{onStateChange:(event:{data:number;target:Player})=>void;onError:()=>void;onReady:()=>void}};
type YoutubeWindow=Window & {YT?:{Player:new (element:HTMLIFrameElement,options:PlayerOptions)=>Player};onYouTubeIframeAPIReady?:()=>void};
let ready:Promise<void>|undefined;
function loadPlayer() {
  const browser=window as YoutubeWindow;
  if(browser.YT?.Player)return Promise.resolve();
  return ready??=new Promise<void>((resolve,reject)=>{
    const script=document.createElement("script");
    const timer=window.setTimeout(()=>{ready=undefined;script.remove();reject(new Error("No se pudo cargar el reproductor."));},12000);
    const previous=browser.onYouTubeIframeAPIReady;
    browser.onYouTubeIframeAPIReady=()=>{window.clearTimeout(timer);previous?.();resolve();};
    script.src="https://www.youtube.com/iframe_api";
    script.onerror=()=>{window.clearTimeout(timer);ready=undefined;script.remove();reject(new Error("No se pudo cargar el reproductor."));};
    document.head.append(script);
  });
}

export function TrainingVideo({id,url,title,image,initialFinished,initialMarked,onSeen}:{
  id:string;url:string;title:string;image?:string;initialFinished:boolean;initialMarked:boolean;onSeen:()=>void;
}) {
  const {post}=useApi();
  const frame=useRef<HTMLIFrameElement>(null);
  const [playing,setPlaying]=useState(false);
  const [readyPlayer,setReadyPlayer]=useState(false);
  const [finished,setFinished]=useState(initialFinished);
  const [marked,setMarked]=useState(initialMarked);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [embedError,setEmbedError]=useState("");
  const tracked=useRef(initialFinished);
  const video=videoId(url);
  useEffect(()=>{
    if(!playing || !video)return;
    let active=true, sending=false, endPending=false;
    let player:Player|undefined;
    const send=async(ended=false)=>{
      if(!active || tracked.current || !player)return;
      if(sending){endPending ||= ended;return;}
      const position=player.getCurrentTime(), duration=player.getDuration();
      if(!Number.isFinite(position) || !duration)return;
      sending=true;
      try {
        const result=await post<{finished:boolean}>(`/learning/courses/${id}/watch`,{youtube_url:url,position,duration,ended});
        if(active) {
          if(result.finished){tracked.current=true;setFinished(true);}
          setMessage(ended&&!result.finished?"Quedaron tramos pendientes. Reproduce el video desde el inicio sin adelantar.":"");
        }
      } catch {
        if(active)setMessage("No se pudo registrar el avance. Comprueba la conexión y vuelve a reproducir el video.");
      } finally {
        sending=false;
        if(endPending){endPending=false;void send(true);}
      }
    };
    void loadPlayer().then(()=>{
      const engine=(window as YoutubeWindow).YT;
      if(!active || !engine || !frame.current)return;
      frame.current.src=`https://www.youtube.com/embed/${video}?enablejsapi=1&autoplay=1&playsinline=1&fs=1&hl=es&origin=${encodeURIComponent(location.origin)}`;
      player=new engine.Player(frame.current,{events:{
        onReady:()=>{if(active)setReadyPlayer(true);},
        onStateChange:({data,target})=>{player=target;if(data===1||data===0)void send(data===0);},
        onError:()=>{if(active){setReadyPlayer(true);setEmbedError("Este video no está disponible dentro de AgroCIC. Usa el enlace externo o consulta al administrador.");}},
      }});
    }).catch(()=>{if(active){setReadyPlayer(true);setEmbedError("No se pudo cargar el reproductor.");}});
    const tick=window.setInterval(()=>{if(player?.getPlayerState()===1)void send();},2500);
    return ()=>{active=false;window.clearInterval(tick);player?.destroy();};
  },[playing,video,id,url,post]);
  if(!video)return null;
  return <>
    {playing ? <>
      {!readyPlayer && <Loading />}
      <div className="learning-video"><iframe ref={frame} className="learning-poster" title={`Reproductor: ${title}`}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        <a href={url} target="_blank" rel="noopener noreferrer">Abrir en YouTube</a></div>
    </> : <LearningCover url={url} title={title} image={image} onPlay={()=>setPlaying(true)} />}
    {embedError && <ErrorNotice message={embedError} />}
    {message && <p className="notice-small" role="status">{message}</p>}
    {marked ? <p className="badge badge-green">Visto</p> : <>
      {!finished && <p className="notice-small">Termina de ver el video aquí para poder marcarlo como visto.</p>}
      <button type="button" className="button button-green" disabled={!finished||busy} onClick={async()=>{
        setBusy(true);
        try {
          const result=await post<{points:number}>(`/learning/courses/${id}/seen`,{});
          setMarked(true);setMessage(result.points>0?`Ganaste ${result.points} puntos.`:"Capacitación marcada como vista.");onSeen();
        } catch(failure) {setMessage(failure instanceof Error?failure.message:"No se pudo guardar el resultado.");}
        finally {setBusy(false);}
      }}>Marcar como visto</button>
    </>}
  </>;
}
