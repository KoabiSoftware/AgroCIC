"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { configured, supabase } from "@/lib/supabase";
import { createApiClient, ApiClient } from "@/lib/api";
import { sessionBoundary, SessionScope } from "@/lib/session-scope";
import type { Profile } from "@/lib/types";
import { offlineDownload } from "@/lib/farmer-offline";

type Context = {
  session: Session | null;
  scope: SessionScope;
  client: ApiClient;
  profile: Profile | null;
  loading: boolean;
  error: string;
  configured: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};
const initialScope = sessionBoundary.current();
const AuthContext = createContext<Context>({
  session: null,
  scope: initialScope,
  client: createApiClient(initialScope),
  profile: null,
  loading: true,
  error: "",
  configured,
  refreshProfile: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null),
    [scope, setScope] = useState(initialScope),
    [profile, setProfile] = useState<Profile | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const mounted = useRef(false);
  const client = useMemo(() => createApiClient(scope), [scope]);
  const refreshProfile = useCallback(async () => {
    if (!scope.userId || !scope.isCurrent()) return;
    try {
      const offline = !navigator.onLine ? await offlineDownload<Profile>(scope.userId,"/me").catch(()=>undefined) : undefined;
      const value = offline?.id === scope.userId ? offline : await client.api<Profile>("/me");
      if (mounted.current && scope.isCurrent() && value.id === scope.userId) {
        setProfile(value);
        setError("");
      }
    } catch (e) {
      if (mounted.current && scope.isCurrent()) setError((e as Error).message);
    }
  }, [scope, client]);

  useEffect(() => {
    mounted.current = true;
    if (!configured) {
      setLoading(false);
      return () => {
        mounted.current = false;
      };
    }
    let active = true,
      authEventVersion = 0;
    const applySession = (next: Session | null) => {
      if (!active) return;
      const previous = sessionBoundary.current(),
        nextScope = sessionBoundary.transition(next?.user.id ?? null);
      if (previous !== nextScope) {
        setProfile(null);
        setError("");
      }
      setScope(nextScope);
      setSession(next);
      setLoading(false);
    };
    const { data } = supabase().auth.onAuthStateChange((_event, next) => {
      authEventVersion += 1;
      applySession(next);
    });
    const startedAt = authEventVersion;
    supabase()
      .auth.getSession()
      .then(({ data, error }) => {
        if (!active || startedAt !== authEventVersion) return;
        applySession(data.session);
        if (error) setError(error.message);
      })
      .catch((e) => {
        if (active && startedAt === authEventVersion) {
          setError(e.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
      mounted.current = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!scope.userId)return;
    const reload=()=>{void refreshProfile();};
    // Fetch the active profile with the same authenticated RPC as /me, without waiting for avatar signing.
    if (navigator.onLine) {
      void (async()=>{
        try {
          const {data}=await supabase().rpc("my_account_profile");
          if(!mounted.current || !scope.isCurrent())return;
          if(data?.id===scope.userId){
            setProfile(data);
            setError("");
            if(!data.avatar_path)return;
          }
        } catch { /* Use the API's error handling and recovery below. */ }
        if(mounted.current && scope.isCurrent())reload();
      })();
    } else reload();
    window.addEventListener("online",reload);
    return ()=>window.removeEventListener("online",reload);
  }, [scope, refreshProfile]);

  useEffect(()=>{
    if(!scope.userId || scope.userId!==profile?.id)return;
    let last=0;
    const record=()=>{
      if(!scope.isCurrent()||document.hidden||!navigator.onLine||Date.now()-last<60000)return;
      last=Date.now();
      void supabase().rpc("record_account_visit").then(({error})=>{if(error)last=0;},()=>{last=0;});
    };
    const events=["pointerdown","keydown","online","pageshow","focus"];
    events.forEach(event=>window.addEventListener(event,record));
    record();
    return ()=>events.forEach(event=>window.removeEventListener(event,record));
  },[scope,profile?.id]);

  const signOut = useCallback(async () => {
    if (!scope.isCurrent()) return;
    const result = await supabase().auth.getSession();
    if (!scope.isCurrent() || result.data.session?.user.id !== scope.userId)
      return;
    const { error } = await supabase().auth.signOut();
    if (error) throw error;
    // SIGNED_OUT handles state synchronously; do not clear a subsequent account here.
  }, [scope]);

  // A profile is never rendered with another account, even before effect cleanup runs.
  const visibleProfile =
    profile?.id === session?.user.id && scope.isCurrent() ? profile : null;
  return (
    <AuthContext.Provider
      value={{
        session,
        scope,
        client,
        profile: visibleProfile,
        loading,
        error,
        configured,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
export const useApi = () => useAuth().client;
