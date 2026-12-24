import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Inject, Param, Query, DefaultValuePipe, ParseIntPipe, ParseUUIDPipe, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import sharp from 'sharp';
import { DomainService, unwrap } from './domain';
import {parcelGuidance} from './parcel-guidance';
import { AuthRequest, Context, Roles,SupabaseFactory } from './security';
import { limaDate } from './field-assistant';
import { SoilParcelService } from './soil-parcel';

const uuid=new ParseUUIDPipe();
const keys=/^[a-z0-9-]{2,80}$/;
class FieldRuleDraft {
  @Matches(keys) rule_key:string;
  @IsInt() @Min(1) @Max(1000000) version:number;
  @IsIn(['nursery','growing','productive','harvest']) stage:string;
  @IsIn(['transplant','preflower','fertilization','observation','plan_calculated']) event:string;
  @IsOptional() @IsUUID() method_version_id?:string;
  @IsOptional() @IsIn(['spots','yellowing','insects','low_vigor','other']) symptom?:string;
  @IsOptional() @IsIn(['organic','chemical']) mode?:string;
  @IsInt() @Min(0) @Max(730) offset_days:number;
  @IsOptional() @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/) work_time?:string;
  @IsString() @MinLength(1) @MaxLength(160) title:string;
  @IsIn(['observation','fertilization','maintenance','harvest','other']) category:string;
  @IsString() @MinLength(1) @MaxLength(3000) explanation:string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @IsString({each:true}) @MinLength(1,{each:true}) @MaxLength(800,{each:true}) steps:string[];
  @IsOptional() @IsString() @MaxLength(1000) tip?:string;
  @IsOptional() @Matches(keys) requires_rule_key?:string;
  @IsOptional() @IsBoolean() review_only?:boolean;
  @IsOptional() @IsObject() observation_conditions?:Record<string,string>;
  @IsOptional() @IsInt() @Min(1) @Max(366) observation_days?:number;
  @IsOptional() @IsInt() @Min(1) @Max(366) observation_window_days?:number;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({each:true}) @MaxLength(300,{each:true}) materials?:string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({each:true}) @MaxLength(500,{each:true}) warnings?:string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @Matches(/^[a-z][a-z0-9_]{0,59}$/,{each:true}) result_keys?:string[];
}

const observationOptions:Record<string,string[]>={
  soil_condition:['dry','moist','waterlogged'],rain:['yes','no'],vigor:['low','medium','high'],
  leaf_color:['yellowish','light_green','dark_green'],apparent_health:['poor','fair','good'],
  incident_type:['waterlogging','standing_water','physical_damage','frost','strong_wind','other'],
};

class Followup { @IsOptional() @IsUUID() id?:string; @IsIn(["better","same","worse"]) outcome:string; }

@Controller()
export class FieldAgendaController {
  constructor(@Inject(DomainService) private readonly domain:DomainService,
    @Inject(SoilParcelService) private readonly soil:SoilParcelService,@Inject(SupabaseFactory) private readonly factory:SupabaseFactory) {}

  @Get('crops/:id/agenda') async agenda(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    const crop=await this.domain.crop(ctx,id);
    const ownsActiveCrop=crop.owner_id===ctx.user.id && !crop.archived_at;
    let calculation=await this.soil.runs(ctx,id);
    if(ownsActiveCrop && calculation.status==='ready_to_calculate') {
      await this.soil.calculate(ctx,id);
      calculation=await this.soil.runs(ctx,id);
    }
    const evaluation=ownsActiveCrop
      ? unwrap<any>(await ctx.db.rpc('evaluate_field_agenda',{p_crop_id:id})) : {missing:[],review_count:0,routine_evaluated:false};
    const tasks=unwrap<any[]>(await ctx.db.from('tasks').select('*,rule:field_rules(*),followup:field_followups(outcome,created_at)').eq('crop_id',id)
      .not('field_rule_id','is',null).eq('field_obsolete',false).order('due_at',{nullsFirst:false}).limit(500));
    const today=limaDate();
    const result=tasks.map(task=>{
      if(!task.rule || !['pending','partial'].includes(task.status)) return task;
      const day=limaDate(new Date(task.due_at));
      const required=task.rule.requires_rule_key;
      const completed=!required || tasks.some(entry=>entry.rule?.rule_key===required && entry.rule.stage===task.rule.stage && entry.status==='completed' && entry.due_at<=task.due_at);
      const blocked=day>today ? `Disponible desde el ${day}` : completed ? null : 'Primero completa la labor anterior';
      const currentCalculation=task.rule.event==='plan_calculated' && calculation.saved_plan?.id===task.field_event_key;
      const resultKeys:string[]=task.rule.result_keys??[];
      const amounts=currentCalculation && !blocked && calculation.result
        ? Object.fromEntries(resultKeys.filter(key=>Object.hasOwn(calculation.result!,key)).map(key=>[key,calculation.result![key]])) : {};
      return {...task,blocked_reason:task.rule.event==='plan_calculated' && !currentCalculation ? 'El equipo técnico debe confirmar el cálculo vigente.' : blocked,scheduled_day:day,
        ...(task.rule.event==='plan_calculated' ? {plan_calculation_id:task.field_event_key,recommended_amounts:amounts} : {})};
    });
    const guidance=ownsActiveCrop&&crop.crop_type?.slug==='cafe'
      ?await parcelGuidance(ctx,this.factory,crop,result,calculation).catch(()=>null):null;
    return {...evaluation,stage:crop.stage,tasks:result,calculation,guidance};
  }

