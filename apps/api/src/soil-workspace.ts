import {remoteDriveAssets,signedDriveAsset} from './drive-assets';
import {inspectOfficialWorkbook} from './official-workbook';
import { localDriveSources, readLocalDriveSource } from './local-drive-sources';
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import sharp from 'sharp';
import { AuthRequest, Context, Roles, SupabaseFactory } from './security';
import { unwrap } from './domain';
import {coffeeFields} from './coffee-program';
import {officialCalculationUnavailable,officialInterpretationHash,officialSoilSourceHashes,officialSoilReadings as soilReadings} from './official-drive';
import { extractSoilText } from './soil-extraction';
import { checked, measuredField, methodChecks, methodDraft, number, soilField, verifyMethod } from './soil-methods';
import { lamasWorkbookHash, sampleReview } from './soil-review';
import {automaticCoffeeReferenceEligible,type OfficialReference} from './regional-observations';
import { checkCoffeePilotPublication, coffeePilotDefinition, coffeePilotProposal, coffeePilotVersion, compareCoffeePilotInputs } from './coffee-pilot';
import { coffeeForm, fieldCatalog, hashOriginal, mappedWorkbookRow, metadataColumns, readSoilWorkbook, soilWorkbookTemplate, workbookMethodPreview, workbookRows, xlsxMime } from './soil-workbook';

import {compareSheet} from './soil-comparison';
import { archiveSource, describeFile, columns } from './soil-sources';
const bucket='agrocic-soil';
const uuid=new ParseUUIDPipe();
const upload=FileInterceptor('file',{limits:{files:1,fileSize:10*1024*1024,fields:3,fieldSize:1024*1024}});
const text = z.string().trim().max(250).nullish();
const latitude=number.min(-90).max(90);
const longitude=number.min(-180).max(180);
const altitude=number.min(-500).max(9000);
const draftSchema=z.object({
  id:z.uuid().optional(),revision:z.number().int().positive().optional(),crop_id:z.uuid().nullish(),
  sample_code:z.string().trim().min(1).max(100),report_code:text,sample_type:z.enum(['own','reference']),
  department:text,province:text,district:text,locality:text,source:text,
  sampled_on:z.iso.date().nullish(),report_date:z.iso.date().nullish(),depth_cm:number.positive().nullish(),
  latitude:latitude.nullish(),longitude:longitude.nullish(),altitude_m:altitude.nullish(),
  coordinates_origin:z.object({system:z.enum(['WGS84','UTM']),raw:text,zone:z.number().int().min(1).max(60).nullish(),
    hemisphere:z.enum(['N','S']).nullish(),datum:text}).nullish(),
  observations:z.string().trim().max(3000).nullish(),reason:z.string().trim().max(2000).nullish(),
  fields:z.array(soilField).max(200).default([]),
}).superRefine((data,ctx)=>{
  if(data.sample_type==='own' && !data.crop_id) ctx.addIssue({code:'custom',path:['crop_id'],message:'Selecciona la parcela comprobada.'});
  if((data.latitude==null)!==(data.longitude==null)) ctx.addIssue({code:'custom',path:['latitude'],message:'Registra latitud y longitud juntas.'});
  if(data.coordinates_origin?.system==='UTM' && data.latitude!=null && (!data.coordinates_origin.zone || !data.coordinates_origin.hemisphere || !data.coordinates_origin.datum))
    ctx.addIssue({code:'custom',path:['coordinates_origin'],message:'Confirma zona, hemisferio y datum UTM antes de registrar la conversión.'});
  if(!data.department && (data.province || data.district || data.locality)) ctx.addIssue({code:'custom',path:['department'],message:'Indica el departamento para catalogar la localidad.'});
});
const inspectSchema=z.object({sheet:z.string().max(100).optional(),header:z.coerce.number().int().min(1).max(1500).default(1),
  mode:z.enum(['samples','method']).default('samples')});
const listSchema=z.object({page:z.coerce.number().int().min(1).max(10000).default(1),size:z.coerce.number().int().min(1).max(100).default(20),
  sort:z.enum(['updated_at','sampled_on','sample_code']).default('updated_at'),ascending:z.enum(['true','false']).default('false'),
  location:z.uuid().optional(),department:text,province:text,district:text,locality:text,from:z.iso.date().optional(),to:z.iso.date().optional(),
  channel:z.literal('farmer').optional(),status:z.enum(['draft','pending','validated']).optional(),type:z.enum(['own','reference']).optional(),q:z.string().trim().max(100).optional()});
type Filters=z.infer<typeof listSchema>;
type Row=Record<string,any>;
const catalogFieldNames=new Set<string>([...metadataColumns,...fieldCatalog.map(field=>field[0])]);

