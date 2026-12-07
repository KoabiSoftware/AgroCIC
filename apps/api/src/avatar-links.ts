import type { SupabaseClient } from '@supabase/supabase-js';

const lifetimeSeconds=600;
const cached=new Map<string,{url:string;renewAt:number}>();

// Callers must check access to the avatar paths before signing or reading the cache.
export async function avatarLinks(db:SupabaseClient,paths:string[]) {
 const urls=new Map<string,string>(), missing:string[]=[];
 const now=Date.now();
 for(const path of new Set(paths)) {
  if(!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/.test(path)) continue;
  const entry=cached.get(path);
  if(entry && entry.renewAt>now) urls.set(path,entry.url);
  else missing.push(path);
 }
 const bucket=db.storage.from('agrocic-media');
 for(let offset=0;offset<missing.length;offset+=100) {
  const result=await bucket.createSignedUrls(missing.slice(offset,offset+100),lifetimeSeconds);
  for(const image of result.data??[]) {
   if(!image.path||!image.signedUrl)continue;
   urls.set(image.path,image.signedUrl);
   cached.set(image.path,{url:image.signedUrl,renewAt:now+(lifetimeSeconds-45)*1000});
  }
 }
 if(cached.size>1500) for(const path of cached.keys()) {
  if(cached.size<=1000)break;
  cached.delete(path);
 }
 return urls;
}
