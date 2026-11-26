import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query, Res, ServiceUnavailableException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Context, AuthRequest, Public, Roles, SupabaseFactory } from './security';
import { DomainService, observationGuidance, unwrap } from './domain';
import { ActivityDto, AssignmentDto, CourseDto, CreateCropDto, CropTypeDto, DeleteMeDto, LessonDto, PlanDto, PlanReviewDto, ProfileDto, ReportDto, ReviewDto, RoleDto, RuleDto, TaskDto, UpdateCourseDto, UpdateCropDto, UpdateCropTypeDto, UpdateLessonDto, UpdateReportDto, UpdateRuleDto, UpdateTaskDto } from './dto';
const uuid=new ParseUUIDPipe();
@ApiTags('System') @Controller()
export class SystemController {
 constructor(@Inject(SupabaseFactory) private readonly factory:SupabaseFactory){}
 @Public() @Get('health') health(){return {status:'ok',service:'agrocic-api',configured:this.factory.configured};}
 @Public() @Get('health/ready') async ready(){const result=await this.factory.client().from('crop_types').select('id').limit(1);if(result.error || !result.data?.length) throw new ServiceUnavailableException('Supabase no está listo: aplica migraciones y catálogo inicial.');return {status:'ready'};}
 @Public() @Get('catalog/crop-types') async catalog(){return unwrap(await this.factory.client().from('crop_types').select('*').eq('active',true).order('name'));}
}
@ApiTags('Farmer') @ApiBearerAuth() @Controller()
export class FarmerController {
 constructor(@Inject(DomainService) private readonly service:DomainService){}
 @Get('me') async me(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('profiles').select('*').eq('id',ctx.user.id).single());}
 @Patch('me') async updateMe(@Context()ctx:AuthRequest,@Body()body:ProfileDto){if(body.notification_preferences && Object.entries(body.notification_preferences).some(([key,value])=>!['tasks','reviews','learning'].includes(key)||typeof value!=='boolean')) throw new BadRequestException('Preferencias de notificación inválidas.');return unwrap(await ctx.db.from('profiles').update(body).eq('id',ctx.user.id).select('*').single());}
 @Delete('me') @HttpCode(200) async deleteMe(@Context()ctx:AuthRequest,@Body()body:DeleteMeDto){return this.service.deleteAccount(ctx);}
 @Get('crops') crops(@Context()ctx:AuthRequest,@Query('scope')scope?:string){return this.service.crops(ctx,scope==='own');}
 @Post('crops') createCrop(@Context()ctx:AuthRequest,@Body()body:CreateCropDto){return this.service.createCrop(ctx,body);}
 @Get('crops/:id') crop(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.crop(ctx,id);}
 @Patch('crops/:id') updateCrop(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateCropDto){return this.service.updateOwned(ctx,'crops',id,body as Record<string,unknown>);}
 @Delete('crops/:id') archiveCrop(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.updateOwned(ctx,'crops',id,{archived_at:new Date().toISOString()});}
 @Get('crops/:id/summary') summary(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.summary(ctx,id);}
 @Get('crops/:id/reports') reports(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.listCrop(ctx,'reports',id,'observed_at');}
 @Post('crops/:id/reports') report(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:ReportDto){return this.service.createReport(ctx,id,body);}
 @Get('reports/:id') reportDetail(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.row(ctx,'reports',id);}
 @Patch('reports/:id') updateReport(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateReportDto){return this.service.updateOwned(ctx,'reports',id,body as Record<string,unknown>);}
 @Post('reports/:id/request-review') @HttpCode(200) async requestReview(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return unwrap(await ctx.db.rpc('request_report_review',{p_report_id:id}));}
 @Get('reports/:id/reviews') async reviews(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){await this.service.row(ctx,'reports',id);return unwrap(await ctx.db.from('reviews').select('*').eq('report_id',id).order('created_at',{ascending:false}));}
 @Get('reports/:id/guidance') async guidance(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.guidance(ctx,id);}
 @Get('crops/:id/tasks') tasks(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.listCrop(ctx,'tasks',id,'created_at');}
 @Post('crops/:id/tasks') async createTask(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:TaskDto){await this.service.ownCrop(ctx,id);return unwrap(await ctx.db.from('tasks').insert({...body,crop_id:id,owner_id:ctx.user.id}).select('*').single());}
 @Patch('tasks/:id') updateTask(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateTaskDto){return this.service.updateOwned(ctx,'tasks',id,body as Record<string,unknown>);}
 @Get('crops/:id/activities') activities(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.listCrop(ctx,'activities',id,'performed_at');}
 @Post('crops/:id/activities') activity(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:ActivityDto){return this.service.recordActivity(ctx,id,body);}
 @Get('crops/:id/plans') plans(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.listCrop(ctx,'plans',id,'created_at');}
 @Post('crops/:id/plans') async createPlan(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:PlanDto){await this.service.ownCrop(ctx,id);return unwrap(await ctx.db.from('plans').insert({...body,crop_id:id,owner_id:ctx.user.id}).select('*').single());}
 @Patch('plans/:id') updatePlan(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:PlanDto){return this.service.updateOwned(ctx,'plans',id,body as Record<string,unknown>);}
 @Post('plans/:id/request-review') @HttpCode(200) async requestPlanReview(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return unwrap(await ctx.db.rpc('request_plan_review',{p_plan_id:id}));}
 @Get('crops/:id/export') async export(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Res()res:Response){res.type('text/csv; charset=utf-8').setHeader('Content-Disposition',`attachment; filename="agrocic-${id}.csv"`);res.send(await this.service.export(ctx,id));}
 @Get('crops/:id/weather') weather(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return this.service.weather(ctx,id);}
 @Post('uploads') @UseInterceptors(FileInterceptor('file',{limits:{fileSize:10*1024*1024,files:1,fields:3}})) async upload(@Context()ctx:AuthRequest,@UploadedFile()file:Express.Multer.File,@Body('crop_id')cropId?:string){if(cropId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cropId)) throw new BadRequestException('Cultivo inválido.');return this.service.upload(ctx,file,cropId);}
 @Get('uploads/url') url(@Context()ctx:AuthRequest,@Query('path')path:string){return this.service.signedUrl(ctx,path??'');}
 @Get('progress') progress(@Context()ctx:AuthRequest){return this.service.progress(ctx);}
 @Get('learning/courses') async courses(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('courses').select('*').eq('published',true).order('created_at'));}
 @Get('learning/courses/:id') async course(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){const course=await this.service.row(ctx,'courses',id);const lessons=unwrap(await ctx.db.from('lessons').select('*').eq('course_id',id).order('position'));return {...course,lessons};}
 @Get('learning/progress') async learningProgress(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('lesson_progress').select('*').eq('user_id',ctx.user.id));}
 @Post('learning/lessons/:id/complete') @HttpCode(200) async completeLesson(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){await this.service.row(ctx,'lessons',id);unwrap(await ctx.db.from('lesson_progress').upsert({user_id:ctx.user.id,lesson_id:id},{onConflict:'user_id,lesson_id',ignoreDuplicates:true}));return {completed:true,lesson_id:id};}
 @Get('notifications') async notifications(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('notifications').select('*').eq('user_id',ctx.user.id).order('created_at',{ascending:false}).limit(100));}
 @Patch('notifications/:id/read') async readNotification(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return unwrap(await ctx.db.from('notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('user_id',ctx.user.id).select('*').single());}
}
@ApiTags('Agronomy') @ApiBearerAuth() @Roles('agronomist','admin') @Controller('agronomy')
export class AgronomyController {
 @Get('reports') async reports(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('reports').select('*,crop:crops(id,name,crop_type_id)').in('status',['review_requested','in_review','reviewed']).order('created_at',{ascending:false}).limit(500));}
 @Post('reports/:id/reviews') review(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:ReviewDto){return ctx.db.rpc('review_report',{p_report_id:id,p_summary:body.summary,p_recommendations:body.recommendations}).then(unwrap);}
 @Get('plans') async plans(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('plans').select('*,crop:crops(id,name,crop_type_id)').in('status',['review_requested','approved','changes_requested']).order('created_at',{ascending:false}).limit(500));}
 @Post('plans/:id/review') reviewPlan(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:PlanReviewDto){return ctx.db.rpc('review_plan',{p_plan_id:id,p_status:body.status,p_notes:body.notes,p_details:body.details??null}).then(unwrap);}
}
@ApiTags('Administration') @ApiBearerAuth() @Roles('admin') @Controller('admin')
export class AdminController {
 @Get('users') async users(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('profiles').select('*').order('created_at',{ascending:false}).limit(1000));}
 @Patch('users/:id/role') role(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:RoleDto){return ctx.db.rpc('set_user_role',{p_user_id:id,p_role:body.role}).then(unwrap);}
 @Get('assignments') async assignments(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('assignments').select('*').order('created_at',{ascending:false}).limit(1000));}
 @Post('assignments') async assign(@Context()ctx:AuthRequest,@Body()body:AssignmentDto){return unwrap(await ctx.db.from('assignments').insert(body).select('*').single());}
 @Delete('assignments/:id') async unassign(@Context()ctx:AuthRequest,@Param('id',uuid)id:string){return unwrap(await ctx.db.from('assignments').delete().eq('id',id).select('*').single());}
 @Get('crop-types') async cropTypes(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('crop_types').select('*').order('name'));}
 @Post('crop-types') async createCropType(@Context()ctx:AuthRequest,@Body()body:CropTypeDto){return unwrap(await ctx.db.from('crop_types').insert(body).select('*').single());}
 @Patch('crop-types/:id') async cropType(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateCropTypeDto){return unwrap(await ctx.db.from('crop_types').update(body).eq('id',id).select('*').single());}
 @Get('courses') async courses(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('courses').select('*,lessons(*)').order('created_at',{ascending:false}));}
 @Post('courses') async createCourse(@Context()ctx:AuthRequest,@Body()body:CourseDto){return unwrap(await ctx.db.from('courses').insert(body).select('*').single());}
 @Patch('courses/:id') async course(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateCourseDto){return unwrap(await ctx.db.from('courses').update(body).eq('id',id).select('*').single());}
 @Post('lessons') async createLesson(@Context()ctx:AuthRequest,@Body()body:LessonDto){return unwrap(await ctx.db.from('lessons').insert(body).select('*').single());}
 @Patch('lessons/:id') async lesson(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateLessonDto){return unwrap(await ctx.db.from('lessons').update(body).eq('id',id).select('*').single());}
 @Get('rules') async rules(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('agronomic_rules').select('*').order('created_at',{ascending:false}));}
 @Post('rules') async createRule(@Context()ctx:AuthRequest,@Body()body:RuleDto){return unwrap(await ctx.db.from('agronomic_rules').insert(body).select('*').single());}
 @Patch('rules/:id') async rule(@Context()ctx:AuthRequest,@Param('id',uuid)id:string,@Body()body:UpdateRuleDto){return unwrap(await ctx.db.from('agronomic_rules').update(body).eq('id',id).select('*').single());}
 @Get('audit') async audit(@Context()ctx:AuthRequest){return unwrap(await ctx.db.from('audit_log').select('*').order('created_at',{ascending:false}).limit(200));}
}