function parseObject(value:unknown) {
  if(typeof value!=='string') return value;
  try { return JSON.parse(value) as unknown; }
  catch { throw new BadRequestException('El formulario contiene datos inválidos.'); }
}
function dbChange<T>(result:Parameters<typeof unwrap<T>>[0]):T {
  if(result.error?.code==='40001') throw new ConflictException(result.error.message);
  if(result.error?.code==='22023') throw new BadRequestException(result.error.message);
  return unwrap(result);
}
async function principal(ctx:AuthRequest) {
  if(ctx.role!=='agronomist' || !unwrap(await ctx.db.from('mvp_staff_permissions').select('user_id')
    .eq('user_id',ctx.user.id).eq('capability','principal_agronomist').maybeSingle()))
    throw new ForbiddenException('Esta acción requiere el permiso de autorización técnica del agrónomo.');
}
async function keepOriginal(ctx:AuthRequest, file:Express.Multer.File, mime:string, extension:string) {
  const path=`${ctx.user.id}/${randomUUID()}.${extension}`;
  const result=await ctx.db.storage.from(bucket).upload(path,file.buffer,{contentType:mime,upsert:false});
  if(result.error) throw new BadRequestException('No se pudo guardar el original privado.');
  return path;
}
export async function soilSignedUrl(ctx:AuthRequest,path:string) {
  const signed=await ctx.db.storage.from(bucket).createSignedUrl(path,300);
  if(signed.error) throw new ForbiddenException('No se pudo abrir el original con esta cuenta.');
  return {signed_url:signed.data.signedUrl};
}

@Roles('admin','agronomist')
@Controller('soil-workspace')
export class SoilWorkspaceController {
  constructor(@Inject(SupabaseFactory) private readonly factory:SupabaseFactory) {}

  @Roles('admin') @Get('official-drive-assets')
  async officialAssets(@Context() ctx:AuthRequest) {
    return (await remoteDriveAssets(ctx.db)).map(({relative_path,sha256,filename,folder,size,mime_type,eligible_soil})=>({relative_path,sha256,filename,folder,size,mime_type,eligible_soil}));
  }
  @Roles('admin') @Get('official-drive-assets/:hash')
  async officialAsset(@Context() ctx:AuthRequest,@Param('hash') hash:string) {return signedDriveAsset(ctx.db,hash);}

  @Roles('admin') @Get('drive-sources')
  async driveSources(@Context() ctx:AuthRequest) {
    return (await localDriveSources(ctx.db)).map(row=>({sha256:row.sha256,filename:row.path.split('/').at(-1),folder:row.path.split('/')[0],size:row.size}));
  }

  @Roles('admin') @Get('drive-sources/:hash/formulas')
  async verifyDriveFormulas(@Context() ctx:AuthRequest,@Param('hash') hash:string) {
    const file=await readLocalDriveSource(hash,ctx.db);
    return inspectOfficialWorkbook(file.bytes);
  }

  @Roles('admin') @Post('drive-sources/:hash')
  async driveSource(@Context() ctx:AuthRequest,@Param('hash') hash:string,@Body() body:unknown) {
    const {confirm}=checked(z.object({confirm:z.string().regex(/^[a-f0-9]{64}$/).optional()}),body??{});
    const source=await readLocalDriveSource(hash,ctx.db);
    const existing=unwrap<Row|null>(await ctx.db.from('soil_sources').select('summary').eq('sha256',hash).maybeSingle());
    const prefix=existing?.summary?.prefix??('DRIVE26-'+hash.slice(0,8));
    const file={originalname:source.filename,buffer:source.bytes,size:source.bytes.length} as Express.Multer.File;
    return this.sourceUpload(ctx,file,{prefix,...(confirm?{confirm}: {})});
  }


  @Get('sources') async sources(@Context() ctx:AuthRequest){
    return unwrap(await ctx.db.from('soil_sources').select('sha256,filename,summary,created_at').in('sha256',officialSoilSourceHashes).order('created_at',{ascending:false}));
  }

  @Get('sources/:hash') async downloadSource(@Context() ctx:AuthRequest,@Param('hash') hash:string){
    const key=checked(z.string().regex(/^[a-f0-9]{64}$/),hash);
    const row=unwrap<Row>(await ctx.db.from('soil_sources').select('filename').eq('sha256',key).single());
    return unwrap(await ctx.db.storage.from('agrocic-sources').createSignedUrl(key,180,{download:row.filename}));
  }

