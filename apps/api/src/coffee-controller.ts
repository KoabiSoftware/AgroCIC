import { localGuideImages, readGuideImage } from './local-guide-images';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { prepareOfficialKnowledgeImport } from './knowledge-import';
import { BadRequestException, Body, Controller, ForbiddenException, Get, Inject, Logger, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { z } from 'zod';
import { AuthRequest, Context, Roles, SupabaseFactory } from './security';
import { DomainService, unwrap } from './domain';
import { AgreementDraft, CalculationRequest, CaseMessage, CaseProposal, FormulaDraft, LabDraft, LibraryEntry, ModalityConfiguration, ProductDraft, QuestionnaireDraft, ReadMessages, SoilReferenceImport, SupplierDraft } from './coffee-dto';
import { extractSoilText } from './soil-extraction';
import { SoilParcelService } from './soil-parcel';
import { officialSoilReadings as soilReadings } from './official-drive';
import { geoReport } from './farmer-analysis';
import { sampleReview } from './soil-review';
import { checked } from './soil-methods';
import { ApprovalBasis, CorrectionProposal, FertilizationSetup, LibraryEngagement, SampleAssignment, SampleRegistration, SoilConsent, SoilValidation, StageAnswers } from './coffee-dto';

const uuid = new ParseUUIDPipe();
const soilBucket = 'agrocic-soil';
const answerCode=z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const stageDefinition=z.object({
  questions:z.array(z.object({id:answerCode,prompt:z.string().trim().min(1).max(250),
    options:z.array(z.object({id:answerCode,label:z.string().trim().min(1).max(100)})).min(2).max(8)})).min(1).max(12),
  rules:z.array(z.object({stage:z.enum(['nursery','growing','productive','harvest']),when:z.record(answerCode,answerCode)})).min(1).max(40),
}).refine(definition=>{
  const questions=new Map(definition.questions.map(question=>[question.id,new Set(question.options.map(option=>option.id))]));
  return questions.size===definition.questions.length && definition.questions.every(question=>questions.get(question.id)?.size===question.options.length)
    && definition.rules.every(rule=>Object.keys(rule.when).length>0 && Object.entries(rule.when).every(([id,option])=>questions.get(id)?.has(option)));
},'Las preguntas y opciones deben ser únicas y cada regla debe contener respuestas válidas.');
const planOfferInput = z.object({
  slug:z.string().trim().max(60).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  name:z.string().trim().min(2).max(100),
  price:z.number().min(0).max(99999999.99).multipleOf(.01).nullable(),
  periodicity:z.enum(['monthly','yearly','one_time']).nullable(),
  benefits:z.array(z.string().trim().min(1).max(220)).max(20),
  parcel_limit:z.number().int().min(1).max(2147483647),
  message_limit:z.number().int().min(0).max(2147483647),
  analysis_limit:z.number().int().min(0).max(2147483647),
});

async function requireCapability(ctx:AuthRequest, capability:string) {
  const roleMatches = capability === 'principal_agronomist' ? ctx.role === 'agronomist' : ctx.role !== 'farmer';
  if (!roleMatches || !unwrap(await ctx.db.from('mvp_staff_permissions').select('capability')
    .eq('user_id',ctx.user.id).eq('capability',capability).maybeSingle())) {
    throw new ForbiddenException('No tienes el permiso requerido.');
  }
}


@ApiTags('Parcel workflow') @ApiBearerAuth() @Controller()
export class CoffeeController {
  private readonly logger = new Logger(CoffeeController.name);
  constructor(@Inject(DomainService) private readonly domain: DomainService,
    @Inject(SupabaseFactory) private readonly factory: SupabaseFactory,
    @Inject(SoilParcelService) private readonly soil: SoilParcelService) {}

  @Patch('crops/:id/fertilization-setup')
  async saveFertilizationSetup(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:FertilizationSetup) {
    const plan=unwrap(await ctx.db.rpc('save_fertilization_setup',{
      p_crop_id:id,p_plan_id:body.plan_id,p_plan:body.plan,p_parcel:body.parcel,
    }));
    try {
      const status=await this.soil.runs(ctx,id);
      const initialReady=!status.saved_plan&&!status.needs_plan_review&&!status.requires_recalculation
        && (status.status==='ready_to_calculate'||!!status.result);
      if(initialReady) {
        const calculation=await this.soil.calculate(ctx,id);
        return {plan,calculation_status:calculation.status};
      }
      await this.domain.refreshAgenda(ctx,id);
      return {plan,calculation_status:status.saved_plan ? 'calculated' : status.status};
    } catch {
      return {plan,calculation_status:'evaluation_deferred'};
    }
  }

  @Get('crops/:id/stage-questionnaire')
  async currentStageQuestionnaire(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    await this.domain.crop(ctx,id);
    const row=unwrap<{id:string;version:string;definition:unknown}|null>(await ctx.db.from('stage_questionnaire_versions').select('id,version,definition')
      .eq('status','approved').order('approved_at',{ascending:false}).order('id').limit(1).maybeSingle());
    if(!row) return null;
    const definition=stageDefinition.safeParse(row.definition);
    return definition.success ? {id:row.id,version:row.version,questions:definition.data.questions} : null;
  }

  @Post('crops/:id/stage-questionnaire')
  async evaluateStageQuestionnaire(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:StageAnswers) {
    await this.domain.ownCrop(ctx,id);
    const row=unwrap<{definition:unknown}>(await ctx.db.from('stage_questionnaire_versions').select('definition').eq('status','approved').eq('id',body.version_id).single());
    const definition=stageDefinition.safeParse(row.definition);
    if(!definition.success) throw new BadRequestException('Este cuestionario no está disponible.');
    if(Object.keys(body.answers).length!==definition.data.questions.length ||
      definition.data.questions.some(question=>!question.options.some(option=>option.id===body.answers[question.id])))
      throw new BadRequestException('Completa todas las preguntas de etapa.');
    const stages=new Set(definition.data.rules.filter(rule=>Object.entries(rule.when).every(([key,value])=>body.answers[key]===value)).map(rule=>rule.stage));
    return {stage:stages.size===1 ? [...stages][0] : null,version_id:body.version_id};
  }

  @Get('me/modality')
  async modality(@Context() ctx: AuthRequest) {
    const [account, parcels] = await Promise.all([
      ctx.db.rpc('my_account_profile'),
      ctx.db.from('crops').select('id',{count:'exact',head:true}).eq('owner_id',ctx.user.id).is('archived_at',null),
    ]);
    const profile = unwrap<{modality:string}>(account);
    unwrap(parcels);
    const config = unwrap<{code:string; parcel_limit:number|null; message_limit:number|null; benefits:string}>(await ctx.db.from('account_modalities').select('*').eq('code',profile.modality).single());
    return {...config, active_parcels:parcels.count, billing_status:'pending_configuration', message_status:config.code === 'premium' ? 'available' : 'premium_required'};
  }

  @Get('crops/:id/calculations')
  async calculations(@Context() ctx: AuthRequest, @Param('id',uuid) id: string) {
    return this.soil.runs(ctx,id);
  }

  @Post('crops/:id/calculations')
  async calculate(@Context() ctx: AuthRequest, @Param('id',uuid) id: string, @Body() body: CalculationRequest) {
    return this.soil.calculate(ctx,id,body.analysis_id,body.parent_id);
  }

  @Get('crops/:id/plan-versions')
  async planVersions(@Context() ctx: AuthRequest, @Param('id',uuid) id: string) {
    return this.domain.listCrop(ctx,'plan_versions',id,'revision');
  }

  @Get('crops/:id/soil-analyses')
  async analyses(@Context() ctx: AuthRequest, @Param('id',uuid) id: string) {
    const analyses=await this.domain.listCrop(ctx,'soil_analyses',id,'created_at');
    return analyses.map((analysis:Record<string,any>)=>({...analysis,readings:analysis.review_status==='validated'?soilReadings(analysis.validated_parameters??[]):[],issues:sampleReview(analysis).issues}));
  }

  @Post('crops/:id/soil-analyses')
  @UseInterceptors(FileInterceptor('file',{limits:{fileSize:10*1024*1024,files:1,fields:3}}))
  async submitAnalysis(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,
    @UploadedFile() file:Express.Multer.File,@Body() body:unknown){
    const crop=await this.domain.crop(ctx,id);
    if(crop.owner_id!==ctx.user.id||crop.archived_at)throw new ForbiddenException('Selecciona una parcela activa propia.');
    const data=checked(z.object({format:z.enum(['pdf','image','geojson']),sampled_on:z.union([z.iso.date(),z.literal('')]).optional(),
      source:z.string().trim().max(180).optional()}),body);
    if(!file?.size)throw new BadRequestException('Selecciona un archivo.');
    const fields=data.format==='geojson'?geoReport(file.buffer):[];
    return this.storeAnalysis(ctx,file,'farmer/'+ctx.user.id+'/'+id,path=>ctx.db.rpc('submit_parcel_analysis_once',{
      p_crop:id,p_path:path,p_date:data.sampled_on||null,p_source:data.source||'Enviado por el agricultor',p_fields:fields,
      p_digest:createHash('sha256').update(file.buffer).update(JSON.stringify([data.sampled_on||null,data.source||'Enviado por el agricultor'])).digest('hex'),
    }),data.format);
  }

  private async storeAnalysis(ctx:AuthRequest,file:Express.Multer.File,prefix:string,
    link:(path:string)=>PromiseLike<{data:any;error:any}>,format?:string) {
    if (!file?.size) throw new BadRequestException('Adjunta un análisis en PDF o imagen.');
    const formats: Record<string,string> = {jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
    let mime = 'application/pdf';
    let extension = 'pdf';
    if(format==='geojson'){mime='application/geo+json';extension='geojson';}
    else if (file.buffer.subarray(0,5).toString() !== '%PDF-') {
      const metadata = await sharp(file.buffer,{limitInputPixels:25_000_000}).metadata().catch(() => null);
      extension = metadata?.format ?? '';
      mime = formats[extension];
      if (!mime || (metadata?.pages ?? 1) > 1) throw new BadRequestException('Usa PDF, JPEG, PNG o WebP.');
    }
    const path = `${prefix}/${randomUUID()}.${extension}`;
    if(format && format!==(extension==='pdf'?'pdf':extension==='geojson'?'geojson':'image'))
      throw new BadRequestException('El formato seleccionado no coincide con el archivo.');
    const bucket = (format?this.factory.admin():ctx.db).storage.from(soilBucket);
    const uploaded = await bucket.upload(path,file.buffer,{contentType:mime,upsert:false});
    if (uploaded.error) throw new BadRequestException('No se pudo conservar el archivo original.');
    const linked = await link(path);
    if (linked.error) await bucket.remove([path]);
    const analysis = unwrap(linked);
    if(format&&analysis.original_path!==path){await bucket.remove([path]);return analysis;}
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      this.logger.warn({ event: 'soil_extraction_pending', analysisId: analysis.id, reason: 'SUPABASE_SERVICE_ROLE_KEY missing' });
      return analysis;
    }
    if(format==='geojson')return analysis;
    const extraction = await extractSoilText(file.buffer,mime);
    const saved = await this.factory.admin().from('soil_analyses').update(extraction)
      .eq('id',analysis.id).eq('owner_id',analysis.owner_id).eq('crop_id',analysis.crop_id).eq('original_path',path).eq('review_status','pending').select('*').single();
    // The upload remains available for manual review if persisting extraction fails.
    if (saved.error) this.logger.error({ event: 'soil_extraction_save_failed', analysisId: analysis.id, error: saved.error });
    return saved.error ? analysis : saved.data;
  }

  @Post('crops/:id/soil-analyses/:analysisId/consent')
  async soilConsent(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Param('analysisId',uuid) analysisId:string,@Body() body:SoilConsent) {
    return unwrap(await ctx.db.rpc('consent_soil_reference',{p_id:analysisId,p_crop_id:id,p_consent:body.consent}));
  }

  @Get('crops/:id/lab-samples')
  async samples(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    return this.domain.listCrop(ctx,'lab_samples',id,'created_at');
  }

  @Post('crops/:id/lab-samples')
  async newSample(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:SampleRegistration) {
    return unwrap(await ctx.db.rpc('register_lab_sample',{p_id:body.id,p_crop_id:id}));
  }

  @Get(['soil-workspace/qr-samples','laboratory/samples']) @Roles('admin','agronomist')
  async laboratory(@Context() ctx:AuthRequest) {
    return unwrap(await ctx.db.from('lab_samples').select('*,crop:crops(name)').order('created_at',{ascending:false}).limit(200));
  }

  @Post(['soil-workspace/qr-samples/:id/result','laboratory/samples/:id/result']) @Roles('admin','agronomist')
  @UseInterceptors(FileInterceptor('file',{limits:{fileSize:10*1024*1024,files:1,fields:0}}))
  async labResult(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@UploadedFile() file:Express.Multer.File) {
    unwrap(await ctx.db.from('lab_samples').select('id').eq('id',id).single());
    return this.storeAnalysis(ctx,file,`laboratory/${id}`,path => ctx.db.rpc('link_lab_analysis',{p_id:id,p_path:path}));
  }

  @Get('me/mvp-permissions')
  async permissions(@Context() ctx:AuthRequest) {
    if (ctx.role === 'farmer') return [];
    const permissions = unwrap<{capability:string}[]>(await ctx.db.from('mvp_staff_permissions')
      .select('capability').eq('user_id',ctx.user.id));
    return permissions.map(row=>row.capability).filter(value=>value!=='laboratory' && (value!=='principal_agronomist'||ctx.role==='agronomist'));
  }

  @Get('agronomic-rules/versions')
  async formulaVersions(@Context() ctx:AuthRequest) {
    await requireCapability(ctx,'principal_agronomist');
    return unwrap(await ctx.db.from('agronomic_formula_versions').select('*').order('created_at',{ascending:false}));
  }

  @Post('agronomic-rules/versions')
  async formula(@Context() ctx:AuthRequest,@Body() body:FormulaDraft) {
    await requireCapability(ctx,'principal_agronomist');
    return unwrap(await ctx.db.from('agronomic_formula_versions').insert(body).select('*').single());
  }

  @Post('agronomic-rules/versions/:id/approve')
  async approve(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    await requireCapability(ctx,'principal_agronomist');
    return unwrap(await ctx.db.rpc('approve_agronomic_version',{p_id:id}));
  }

  @Post('agronomic-rules/questionnaires')
  async questionnaire(@Context() ctx:AuthRequest,@Body() body:QuestionnaireDraft) {
    await requireCapability(ctx,'principal_agronomist');
    return unwrap(await ctx.db.from('stage_questionnaire_versions').insert(body).select('*').single());
  }

  @Get('agronomic-rules/questionnaires')
  async questionnaires(@Context() ctx:AuthRequest) {
    await requireCapability(ctx,'principal_agronomist');
    return unwrap(await ctx.db.from('stage_questionnaire_versions').select('id,version,status,approved_at').order('version'));
  }

  @Post('agronomic-rules/questionnaires/:id/approve')
  async approveQuestionnaire(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    await requireCapability(ctx,'principal_agronomist');
    const row=unwrap<{definition:unknown}>(await ctx.db.from('stage_questionnaire_versions').select('definition').eq('id',id).single());
    if(!stageDefinition.safeParse(row.definition).success) throw new BadRequestException('Revisa las preguntas, las opciones y las condiciones de etapa antes de publicar.');
    return unwrap(await ctx.db.rpc('approve_stage_questionnaire',{p_id:id,p_definition:row.definition}));
  }

  @Get('crops/:id/activity-corrections')
  async corrections(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    await this.domain.crop(ctx,id);
    return unwrap(await ctx.db.from('activity_corrections').select('*,author:profiles(full_name)')
      .eq('crop_id',id).order('created_at',{ascending:false}).limit(500));
  }

  @Post('crops/:id/activity-corrections')
  correction(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:CorrectionProposal) {
    return ctx.db.rpc('propose_activity_correction',{p_crop:id,p_activity:body.activity_id??null,
      p_version:body.plan_version_id??null,p_values:body.proposed_values,p_justification:body.justification,p_basis:body.technical_basis}).then(unwrap);
  }

  @Get('commercial/catalog')
  catalog(@Context() ctx:AuthRequest) {
    return ctx.db.rpc('coffee_commercial_catalog').then(unwrap);
  }

  @Get('commercial/review')
  async commercialReview(@Context() ctx:AuthRequest) {
    await requireCapability(ctx,'commercial_approval');
    return unwrap(await ctx.db.from('commercial_products').select('*').eq('status','draft'));
  }

  @Post('commercial/review/:id')
  async approveProduct(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:ApprovalBasis) {
    await requireCapability(ctx,'commercial_approval');
    return unwrap(await ctx.db.rpc('approve_commercial_product',{p_id:id,p_basis:body.basis}));
  }

  @Get('crops/:id/soil-analyses/:analysisId/url')
  async analysisUrl(@Context() ctx: AuthRequest, @Param('id',uuid) id: string, @Param('analysisId',uuid) analysisId: string) {
    const analysis = unwrap<{original_path:string|null}>(await ctx.db.from('soil_analyses').select('original_path').eq('crop_id',id).eq('id',analysisId).single());
    if(!analysis.original_path) throw new BadRequestException('Esta muestra no tiene un documento individual para consultar.');
    const result = await ctx.db.storage.from(soilBucket).createSignedUrl(analysis.original_path,600);
    if (result.error) throw new BadRequestException('No se pudo abrir el archivo original.');
    return {signed_url:result.data.signedUrl};
  }

  @Get('crops/:id/agronomist-requests')
  async parcelSupport(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){
    await this.domain.crop(ctx,id);
    return unwrap(await ctx.db.rpc('list_agronomist_requests',{p_crop:id}));
  }
  @Post('crops/:id/agronomist-requests')
  async requestAgronomist(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:unknown){
    const parsed=z.object({message:z.string().trim().max(2000).optional()}).safeParse(body??{});
    if(!parsed.success)throw new BadRequestException('Describe tu consulta en hasta 2000 caracteres.');
    return unwrap(await ctx.db.rpc('request_agronomist',{p_crop:id,p_message:parsed.data.message??null}));
  }
  @Get('agronomy/support-requests') @Roles('admin','agronomist')
  async supportRequests(@Context()ctx:AuthRequest){return unwrap(await ctx.db.rpc('list_agronomist_requests'));}
  @Get('agronomy/support-agronomists') @Roles('admin')
  async supportAgronomists(@Context()ctx:AuthRequest){return unwrap(await ctx.db.rpc('list_support_agronomists'));}
  @Post('agronomy/support-requests/:id/assign') @Roles('admin')
  async assignSupport(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:unknown){
    const parsed=z.object({agronomist_id:z.string().uuid()}).safeParse(body);
    if(!parsed.success)throw new BadRequestException('Selecciona un agronomo disponible.');
    return unwrap(await ctx.db.rpc('assign_agronomist_request',{p_id:id,p_agronomist:parsed.data.agronomist_id}));
  }
  @Post('agronomy/support-requests/:id/resolve') @Roles('admin','agronomist')
  async resolveSupport(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return unwrap(await ctx.db.rpc('resolve_agronomist_request',{p_id:id}));}

  @Get('crops/:id/case/messages')
  async messages(@Context() ctx: AuthRequest, @Param('id',uuid) id: string, @Query('before') before?: string) {
    await this.domain.crop(ctx,id);
    const query = ctx.db.from('case_messages').select('*,receipts:case_message_receipts(reader_id,read_at)')
      .eq('crop_id',id).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(50);
    if (before) {
      if (!Number.isFinite(Date.parse(before))) throw new BadRequestException('Fecha de consulta inválida.');
      query.lt('created_at',before);
    }
    return unwrap(await query).reverse();
  }

  @Post('crops/:id/case/messages')
  async send(@Context() ctx: AuthRequest, @Param('id',uuid) id: string, @Body() body: CaseMessage) {
    return unwrap(await ctx.db.from('case_messages').insert({crop_id:id,body:body.body.trim()}).select('*').single());
  }

  @Post('crops/:id/case/read')
  async read(@Context() ctx: AuthRequest, @Param('id',uuid) id: string, @Body() body: ReadMessages) {
    await this.domain.crop(ctx,id);
    const rows = [...new Set(body.ids)].map(message_id => ({message_id,crop_id:id}));
    if (rows.length) unwrap(await ctx.db.from('case_message_receipts')
      .upsert(rows,{onConflict:'message_id,reader_id',ignoreDuplicates:true}));
    return {acknowledged:rows.length};
  }

  @Get('crops/:id/case/proposals')
  proposals(@Context() ctx: AuthRequest, @Param('id',uuid) id: string) {
    return this.domain.listCrop(ctx,'case_proposals',id,'created_at');
  }

  @Post('crops/:id/case/proposals')
  async propose(@Context() ctx: AuthRequest, @Param('id',uuid) id: string, @Body() body: CaseProposal) {
    return unwrap(await ctx.db.from('case_proposals').insert({...body,crop_id:id}).select('*').single());
  }

  @Get('crops/:id/laboratory-followups')
  labDrafts(@Context() ctx: AuthRequest, @Param('id',uuid) id: string) {
    return this.domain.listCrop(ctx,'laboratory_followups',id,'created_at');
  }

  @Post('crops/:id/laboratory-followups')
  async createLabDraft(@Context() ctx: AuthRequest, @Param('id',uuid) id: string, @Body() body: LabDraft) {
    return unwrap(await ctx.db.from('laboratory_followups').insert({...body,crop_id:id}).select('*').single());
  }

  @Get('library')
  async library(@Context() ctx: AuthRequest, @Query('q') q?: string) {
    const [catalog, reactions] = await Promise.all([
      ctx.db.from('library_entries').select('*').eq('published',true).not('official_drive_package_id','is',null).not('reviewed_at','is',null).order('title').limit(500),
      ctx.db.from('library_engagement').select('entry_id,favorite,helpful,feedback,emotion').eq('user_id',ctx.user.id),
    ]);
    const entries = unwrap(catalog);
    const mine = new Map(unwrap(reactions).map(row => [row.entry_id,row]));
    const search = q?.trim().toLocaleLowerCase('es');
    const matched = search ? entries.filter(entry =>
      `${entry.title} ${entry.symptoms} ${(entry.sections??[]).map((part:{title:string;content:string})=>part.title+' '+part.content).join(' ')} ${entry.body}`.toLocaleLowerCase('es').includes(search)) : entries;
    const paths = [...new Set<string>(matched.flatMap(entry => [entry.image_path,...entry.gallery_paths].filter(Boolean)))];
    const signed = paths.length ? await ctx.db.storage.from('agrocic-library').createSignedUrls(paths,3600) : null;
    const urls = new Map(signed?.data?.map(item => [item.path,item.signedUrl]));
    return matched.map(entry => ({...entry,engagement:mine.get(entry.id) ?? null,
      image_url:urls.get(entry.image_path) || null,gallery_urls:entry.gallery_paths.map((path:string) => urls.get(path)).filter(Boolean)}));
  }

  @Patch('library/:id/engagement')
  async saveLibraryEngagement(@Context() ctx: AuthRequest, @Param('id',uuid) id:string, @Body() body:LibraryEngagement) {
    return unwrap(await ctx.db.rpc('save_guide_reaction',{
      p_emotion:body.emotion??null,p_entry_id:id,p_favorite:body.favorite ?? null,p_helpful:body.helpful ?? null,p_feedback:body.feedback ?? null,
    }));
  }
}

@ApiTags('AgroCIC configuration') @ApiBearerAuth() @Roles('admin') @Controller('admin')
export class CoffeeAdminController {
  @Post('coffee/soil-analyses/:id/validate')
  async validateAnalysis(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:SoilValidation) {
    return unwrap(await ctx.db.rpc('validate_soil_transcription',{p_id:id,p_crop_id:body.crop_id,p_fields:body.fields}));
  }

  @Get('lab-samples')
  async labAssignments(@Context() ctx:AuthRequest) {
    const [samples,staff] = await Promise.all([
      ctx.db.from('lab_samples').select('*,crop:crops(name)').order('created_at',{ascending:false}),
      ctx.db.from('mvp_staff_permissions').select('user_id,profile:profiles(full_name)').eq('capability','laboratory'),
    ]);
    return {samples:unwrap(samples),staff:unwrap(staff)};
  }

  @Post('lab-samples/:id/assign')
  assignLab(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:SampleAssignment) {
    return ctx.db.rpc('assign_lab_sample',{p_id:id,p_technician:body.technician_id}).then(unwrap);
  }
  @Get('coffee/soil-analyses')
  async analyses(@Context() ctx: AuthRequest) {
    return unwrap(await ctx.db.from('soil_analyses').select('*,crop:crops(name)').order('created_at',{ascending:false}).limit(200));
  }

  @Get('soil-references')
  async references(@Context() ctx: AuthRequest, @Query('bounds') bounds?: string) {
    const query = ctx.db.from('soil_references').select('*').order('created_at',{ascending:false}).limit(500);
    if (bounds) {
      const [south,west,north,east,...rest] = bounds.split(',').map(value => value.trim() ? Number(value) : NaN);
      if (rest.length || ![south,west,north,east].every(Number.isFinite) ||
        south < -90 || north > 90 || south > north || west < -180 || east > 180 || west > east) {
        throw new BadRequestException('Usa límites sur,oeste,norte,este válidos.');
      }
      query.gte('latitude',south).lte('latitude',north).gte('longitude',west).lte('longitude',east);
    }
    return unwrap(await query);
  }

  @Post('soil-references/import')
  async importReferences(@Context() ctx: AuthRequest, @Body() body: SoilReferenceImport) {
    if (!body.records.length) return [];
    return unwrap(await ctx.db.from('soil_references').insert(body.records).select('*'));
  }

  @Post('soil-references/:id/review')
  async reviewReference(@Context() ctx: AuthRequest, @Param('id',uuid) id: string) {
    return unwrap(await ctx.db.from('soil_references').update({review_status:'reviewed'}).eq('id',id).select('*').single());
  }

  @Get('agronomic-configuration')
  async agronomicConfiguration(@Context() ctx: AuthRequest) {
    await requireCapability(ctx,'principal_agronomist');
    const [formulas, questionnaires] = await Promise.all([
      ctx.db.from('agronomic_formula_versions').select('*').order('created_at',{ascending:false}),
      ctx.db.from('stage_questionnaire_versions').select('*').order('version'),
    ]);
    return {formulas:unwrap(formulas),questionnaires:unwrap(questionnaires)};
  }

  @Post('agronomic-configuration/formulas')
  async createFormulaDraft(@Context() ctx: AuthRequest, @Body() body: FormulaDraft) {
    await requireCapability(ctx,'principal_agronomist');
    return unwrap(await ctx.db.from('agronomic_formula_versions').insert(body).select('*').single());
  }

  @Post('agronomic-configuration/questionnaires')
  async createQuestionnaireDraft(@Context() ctx: AuthRequest, @Body() body: QuestionnaireDraft) {
    await requireCapability(ctx,'principal_agronomist');
    return unwrap(await ctx.db.from('stage_questionnaire_versions').insert(body).select('*').single());
  }

  @Get('modalities')
  async modalities(@Context() ctx:AuthRequest) {
    return unwrap(await ctx.db.from('account_modalities').select('*').order('code'));
  }

  @Patch('modalities/:code')
  async editModality(@Context() ctx:AuthRequest, @Param('code') code: string, @Body() body: ModalityConfiguration) {
    const result=await ctx.db.from('account_modalities').update(body).eq('code',code).select('*').single();
    if(result.error?.code==='22023') throw new BadRequestException(result.error.message);
    return unwrap(result);
  }

  @Get('plan-offers')
  async planOffers(@Context() ctx:AuthRequest) {
    return unwrap(await ctx.db.from('account_plan_offers').select('*').order('archived_at',{nullsFirst:true}).order('edited_at',{ascending:false}));
  }

  @Post('plan-offers')
  async createPlanOffer(@Context() ctx:AuthRequest,@Body() body:unknown) {
    return this.savePlanOffer(ctx,null,null,'save',checked(planOfferInput,body),null);
  }

  @Patch('plan-offers/:id')
  async editPlanOffer(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:unknown) {
    const {revision,...values}=checked(planOfferInput.extend({revision:z.number().int().min(1)}),body);
    return this.savePlanOffer(ctx,id,revision,'save',values,null);
  }

  @Post('plan-offers/:id/state')
  async changePlanOfferState(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:unknown) {
    const {revision,action,reason}=checked(z.object({revision:z.number().int().min(1),
      action:z.enum(['publish','archive']),reason:z.string().trim().min(5).max(1500)}),body);
    return this.savePlanOffer(ctx,id,revision,action,null,reason);
  }

  private async savePlanOffer(ctx:AuthRequest,id:string|null,revision:number|null,action:string,
    values:z.infer<typeof planOfferInput>|null,reason:string|null) {
    const result=await ctx.db.rpc('save_account_plan_offer',{
      p_id:id,p_revision:revision,p_action:action,p_values:values,p_reason:reason,
    });
    if(result.error?.code==='22023') throw new BadRequestException(result.error.message);
    return unwrap(result);
  }

  @Roles('admin','agronomist') @Get('library')
  async library(@Context() ctx: AuthRequest) {
    const rows = unwrap(await ctx.db.from('library_entries').select('*').order('title'));
    const paths = [...new Set<string>(rows.flatMap(row=>[row.image_path,...(row.gallery_paths??[])].filter(Boolean)))];
    const signed = paths.length ? await ctx.db.storage.from('agrocic-library').createSignedUrls(paths,3600) : null;
    const urls = new Map(signed?.data?.map(item => [item.path,item.signedUrl]));
    return rows.map(row=>({...row,image_url:urls.get(row.image_path)??null,
      gallery_urls:(row.gallery_paths??[]).map((p:string)=>urls.get(p)).filter(Boolean)}));
  }

  // The imported knowledge is private until an administrator deliberately publishes a guide.
  @Roles('admin') @Get('library/knowledge/local')
  async localKnowledgePackage(@Context() ctx:AuthRequest) {
    const path=resolve(__dirname,'../../../.local/knowledge-manifest-20261228.json');
    try {
      const source=await readFile(path,'utf8');
      if(Buffer.byteLength(source,'utf8')>90*1024)throw new BadRequestException('El paquete local supera el límite.');
      const manifest=JSON.parse(source);
      const {manifest:normalized,...preview}=prepareOfficialKnowledgeImport(manifest);
      return {manifest,preview};
    } catch(error) {
      if((error as NodeJS.ErrnoException).code==='ENOENT'){
        const row=unwrap<{manifest:unknown}|null>(await ctx.db.from('knowledge_import_packages').select('manifest').order('created_at',{ascending:false}).limit(1).maybeSingle());
        if(!row)return null;
        const {manifest,...preview}=prepareOfficialKnowledgeImport(row.manifest);return {manifest,preview};
      }
      throw error;
    }
  }

  @Roles('admin') @Post('library/knowledge/preview')
  knowledgePreview(@Body() body:unknown) {
    const {manifest, ...preview}=prepareOfficialKnowledgeImport(body);
    return preview;
  }

  @Roles('admin') @Post('library/knowledge/import')
  async knowledgeImport(@Context() ctx: AuthRequest, @Body() body:unknown) {
    const request=checked(z.object({manifest:z.unknown(),sha256:z.string().regex(/^[a-f0-9]{64}$/),confirm:z.literal(true)}),body);
    const prepared=prepareOfficialKnowledgeImport(request.manifest);
    if(prepared.sha256!==request.sha256)throw new BadRequestException('El paquete cambió; vuelve a generar la vista previa.');
    return unwrap(await ctx.db.rpc('import_agrocic_knowledge',{
      p_package_id:prepared.package_id,p_sha256:prepared.sha256,p_manifest:prepared.manifest,
      p_counts:prepared.counts,p_guides:prepared.guides,
    }));
  }

  @Roles('admin') @Get('library/knowledge/imports')
  async knowledgeImports(@Context() ctx: AuthRequest) {
    return unwrap(await ctx.db.from('knowledge_import_packages').select('id,package_id,sha256,counts,created_at').order('created_at',{ascending:false}).limit(30));
  }

  @Roles('admin') @Get('library/knowledge/imports/:id')
  async knowledgeImportDetail(@Context() ctx: AuthRequest, @Param('id',uuid) id:string) {
    return unwrap(await ctx.db.from('knowledge_import_packages').select('*').eq('id',id).single());
  }


  @Roles('admin','agronomist') @Get('library/feedback')
  async libraryFeedback(@Context() ctx: AuthRequest) {
    return unwrap(await ctx.db.from('guide_feedback').select('id,entry_id,emotion,helpful,feedback,rated_at,entry:library_entries(title)')
      .not('rated_at','is',null).order('rated_at',{ascending:false}).limit(100));
  }

  @Roles('admin','agronomist') @Post('library')
  async addEntry(@Context() ctx: AuthRequest, @Body() body: LibraryEntry) {
    return unwrap(await ctx.db.from('library_entries').insert({
      ...body,reviewed_at:body.published ? new Date().toISOString() : null,
    }).select('*').single());
  }

  @Roles('admin','agronomist') @Patch('library/:id')
  async editEntry(@Context() ctx: AuthRequest, @Param('id',uuid) id: string, @Body() body: LibraryEntry) {
    return unwrap(await ctx.db.from('library_entries').update({
      ...body,published:body.published ?? false,reviewed_at:body.published ? new Date().toISOString() : null,
    }).eq('id',id).select('*').single());
  }

  @Roles('admin') @Get('library/:id/local-images')
  async guideLocalImages(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    const row=unwrap<{knowledge_import_key:string|null}>(await ctx.db.from('library_entries').select('knowledge_import_key').eq('id',id).single());
    return row.knowledge_import_key?localGuideImages(row.knowledge_import_key,ctx.db):[];
  }

  @Roles('admin') @Post('library/:id/local-image')
  async attachGuideLocalImage(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:unknown) {
    const input=checked(z.object({source_id:z.string().regex(/^[A-Za-z0-9_-]{5,160}$/),append:z.boolean(),confirm_rights:z.literal(true)}),body);
    const row=unwrap<{knowledge_import_key:string|null}>(await ctx.db.from('library_entries').select('knowledge_import_key').eq('id',id).single());
    if(!row.knowledge_import_key)throw new BadRequestException('La ficha no tiene un origen importado.');
    const image=await readGuideImage(row.knowledge_import_key,input.source_id,ctx.db);
    return this.uploadLibraryImage(ctx,id,{buffer:image.bytes,size:image.bytes.length,originalname:image.filename} as Express.Multer.File,input.append?'true':undefined);
  }


  @Roles('admin','agronomist') @Post('library/:id/image')
  @UseInterceptors(FileInterceptor('file',{limits:{fileSize:10*1024*1024,files:1,fields:0}}))
  async uploadLibraryImage(@Context() ctx: AuthRequest, @Param('id',uuid) id:string, @UploadedFile() file:Express.Multer.File, @Query('append') append?: string) {
    const entry = unwrap<{image_path:string|null;gallery_paths:string[]}>(await ctx.db.from('library_entries').select('image_path,gallery_paths').eq('id',id).single());
    const gallery = append === 'true';
    if (gallery && entry.gallery_paths.length >= 5) throw new BadRequestException('La guía ya tiene cinco imágenes adicionales.');
    if (!file?.size) throw new BadRequestException('Adjunta la ilustración revisada.');
    const image = await sharp(file.buffer,{limitInputPixels:25_000_000})
      .rotate().resize({width:960,height:960,fit:'inside',withoutEnlargement:true})
      .webp({quality:75}).toBuffer().catch(() => null);
    if (!image) throw new BadRequestException('No se pudo leer la imagen.');
    const path = `${randomUUID()}.webp`;
    const bucket = ctx.db.storage.from('agrocic-library');
    const uploaded = await bucket.upload(path,image,{contentType:'image/webp',upsert:false});
    if (uploaded.error) throw new BadRequestException('No se pudo guardar la ilustración.');
    const update = ctx.db.from('library_entries').update(gallery ? {gallery_paths:[...entry.gallery_paths,path]} : {image_path:path}).eq('id',id);
    const result = await (gallery ? update.eq('gallery_paths',`{${entry.gallery_paths.join(',')}}`)
      : entry.image_path ? update.eq('image_path',entry.image_path) : update.is('image_path',null)).select('*').single();
    if (result.error) {
      await bucket.remove([path]);
      return unwrap(result);
    }
    if (!gallery && entry.image_path) await bucket.remove([entry.image_path]);
    return result.data;
  }

  @Get('commercial')
  async commercial(@Context() ctx: AuthRequest) {
    const [suppliers,products,agreements] = await Promise.all([
      ctx.db.from('commercial_suppliers').select('*').order('name'),
      ctx.db.from('commercial_products').select('*').order('name'),
      ctx.db.from('commercial_agreements').select('*'),
    ]);
    return {suppliers:unwrap(suppliers),products:unwrap(products),agreements:unwrap(agreements)};
  }

  @Post('commercial/suppliers')
  async supplier(@Context() ctx:AuthRequest, @Body() body:SupplierDraft) {
    return unwrap(await ctx.db.from('commercial_suppliers').insert(body).select('*').single());
  }

  @Post('commercial/products')
  async product(@Context() ctx:AuthRequest, @Body() body:ProductDraft) {
    return unwrap(await ctx.db.from('commercial_products').insert(body).select('*').single());
  }

  @Post('commercial/agreements')
  async agreement(@Context() ctx:AuthRequest, @Body() body:AgreementDraft) {
    return unwrap(await ctx.db.from('commercial_agreements').insert(body).select('*').single());
  }
}
