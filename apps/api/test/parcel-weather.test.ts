import test from 'node:test';
import assert from 'node:assert/strict';
import { ParcelWeather } from '../src/parcel-weather';
import type { SupabaseFactory } from '../src/security';

function storage() {
 const rows=new Map<string,any>();
 const factory={
  admin:()=>({from:()=>({
   select:()=>({eq:(_field:string,key:string)=>({abortSignal:()=>({maybeSingle:async()=>({data:rows.get(key)})})})}),
   upsert:(row:{location:string;reading:unknown})=>({abortSignal:async()=>{rows.set(row.location,row);return {error:null};}}),
  })}),
 } as unknown as SupabaseFactory;
 return {factory,rows};
}

test('Concurrent weather queries share the request and preserve a reading across server instances',async()=>{
 const {factory,rows}=storage();
 let requests=0;
 const provider:typeof fetch=async()=>{
  requests++;
  return Response.json({current:{temperature_2m:24,precipitation:0},current_units:{temperature_2m:'°C'}});
 };
 const first=new ParcelWeather(factory,provider);
 const [one,two]=await Promise.all([first.read(-8.1,-79.02),first.read(-8.1,-79.02)]);
 assert.equal(requests,1);
 assert.equal(one.current.precipitation,0);
 assert.deepEqual(one,two);
 assert.equal(rows.size,1);
 const other=new ParcelWeather(factory,async()=>{throw new Error('should reuse the shared cache');});
 assert.deepEqual(await other.read(-8.1,-79.02),one);
});

test('The last valid reading is available during an outage and marked stale',async()=>{
 const {factory,rows}=storage();
 rows.set('-8.100,-79.020',{reading:{current:{temperature_2m:20},fetched_at:new Date(Date.now()-60*60_000).toISOString()}});
 let requests=0;
 const weather=new ParcelWeather(factory,async()=>{requests++;return new Response(null,{status:503});});
 const result=await weather.read(-8.1,-79.02);
 assert.equal(result.current.temperature_2m,20);
 assert.equal(result.stale,true);
 assert.equal(requests,2);
 assert.deepEqual(await weather.read(-8.1,-79.02),result);
 assert.equal(requests,2);
});

test('Invalid or expired readings are never returned as weather',async()=>{
 const {factory,rows}=storage();
 rows.set('-8.100,-79.020',{reading:{current:{temperature_2m:20},fetched_at:new Date(Date.now()-25*60*60_000).toISOString()}});
 const weather=new ParcelWeather(factory,async()=>Response.json({current:{temperature_2m:null}}));
 await assert.rejects(weather.read(-8.1,-79.02),{status:503});
 await assert.rejects(weather.read(-100,-79.02),{status:400});
});