  @Post('sources') @UseInterceptors(upload)
  async sourceUpload(@Context() ctx:AuthRequest,@UploadedFile() file:Express.Multer.File,@Body() body:Record<string,string>){
    if(!file?.size)throw new BadRequestException('Selecciona un archivo.');
    const {prefix,confirm}=checked(z.object({prefix:z.string().default('GEO26'),confirm:z.string().optional()}),body);
    const {samples=[],summary,mime}=await describeFile(file.originalname,file.buffer,prefix);
    const hash=hashOriginal(file.buffer);
    const keys=samples.map(s=>s.sample_code);
    const existing=new Set<string>();
    for(let i=0;i<keys.length;i+=40){
      const rows=unwrap(await ctx.db.from('soil_analyses').select('sample_code').in('sample_code',keys.slice(i,i+40)));
      for(const r of rows)existing.add(r.sample_code);
    }
    const archived=unwrap<Row|null>(await ctx.db.from('soil_sources').select('summary').eq('sha256',hash).maybeSingle());
    if(archived?.summary?.prefix && archived.summary.prefix!==prefix)
      throw new ConflictException('El archivo ya está registrado con el prefijo '+archived.summary.prefix);
    if(samples.length){
      const matches=unwrap(await ctx.db.from('soil_analyses').select('source_row').eq('source_sha256',hash));
      for(const r of matches)if(r.source_row?.startsWith('geo:'))existing.add(prefix+'-'+r.source_row.slice(4));
      // A source ID may have been reconciled to a laboratory report with its own code.
      const linked=unwrap(await ctx.db.from('soil_analyses').select('observations').like('observations','%'+prefix+'-% · %'));
      for(const row of linked)for(const key of keys)if(row.observations?.includes(key+' · '))existing.add(key);
    }
    const pending=samples.filter(s=>!existing.has(s.sample_code)).map(s=>({
      ...checked(draftSchema,s),origin:'manual',source_sha256:hash,source_row:'geo:'+s.externalId
    }));
    const preview={hash,summary,known:!!archived,rows:samples.map(s=>({code:s.sample_code,crop:s.crop,place:s.district,warnings:s.warnings,exists:existing.has(s.sample_code)}))};
    if(!confirm)return preview;
    if(confirm!==hash)throw new ConflictException('Revisa nuevamente el archivo.');
    await archiveSource(ctx.db,file.originalname,file.buffer,mime,summary);
    const added=pending.length?dbChange<Row[]>(await ctx.db.rpc('save_soil_samples',{p_samples:pending})).length:0;
    return {...preview,added};
  }

  @Get('map-values') async mapValues(@Context() ctx:AuthRequest){
    const samples=await this.all((from,to)=>ctx.db.from('soil_analyses').select('id,review_status,proposed_parameters,validated_parameters,altitude_m,retired_at')
      .not('latitude','is',null).order('id').range(from,to));
    return samples.map((s:Row)=>({id:s.id,status:s.retired_at?'Retirada':s.review_status==='validated'?'Validada':'Por verificar',
      values:Object.fromEntries([['altitude_m',s.altitude_m],...(s.review_status==='validated'?s.validated_parameters:s.proposed_parameters)
        .filter((f:Row)=>f.code && f.value!=null && (typeof f.value==='number'||['risk','riesgo_aluminio','texture','sample_crop'].includes(f.code)))
        .map((f:Row)=>[f.code,f.value])])}));
  }

  @Get('localities')
  async localities(@Context() ctx:AuthRequest) {
    return this.all((from,to)=>ctx.db.from('soil_localities').select('id,department,province,district,locality').order('department').order('id').range(from,to));
  }

  @Post('parcels/:id/altitude')
  async parcelAltitude(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:unknown) {
    const data=checked(z.object({altitude_m:altitude.nullable()}),body);
    return {altitude_m:dbChange(await ctx.db.rpc('update_soil_parcel_altitude',{p_crop:id,p_altitude:data.altitude_m}))};
  }

  private query(ctx:AuthRequest,filters:Filters,details=false) {
    let query=ctx.db.from('soil_analyses').select(details ? '*,location:soil_localities(*),crop:crops(id,name)' :
      'id,sample_code,report_code,source,owner_id,crop_id,created_at,updated_at,validated_at,sampled_on,origin,sample_type,review_status,reference_authorized_at,source_sha256,validated_parameters,latitude,longitude,altitude_m,retired_at,location:soil_localities(*),crop:crops(id,name)',{count:'exact'});
    if(filters.location) query=query.eq('location_id',filters.location);
    if(filters.channel==='farmer')query=query.like('original_path','farmer/%');
    if(filters.status) query=query.eq('review_status',filters.status);
    if(filters.type) query=query.eq('sample_type',filters.type);
    if(filters.from) query=query.gte('sampled_on',filters.from);
    if(filters.to) query=query.lte('sampled_on',filters.to);
    const search=filters.q?.replace(/[^\p{L}\p{N} ._/-]/gu,'').replaceAll('_',' ');
    if(search) query=query.or(`sample_code.ilike.%${search}%,report_code.ilike.%${search}%,source.ilike.%${search}%`);
    for(const key of ['department','province','district','locality'] as const) {
      if(filters[key]) query=query.eq(`location.${key}`,filters[key]);
    }
    if(filters.department || filters.province || filters.district || filters.locality) query=query.not('location','is',null);
    return query.order(filters.sort,{ascending:filters.ascending==='true',nullsFirst:false}).order('id');
  }

  @Get('samples')
  async samples(@Context() ctx:AuthRequest,@Query() params:unknown) {
    const filters=checked(listSchema,params);
    const start=(filters.page-1)*filters.size;
    const response=await this.query(ctx,filters).range(start,start+filters.size-1);
    const rows=unwrap<Row[]>(response);
    return {rows:rows.map(row=>{const {validated_parameters,source_sha256,...rest}=row;return {...rest,automatic_coffee_reference:automaticCoffeeReferenceEligible(row as OfficialReference)};}),total:response.count??0,page:filters.page,size:filters.size};
  }

