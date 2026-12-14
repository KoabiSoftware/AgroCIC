"use client";

import {useEffect,useRef,useState} from "react";
import {ChevronLeft,ChevronRight,Expand,Pause,Play,X} from "lucide-react";

export function GuidePhotos({urls,title}:{urls:string[];title:string}){
 const [index,setIndex]=useState(0);
 const [paused,setPaused]=useState(false);
 const [hover,setHover]=useState(false);
 const [expanded,setExpanded]=useState(false);
 const touch=useRef<number|null>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const length=urls.length;
 const current=index%Math.max(1,length);
 useEffect(()=>{
   const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
   const check=()=>{if(motion.matches)setPaused(true);};
   check();motion.addEventListener("change",check);
   return ()=>motion.removeEventListener("change",check);
 },[]);
 useEffect(()=>{
   if(length<=1||hover||paused||expanded)return;
   const timer=window.setTimeout(()=>{if(!document.hidden)setIndex(i=>(i+1)%length);},4800);
   const visible=()=>{if(!document.hidden)setIndex(i=>(i+1)%length);};
   document.addEventListener("visibilitychange",visible);
   return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",visible);};
 },[length,hover,paused,expanded,index]);
 function step(n:number){setIndex(i=>(i+n+length)%length);}
 if(!length)return null;
 const controls=length>1&&<>
   <button type="button" aria-label="Foto anterior" onClick={()=>step(-1)}><ChevronLeft size={20}/></button>
   <span>{current+1} / {length}</span>
   <button type="button" aria-label="Foto siguiente" onClick={()=>step(1)}><ChevronRight size={20}/></button>
 </>;
 return <figure className="guide-slides" aria-label={"Fotos de "+title}
    onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)}
    onTouchStart={e=>touch.current=e.touches[0].clientX}
    onTouchEnd={e=>{if(touch.current==null)return;const dx=e.changedTouches[0].clientX-touch.current;
      if(Math.abs(dx)>45)step(dx<0?1:-1);touch.current=null;}}
    onKeyDown={e=>{if(e.key==="ArrowLeft")step(-1);if(e.key==="ArrowRight")step(1);}}>
   <div className="guide-track" style={{transform:"translateX(-"+current*100+"%)"}}>
     {urls.map((url,i)=><img key={url} src={url} alt={title+" · foto "+(i+1)} aria-hidden={i!==current} draggable={false}/>)}
   </div>
   <button type="button" className="guide-zoom" aria-label="Ampliar foto" onClick={()=>{setExpanded(true);dialog.current?.showModal();}}><Expand size={18}/></button>
   {length>1&&<figcaption>{controls}<button type="button" aria-label={paused?"Reproducir fotos":"Pausar fotos"} onClick={()=>setPaused(!paused)}>
     {paused?<Play size={16}/>:<Pause size={16}/>}</button></figcaption>}
   <dialog ref={dialog} aria-label="Foto completa" onClose={()=>setExpanded(false)} onKeyDown={e=>{if(e.key==="Escape")e.stopPropagation();}}>
     <img src={urls[current]} alt={title}/>
     <button type="button" aria-label="Cerrar foto" onClick={()=>dialog.current?.close()}><X size={21}/></button>
     {length>1&&<div>{controls}</div>}
   </dialog>
 </figure>;
}