  @Post('tasks/:id/followup') async outcome(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,@Body() body:Followup){
    const entry=await ctx.db.from('field_followups').insert({task_id:id,outcome:body.outcome});
    if(entry.error?.code!=='23505')unwrap(entry);
    return unwrap(await ctx.db.from('field_followups').select('*').eq('task_id',id).single());
  }

  @Roles('agronomist','admin') @Get('agronomy/guidance/folders')
  async folders(@Context() ctx:AuthRequest, @Query('page',new DefaultValuePipe(0),ParseIntPipe) page:number){
    if(page<0) throw new BadRequestException('Página inválida.');
    return unwrap(await ctx.db.from('guidance_folders').select('*')
      .order('latest',{ascending:false}).order('crop_id').range(page*50,page*50+50));
  }

  @Roles('agronomist','admin') @Get('agronomy/guidance/parcel/:id')
  async parcelHistory(@Context() ctx:AuthRequest, @Param('id',uuid) id:string,
    @Query('page',new DefaultValuePipe(0),ParseIntPipe) page:number){
    if(page<0) throw new BadRequestException('Página inválida.');
    return unwrap(await ctx.db.from('parcel_guidance').select('id,created_at,evidence,recommendation')
      .eq('crop_id',id).order('created_at',{ascending:false}).order('id',{ascending:false})
      .range(page*20,page*20+19));
  }

  @Roles('agronomist','admin') @Get('agronomy/guidance') async monitoring(@Context() ctx:AuthRequest){
    return unwrap(await ctx.db.from('parcel_guidance').select('*,crop:crops(name)').order('created_at',{ascending:false}).limit(100));
  }

  @Post('field-rules/:id/archive') async archive(@Context() ctx:AuthRequest,@Param('id',uuid) id:string){
    await this.principal(ctx);
    unwrap(await ctx.db.rpc('archive_field_rule',{p_id:id}));
    return {archived:true};
  }

  @Get('me/task-reminders') async reminders(@Context() ctx:AuthRequest) {
    const owned=unwrap<Array<{id:string}>>(await ctx.db.from('crops').select('id').eq('owner_id',ctx.user.id).is('archived_at',null).limit(500));
    for(const crop of owned) unwrap(await ctx.db.rpc('evaluate_field_agenda',{p_crop_id:crop.id}));
    return unwrap(await ctx.db.rpc('actionable_task_reminders',{p_from:`${limaDate()}T00:00:00-05:00`}));
  }

  @Roles('agronomist','admin') @Get('agronomy/field-reviews') async reviewCases(@Context() ctx:AuthRequest) {
    return unwrap(await ctx.db.from('field_review_cases').select('*,rule:field_rules(title,version),crop:crops(id,name),report:reports(id,title,observed_at)').order('created_at',{ascending:false}).limit(100));
  }