  @Get('samples/:id')
  async sample(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    const result=await ctx.db.from('soil_analyses').select('*,location:soil_localities(*),crop:crops(id,name)').eq('id',id).maybeSingle();
    const sample=unwrap<Row|null>(result);
    if(!sample) throw new NotFoundException('Análisis no encontrado.');
    const history=unwrap(await ctx.db.from('soil_analysis_revisions').select('*').eq('analysis_id',id).order('revision',{ascending:false}).limit(100));
    const source=unwrap<Row|null>(await ctx.db.from('soil_sources').select('summary').eq('sha256',officialInterpretationHash).maybeSingle());
    const comparison=compareSheet(sample.review_status==='validated'?sample.validated_parameters:sample.proposed_parameters,source?.summary?.sheets?.[0]?.rules??[]);
    const current=sample.crop_id&&sample.sample_type==='own' ? await this.currentPlan(ctx,sample.crop_id):null;
    const previous=sample.crop_id&&sample.review_status==='validated'&&process.env.SUPABASE_SERVICE_ROLE_KEY?
      unwrap<Row|null>(await this.factory.admin().from('coffee_programs').select('settings,approved_at').eq('analysis_id',id)
        .eq('revision',sample.revision).is('retired_at',null).maybeSingle()):null;
    const fields=sample.review_status==='validated'?sample.validated_parameters:sample.proposed_parameters;
    return {...sample,...sampleReview(sample),history,comparison,readings:soilReadings(fields??[]),
      workbook:{current,previous,catalog:coffeeFields,products:[],organic:[],targets:[],unavailable_reason:officialCalculationUnavailable}};
  }

  private async currentPlan(ctx:AuthRequest,crop:string){
    const plan=unwrap<Row|null>(await ctx.db.from('plans').select('details').eq('crop_id',crop)
      .order('updated_at',{ascending:false}).order('id').limit(1).maybeSingle());
    const d=plan?.details;
    return {system:d?.fertilization_mode,density:d?.plants_per_ha,target:d?.target_yield_qq_ha,previous:d?.application_history==='previous'};
  }

  @Post('samples/:id/program')
  async program(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:unknown){
    // Legacy mixed/approximated program is preserved for historical tests, never issued as a current dose.
    throw new ConflictException(officialCalculationUnavailable);
  }

  @Get('samples/:id/original')
  async original(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    const sample=unwrap<{original_path:string|null;evidence_path:string|null}>(await ctx.db.from('soil_analyses')
      .select('original_path,evidence_path').eq('id',id).single());
    const path=sample.original_path ?? sample.evidence_path;
    if(!path) throw new NotFoundException('Esta muestra aún no tiene un original adjunto.');
    return soilSignedUrl(ctx,path);
  }

  @Post('samples') @UseInterceptors(upload)
  async save(@Context() ctx:AuthRequest,@Body() body:Record<string,unknown>,@UploadedFile() file?:Express.Multer.File) {
    const draft=checked(draftSchema,parseObject(body.sample ?? body));
    const current=draft.id ? await this.sample(ctx,draft.id) as Row : null;
    if(file && current?.original_path) throw new ConflictException('El original se conserva. Crea otra muestra si el documento corresponde a otro muestreo.');
    let path:string|undefined;
    let mime='application/pdf';
    if(file) {
      let extension='pdf';
      if(file.buffer.subarray(0,5).toString()!=='%PDF-') {
        const meta=await sharp(file.buffer,{limitInputPixels:25_000_000}).metadata().catch(()=>null);
        if (!meta?.format || !['jpeg','png','webp'].includes(meta.format) || (meta.pages??1)>1) throw new BadRequestException('Adjunta un PDF, JPEG, PNG o WebP.');
        extension=meta.format; mime=`image/${extension}`;
      }
      path=await keepOriginal(ctx,file,mime,extension);
    }
    try {
      const [saved]=dbChange<Row[]>(await ctx.db.rpc('save_soil_samples',{p_samples:[{...draft,original_path:path,
        source_sha256:file && !draft.id ? hashOriginal(file.buffer) : undefined,source_row:file && !draft.id ? `document:${draft.sample_code.trim()}` : undefined}]}));
      if(path && saved.original_path!==path) await ctx.db.storage.from(bucket).remove([path]);
      if(file && saved.original_path===path && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        const extraction=await extractSoilText(file.buffer,mime);
        const persisted=await this.factory.admin().from('soil_analyses').update(extraction).eq('id',saved.id).eq('original_path',path).select('*').single();
        return persisted.data ?? saved;
      }
      return saved;
    } catch(error) { if(path) await ctx.db.storage.from(bucket).remove([path]); throw error; }
  }

  @Post('samples/:id/review')
  async review(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:unknown) {
    const data=checked(z.object({revision:z.number().int().positive(),action:z.enum(['validate','enable','retire']),
      notes:z.string().trim().min(1).max(2000),fields:z.array(soilField).max(200).default([])}),body);
    return dbChange(await ctx.db.rpc('review_soil_sample',{p_id:id,p_revision:data.revision,p_fields:data.fields,p_notes:data.notes,p_action:data.action}));
  }

  @Get('template') @Header('Content-Type',xlsxMime) @Header('Content-Disposition','attachment; filename="AgroCIC-analisis.xlsx"')
  async template(@Res() response:Response) { response.send(await soilWorkbookTemplate()); }

