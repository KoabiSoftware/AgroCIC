"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./auth-provider";
import { supabase } from "@/lib/supabase";
import { createUuid } from "@/lib/uuid";

export function useSoilRevision(enabled = true, table:"soil_workspace_revision"|"professional_dashboard_revision"="soil_workspace_revision") {
  const { scope } = useAuth();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled || !scope.userId) return;
    let timer:ReturnType<typeof setTimeout>|undefined;
    let connected=false;
    const refresh = () => {
      if(timer||!scope.isCurrent())return;
      timer=setTimeout(()=>{timer=undefined;if(scope.isCurrent())setRevision(value=>value+1);},200);
    };
    const client = supabase();
    const channel = client.channel(`${table}-${createUuid()}`).on("postgres_changes", {
      event: "*", schema: "public", table, filter: `user_id=eq.${scope.userId}`,
    }, refresh).subscribe(status => {
      if(status!=="SUBSCRIBED")return;
      if(connected)refresh();
      connected=true;
    });
    window.addEventListener("online", refresh);
    return () => {
      if(timer)clearTimeout(timer);
      window.removeEventListener("online", refresh);
      void client.removeChannel(channel);
    };
  }, [enabled, scope, table]);
  return revision;
}