  @Roles('agronomist','admin') @Get('agronomy/field-reviews/:id') async reviewContext(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    const item=unwrap<{crop_id:string;source_report_id:string|null;reason:string}>(await ctx.db.from('field_review_cases').select('crop_id,source_report_id,reason').eq('id',id).single());
    const [reports,application]=await Promise.all([
      ctx.db.from('reports').select('id,title,observed_at,notes,photo_paths,report_photos(path)').eq('crop_id',item.crop_id).order('observed_at',{ascending:false}).limit(5),
      ctx.db.from('activities').select('title,performed_at,status,details').eq('crop_id',item.crop_id).eq('category','fertilization').neq('status','skipped').order('performed_at',{ascending:false}).limit(1).maybeSingle(),
    ]);
    const recent=unwrap<any[]>(reports).map(({report_photos,...row})=>({...row,photo_paths:[...new Set([...(row.photo_paths??[]),...(report_photos??[]).map((photo:{path:string})=>photo.path)])]}));
    const source=item.source_report_id && !recent.some(row=>row.id===item.source_report_id) ? await this.domain.report(ctx,item.source_report_id) : null;
    return {reason:item.reason,reports:source ? [source,...recent] : recent,application:unwrap(application)};
  }

  private async principal(ctx:AuthRequest) {
    if (ctx.role!=='agronomist' || !unwrap(await ctx.db.from('mvp_staff_permissions').select('capability').eq('user_id',ctx.user.id).eq('capability','principal_agronomist').maybeSingle())) {
      throw new ForbiddenException('Sólo el agrónomo principal puede gestionar estas reglas.');
    }
  }
  @Get('field-rules') async rules(@Context() ctx:AuthRequest) {
    await this.principal(ctx);
    return unwrap(await ctx.db.from('field_rules').select('*,illustration:field_rule_illustrations(alt_text)').order('rule_key').order('version',{ascending:false}));
  }
  @Post('field-rules') async draft(@Context() ctx:AuthRequest,@Body() body:FieldRuleDraft) {
    await this.principal(ctx);
    const conditions=Object.entries(body.observation_conditions??{});
    if(conditions.length && (body.event!=='observation'||conditions.some(([field,value])=>
      field==='library_entry_id' ? typeof value!=='string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) :
        !Object.hasOwn(observationOptions,field)||!observationOptions[field].includes(value))))
      throw new BadRequestException('Elige condiciones válidas para la observación.');
    if((body.observation_days??1)>(body.observation_window_days??1) ||
      ((body.observation_days??1)>1 || (body.observation_window_days??1)>1) && !conditions.length)
      throw new BadRequestException('Selecciona una condición y un periodo suficiente para las observaciones.');
    return unwrap(await ctx.db.from('field_rules').insert(body).select('*').single());
  }
  @Post('field-rules/:id/approve') @HttpCode(200) async approve(@Context() ctx:AuthRequest,@Param('id',uuid)id:string) {
    await this.principal(ctx);
    return unwrap(await ctx.db.rpc('approve_field_rule',{p_rule_id:id}));
  }

  @Get('field-rules/:id/guide') async guide(@Context() ctx:AuthRequest,@Param('id',uuid) id:string) {
    return unwrap(await ctx.db.from('field_rules')
      .select('id,version,title,explanation,steps,tip,materials,warnings,work_time,approved_at,illustration:field_rule_illustrations(webp_base64,alt_text)')
      .eq('id',id).single());
  }

  @Post('field-rules/:id/illustration') @HttpCode(200)
  @UseInterceptors(FileInterceptor('file',{limits:{fileSize:2*1024*1024,files:1,fields:1}}))
  async illustration(@Context() ctx:AuthRequest,@Param('id',uuid) id:string,
    @UploadedFile() file:Express.Multer.File|undefined,@Body('alt_text') altText:unknown) {
    await this.principal(ctx);
    if(!file || file.mimetype!=='image/webp' || typeof altText!=='string' || !altText.trim() || altText.trim().length>180) {
      throw new BadRequestException('Adjunta una imagen WebP y una descripción de hasta 180 caracteres.');
    }
    let image:Buffer;
    try {
      const decoder=sharp(file.buffer,{limitInputPixels:8_000_000});
      if((await decoder.metadata()).format!=='webp') throw new Error('Expected WebP');
      image=await decoder.resize({width:1024,height:768,fit:'inside',withoutEnlargement:true}).webp({quality:76}).toBuffer();
    } catch {
      throw new BadRequestException('No se pudo leer la ilustración WebP.');
    }
    if(image.length>196608) throw new BadRequestException('Reduce el tamaño de la ilustración WebP.');
    unwrap(await ctx.db.rpc('save_field_rule_illustration',{p_rule_id:id,p_webp_base64:image.toString('base64'),p_alt_text:altText.trim()}));
    return {saved:true};
  }
}