  @Post('excel/preview') @UseInterceptors(upload)
  async preview(@Context() ctx:AuthRequest,@UploadedFile() file:Express.Multer.File,@Body() body:unknown) {
    if(!file?.size) throw new BadRequestException('Selecciona un archivo XLSX.');
    const options=checked(inspectSchema,body);
    const book=await readSoilWorkbook(file.buffer);
    const sheet=options.sheet ? book.getWorksheet(options.sheet) : book.worksheets[0];
    if(!sheet) throw new BadRequestException('Hoja no encontrada.');
    const fingerprint=hashOriginal(file.buffer);
    const duplicates=options.mode==='samples' ? unwrap<Row[]>(await ctx.db.from('soil_analyses').select('id,sample_code,source_row')
      .eq('source_sha256',fingerprint).like('source_row',`${sheet.id}:%`).limit(250)) : [];
    const aliases={...columns,sample_crop:'cultivo',sample_code:'id',department:'departamento',province:'provincia',district:'distrito',
      locality:'lugar',altitude_m:'Altitud_msnm',latitude:'lat',longitude:'lon',sampled_on:'fecha_muestreo',report_date:'fecha_reporte',
      source:'imagen_origen',observations:'observaciones'};
    return {fingerprint,duplicates,aliases,sheets:book.worksheets.map(entry=>entry.name),sheet:sheet.name,
      fields:[...metadataColumns.map(code=>[code,code,null]),...fieldCatalog],
      ...(options.mode==='method' ? workbookMethodPreview(sheet) : {...workbookRows(sheet,options.header),form:coffeeForm(sheet)})};
  }

