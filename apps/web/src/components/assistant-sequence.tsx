"use client";
import {Children,Fragment,isValidElement,createContext,useEffect,useState,type ReactNode,type ReactElement} from "react";

/** A local visual effect. It never contacts a server or a language model. */
export type ChatHistoryLine={side:"bot"|"farmer";text:string};
export const ApplyHistoryContext=createContext<((lines:ChatHistoryLine[])=>void)|null>(null);

export function TypingBubble(){
  return <div className="plan-chat-bubble bot plan-chat-typing" role="status" aria-label="Escribiendo"><i/><i/><i/><small>Escribiendo…</small></div>;
}

export function flattenChatMessages(children:ReactNode):ReactNode[]{
  return Children.toArray(children).flatMap(child=>
    isValidElement(child)&&child.type===Fragment
      ? flattenChatMessages((child as ReactElement<{children?:ReactNode}>).props.children)
      : [child]);
}

export function AssistantSequence({messages,onProgress}:{messages:ReactNode[];onProgress?:()=>void}){
  const total=messages.length;
  const [shown,setShown]=useState(0);
  const [phase,setPhase]=useState<"typing"|"pause">("typing");
  useEffect(()=>{
    if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){
      setShown(total);return;
    }
    if(shown>=total)return;
    const timer=window.setTimeout(()=>{
      if(phase==="pause")setPhase("typing");
      else {setShown(count=>Math.min(count+1,total));setPhase("pause");}
    },phase==="typing"?530:230);
    return ()=>window.clearTimeout(timer);
  },[shown,total,phase]);
  const typing=shown<total&&phase==="typing";
  useEffect(()=>{onProgress?.();},[shown,typing]);
  return <>
    {messages.slice(0,shown).map((message,index)=><Fragment key={index}>{message}</Fragment>)}
    {typing&&<TypingBubble/>}
  </>;
}
