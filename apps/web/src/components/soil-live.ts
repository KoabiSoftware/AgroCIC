"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./auth-provider";
import { supabase } from "@/lib/supabase";
import { createUuid } from "@/lib/uuid";

export function useSoilRevision(enabled = true, table:"soil_workspace_revision"|"professional_dashboard_revision"="soil_workspace_revision",refreshOnOnline=true) {
  const { scope } = useAuth();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled || !scope.userId) return;
    let timer:ReturnType<typeof setTimeout>|undefined;
    let connected=false;
    let subscribed=false;
    const refresh = () => {
      if(timer||!scope.isCurrent())return;
      timer=setTimeout(()=>{timer=undefined;if(scope.isCurrent())setRevision(value=>value+1);},200);
    };
    const client = supabase();
    const channel = client.channel(`${table}-${createUuid()}`).on("postgres_changes", {
      event: "*", schema: "public", table, filter: `user_id=eq.${scope.userId}`,
    }, refresh).subscribe(status => {
      subscribed=status==="SUBSCRIBED";
      if(!subscribed)return;
      if(connected||table==="professional_dashboard_revision")refresh();
      connected=true;
    });
    const onVisible=()=>{if(!document.hidden)refresh();};
    // Refresh the calendar window at midnight in Peru and fall back when the live channel drops.
    const day=()=>Math.floor((Date.now()-5*3600000)/86400000);
    let today=day();
    const fallback=table==="professional_dashboard_revision"?setInterval(()=>{
      if(!subscribed||today!==day())onVisible();
      today=day();
    },60000):undefined;
    document.addEventListener("visibilitychange",onVisible);
    if(refreshOnOnline)window.addEventListener("online", refresh);
    return () => {
      clearInterval(fallback);
      document.removeEventListener("visibilitychange",onVisible);
      if(timer)clearTimeout(timer);
      window.removeEventListener("online", refresh);
      void client.removeChannel(channel);
    };
  }, [enabled, scope, table, refreshOnOnline]);
  return revision;
}