  @Post('excel/import') @UseInterceptors(upload)
  async importExcel(@Context() ctx:AuthRequest,@UploadedFile() file:Express.Multer.File,@Body() body:Record<string,unknown>) {
    if(!file?.size) throw new BadRequestException('Selecciona un archivo XLSX.');
    const options=checked(z.object({sheet:z.string().min(1).max(100),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),
      form:z.boolean().default(false),mapping:z.record(z.string(),z.string().regex(/^[A-Z]{1,2}$/)).default({}),
      records:z.array(z.object({row:z.number().int().min(1).max(1500),overrides:z.record(z.string(),z.unknown())})).min(1).max(250)}),parseObject(body.import));
    const fingerprint=hashOriginal(file.buffer);
    if(fingerprint!==options.fingerprint) throw new ConflictException('El archivo cambió. Abre una vista previa nueva.');
    if(Object.keys(options.mapping).some(key=>!catalogFieldNames.has(key))) throw new BadRequestException('El mapeo contiene campos desconocidos.');
    const sheet=(await readSoilWorkbook(file.buffer)).getWorksheet(options.sheet);
    if(!sheet) throw new BadRequestException('Hoja no encontrada.');
    const recognized=options.form ? coffeeForm(sheet) : null;
    if(options.form && (!recognized || options.records.length!==1 || options.records[0].row!==14)) throw new BadRequestException('Formulario de café no reconocido.');
    if(new Set(options.records.map(row=>row.row)).size!==options.records.length) throw new BadRequestException('La vista previa contiene la misma fila más de una vez.');
    const rows=options.records.map(({row,overrides})=>{
      if(row>sheet.rowCount) throw new BadRequestException(`Fila ${row} inexistente.`);
      const data=recognized ?? mappedWorkbookRow(sheet,row,options.mapping);
      try {
        const input=checked(draftSchema,{...data,sample_type:'reference',...overrides,id:undefined});
        return {...input,origin:'excel',source_sha256:fingerprint,source_row:`${sheet.id}:${row}`};
      } catch(error) { throw new BadRequestException(`Fila ${row}: ${(error as Error).message}`); }
    });
    const stored=unwrap<Row[]>(await ctx.db.from('soil_analyses').select('id,sample_code,source_row')
      .eq('source_sha256',fingerprint).like('source_row',sheet.id+':%').limit(1500));
    const previous=stored.filter(r=>rows.some(row=>row.source_row===r.source_row));
    const pending=rows.filter(row=>!previous.some(r=>r.source_row===row.source_row));
    if(!pending.length)return {added:0,reused:previous.length,rows:previous};
    const path=await keepOriginal(ctx,file,xlsxMime,'xlsx');
    try {
      const saved=dbChange<Row[]>(await ctx.db.rpc('save_soil_samples',{p_samples:pending.map(row=>({...row,evidence_path:path}))}));
      const added=saved.filter(row=>row.evidence_path===path).length;
      if(!added) await ctx.db.storage.from(bucket).remove([path]);
      return {added,reused:previous.length+saved.length-added,rows:[...previous,...saved]};
    } catch(error) { await ctx.db.storage.from(bucket).remove([path]); throw error; }
  }

  @Post('geojson')
  async geojson(@Context() ctx:AuthRequest,@Body() body:unknown) {
    const feature=z.object({id:z.union([z.string().trim().min(1).max(100),z.number()]).optional(),properties:z.object({id:z.union([z.string(),z.number()]).optional()}).optional(),geometry:z.object({type:z.literal('Point'),
      coordinates:z.union([z.tuple([longitude,latitude]),z.tuple([longitude,latitude,altitude])])})});
    const data=checked(z.object({confirm:z.boolean().default(false),collection:z.object({type:z.literal('FeatureCollection'),features:z.array(feature).min(1).max(150)})}),body);
    const matches:Row[]=[], unlinked:Row[]=[];
    for(const item of data.collection.features) {
      const id=String(item.id ?? item.properties?.id);
      if(item.id==null&&item.properties?.id==null)throw new BadRequestException('Falta el identificador de la muestra.');
      const parsedId=z.uuid().safeParse(id);
      const query=ctx.db.from('soil_analyses').select('*,location:soil_localities(*)').limit(2);
      const rows=unwrap<Row[]>(await (parsedId.success ? query.eq('id',id) : query.eq('sample_code',id)));
      if(rows.length!==1 || matches.some(match=>match.id===rows[0].id)) { unlinked.push({id,reason:rows.length>1?'Código ambiguo':'Sin vínculo único autorizado'}); continue; }
      const row=rows[0];
      const [lon,lat,height]=item.geometry.coordinates;
      matches.push({...row,...row.location,id:row.id,latitude:lat,longitude:lon,altitude_m:height??row.altitude_m,
        fields:row.proposed_parameters?.length ? row.proposed_parameters : (row.validated_parameters??[]),
        reason:'Punto WGS84 cotejado mediante identificador de muestra',coordinates_origin:{system:'WGS84',raw:`GeoJSON ${id}`}});
    }
    if(data.confirm && matches.length) dbChange(await ctx.db.rpc('save_soil_samples',{p_samples:matches.map(row=>checked(draftSchema,{...row,sample_code:row.sample_code??row.id}))}));
    return {matched:matches.map(row=>({id:row.id,sample_code:row.sample_code,latitude:row.latitude,longitude:row.longitude})),unlinked,saved:data.confirm?matches.length:0};
  }

  @Get('methods')
  async methods(@Context() ctx:AuthRequest) {
    return unwrap(await ctx.db.from('agronomic_formula_versions').select('*').not('managed_definition','is',null).order('created_at',{ascending:false}).limit(100));
  }

  @Get('methods/coffee-workbook')
  async coffeeWorkbookResponse(@Context() ctx:AuthRequest,@Res() response:Response) {
    response.json(await this.coffeeWorkbook(ctx));
  }

  private async coffeeWorkbook(ctx:AuthRequest) {
    if(ctx.role!=='admin') await principal(ctx);
    const db=ctx.role==='admin' ? ctx.db : this.factory.admin();
    const source=unwrap<Row|null>(await db.from('soil_analyses').select('sample_code,evidence_path,source_sha256')
      .eq('source_sha256',lamasWorkbookHash).eq('sample_code','LAMAS-20260728-M01').limit(1).maybeSingle());
    if(!source?.evidence_path) return null;
    const downloaded=await db.storage.from(bucket).download(source.evidence_path);
    if(downloaded.error || !downloaded.data) throw new NotFoundException('No se pudo recuperar el libro privado del caso Lamas.');
    const bytes=Buffer.from(await downloaded.data.arrayBuffer());
    if(hashOriginal(bytes)!==lamasWorkbookHash) throw new ConflictException('La huella del libro no coincide con el original cotejado.');
    const book=await readSoilWorkbook(bytes);
    return {sample_code:source.sample_code,state:'documentary_review',...workbookMethodPreview(book.worksheets[0]),pilot:coffeePilotProposal()};
  }

  @Post('methods/coffee-pilot')
  async createCoffeePilot(@Context() ctx:AuthRequest) {
    await principal(ctx);
    const db=this.factory.admin();
    const existing=unwrap<Row|null>(await db.from('agronomic_formula_versions').select('*').eq('version',coffeePilotVersion).maybeSingle());
    if(existing) return existing;
    const [workbook,cropType]=await Promise.all([
      this.coffeeWorkbook(ctx),
      ctx.db.from('crop_types').select('id').eq('slug','cafe').single(),
    ]);
    if(!workbook?.known_case?.checks.filter(cell=>cell.group!=='Reposición orgánica').every(cell=>cell.passed)||!workbook.pilot.checks.passed)
      throw new BadRequestException('El cotejo de la caracterización y la rama química debe pasar para guardar la propuesta.');
    const crop=unwrap<{id:string}>(cropType);
    const active=unwrap<Row|null>(await db.from('agronomic_formula_versions').select('id,managed_definition').eq('status','approved')
      .eq('crop_type_id',crop.id).eq('modality','chemical').not('managed_definition','is',null).is('superseded_at',null).maybeSingle());
    const {pilot,...evidence}=workbook;
    return dbChange(await db.rpc('save_managed_soil_method',{p_actor:ctx.user.id,p_payload:{
      version:pilot.version,modality:pilot.modality,crop_type_id:crop.id,definition:pilot.definition,previous_version_id:active?.id,
      justification:'Propuesta inicial de café en producción con análisis propio y condiciones del caso químico de Lamas.',
      source_sha256:lamasWorkbookHash,checks:{...methodChecks(pilot.definition,active?.managed_definition),workbook:evidence},
    }}));
  }

  @Get('methods/coffee-pilot/parcels/:id')
  async coffeePilotParcel(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    if(ctx.role!=='admin') await principal(ctx);
    const crop=unwrap<Row|null>(await ctx.db.from('crops').select('id,name,stage,owner_id,location_label,crop_type:crop_types(slug)')
      .eq('id',id).is('archived_at',null).maybeSingle());
    if(!crop || crop.crop_type?.slug!=='cafe') throw new NotFoundException('No hay una parcela activa de café disponible para esta cuenta.');
    const [planResult,analysesResult]=await Promise.all([
      ctx.db.from('plans').select('details').eq('crop_id',id).order('updated_at',{ascending:false}).order('id').limit(1).maybeSingle(),
      ctx.db.from('soil_analyses').select('sample_code,sampled_on,source,review_status,validated_parameters')
        .eq('crop_id',id).eq('owner_id',crop.owner_id).eq('sample_type','own').order('sampled_on',{ascending:false,nullsFirst:false})
        .order('validated_at',{ascending:false}).order('id').limit(50),
    ]);
    const plan=unwrap<Row|null>(planResult);
    const analyses=unwrap<Row[]>(analysesResult);
    const definition=coffeePilotDefinition();
    const fields=definition.inputs.filter(input=>input.from==='soil');
    const reviewed=analyses.filter(sample=>sample.review_status==='validated');
    const sample=reviewed.find(row=>fields.every(field=>measuredField(row.validated_parameters??[],field.field,field.unit)!=null))
      ?? reviewed[0] ?? analyses[0];
    const parcelValues:Record<string,number|null>={density_plants_ha:plan?.details?.plants_per_ha??null,
      target_yield_qq_ha:plan?.details?.target_yield_qq_ha??null};
    const measurements=sample?.review_status==='validated' ? sample.validated_parameters??[] : [];
    const inputs=compareCoffeePilotInputs(definition,Object.fromEntries(definition.inputs.map(input=>[input.key,
      input.from==='parcel' ? parcelValues[input.field] : measuredField(measurements,input.field,input.unit)])));
    const modality=plan?.details?.fertilization_mode??null;
    const restrictions=[
      {met:modality==='chemical',reason:modality==null?'Registra la modalidad en el plan de la parcela.':'V1 solo cubre la modalidad química.'},
      {met:definition.stages.includes(crop.stage),reason:'V1 cubre café en etapa de producción. Confirma la etapa registrada.'},
      {met:sample?.review_status==='validated',reason:sample ? 'El equipo técnico debe validar el análisis propio vinculado.' :
        'Identifica el informe de una muestra tomada en esta parcela y confirma el vínculo antes de validarlo.'},
    ];
    return {parcel:{id:crop.id,name:crop.name,stage:crop.stage,locality:crop.location_label},modality,
      sample:sample ? {code:sample.sample_code,source:sample.source,sampled_on:sample.sampled_on,review_status:sample.review_status} : null,
      compatible:restrictions.every(rule=>rule.met) && inputs.every(input=>input.within_scope),
      scope_issues:restrictions.filter(rule=>!rule.met).map(rule=>rule.reason),inputs};
  }

  @Roles('admin') @Get('methods/authorizers')
  async authorizers(@Context() ctx:AuthRequest) {
    const [profiles,allowed]=await Promise.all([
      ctx.db.from('profiles').select('id,full_name').eq('role','agronomist').order('full_name'),
      ctx.db.from('mvp_staff_permissions').select('user_id').eq('capability','principal_agronomist'),
    ]);
    const enabled=new Set(unwrap<Row[]>(allowed).map(row=>row.user_id));
    return unwrap<Row[]>(profiles).map(profile=>({...profile,enabled:enabled.has(profile.id)}));
  }

  @Roles('admin') @Post('methods/authorizers/:id')
  async authorize(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:unknown) {
    const {enabled}=checked(z.object({enabled:z.boolean()}),body);
    return {enabled:dbChange(await ctx.db.rpc('set_soil_authorizer',{p_user:id,p_enabled:enabled}))};
  }

  @Get('methods/:id/original')
  async methodSource(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    if(ctx.role!=='admin') await principal(ctx);
    const row=unwrap<Row>(await ctx.db.from('agronomic_formula_versions').select('source_path').eq('id',id).single());
    if(!row.source_path) throw new NotFoundException('Esta versión no tiene un libro original.');
    return soilSignedUrl(ctx,row.source_path);
  }

  @Post('methods') @UseInterceptors(upload)
  async createMethod(@Context() ctx:AuthRequest,@Body() body:Record<string,unknown>,@UploadedFile() file?:Express.Multer.File) {
    await principal(ctx);
    const draft=checked(methodDraft,parseObject(body.method ?? body));
    if(draft.version===coffeePilotVersion) throw new BadRequestException('Usa la propuesta piloto del caso Lamas desde Métodos y reglas.');
    verifyMethod(draft.definition);
    const previous=draft.previous_version_id ? await this.method(ctx,draft.previous_version_id) : null;
    const checks=methodChecks(draft.definition,previous?.managed_definition?.workbook_only ? undefined : previous?.managed_definition);
    let source;
    let path;
    if(file) {
      const book=await readSoilWorkbook(file.buffer);
      const sheet=typeof body.sheet==='string' && body.sheet ? book.getWorksheet(body.sheet) : book.worksheets[0];
      if(!sheet) throw new BadRequestException('Hoja no encontrada.');
      source=workbookMethodPreview(sheet);
      path=await keepOriginal(ctx,file,xlsxMime,'xlsx');
    }
    try {
      return dbChange(await this.factory.admin().rpc('save_managed_soil_method',{p_actor:ctx.user.id,p_payload:{...draft,
        checks:{...checks,workbook:source},source_path:path,source_sha256:file ? hashOriginal(file.buffer) : undefined}}));
    } catch(error) { if(path) await ctx.db.storage.from(bucket).remove([path]); throw error; }
  }

  @Post('methods/workbook-draft') @UseInterceptors(upload)
  async workbookDraft(@Context() ctx:AuthRequest,@UploadedFile() file:Express.Multer.File,@Body() body:Record<string,unknown>) {
    await principal(ctx);
    if(!file?.size) throw new BadRequestException('Selecciona el libro con fórmulas.');
    const metadata=checked(methodDraft.omit({definition:true}),parseObject(body.method));
    if(metadata.version===coffeePilotVersion) throw new BadRequestException('Usa la propuesta piloto del caso Lamas desde Métodos y reglas.');
    const book=await readSoilWorkbook(file.buffer);
    const sheet=typeof body.sheet==='string' && body.sheet ? book.getWorksheet(body.sheet) : book.worksheets[0];
    if(!sheet) throw new BadRequestException('Hoja no encontrada.');
    const workbook=workbookMethodPreview(sheet);
    if(!workbook.formulas.length) throw new BadRequestException('No se detectaron fórmulas en la hoja seleccionada.');
    const path=await keepOriginal(ctx,file,xlsxMime,'xlsx');
    try {
      return dbChange(await this.factory.admin().rpc('save_managed_soil_method',{p_actor:ctx.user.id,p_payload:{...metadata,
        definition:{workbook_only:true},checks:{passed:false,workbook},source_path:path,source_sha256:hashOriginal(file.buffer)}}));
    } catch(error) { await ctx.db.storage.from(bucket).remove([path]);throw error; }
  }

  private async method(ctx:AuthRequest,id:string) {
    return unwrap<Row>(await ctx.db.from('agronomic_formula_versions').select('*').eq('id',id).not('managed_definition','is',null).single());
  }

  @Post('methods/:id/state')
  async advance(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:unknown) {
    await principal(ctx);
    const {action,reason,decisions}=checked(z.object({action:z.enum(['review','publish']),reason:z.string().trim().min(5).max(2000),
      decisions:z.record(z.string(),z.string().trim().max(2000)).optional()}),body);
    const row=await this.method(ctx,id);
    if(row.managed_definition.workbook_only) throw new BadRequestException('Configura las variables, fórmulas y casos esperados en una nueva versión antes de revisarla.');
    const previous=row.previous_version_id ? await this.method(ctx,row.previous_version_id) : null;
    const checks=methodChecks(verifyMethod(row.managed_definition),previous?.managed_definition?.workbook_only ? undefined : previous?.managed_definition);
    const discrepancies=row.checks?.workbook?.known_case?.checks?.filter((entry:Row)=>!entry.passed &&
      (row.version!==coffeePilotVersion || entry.group!=='Reposición orgánica'))??[];
    if(action==='publish' && (!checks.passed || discrepancies.length)) throw new BadRequestException('Corrige las diferencias de las comprobaciones antes de publicar.');
    const pilotDecisions=action==='publish'&&row.version===coffeePilotVersion ? checkCoffeePilotPublication(decisions) : undefined;
    return dbChange(await this.factory.admin().rpc('advance_soil_method',{p_actor:ctx.user.id,p_id:id,p_action:action,
      p_checks:{...row.checks,...checks,...(pilotDecisions ? {pilot_decisions:pilotDecisions} : {})},p_reason:reason}));
  }

  private async all(query:(start:number,end:number)=>PromiseLike<{data:any;error:any}>):Promise<Row[]> {
    const rows:Row[]=[];
    for(let start=0;;start+=500) {
      const next=unwrap<Row[]>(await query(start,start+499));
      rows.push(...next);
      if(next.length<500) return rows;
    }
  }

  @Get('summary')
  async summary(@Context() ctx:AuthRequest,@Query() params:unknown) {
    const {location,department,province,district,locality,status,type,from,to,q}=checked(listSchema,params);
    const search=q?.replace(/[^\p{L}\p{N} ._/-]/gu,'').replaceAll('_',' ').trim();
    const filters=Object.fromEntries(Object.entries({location,department,province,district,locality,status,type,from,to,q:search})
      .filter(([,value])=>!!value));
    return unwrap(await ctx.db.rpc('soil_overview',{filters}));
  }
}
