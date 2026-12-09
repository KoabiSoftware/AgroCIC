import type { SessionScope } from "./session-scope";
import type { ApiClient } from "./api";
import { ApiRequestError } from "./scoped-request";
import { offlineDownload, offlineFieldPath } from "./farmer-offline";

type Entry={data?:unknown; readAt:number; pending?:Promise<unknown>};
const scopes=new WeakMap<SessionScope,Map<string,Entry>>();
const freshFor=8_000;
const keepFor=120_000;

export function resourceKey(role:string|undefined,path:string) {
  return `${role??""}:${path}`;
}

export function cachedResource<T>(scope:SessionScope,key:string,keepStale=false):T|undefined {
  const entry=scopes.get(scope)?.get(key);
  return scope.isCurrent()&&entry&&(keepStale||Date.now()-entry.readAt<keepFor)?entry.data as T:undefined;
}

export function invalidateResource(scope:SessionScope,key:string,discard=false) {
  const entries=scopes.get(scope);
  if(discard){entries?.delete(key);return;}
  const previous=entries?.get(key);
  if(previous) entries?.set(key,{data:previous.data,readAt:Math.min(previous.readAt,Date.now()-freshFor)});
}

export function loadResource<T>(scope:SessionScope,client:Pick<ApiClient,"api">,key:string,path:string,force=false):Promise<T> {
  let entries=scopes.get(scope);
  if(!entries){entries=new Map();scopes.set(scope,entries);}
  const old=entries.get(key);
  if(!force&&old?.pending)return old.pending as Promise<T>;
  if(!force&&old&&Date.now()-old.readAt<freshFor&&scope.isCurrent())return Promise.resolve(old.data as T);
  const entry:Entry={data:old?.data,readAt:old?.readAt??0};
  entries.delete(key);
  entries.set(key,entry);
  if(entries.size>160)entries.delete(entries.keys().next().value!);
  const read=async()=>{
    if(typeof navigator!=="undefined"&&!navigator.onLine&&scope.userId&&(key.startsWith("farmer:")||key.startsWith("admin:")||key.startsWith("agronomist:"))&&offlineFieldPath(path)){
      if(scope.isCurrent()&&entry.data!==undefined)return entry.data as T;
      const downloaded=await offlineDownload<T>(scope.userId,path).catch(()=>undefined);
      if(scope.isCurrent()&&downloaded!==undefined)return downloaded;
      throw new Error("Conéctate para consultar esta información.");
    }
    return client.api<T>(path,{signal:AbortSignal.timeout(20_000)});
  };
  const pending=read().then(data=>{
    if(scope.isCurrent()&&entries.get(key)===entry){entry.data=data;entry.readAt=Date.now();}
    return data;
  }).catch(error=>{
    if(entries.get(key)===entry&&error instanceof ApiRequestError&&[401,403,404].includes(error.status))entries.delete(key);
    if(scope.isCurrent()&&error instanceof Error&&error.name==="AbortError")throw new Error("La consulta tardó demasiado. Vuelve a intentarlo.");
    throw error;
  }).finally(()=>{delete entry.pending;});
  entry.pending=pending;
  return pending;
}
