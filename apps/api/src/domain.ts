import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException, ServiceUnavailableException, Inject } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PostgrestError } from '@supabase/supabase-js';
import sharp from 'sharp';
import { AuthRequest, SupabaseFactory } from './security';
import { ActivityDto, CreateCropDto, ReportDto } from './dto';

type DbResult<T=any> = {data:T | null; error:PostgrestError | {message:string;code?:string} | null};
export function unwrap<T>(result:DbResult<T>):T {
 if (result.error) {
  const code=result.error.code;
  if (code==='42501') throw new ForbiddenException('No tienes permiso para acceder o modificar este registro.');
  if (code==='23505') throw new ConflictException('El registro ya existe o este identificador pertenece a otro contenido.');
  if (code==='PGRST116' || code==='P0002') throw new NotFoundException('Registro no encontrado.');
  if (code==='23514' || code==='23503' || code==='23502' || code==='22023' || code==='22007' || code==='22P02') throw new BadRequestException('Los datos o el cambio de estado no son válidos para este registro.');
  throw new ServiceUnavailableException('No se pudo completar la operación. Verifica la conexión y las migraciones de Supabase.');
 }
 return result.data as T;
}
export function csvCell(value:unknown): string {
 let text=typeof value==='object'?JSON.stringify(value):String(value ?? '');
 // Spreadsheet formula injection protection, including initial whitespace.
 if (/^[\s\t\r\n]*[=+\-@]/.test(text)) text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
}
export function observationGuidance(report:Record<string,any>) {
 const base=['Conserva la fecha, una descripción y fotos claras de la planta y de la zona observada.','Compara lo que observaste con tus registros anteriores y anota si el cambio se extiende.'];
 return {
  source:'rules',status:'unconfirmed',
  summary:report.kind==='visit'?'Tu visita quedó registrada. Los reportes abiertos mantienen su seguimiento.':'La causa aún no está confirmada. Estas acciones ayudan a reunir contexto para una revisión.',
  actions:report.kind==='visit'?['Continúa el seguimiento habitual y registra los cambios que observes.']: [...base,'Solicita revisión agronómica si necesitas interpretar el problema.'],
  needs_review:report.kind!=='visit',
 };
}
@Injectable()
export class DomainService {
 private readonly weatherCache=new Map<string,{expires:number,data:Record<string,unknown>}>();
 constructor(@Inject(SupabaseFactory) private readonly factory:SupabaseFactory) {}
 async crop(ctx:AuthRequest,id:string) {
  return unwrap<any>(await ctx.db.from('crops').select('*,crop_type:crop_types(*)').eq('id',id).single());
 }
 async ownCrop(ctx:AuthRequest,id:string) {
  const crop=await this.crop(ctx,id);
  if(crop.owner_id!==ctx.user.id || crop.archived_at) throw new ForbiddenException('El cultivo debe ser tuyo y estar activo.');
  return crop;
 }
 async crops(ctx:AuthRequest,ownOnly=false) {
  const query=ctx.db.from('crops').select('*,crop_type:crop_types(*)').is('archived_at',null);
  if(ownOnly) query.eq('owner_id',ctx.user.id);
  return unwrap(await query.order('created_at',{ascending:false}).limit(500));
 }
  async createCrop(ctx:AuthRequest,dto:CreateCropDto) {
   if((dto.latitude==null)!==(dto.longitude==null)) throw new BadRequestException('Latitud y longitud deben guardarse juntas.');
   // Existing installations use a STABLE RLS helper that cannot see a row inserted
   // by the same statement's RETURNING clause. Commit a minimal insert first,
   // then read it through the same authenticated client and unchanged policies.
   const id=randomUUID();
   unwrap(await ctx.db.from('crops').insert({...dto,id,owner_id:ctx.user.id}));
   return this.crop(ctx,id);
  }
 async summary(ctx:AuthRequest,id:string) {
  const crop=await this.crop(ctx,id);
  const result=await Promise.all([
   ctx.db.from('tasks').select('*').eq('crop_id',id).in('status',['pending','partial']).order('due_at',{ascending:true,nullsFirst:false}).limit(10),
   ctx.db.from('reports').select('*').eq('crop_id',id).order('observed_at',{ascending:false}).limit(10),
   ctx.db.from('activities').select('*').eq('crop_id',id).order('performed_at',{ascending:false}).limit(10),
   ctx.db.from('plans').select('*').eq('crop_id',id).order('created_at',{ascending:false}).limit(1)
  ]);
  const needed=[['Ubicación',!!crop.location_label],['Superficie',crop.area_ha>0],['Etapa',crop.stage!=='unknown'],['Variedad',!!crop.variety],['Fecha de siembra',!!crop.planted_at]] as const;
  return {crop,tasks:unwrap(result[0]),reports:unwrap(result[1]),activities:unwrap(result[2]),latest_plan:unwrap<any[]>(result[3])[0]??null,information:{completed:needed.filter(x=>x[1]).length,total:needed.length,missing:needed.filter(x=>!x[1]).map(x=>x[0])}};
 }
 async listCrop(ctx:AuthRequest,table:string,id:string,order:string) {
  await this.crop(ctx,id);
  return unwrap(await ctx.db.from(table).select('*').eq('crop_id',id).order(order,{ascending:false}).limit(500));
 }
 async createReport(ctx:AuthRequest,id:string,dto:ReportDto) {
  await this.ownCrop(ctx,id);
  return unwrap(await ctx.db.rpc('create_report',{p_crop_id:id,p_payload:dto}));
 }
 async guidance(ctx:AuthRequest,id:string) {
  const report=await this.row(ctx,'reports',id);
  const crop=await this.crop(ctx,report.crop_id);
  const rules=unwrap<any[]>(await ctx.db.from('agronomic_rules').select('id,title,body,version').eq('active',true).or(`crop_type_id.is.null,crop_type_id.eq.${crop.crop_type_id}`).limit(5));
  const guidance=observationGuidance(report);
  return {...guidance,context:rules.map(r=>({id:r.id,title:r.title,body:r.body,version:r.version}))};
 }
 async recordActivity(ctx:AuthRequest,id:string,dto:ActivityDto) {
  await this.ownCrop(ctx,id);
  if(new Date(dto.performed_at).getTime()>Date.now()+5*60000) throw new BadRequestException('Una labor realizada no puede estar en el futuro.');
  return unwrap(await ctx.db.rpc('record_activity',{p_crop_id:id,p_payload:dto}));
 }
 async row(ctx:AuthRequest,table:string,id:string) {return unwrap<any>(await ctx.db.from(table).select('*').eq('id',id).single());}
 async updateOwned(ctx:AuthRequest,table:string,id:string,patch:Record<string,unknown>) {
  const row=await this.row(ctx,table,id);
  if(row.owner_id!==ctx.user.id) throw new ForbiddenException('Sólo puedes modificar tus propios registros.');
  if(table==='reports' && row.status!=='saved') throw new ConflictException('Conservamos el reporte enviado a revisión. Crea una observación nueva para añadir cambios.');
  if(table==='plans' && !['draft','changes_requested'].includes(row.status)) throw new ConflictException('Sólo se editan borradores o planes con cambios solicitados.');
  if(Object.keys(patch).length===0) throw new BadRequestException('No hay cambios para guardar.');
  if(table!=='crops') await this.ownCrop(ctx,row.crop_id);
  return unwrap(await ctx.db.from(table).update(patch).eq('id',id).eq('owner_id',ctx.user.id).select('*').single());
 }
 async upload(ctx:AuthRequest,file:Express.Multer.File|undefined,cropId?:string) {
  if(!file) throw new BadRequestException('Adjunta un archivo.');
  if(cropId) await this.ownCrop(ctx,cropId);
  let buffer:Buffer; let mime:string; let ext:string;
  if(file.mimetype==='application/pdf') {
   if(file.buffer.subarray(0,5).toString()!=='%PDF-') throw new BadRequestException('El archivo no contiene un PDF válido.');
   buffer=file.buffer;mime='application/pdf';ext='pdf';
  } else {
   if(!['image/jpeg','image/png','image/webp','image/heic','image/heif'].includes(file.mimetype)) throw new BadRequestException('Usa JPG, PNG, WebP o PDF.');
   try {buffer=await sharp(file.buffer,{limitInputPixels:40000000}).rotate().resize({width:1920,height:1920,fit:'inside',withoutEnlargement:true}).webp({quality:84}).toBuffer();}
   catch {throw new BadRequestException('No se pudo procesar la imagen. Usa JPG, PNG o WebP.');}
   mime='image/webp';ext='webp';
  }
  const path=`${ctx.user.id}/${randomUUID()}.${ext}`;
  const bucket=ctx.db.storage.from('agrocic-media');
  const uploaded=await bucket.upload(path,buffer,{contentType:mime,upsert:false,cacheControl:'3600'});
  if(uploaded.error) throw new ServiceUnavailableException('No se pudo guardar el archivo. Comprueba Storage y vuelve a intentarlo.');
  const saved=await ctx.db.from('media_files').insert({path,owner_id:ctx.user.id,crop_id:cropId??null,mime_type:mime,size_bytes:buffer.length});
  if(saved.error) {await bucket.remove([path]);unwrap(saved);}
  const signed=await bucket.createSignedUrl(path,600);
  if(signed.error) throw new ServiceUnavailableException('Archivo guardado, pero no se pudo generar su vista. Vuelve a cargar la pantalla.');
  return {path,signed_url:signed.data.signedUrl};
 }
 async signedUrl(ctx:AuthRequest,path:string) {
  if(!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|pdf)$/.test(path)) throw new BadRequestException('Ruta de archivo inválida.');
  unwrap(await ctx.db.from('media_files').select('path').eq('path',path).single());
  const result=await ctx.db.storage.from('agrocic-media').createSignedUrl(path,600);
  if(result.error) throw new ForbiddenException('No se pudo abrir el archivo.');
  return {path,signed_url:result.data.signedUrl};
 }
 async progress(ctx:AuthRequest) {
  const values=await Promise.all([
   ctx.db.from('crops').select('id',{count:'exact',head:true}).eq('owner_id',ctx.user.id),
   ctx.db.from('reports').select('id',{count:'exact',head:true}).eq('owner_id',ctx.user.id),
   ctx.db.from('activities').select('id',{count:'exact',head:true}).eq('owner_id',ctx.user.id),
   ctx.db.from('lesson_progress').select('lesson_id',{count:'exact',head:true}).eq('user_id',ctx.user.id)
  ]);
  values.forEach(value => unwrap<any>(value));
  const definitions=[['first_crop','Tu primer cultivo','Registra una parcela y su cultivo.',10],['first_report','Una observación con contexto','Guarda tu primera observación.',30],['first_activity','Tu primera labor','Registra una labor realizada.',20],['first_lesson','Aprender para cuidar','Completa una lección.',10]] as const;
  const challenges=definitions.map((x,i)=>({id:x[0],title:x[1],description:x[2],points:x[3],completed:(values[i].count??0)>0}));
  const completed=challenges.filter(c=>c.completed).length;
  return {points:challenges.filter(c=>c.completed).reduce((v,c)=>v+c.points,0),completed_challenges:completed,total_challenges:challenges.length,challenges,badges:completed? [{id:completed===4?'connected_grower':'first_steps',title:completed===4?'Cultivo conectado':'Primeros pasos',earned:true}]:[]};
 }
 async export(ctx:AuthRequest,id:string) {
  const crop=await this.crop(ctx,id);
  const all=async(table:string,order:string)=>{
   const rows:any[]=[];
   for(let offset=0;;offset+=1000){
    const page=unwrap<any[]>(await ctx.db.from(table).select('*').eq('crop_id',id).order(order,{ascending:false}).order('id').range(offset,offset+999));
    rows.push(...page);if(page.length<1000) return rows;
   }
  };
  const [activities,reports]=await Promise.all([all('activities','performed_at'),all('reports','observed_at')]);
  const rows=[['tipo','cultivo','parcela','fecha','título','estado','notas'],
   ...(activities as any[]).map(a=>['labor',(crop.crop_type?.name??'Cultivo'),crop.name,a.performed_at,a.title,a.status,a.notes]),
   ...(reports as any[]).map(a=>['reporte',(crop.crop_type?.name??'Cultivo'),crop.name,a.observed_at,a.title,a.status,a.notes])];
  return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
 }
 async weather(ctx:AuthRequest,id:string) {
  const crop=await this.crop(ctx,id);
  if(crop.latitude==null || crop.longitude==null) throw new BadRequestException('Añade la ubicación de tu parcela para consultar el clima.');
  const cacheKey=`${Number(crop.latitude).toFixed(3)},${Number(crop.longitude).toFixed(3)}`;
  const cached=this.weatherCache.get(cacheKey);
  if(cached && cached.expires>Date.now()) return cached.data;
  const query=new URLSearchParams({latitude:String(crop.latitude),longitude:String(crop.longitude),current:'temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m',timezone:'auto',forecast_days:'1'});
  try {
   const response=await fetch(`https://api.open-meteo.com/v1/forecast?${query}`,{signal:AbortSignal.timeout(8000)});
   if(!response.ok) throw new Error('weather unavailable');
   const data=await response.json() as Record<string,unknown>;
   const result={source:'Open-Meteo',attribution_url:'https://open-meteo.com/',fetched_at:new Date().toISOString(),current:data.current,units:data.current_units,timezone:data.timezone};
   if(this.weatherCache.size>=1000) this.weatherCache.clear();
   this.weatherCache.set(cacheKey,{expires:Date.now()+10*60*1000,data:result});
   return result;
  } catch {throw new ServiceUnavailableException('El clima no está disponible en este momento. Tus registros siguen disponibles.');}
 }
 async deleteAccount(ctx:AuthRequest) {
  // Reject incomplete cleanup; never return success before Auth deletion succeeds.
  const admin=this.factory.admin();
  if(ctx.role==='admin') {
   const admins=await ctx.db.from('profiles').select('id',{count:'exact',head:true}).eq('role','admin');
   unwrap(admins);
   if((admins.count??0)<=1) throw new ConflictException('Asigna otro administrador antes de eliminar tu cuenta.');
  }
  for(let offset=0;;offset+=1000){
   const files=unwrap<any[]>(await ctx.db.from('media_files').select('path').eq('owner_id',ctx.user.id).order('path').range(offset,offset+999));
   for(let i=0;i<files.length;i+=100){
    const result=await admin.storage.from('agrocic-media').remove(files.slice(i,i+100).map(f=>f.path));
    if(result.error) throw new ServiceUnavailableException('No se pudieron eliminar todos los archivos. Inténtalo de nuevo.');
   }
   if(files.length<1000) break;
  }
  const {error}=await admin.auth.admin.deleteUser(ctx.user.id);
  if(error) throw new ServiceUnavailableException('No se pudo eliminar la cuenta. Inténtalo de nuevo.');
  return {deleted:true};
 }
}
