import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, ServiceUnavailableException, Inject } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type { PostgrestError } from '@supabase/supabase-js';
import sharp from 'sharp';
import { AuthRequest, SupabaseFactory } from './security';
import { ActivityDto, CreateCropDto, ReportDto } from './dto';
import { ParcelWeather } from './parcel-weather';

type DbResult<T=any> = {data:T | null; error:PostgrestError | {message:string;code?:string} | null};
const databaseLogger = new Logger('Supabase');
export function unwrap<T>(result:DbResult<T>):T {
 if (result.error) {
  const error=result.error;
  const code=error.code;
  if (code==='P0001' && 'details' in error && error.details==='TASK_RESULT_REQUIRED') throw new BadRequestException({code:error.details,message:error.message});
  if (code==='P0001' && 'details' in error && /^(PARCEL_LIMIT_PENDING|PARCEL_LIMIT_REACHED|MESSAGE_LIMIT_PENDING|REWARD_LEVEL_REQUIRED|REWARD_PRICE_CHANGED|INSUFFICIENT_COINS)$/.test(error.details ?? '')) throw new ConflictException({code:error.details,message:error.message});
  if (code==='42501') throw new ForbiddenException('No tienes permiso para acceder o modificar este registro.');
  if (code==='23505') throw new ConflictException('El registro ya existe o este identificador pertenece a otro contenido.');
  if (code==='PGRST116' || code==='P0002') throw new NotFoundException('Registro no encontrado.');
  if (code==='23514' || code==='23503' || code==='23502' || code==='22023' || code==='22007' || code==='22P02') throw new BadRequestException('Los datos o el cambio de estado no son válidos para este registro.');
  databaseLogger.error({ event: 'database_unavailable', error });
  throw new ServiceUnavailableException('No se pudo completar la operación. Verifica la conexión y las migraciones de Supabase.', { cause: error });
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
function reportWithPhotos(report:Record<string,any>):Record<string,any> & {photo_paths:string[]} {
 const {report_photos, ...record}=report;
 const ordered=(report_photos ?? []).sort((a:any,b:any)=>a.created_at.localeCompare(b.created_at));
 return {...record,photo_paths:[...new Set<string>([...(record.photo_paths ?? []),...ordered.map((entry:any)=>entry.path)])]};
}
function cropInformation(crop:{location_label?:string;area_ha?:number;stage:string;variety?:string;planted_at?:string}) {
 const needed=[['Ubicación',!!crop.location_label],['Superficie',(crop.area_ha??0)>0],['Etapa',crop.stage!=='unknown'],['Variedad',!!crop.variety],['Fecha de siembra',!!crop.planted_at]] as const;
 const missing=needed.filter(([,provided])=>!provided).map(([name])=>name);
 return {completed:needed.length-missing.length,total:needed.length,missing};
}
@Injectable()
export class DomainService {
 private readonly parcelWeather:ParcelWeather;
 constructor(@Inject(SupabaseFactory) private readonly factory:SupabaseFactory) {this.parcelWeather=new ParcelWeather(factory);}
 async crop(ctx:AuthRequest,id:string) {
  return unwrap<any>(await ctx.db.from('crops').select('*,crop_type:crop_types(*)').eq('id',id).single());
 }
 async ownCrop(ctx:AuthRequest,id:string) {
  const crop=await this.crop(ctx,id);
  if(crop.owner_id!==ctx.user.id || crop.archived_at) throw new ForbiddenException('El cultivo debe ser tuyo y estar activo.');
  return crop;
 }
 async deleteCrop(ctx:AuthRequest,id:string) {
  const deleted=unwrap(await this.factory.admin().from('crops').delete()
   .eq('id',id).eq('owner_id',ctx.user.id).select('id').maybeSingle());
  if(!deleted) throw new NotFoundException('No se encontró esa parcela en tu cuenta.');
  return {deleted:true};
 }
 async crops(ctx:AuthRequest,ownOnly=false) {
  const table=ctx.db.from('crops');
  if(!ownOnly)return unwrap(await table.select('*,crop_type:crop_types(*)')
    .is('archived_at',null).order('created_at',{ascending:false}).limit(500));
  const crops=unwrap(await table.select('*,crop_type:crop_types(*),plan_preview:plans(*)')
    .eq('owner_id',ctx.user.id).is('archived_at',null).order('created_at',{ascending:false}).limit(500)
    .order('updated_at',{referencedTable:'plan_preview',ascending:false})
    .order('id',{referencedTable:'plan_preview',ascending:false}).limit(1,{referencedTable:'plan_preview'}));
  return crops.map(({plan_preview,...crop})=>({...crop,information:cropInformation(crop),latest_plan:plan_preview?.[0]??null}));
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
   ctx.db.from('tasks').select('*').eq('crop_id',id).not('field_rule_id','is',null).eq('field_obsolete',false)
     .in('status',['pending','partial']).order('due_at',{ascending:true,nullsFirst:false}).limit(10),
   ctx.db.from('reports').select('*').eq('crop_id',id).order('observed_at',{ascending:false}).limit(10),
   ctx.db.from('activities').select('*').eq('crop_id',id).order('performed_at',{ascending:false}).limit(10),
   ctx.db.from('plans').select('*').eq('crop_id',id).order('created_at',{ascending:false}).limit(1)
  ]);
  return {crop,tasks:unwrap(result[0]),reports:unwrap(result[1]),activities:unwrap(result[2]),latest_plan:unwrap<any[]>(result[3])[0]??null,information:cropInformation(crop)};
 }
 async listCrop(ctx:AuthRequest,table:string,id:string,order:string,before?:string) {
  await this.crop(ctx,id);
  const query=ctx.db.from(table).select(table==='reports' ? '*,report_photos(path,created_at)' : '*').eq('crop_id',id);
  if(table==='reports' && before) {
   const cursor=unwrap<{id:string;observed_at:string}>(await ctx.db.from('reports').select('id,observed_at').eq('crop_id',id).eq('id',before).single());
   query.or(`observed_at.lt.${cursor.observed_at},and(observed_at.eq.${cursor.observed_at},id.lt.${cursor.id})`);
  }
  const rows=unwrap<any[]>(await query.order(order,{ascending:false}).order('id',{ascending:false}).limit(500));
  return table==='reports' ? rows.map(reportWithPhotos) : rows;
 }
 async report(ctx:AuthRequest,id:string) {
  const report=unwrap<any>(await ctx.db.from('reports').select('*,crop:crops(name),report_photos(path,created_at)').eq('id',id).single());
  return reportWithPhotos(report);
 }
 async reportPhoto(ctx:AuthRequest,id:string,photoId:string,file:Express.Multer.File|undefined) {
  const report=await this.row(ctx,'reports',id);
  if(report.owner_id!==ctx.user.id) throw new ForbiddenException('Sólo puedes añadir fotos a tu observación.');
  await this.ownCrop(ctx,report.crop_id);
  if(!file || file.mimetype==='application/pdf') throw new BadRequestException('Adjunta una fotografía.');
  const hash=createHash('sha256').update(`${id}:${photoId}`).digest('hex');
  const objectId=`${hash.slice(0,8)}-${hash.slice(8,12)}-${hash.slice(12,16)}-${hash.slice(16,20)}-${hash.slice(20,32)}`;
  const path=`${ctx.user.id}/${objectId}.webp`;
  const existing=unwrap(await ctx.db.from('media_files').select('path').eq('path',path).maybeSingle());
  if(!existing){
   if(report.status!=='saved') throw new ConflictException('Añade la foto como seguimiento de este reporte.');
   await this.upload(ctx,file,report.crop_id,objectId);
  }
  unwrap(await ctx.db.rpc('attach_report_photo',{p_report_id:id,p_path:path}));
  return {path};
 }
 async createReport(ctx:AuthRequest,id:string,dto:ReportDto) {
  await this.ownCrop(ctx,id);
  const report=unwrap(await ctx.db.rpc('create_report',{p_crop_id:id,p_payload:dto}));
  if(dto.kind!=='visit') await this.refreshAgenda(ctx,id);
  return report;
 }
 async guidance(ctx:AuthRequest,id:string) {
  const report=await this.row(ctx,'reports',id);
  const crop=await this.crop(ctx,report.crop_id);
  const selection='id,title,observed_at,notes,kind,details';
  const older=new Date(new Date(report.observed_at).getTime()-366*86400000).toISOString();
  const guide=report.details?.library_entry_id;
  const history=ctx.db.from('reports').select(selection).eq('crop_id',report.crop_id)
    .lt('observed_at',report.observed_at).gte('observed_at',older);
  if(guide) history.eq('details->>library_entry_id',guide);
  else history.eq('kind',report.kind);
  const [guides,past,linked]=await Promise.all([
   ctx.db.from('agronomic_rules').select('id,title,body,version').eq('active',true).or(`crop_type_id.is.null,crop_type_id.eq.${crop.crop_type_id}`).limit(5),
   history.order('observed_at',{ascending:false}).limit(guide ? 5 : 150),
   ctx.db.from('reports').select(selection).eq('crop_id',report.crop_id).eq('details->>parent_report_id',id).order('observed_at',{ascending:false}).limit(50),
  ]);
  const antecedents=unwrap<any[]>(past).filter(row=>{
   const symptom=report.details?.symptom;
   const condition=report.details?.soil_condition;
   const issue=report.details?.incident_type;
   const color=report.details?.leaf_color;
   if(guide) return row.details?.library_entry_id===guide;
   if(issue && issue!=='other') return row.details?.incident_type===issue;
   return symptom && symptom!=='unknown' ? row.details?.symptom===symptom
     : color ? row.details?.leaf_color===color
       : condition && condition!=='unknown' ? row.details?.soil_condition===condition : false;
  }).slice(0,5);
  if(report.details?.parent_report_id && !antecedents.some(row=>row.id===report.details.parent_report_id)) {
   const parent=unwrap<any>(await ctx.db.from('reports').select(selection).eq('id',report.details.parent_report_id).eq('crop_id',report.crop_id).maybeSingle());
   if(parent) antecedents.unshift(parent);
  }
  const guidance=observationGuidance(report);
  const earlier=antecedents.find(row=>row.details?.sector);
  if(earlier) guidance.actions.unshift(`¿Ocurrió también en el sector o planta que registraste como «${String(earlier.details.sector).slice(0,120)}», o en otro lugar?`);
  else if(antecedents.length) guidance.actions.unshift('Vemos una señal parecida en tu historial. ¿Cambió desde entonces o sigue igual?');
  return {...guidance,context:unwrap<any[]>(guides),antecedents,followups:unwrap<any[]>(linked)};
 }
 async observationContext(ctx:AuthRequest,report:Record<string,any>) {
  const crop=await this.crop(ctx,report.crop_id);
  const [observations,activities,soil,calculations,tasks,catalog]=await Promise.all([
   ctx.db.from('reports').select('kind,severity,observed_at,details').eq('crop_id',crop.id).lte('observed_at',report.observed_at).neq('id',report.id).order('observed_at',{ascending:false}).limit(12),
   ctx.db.from('activities').select('category,status,performed_at,details').eq('crop_id',crop.id).lte('performed_at',report.observed_at).order('performed_at',{ascending:false}).limit(8),
   ctx.db.from('soil_analyses').select('sampled_on,validated_parameters').eq('crop_id',crop.id).eq('review_status','validated').lte('sampled_on',report.observed_at.slice(0,10)).order('sampled_on',{ascending:false}).limit(1).maybeSingle(),
   Promise.resolve({data:null,error:null}),
   ctx.db.from('tasks').select('title,status,due_at,notes').eq('crop_id',crop.id).not('field_rule_id','is',null).eq('field_obsolete',false).order('due_at',{ascending:false}).limit(5),
   ctx.db.from('library_entries').select('id,title,category,classification,symptoms,sections,stages').eq('published',true).not('official_drive_package_id','is',null).not('reviewed_at','is',null).or('crop_type_id.is.null,crop_type_id.eq.'+crop.crop_type_id).in('category',['pest','disease','deficiency']).order('title').limit(100),
  ]);
  const sample=unwrap(soil);
  void calculations;
  return {
   parcela:{cultivo:crop.crop_type?.name,etapa:crop.stage,variedad:crop.variety},
   observaciones:unwrap(observations).map(row=>({...row,details:observableDetails(row.details)})),
   labores:unwrap(activities).map(row=>({category:row.category,status:row.status,performed_at:row.performed_at,
    product:String(row.details?.product??'').slice(0,120),quantity:row.details?.quantity,unit:row.details?.unit})),
   suelo:sample ? {date:sample.sampled_on,parameters:sample.validated_parameters?.slice(0,20)} : null,
   plan:null, // Historical calculations are kept in DB but never fed as official knowledge.
   recomendaciones:unwrap(tasks),
   catalogo:(catalog.data??[]).filter(row=>!row.stages?.length||row.stages.includes(crop.stage)||row.id===report.details?.library_entry_id).slice(0,30).map(row=>({id:row.id,title:row.title,category:row.category,classification:row.classification,symptoms:String(row.symptoms??'').slice(0,1400),sections:(row.sections??[]).slice(0,4).map((part:Record<string,unknown>)=>({title:String(part.title??'').slice(0,120),content:String(part.content??'').slice(0,500)}))})),
  };
 }
 async recordActivity(ctx:AuthRequest,id:string,dto:ActivityDto) {
  await this.ownCrop(ctx,id);
  if(new Date(dto.performed_at).getTime()>Date.now()+5*60000) throw new BadRequestException('Una labor realizada no puede estar en el futuro.');
  const activity=unwrap(await ctx.db.rpc('record_activity',{p_crop_id:id,p_payload:dto}));
  await this.refreshAgenda(ctx,id);
  return activity;
 }
 async refreshAgenda(ctx:AuthRequest,id:string) {
  try {await ctx.db.rpc('evaluate_field_agenda',{p_crop_id:id});}
  catch { /* A later agenda read can retry after the observation or activity has been saved. */ }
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
 async upload(ctx:AuthRequest,file:Express.Multer.File|undefined,cropId?:string,stableId?:string) {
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
  const path=`${ctx.user.id}/${stableId ?? randomUUID()}.${ext}`;
  const bucket=ctx.db.storage.from('agrocic-media');
  const uploaded=await bucket.upload(path,buffer,{contentType:mime,upsert:false,cacheControl:'3600'});
  const uploadStatus=(uploaded.error as { statusCode?: string } | null)?.statusCode;
  if(uploaded.error && !(stableId && String(uploadStatus)==='409')) throw new ServiceUnavailableException('No se pudo guardar el archivo. Comprueba Storage y vuelve a intentarlo.');
  const metadata={path,owner_id:ctx.user.id,crop_id:cropId??null,mime_type:mime,size_bytes:buffer.length};
  const saved=await ctx.db.from('media_files').insert(metadata);
  // A plain insert works with the existing media policy. A concurrent retry can
  // reach this step after another request has already registered the same path.
  if(saved.error && !(stableId && saved.error.code==='23505')) {if(!stableId) await bucket.remove([path]);unwrap(saved);}
  if(stableId) return {path};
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
  const definitions=[['first_crop','Tu primer cultivo','Registra una parcela y su cultivo.',10],['first_report','Una observación con contexto','Guarda tu primera observación.',30],['first_activity','Tu primera labor','Marca el resultado de una tarea recomendada.',20],['first_lesson','Aprender para cuidar','Completa una lección.',10]] as const;
  const challenges=definitions.map((x,i)=>({id:x[0],title:x[1],description:x[2],points:x[3],completed:(values[i].count??0)>0}));
  const completed=challenges.filter(c=>c.completed).length;
  const learning=unwrap<Record<string,unknown>>(await ctx.db.rpc('learning_account'));
  return {...learning,totals:{plots:values[0].count,reports:values[1].count,activities:values[2].count,lessons:values[3].count},completed_challenges:completed,total_challenges:challenges.length,challenges,badges:completed? [{id:completed===4?'connected_grower':'first_steps',title:completed===4?'Cultivo conectado':'Primeros pasos',earned:true}]:[]};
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
  return this.parcelWeather.read(Number(crop.latitude),Number(crop.longitude));
 }
 async deleteAccount(ctx:AuthRequest) {
  // Reject incomplete cleanup; never return success before Auth deletion succeeds.
  const admin=this.factory.admin();
  if(ctx.role==='admin') {
   const admins=await ctx.db.from('profiles').select('id',{count:'exact',head:true}).eq('role','admin').eq('account_status','active');
   unwrap(admins);
   if((admins.count??0)<=1) throw new ConflictException('Asigna otro administrador antes de eliminar tu cuenta.');
  }
  const sampleFolders:string[]=[];
  for(let offset=0;;offset+=100){
   const rows=unwrap<{id:string}[]>(await admin.from('lab_samples').select('id')
    .eq('owner_id',ctx.user.id).order('id').range(offset,offset+99));
   sampleFolders.push(...rows.map(row=>`laboratory/${row.id}`));
   if(rows.length<100) break;
  }
  const folders = [
   {bucket:'agrocic-media',prefix:ctx.user.id},
   {bucket:'agrocic-soil',prefix:ctx.user.id},
   ...sampleFolders.map(prefix=>({bucket:'agrocic-soil',prefix})),
  ];
  for (const {bucket,prefix} of folders) {
   for (;;) {
    const files=await admin.storage.from(bucket).list(prefix,{limit:100});
    if(files.error) throw new ServiceUnavailableException('No se pudieron consultar los archivos de la cuenta.');
    if(!files.data.length) break;
    const result=await admin.storage.from(bucket).remove(files.data.map(file=>`${prefix}/${file.name}`));
    if(result.error || !result.data.length) throw new ServiceUnavailableException('No se pudieron eliminar todos los archivos. Inténtalo de nuevo.');
   }
  }
  const {error}=await admin.auth.admin.deleteUser(ctx.user.id);
  if(error) throw new ServiceUnavailableException('No se pudo eliminar la cuenta. Inténtalo de nuevo.');
  return {deleted:true};
 }
}

export function observableDetails(details:Record<string,unknown> | null | undefined) {
 const fields=['soil_condition','rain','rain_duration_minutes','rain_duration_over_minutes','vigor','leaf_color','apparent_health',
  'symptom','extent','sector','location_match','incident_type','incident_description','no_new_changes_observed'];
 return Object.fromEntries(fields.filter(key=>details?.[key]!=null).map(key=>{
  const value=details![key];
  return [key,typeof value==='string' ? value.slice(0,300) : typeof value==='number'||typeof value==='boolean' ? value : null];
 }));
}
