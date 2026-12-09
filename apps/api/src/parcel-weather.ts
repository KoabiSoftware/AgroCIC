import { BadRequestException, Logger, ServiceUnavailableException } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import type { SupabaseFactory } from './security';

type WeatherReading = {
 source: 'Open-Meteo';
 attribution_url: string;
 fetched_at: string;
 current: Record<string,unknown>;
 units: Record<string,unknown>;
 timezone: string | null;
};

const freshFor=10*60_000;
const keepFor=24*60*60_000;
const unavailable='El clima no está disponible en este momento. Puedes seguir registrando tus labores.';

function hasTemperature(value:unknown):value is Record<string,unknown> {
 return typeof value==='object' && value!==null &&
  typeof (value as Record<string,unknown>).temperature_2m==='number' &&
  Number.isFinite((value as Record<string,unknown>).temperature_2m);
}

class ProviderError extends Error {
 constructor(readonly status:number){super(`HTTP ${status}`);}
}

export class ParcelWeather {
 private readonly readings=new Map<string,{reading:WeatherReading,retryAfter:number}>();
 private readonly requests=new Map<string,Promise<WeatherReading & {stale:boolean}>>();
 private readonly logger=new Logger('ParcelWeather');

 constructor(private readonly factory:SupabaseFactory,private readonly fetchWeather:typeof fetch=fetch){}

 async read(latitude:number,longitude:number) {
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180){
   throw new BadRequestException('Revisa la ubicación de tu parcela para consultar el clima.');
  }
  const coordinates={latitude:latitude.toFixed(3),longitude:longitude.toFixed(3)};
  const key=`${coordinates.latitude},${coordinates.longitude}`;
  const memory=this.readings.get(key);
  if(memory&&memory.retryAfter>Date.now()){
   return {...memory.reading,stale:Date.now()-Date.parse(memory.reading.fetched_at)>=freshFor};
  }
  const pending=this.requests.get(key);
  if(pending)return pending;
  const request=this.update(key,coordinates,memory?.reading);
  this.requests.set(key,request);
  try{return await request;}
  finally{this.requests.delete(key);}
 }

 private async update(key:string,coordinates:{latitude:string;longitude:string},cached?:WeatherReading){
  const stored=await this.readStored(key);
  const latest=[cached,stored].filter((reading):reading is WeatherReading=>!!reading&&
   hasTemperature(reading.current)&&Date.now()-Date.parse(reading.fetched_at)<keepFor)
   .sort((a,b)=>b.fetched_at.localeCompare(a.fetched_at))[0];
  if(latest&&Date.now()-Date.parse(latest.fetched_at)<freshFor){
   this.remember(key,latest,Date.parse(latest.fetched_at)+freshFor);
   return {...latest,stale:false};
  }
  try{
   const reading=await this.fetchReading(coordinates);
   this.remember(key,reading,Date.now()+freshFor);
   await this.writeStored(key,reading);
   return {...reading,stale:false};
  }catch(error){
   this.logger.warn(`Open-Meteo no respondió con una lectura válida (${error instanceof ProviderError?error.status:'red o respuesta inválida'}).`);
   if(latest){
    this.remember(key,latest,Math.min(Date.now()+45_000,Date.parse(latest.fetched_at)+keepFor));
    return {...latest,stale:true};
   }
   throw new ServiceUnavailableException(unavailable);
  }
 }

 private remember(key:string,reading:WeatherReading,retryAfter:number){
  this.readings.delete(key);
  if(this.readings.size>=1000)this.readings.delete(this.readings.keys().next().value!);
  this.readings.set(key,{reading,retryAfter});
 }

 private async fetchReading(coordinates:{latitude:string;longitude:string}):Promise<WeatherReading>{
  const apiKey=process.env.OPEN_METEO_API_KEY;
  const query=new URLSearchParams({...coordinates,
   current:'temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m',
   timezone:'auto',forecast_days:'1',...(apiKey?{apikey:apiKey}:{}),
  });
  const host=apiKey?'customer-api.open-meteo.com':'api.open-meteo.com';
  const read=async()=>{
   const response=await this.fetchWeather(`https://${host}/v1/forecast?${query}`,{signal:AbortSignal.timeout(4500)});
   if(!response.ok){await response.body?.cancel();throw new ProviderError(response.status);}
   return await response.json() as Record<string,unknown>;
  };
  let data:Record<string,unknown>;
  try{data=await read();}
  catch(error){
   if(error instanceof ProviderError&&error.status<500&&error.status!==408)throw error;
   await sleep(300);
   data=await read();
  }
  if(!hasTemperature(data.current))throw new Error('Invalid weather reading');
  return {source:'Open-Meteo',attribution_url:'https://open-meteo.com/',fetched_at:new Date().toISOString(),
   current:data.current,units:(data.current_units??{}) as Record<string,unknown>,
   timezone:typeof data.timezone==='string'?data.timezone:null};
 }

 private async readStored(key:string){
  try{
   const {data}=await this.factory.admin().from('parcel_weather_readings').select('reading')
    .eq('location',key).abortSignal(AbortSignal.timeout(2000)).maybeSingle<{reading:WeatherReading}>();
   return data?.reading;
  }catch{return undefined;}
 }

 private async writeStored(key:string,reading:WeatherReading){
  try{
   await this.factory.admin().from('parcel_weather_readings').upsert({location:key,reading})
    .abortSignal(AbortSignal.timeout(2000));
  }catch{/* The current reading still works with in-memory storage. */}
 }
}
