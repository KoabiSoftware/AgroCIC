"use client";

import { useEffect, useState } from "react";
import { useAuth, useApi } from "./auth-provider";
import { ErrorNotice, Modal, useResource } from "./workspace-ui";
import { supabase } from "@/lib/supabase";
import { createUuid } from "@/lib/uuid";

type Notice={id:string;title:string;body:string};
const dateTime=(date:string)=>Date.parse(`${date}T00:00:00-05:00`);

export function PremiumNotice() {
  const {profile,scope,refreshProfile}=useAuth();
  const {patch}=useApi();
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [dismissed,setDismissed]=useState<string>();
  const [error,setError]=useState("");
  const from=profile?.premium_from;
  const until=profile?.premium_until;
  const expiry=until?dateTime(until)+86_400_000:0;
  const id=expiry>Date.now()?profile?.premium_assignment_id:null;
  const result=useResource<{notice:Notice|null}>(id?`/me/premium-notice/${id}`:null,revision,true);
  useEffect(()=>{
    if(!scope.userId)return;
    const db=supabase();
    const refresh=()=>{
      if(!scope.isCurrent())return;
      void refreshProfile();
      setRevision(value=>value+1);
    };
    const channel=db.channel(`account-plan-${scope.userId}-${createUuid()}`).on("postgres_changes",{
      event:"*",schema:"public",table:"notifications",filter:`user_id=eq.${scope.userId}`,
    },event=>{if(event.new&&"target_type" in event.new&&event.new.target_type==="account_plan")refresh();})
      .subscribe(status=>{if(status==="SUBSCRIBED")refresh();});
    const onVisible=()=>{if(!document.hidden)refresh();};
    window.addEventListener("online",refresh);
    document.addEventListener("visibilitychange",onVisible);
    return ()=>{
      void db.removeChannel(channel);
      window.removeEventListener("online",refresh);
      document.removeEventListener("visibilitychange",onVisible);
    };
  },[scope,refreshProfile]);
  useEffect(()=>{
    if(!from||!expiry)return;
    let timer:ReturnType<typeof setTimeout>;
    const schedule=()=>{
      const next=[dateTime(from),expiry].find(value=>value>Date.now());
      if(next)timer=setTimeout(()=>{void refreshProfile();schedule();},Math.min(next-Date.now()+100,2_000_000_000));
    };
    schedule();
    return ()=>clearTimeout(timer);
  },[from,expiry,refreshProfile]);
  const notice=result.data?.notice;
  if(!notice||notice.id===dismissed)return null;
  const dismiss=async()=>{
    if(busy)return;
    setBusy(true);setError("");
    try {await patch(`/notifications/${notice.id}/read`,{});if(scope.isCurrent())setDismissed(notice.id);}
    catch(e){if(scope.isCurrent())setError(e instanceof Error?e.message:"No se pudo cerrar el aviso.");}
    finally{if(scope.isCurrent())setBusy(false);}
  };
  return <Modal title={notice.title} onClose={()=>void dismiss()}>
    <p>{notice.body}</p>
    {error&&<ErrorNotice message={error}/>}
    <div className="modal-actions"><button type="button" className="button button-green" disabled={busy} onClick={()=>void dismiss()}>Entendido</button></div>
  </Modal>;
}
