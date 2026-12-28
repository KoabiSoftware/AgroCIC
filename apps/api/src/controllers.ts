import { BadRequestException, Body, Controller, Delete, Get, Header, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Res, ConflictException, ServiceUnavailableException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Context, AuthRequest, Public, Roles, SupabaseFactory } from './security';
import { DomainService, observationGuidance, unwrap } from './domain';
import { AccountStatusDto, CourseResourceDto, CourseWatchDto, CreateAccountDto, EditAccountDto, RedeemCourseDto } from './dto';
import { storePublicImage } from './public-image';
import { avatarLinks } from './avatar-links';
import { rankApproved } from './parcel-guidance';
import { geminiConfigured } from './gemini';
import { parcelLocality } from './parcel-location';
import { checkCourseVideo, courseVideoLink, courseVideoUpload } from './course-media';
import { AccountPlanDto } from './dto';
import { ActivityDto, AssignmentDto, CourseDto, CreateCropDto, CropTypeDto, DeleteMeDto, PlanDto, PlanReviewDto, ProfileDto, ReportDto, ReviewDto, RoleDto, RuleDto, TaskDto, UpdateCourseDto, UpdateCropDto, UpdateCropTypeDto, UpdateReportDto, UpdateRuleDto, UpdateTaskDto } from './dto';
const uuid=new ParseUUIDPipe();
@ApiTags('System') @Controller()
export class SystemController {
 constructor(@Inject(SupabaseFactory) private readonly factory:SupabaseFactory){}
 @Public() @Get('health') health(){return {status:'ok',service:'agrocic-api',configured:this.factory.configured};}
 @Public() @Get('health/ready') async ready(){const result=await this.factory.client().from('crop_types').select('id').limit(1);if(result.error || !result.data?.length) throw new ServiceUnavailableException('Supabase no está listo: aplica migraciones y catálogo inicial.',{cause:result.error});return {status:'ready'};}
 @Public() @Get('catalog/crop-types') async catalog(){return unwrap(await this.factory.client().from('crop_types').select('*').eq('active',true).eq('slug','cafe').order('name'));}
}
@ApiTags('Farmer') @ApiBearerAuth() @Controller()
export class FarmerController {
 constructor(@Inject(DomainService) private readonly service:DomainService,@Inject(SupabaseFactory) private readonly factory:SupabaseFactory){}
 @Get('me') async me(@Context()ctx:AuthRequest){
  const profile=unwrap<{avatar_path:string|null}>(await ctx.db.rpc('my_account_profile'));
  if(!profile)throw new BadRequestException('No se encontró tu perfil activo.');
  const path=profile.avatar_path;
  const url=path?.startsWith(`${ctx.user.id}/`) ? (await avatarLinks(ctx.db,[path])).get(path) : null;
  return {...profile,avatar_url:url??null};
 }
 @Post('me/modality/free') @HttpCode(200) async switchToFree(@Context()ctx:AuthRequest){return {modality:unwrap(await ctx.db.rpc('switch_to_free_plan'))};}
 @Patch('me') async updateMe(@Context()ctx:AuthRequest,@Body()body:ProfileDto){if(body.notification_preferences && Object.entries(body.notification_preferences).some(([key,value])=>!['tasks','reviews','learning'].includes(key)||typeof value!=='boolean')) throw new BadRequestException('Preferencias de notificación inválidas.');return unwrap(await ctx.db.from('profiles').update(body).eq('id',ctx.user.id).select('*').single());}
 @Delete('me') @HttpCode(200) async deleteMe(@Context()ctx:AuthRequest,@Body()body:DeleteMeDto){return this.service.deleteAccount(ctx);}
 @Get('crops') crops(@Context()ctx:AuthRequest,@Query('scope')scope?:string){return this.service.crops(ctx,scope==='own');}
 @Get('geography/parcel-location') parcelLocation(@Query('latitude')lat:unknown,@Query('longitude')lon:unknown){return parcelLocality(lat,lon);}
 @Post('crops') createCrop(@Context()ctx:AuthRequest,@Body()body:CreateCropDto){return this.service.createCrop(ctx,body);}
 @Get('crops/:id') crop(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.crop(ctx,id);}
 @Patch('crops/:id') updateCrop(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateCropDto){return this.service.updateOwned(ctx,'crops',id,body as Record<string,unknown>);}
 @Delete('crops/:id') archiveCrop(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.updateOwned(ctx,'crops',id,{archived_at:new Date().toISOString()});}
 @Roles('farmer','agronomist','admin') @Delete('crops/:id/permanent') deleteCrop(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.deleteCrop(ctx,id);}
 @Get('crops/:id/summary') summary(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.summary(ctx,id);}
 @Get('crops/:id/reports') reports(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Query('before',new ParseUUIDPipe({optional:true}))before?:string){return this.service.listCrop(ctx,'reports',id,'observed_at',before);}
 @Post('crops/:id/reports') report(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:ReportDto){return this.service.createReport(ctx,id,body);}
 @Get('reports/:id') reportDetail(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.report(ctx,id);}
 @Post('reports/:id/photos/:photoId') @HttpCode(200)
 @UseInterceptors(FileInterceptor('file',{limits:{fileSize:10*1024*1024,files:1,fields:0}}))
 reportPhoto(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Param('photoId',uuid)photoId:string,@UploadedFile()file:Express.Multer.File){return this.service.reportPhoto(ctx,id,photoId,file);}
 @Patch('reports/:id') updateReport(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateReportDto){return this.service.updateOwned(ctx,'reports',id,body as Record<string,unknown>);}
 @Post('reports/:id/request-review') @HttpCode(200) async requestReview(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return unwrap(await ctx.db.rpc('request_report_review',{p_report_id:id}));}
 @Get('reports/:id/reviews') async reviews(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){await this.service.row(ctx,'reports',id);return unwrap(await ctx.db.from('reviews').select('*').eq('report_id',id).order('created_at',{ascending:false}));}
 @Get('reports/:id/guidance') async guidance(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.guidance(ctx,id);}
 @Get('crops/:id/tasks') tasks(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.listCrop(ctx,'tasks',id,'created_at');}
 @Get('tasks/:id') task(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.row(ctx,'tasks',id);}
 @Roles('admin') @Post('crops/:id/tasks') async createTask(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:TaskDto){await this.service.ownCrop(ctx,id);return unwrap(await ctx.db.from('tasks').insert({...body,crop_id:id,owner_id:ctx.user.id}).select('*').single());}
 @Roles('admin') @Patch('tasks/:id') updateTask(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateTaskDto){return this.service.updateOwned(ctx,'tasks',id,body as Record<string,unknown>);}
 @Get('crops/:id/activities') activities(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.listCrop(ctx,'activities',id,'performed_at');}
 @Post('crops/:id/activities') activity(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:ActivityDto){return this.service.recordActivity(ctx,id,body);}
 @Get('crops/:id/plans') plans(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.listCrop(ctx,'plans',id,'created_at');}
 @Post('crops/:id/plans') async createPlan(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:PlanDto){await this.service.ownCrop(ctx,id);return unwrap(await ctx.db.from('plans').insert({...body,crop_id:id,owner_id:ctx.user.id}).select('*').single());}
 @Patch('plans/:id') updatePlan(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:PlanDto){return this.service.updateOwned(ctx,'plans',id,body as Record<string,unknown>);}
 @Post('plans/:id/request-review') @HttpCode(200) async requestPlanReview(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){ const result=await ctx.db.rpc('request_plan_review',{p_plan_id:id}); if(result.error?.code==='23514') throw new BadRequestException('El plan se eval\u00faa autom\u00e1ticamente. Consulta la recomendaci\u00f3n en Aplicar.'); return unwrap(result); }
 @Get('crops/:id/export') async export(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Res()res:Response){res.type('text/csv; charset=utf-8').setHeader('Content-Disposition',`attachment; filename="agrocic-${id}.csv"`);res.send(await this.service.export(ctx,id));}
 @Get('crops/:id/weather') weather(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.weather(ctx,id);}
 @Post('uploads') @UseInterceptors(FileInterceptor('file',{limits:{fileSize:10*1024*1024,files:1,fields:3}})) async upload(@Context()ctx:AuthRequest,@UploadedFile()file:Express.Multer.File,@Body('crop_id')cropId?:string){if(cropId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cropId)) throw new BadRequestException('Cultivo inválido.');return this.service.upload(ctx,file,cropId);}
 @Get('uploads/url') url(@Context()ctx:AuthRequest,@Query('path')path:string){return this.service.signedUrl(ctx,path??'');}
 @Get('progress') progress(@Context()ctx:AuthRequest){return this.service.progress(ctx);}
 @Get('learning/courses') async courses(@Context()ctx:AuthRequest){return unwrap(await ctx.db.rpc('learning_catalog'));}
 @Roles('farmer','agronomist','admin') @Post('learning/courses/:id/redeem') @HttpCode(200)
 async redeemCourse(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:RedeemCourseDto){
  return unwrap(await ctx.db.rpc('redeem_course',{p_course:id,p_expected_cost:body.expected_cost}));
 }
 @Get('learning/courses/:id') async course(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){
  await this.requireLearningCourse(ctx,id);
  const [record,viewed]=await Promise.all([
   ctx.db.from('courses').select('*,cover:course_resources(url),lessons(title,body,position)').eq('id',id).is('archived_at',null).eq('published',true).single(),
   ctx.db.from('course_video_progress').select('video_url,finished_at,marked_at').eq('user_id',ctx.user.id).eq('course_id',id).maybeSingle(),
  ]);
  const row=unwrap<any>(record), progress=unwrap<any>(viewed);
  return {...row,lessons:row.lessons.sort((a:{position:number},b:{position:number})=>a.position-b.position),image:row.cover?.url??row.image,watch:progress?.video_url===(row.video_path??row.youtube_url)?progress:null};
 }
 @Get('learning/courses/:id/video') @Header('Cache-Control','private, no-store')
 async courseVideo(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Query('download')download?:string){
  await this.requireLearningCourse(ctx,id);
  const row=unwrap(await ctx.db.from('courses').select('video_path,slug').eq('id',id).is('archived_at',null).eq('published',true).maybeSingle<{video_path:string|null;slug:string}>());
  if(!row?.video_path)throw new NotFoundException('El video no está disponible para esta cuenta.');
  return {url:await courseVideoLink(this.factory,row.video_path,download==='1'?`${row.slug}.mp4`:undefined)};
 }
 private async requireLearningCourse(ctx:AuthRequest,id:string) {
  if(!unwrap(await ctx.db.rpc('learning_course_access',{p_course:id}))) throw new NotFoundException('La capacitación no está disponible para esta cuenta.');
 }
 @Post('learning/courses/:id/watch') @HttpCode(200)
 async courseWatch(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:CourseWatchDto) {
  if(Boolean(body.youtube_url)===Boolean(body.video_path))throw new BadRequestException('Indica el video de la capacitación.');
  return unwrap(await ctx.db.rpc('record_course_watch',{p_course:id,p_video:body.video_path??body.youtube_url,p_position:body.position,p_duration:body.duration,p_ended:body.ended}));
 }
 @Post('learning/courses/:id/seen') @HttpCode(200) async seenCourse(@Context()ctx:AuthRequest,@Param('id',uuid)id:string) {
  const result=await ctx.db.rpc('mark_course_seen',{p_course:id});
  if(result.error?.code==='22023') throw new ConflictException(result.error.message);
  return unwrap(result);
 }
 @Get('notifications') async notifications(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('notifications').select('*').eq('user_id',ctx.user.id).order('created_at',{ascending:false}).limit(100));}
 @Get('me/premium-notice/:assignment') async premiumNotice(@Context()ctx:AuthRequest,@Param('assignment',uuid)assignment:string){
  return {notice:unwrap(await ctx.db.from('notifications').select('id,title,body').eq('user_id',ctx.user.id).eq('target_type','account_plan')
    .eq('target_id',assignment).is('read_at',null).maybeSingle())};
 }
 @Patch('notifications/:id/read') async readNotification(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return unwrap(await ctx.db.from('notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('user_id',ctx.user.id).select('*').single());}
}
@ApiTags('Agronomy') @ApiBearerAuth() @Roles('agronomist','admin') @Controller('agronomy')
export class AgronomyController {
 @Get('dashboard') async dashboard(@Context()ctx:AuthRequest){return unwrap(await ctx.db.rpc('account_dashboard'));}
 @Get('reports') async reports(@Context()ctx:AuthRequest){const rows=unwrap<any[]>(await ctx.db.from('reports').select('*,crop:crops(id,name,crop_type_id),report_photos(path)').in('status',['review_requested','in_review','reviewed']).order('created_at',{ascending:false}).limit(500));return rows.map(({report_photos,...row})=>({...row,photo_paths:[...new Set([...(row.photo_paths??[]),...(report_photos??[]).map((photo:{path:string})=>photo.path)])]}));}
 @Post('reports/:id/reviews') review(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:ReviewDto){return ctx.db.rpc('review_report',{p_report_id:id,p_summary:body.summary,p_recommendations:body.recommendations}).then(unwrap);}
 @Get('plans') async plans(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('plans').select('*,crop:crops(id,name,crop_type_id)').in('status',['review_requested','approved','changes_requested']).order('created_at',{ascending:false}).limit(500));}
 @Get('plan-corrections') async planCorrections(@Context()ctx:AuthRequest) {
  return unwrap(await ctx.db.from('activity_corrections').select('id,crop_id,author_id,justification,created_at,version:plan_versions(plan_id),crop:crops(name)')
   .not('plan_version_id','is',null).eq('status','pending').order('created_at',{ascending:false}).limit(300));
 }
 @Post('plans/:id/review') async reviewPlan(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:PlanReviewDto){if(body.status==='approved') throw new ConflictException('La aprobación agronómica está pendiente de configuración.');
  const plan=unwrap<{crop_id:string}>(await ctx.db.from('plans').select('crop_id').eq('id',id).single());
  return unwrap(await ctx.db.from('case_proposals').insert({crop_id:plan.crop_id,kind:'correction',justification:body.notes,proposed_values:{plan_id:id,changes:body.details??{}}}).select('*').single());}
}
@ApiTags('Administration') @ApiBearerAuth() @Roles('admin') @Controller('admin')
export class AdminController {
 constructor(@Inject(SupabaseFactory) private readonly factory: SupabaseFactory) {}
 @Post('assistant/check') @HttpCode(200)
 async checkAssistant() {
  if(!geminiConfigured()) return {provider:'gemini',status:'not_configured'};
  const choice=await rankApproved({history:[{answers:{soil_condition:'dry'}}]},
   ['Revisar si hay insectos','Comprobar humedad del suelo']);
  return {provider:'gemini',status:choice===null?'unavailable':choice===1?'available':'unexpected_selection'};
 }
 @Get('usage') async usage(@Context() ctx:AuthRequest){return unwrap(await ctx.db.rpc('admin_usage'));}
 @Get('users/:id/usage') async accountUsage(@Context() ctx:AuthRequest,@Param('id',uuid) id:string){
  const data=unwrap(await ctx.db.rpc('admin_usage',{p_target:id}));
  if(!data)throw new BadRequestException('La cuenta ya no está disponible.');
  return data;
 }
 @Get('users') async users(@Context() ctx:AuthRequest) {
  const [accounts,avatars,plans]=await Promise.all([ctx.db.rpc('admin_accounts'),ctx.db.rpc('admin_account_avatars'),ctx.db.rpc('admin_account_plans')]);
  const rows=unwrap<Array<{id:string}>>(accounts);
  const files=unwrap<Array<{id:string;avatar_path:string}>>(avatars);
  const planById=new Map(unwrap<Array<{id:string;modality:string;premium_from:string|null;premium_until:string|null}>>(plans).map(row=>[row.id,row]));
  const urls=files.length&&process.env.SUPABASE_SERVICE_ROLE_KEY ? await avatarLinks(this.factory.admin(),files.map(file=>file.avatar_path)) : new Map<string,string>();
  const avatarById=new Map(files.map(file=>[file.id,urls.get(file.avatar_path)]));
  return rows.map(row=>({...row,...planById.get(row.id),avatar_url:avatarById.get(row.id)??null}));
 }
 @Patch('users/:id/plan') async assignPlan(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:AccountPlanDto){
  const result=await ctx.db.rpc('admin_assign_account_plan',{target:id,plan:body.plan,starts:body.from??null,ends:body.until??null});
  if(result.error?.code==='22023')throw new BadRequestException(result.error.message);
  return {assignment_id:unwrap(result)};
 }
 @Post('users') async addUser(@Body() body:CreateAccountDto) {
  const {data,error}=await this.factory.admin().auth.admin.createUser({email:body.email.toLowerCase(),password:body.password,
    email_confirm:true,user_metadata:{full_name:body.full_name.trim(),phone:body.phone?.trim()??null},app_metadata:{agrocic_initial_role:body.role}});
  if(error?.code==='email_exists'||error?.code==='user_already_exists') throw new ConflictException('Ya existe una cuenta con este correo.');
  if(error && error.status && error.status<500) throw new BadRequestException('Supabase no aceptó el correo o la contraseña inicial.');
  if(error || !data.user) throw new ServiceUnavailableException('No se pudo crear la cuenta. Comprueba su estado antes de reintentar.');
  return {id:data.user.id};
 }
 @Patch('users/:id') editUser(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:EditAccountDto) {
  return this.changeUser(ctx,{p_user_id:id,p_name:body.full_name,p_phone:body.phone??null,p_role:body.role});
 }
 @Patch('users/:id/status') userStatus(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:AccountStatusDto) {
  return this.changeUser(ctx,{p_user_id:id,p_status:body.status});
 }
 @Delete('users/:id') removeUser(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
  return this.changeUser(ctx,{p_user_id:id,p_status:'removed'});
 }
 private async changeUser(ctx:AuthRequest,fields:Record<string,string|null>) {
  const result=await ctx.db.rpc('admin_update_account',fields);
  if(result.error?.code==='23514') throw new ConflictException(result.error.message);
  unwrap(result);
  return {saved:true};
 }
 @Patch('users/:id/role') role(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:RoleDto){return ctx.db.rpc('set_user_role',{p_user_id:id,p_role:body.role}).then(unwrap);}
 @Get('assignments') async assignments(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('assignments').select('*').order('created_at',{ascending:false}).limit(1000));}
 @Post('assignments') async assign(@Context()ctx:AuthRequest,@Body()body:AssignmentDto){return unwrap(await ctx.db.from('assignments').insert(body).select('*').single());}
 @Delete('assignments/:id') async unassign(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return unwrap(await ctx.db.from('assignments').delete().eq('id',id).select('*').single());}
 @Get('crop-types') async cropTypes(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('crop_types').select('*').order('name'));}
 @Post('crop-types') async createCropType(@Context()ctx:AuthRequest,@Body()body:CropTypeDto){return unwrap(await ctx.db.from('crop_types').insert(body).select('*').single());}
 @Patch('crop-types/:id') async cropType(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateCropTypeDto){return unwrap(await ctx.db.from('crop_types').update(body).eq('id',id).select('*').single());}
 @Get('courses') async courses(@Context()ctx:AuthRequest){
  const rows=unwrap<any[]>(await ctx.db.from('courses').select('*,cover:course_resources(url)').is('archived_at',null).order('created_at',{ascending:false}));
  return rows.map(row=>({...row,image:row.cover?.url??row.image}));
 }
 @Post('course-videos/upload') uploadCourseVideo(@Context()ctx:AuthRequest,@Body('size')size:number){
  return courseVideoUpload(this.factory,ctx.user.id,size);
 }
 @Post('courses') async createCourse(@Context()ctx:AuthRequest,@Body()body:CourseDto){
  if(body.video_path)await checkCourseVideo(this.factory,ctx.user.id,body.video_path);
  return unwrap(await ctx.db.from('courses').insert(body).select('*').single());
 }
 @Patch('courses/:id') async course(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateCourseDto){
  if(body.video_path)await checkCourseVideo(this.factory,ctx.user.id,body.video_path);
  return unwrap(await ctx.db.from('courses').update(body).eq('id',id).select('*').single());
 }
 @Delete('courses/:id') async archiveCourse(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){
  unwrap(await ctx.db.from('courses').update({archived_at:new Date().toISOString(),published:false}).eq('id',id).is('archived_at',null));
  return {archived:true};
 }
 @Get('course-resources') async resources(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('course_resources').select('*').order('name'));}
 @Post('course-resources') async createResource(@Context()ctx:AuthRequest,@Body()body:CourseResourceDto){
  return unwrap(await ctx.db.from('course_resources').insert({name:body.name.trim(),url:body.url}).select().single());
 }
 @Post('course-resources/upload')
 @UseInterceptors(FileInterceptor('file',{limits:{files:1,fileSize:8*1024*1024,fields:1,fieldSize:400}}))
 async addResourceFile(@Context()ctx:AuthRequest,@Body('name') name:unknown,@UploadedFile() file?:Express.Multer.File){
  return this.saveResourceFile(ctx,name,file);
 }
 @Post('course-resources/:id/upload')
 @UseInterceptors(FileInterceptor('file',{limits:{files:1,fileSize:8*1024*1024,fields:1,fieldSize:400}}))
 async editResourceFile(@Context()ctx:AuthRequest,@Body('name') name:unknown,@Param('id',uuid) id:string,@UploadedFile() file?:Express.Multer.File){
  return this.saveResourceFile(ctx,name,file,id);
 }
 private async saveResourceFile(ctx:AuthRequest,name:unknown,file?:Express.Multer.File,id?:string){
  if(typeof name!=='string'||!name.trim()||name.trim().length>100)throw new BadRequestException('Indica el nombre de la imagen.');
  const image=await storePublicImage(this.factory.admin(),'resources',file);
  const record={name:name.trim(),url:image.url};
  const table=ctx.db.from('course_resources');
  const result=await (id?table.update(record).eq('id',id):table.insert(record)).select().single();
  if(result.error)await image.remove();
  return unwrap(result);
 }
 @Patch('course-resources/:id') async updateResource(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:CourseResourceDto){
  return unwrap(await ctx.db.from('course_resources').update({name:body.name.trim(),url:body.url}).eq('id',id).select().single());
 }
 @Delete('course-resources/:id') async removeResource(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){
  unwrap(await ctx.db.from('course_resources').delete().eq('id',id).select('id').single());
  return {deleted:true};
 }
 @Get('rules') async rules(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('agronomic_rules').select('*').order('created_at',{ascending:false}));}
 @Post('rules') async createRule(@Context()ctx:AuthRequest,@Body()body:RuleDto){return unwrap(await ctx.db.from('agronomic_rules').insert(body).select('*').single());}
 @Patch('rules/:id') async rule(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateRuleDto){return unwrap(await ctx.db.from('agronomic_rules').update(body).eq('id',id).select('*').single());}
 @Get('audit') async audit(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('audit_log').select('*').order('created_at',{ascending:false}).limit(200));}
}
