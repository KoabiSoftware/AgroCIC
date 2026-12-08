import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { DomainService, unwrap } from './domain';
import { AuthRequest, SupabaseFactory } from './security';
import { chooseReference, measuredField, runMethod, type Method, type Reference, type SoilField } from './soil-methods';
import type { SoilIssue } from './soil-review';
import { coffeePilotVersion } from './coffee-pilot';

type Row=Record<string,any>;
type PublicSource={id:string;revision:number;sampled_on:string|null;sample_code?:string;distance_km?:number;difference_m?:number};
const limaDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const messages:Record<string,string>={
  own:'Plan basado en el análisis de tu parcela',reference:'Plan basado en un análisis de referencia',
  weak_reference:'La referencia disponible es débil. Revisa la advertencia del método vigente.',
  no_reference:'Aún no tenemos una referencia de suelo validada para las condiciones de tu parcela. Puedes seguir registrando tus actividades y aportar un análisis propio o solicitar orientación.',
  pending_criteria:'Pendiente de configurar criterios de referencia',missing_data:'Completa los datos indicados para evaluar el suelo de tu parcela.',
};
const recalcIssue:SoilIssue={code:'recalculation_not_configured',title:'Recálculo posterior pendiente',
  message:'Faltan reglas aprobadas para incorporar las aplicaciones realizadas, incluidas dosis parciales, omisiones y sustituciones.',
  responsible:'Agrónomo con permiso técnico'};

@Injectable()
export class SoilParcelService {
  constructor(@Inject(DomainService) private readonly domain:DomainService,@Inject(SupabaseFactory) private readonly factory:SupabaseFactory) {}

  async evaluate(ctx:AuthRequest,cropId:string,explicit?:string|null) {
    const crop=await this.domain.crop(ctx,cropId);
    const [analyses,planResult]=await Promise.all([
      (async()=>{
        const query=ctx.db.from('soil_analyses').select('id,revision,sample_code,sampled_on,sample_type,validated_parameters,validated_at')
          .eq('crop_id',cropId).eq('review_status','validated').order('sampled_on',{ascending:false,nullsFirst:false})
          .order('validated_at',{ascending:false}).order('id').limit(50);
        return unwrap<Row[]>(await (explicit ? query.eq('id',explicit) : query));
      })(),
      ctx.db.from('plans').select('id,details').eq('crop_id',cropId).order('updated_at',{ascending:false}).order('id').limit(1).maybeSingle(),
    ]);
    const plan=unwrap<Row|null>(planResult);
    if(explicit && !analyses.length) throw new BadRequestException('Elige un análisis revisado de esta parcela.');
    const selectedMode=plan?.details?.fertilization_mode;
    const mode=selectedMode==='organic'||selectedMode==='chemical' ? selectedMode : null;
    const admin=process.env.SUPABASE_SERVICE_ROLE_KEY ? this.factory.admin() : null;
    const version=admin && (mode==='organic'||mode==='chemical') ? unwrap<Row|null>(await admin.from('agronomic_formula_versions')
      .select('id,version,managed_definition,previous_version_id').eq('crop_type_id',crop.crop_type_id).eq('modality',mode)
      .eq('status','approved').not('managed_definition','is',null).is('superseded_at',null).maybeSingle()) : null;
    const method=version?.managed_definition as Method|undefined;
    const isPilot=version?.version===coffeePilotVersion;
    const soilInputs=method?.inputs.filter(input=>input.from==='soil')??[];
    const isMissing=(row:Row,input:Method['inputs'][number])=>measuredField(row.validated_parameters??[],input.field,input.unit)==null;
    const usableOwn=method ? analyses.find(row=>(!isPilot || row.sample_type==='own') && soilInputs.every(input=>!isMissing(row,input))) : undefined;
    if(explicit && method && !usableOwn) throw new BadRequestException('El análisis elegido requiere resultados con las unidades del método vigente.');
    const reviewedOwn=usableOwn??analyses[0];
    let chosen:PublicSource|undefined=usableOwn && {id:usableOwn.id,revision:usableOwn.revision,sampled_on:usableOwn.sampled_on,sample_code:usableOwn.sample_code};
    let fields:SoilField[]=usableOwn?.validated_parameters??[];
    let status=chosen ? 'own' : isPilot ? 'missing_data' : 'pending_criteria';
    let allowed=!!chosen;
    const diagnostics:SoilIssue[]=[];
    const add=(code:string,title:string,message:string,responsible:string)=>diagnostics.push({code,title,message,responsible});
    if(!mode) add('modality_missing','Datos incompletos',plan ? 'Selecciona la modalidad orgánica o química en el plan de Aplicar.' :
      'Crea el plan de la parcela en Aplicar y selecciona su modalidad de fertilización.','Agricultor');
    else if(!admin) add('method_service_unavailable','Evaluación no disponible','El equipo debe revisar la configuración del servidor de cálculos.','Administración');
    else if(!method) add('method_unpublished','Método sin publicar','Publicar una versión operativa para este cultivo y modalidad, con fórmulas, variables y casos comprobados.','Agrónomo con permiso técnico');
    if(reviewedOwn && isPilot && reviewedOwn.sample_type!=='own') add('pilot_requires_own','Análisis propio requerido para el piloto',
      'Confirma la vinculación del informe como análisis propio de esta parcela y valida sus resultados.','Administración o agrónomo autorizado');
    if(reviewedOwn && method && !usableOwn && soilInputs.some(input=>isMissing(reviewedOwn,input))) {
      const missingFields=soilInputs.filter(input=>isMissing(reviewedOwn,input)).map(input=>`${input.field} (${input.unit})`);
      add('analysis_incomplete','Datos incompletos en el análisis propio',`Cotejar resultados inequívocos y unidades para ${missingFields.join(', ')}.`,
        'Administración o agrónomo autorizado');
    }
    if(!chosen && !method?.references && !isPilot) add('reference_criteria_pending','Referencia no evaluable',
      'Se necesitan criterios publicados de distancia, altitud, antigüedad, calidad y exclusiones si se desea usar una referencia.','Agrónomo con permiso técnico');
    if(!chosen && method?.references && (crop.latitude==null||crop.longitude==null||crop.soil_altitude_m==null)) {
      status='missing_data';
      add('reference_location_pending','Ubicación pendiente para buscar referencias',
        `Registrar ${crop.latitude==null||crop.longitude==null?'el punto exacto de la parcela':''}${(crop.latitude==null||crop.longitude==null)&&crop.soil_altitude_m==null?' y ':''}${crop.soil_altitude_m==null?'la altitud de la parcela':''}.`,
        'Agricultor para el punto y administración o agrónomo autorizado para la altitud');
    }
    if(!chosen && method?.references && admin && status!=='missing_data') {
      const candidates:Reference[]=[];
      for(let start=0;;start+=500) {
        const rows=unwrap<Row[]>(await admin.from('soil_analyses').select('id,revision,sampled_on,latitude,longitude,altitude_m,validated_parameters,location:soil_localities(department)')
          .eq('sample_type','reference').eq('review_status','validated').not('reference_authorized_at','is',null)
          .is('retired_at',null).or('owner_id.is.null,reference_consent_at.not.is.null').order('id').range(start,start+499));
        candidates.push(...rows.map(row=>({...row,fields:row.validated_parameters??[],department:row.location?.department} as Reference)));
        if(rows.length<500) break;
      }
      const match=chooseReference({latitude:crop.latitude,longitude:crop.longitude,altitude_m:crop.soil_altitude_m??null},candidates,
        {...method.references,required_fields:[...method.references.required_fields,...soilInputs.map(input=>({code:input.field,unit:input.unit}))]},limaDate());
      status=match.status;
      if(match.status==='no_reference') add('reference_no_match','Sin referencia elegible',messages.no_reference,'Agricultor o agrónomo autorizado');
      if('item' in match && match.item) {
        chosen={id:match.item.id,revision:match.item.revision,sampled_on:match.item.sampled_on,distance_km:match.distance_km,difference_m:match.difference_m};
        fields=match.item.fields; allowed=match.can_calculate;
      }
    }
    if(!reviewedOwn && !chosen) add('own_analysis_unavailable','Análisis propio sin datos revisados',
      'Puedes aportar el informe o solicitar el cotejo de un documento ya registrado.','Agricultor para aportar y equipo técnico para revisar');
    const publicSource=chosen && {...chosen,type:status,message:messages[status]};
    if(admin && !explicit) {
      const assessment=await admin.from('soil_parcel_assessments').upsert({crop_id:cropId,status,public_source:publicSource??null,evaluated_at:new Date().toISOString()});
      unwrap(assessment);
    }
    let result:ReturnType<typeof runMethod>['result']=null;
    let interpretations;
    let inputs:Record<string,number|null>|undefined;
    const continuation=plan?.details?.application_history==='previous';
    if(continuation) diagnostics.push(recalcIssue);
    if(method?.stages.length && !method.stages.includes(crop.stage)) add('stage_not_covered','Etapa sin método aplicable',
      'Comprueba la etapa de la parcela y la cobertura de la versión publicada.','Agricultor y agrónomo con permiso técnico');
    else if(method && allowed && chosen && !continuation) {
      const parcelValues:Row={area_ha:crop.area_ha,density_plants_ha:plan?.details?.plants_per_ha,target_yield_qq_ha:plan?.details?.target_yield_qq_ha,
        altitude_m:crop.soil_altitude_m};
      inputs=Object.fromEntries(method.inputs.map(variable=>[variable.key,variable.from==='soil' ? measuredField(fields,variable.field,variable.unit) : parcelValues[variable.field]??null]));
      const evaluated=runMethod(method,inputs);
      result=evaluated.result; interpretations=evaluated.interpretations;
      if(evaluated.missing.length) add('required_values_missing','Datos incompletos o fuera de las condiciones del método',
        evaluated.missing.join(' · '),'Agricultor y agrónomo autorizado');
    } else if(chosen && !allowed) {
      add('weak_reference_no_dose','Referencia débil con dosis retenida','La regla vigente permite consultar su procedencia y requiere orientación antes de calcular.','Agrónomo autorizado');
    }
    const sourceMessage=publicSource?.message ?? (isPilot ? 'El piloto requiere un análisis propio revisado con los datos de su alcance.' :
      reviewedOwn && !method ? 'Hay un análisis propio revisado disponible. Su uso se comprobará con el método publicado.' : messages[status]);
    return {status:result?'calculated':'pending_configuration',result,interpretations,source:publicSource??null,source_status:status,
      source_message:sourceMessage,missing:diagnostics.map(item=>item.message),diagnostics,recalculation:recalcIssue,
      own_reviewed_analysis:reviewedOwn ? {id:reviewedOwn.id,sample_code:reviewedOwn.sample_code,sampled_on:reviewedOwn.sampled_on} : null,
      method:version ? {id:version.id,version:version.version} : null,plan_id:plan?.id??null,continuation,
      inputs,input_details:method?.inputs.map(variable=>({key:variable.key,field:variable.field,unit:variable.unit,from:variable.from,value:inputs?.[variable.key]??null})),
      reason:status==='reference' || status==='weak_reference' ? 'Cumple los límites publicados de distancia, altitud, fecha y calidad; se priorizó la referencia más cercana.' : messages[status]};
  }

  private sameInputs(previous:Row,evaluation:Awaited<ReturnType<SoilParcelService['evaluate']>>) {
    const oldSource=previous.input_snapshot?.source;
    const oldInputs=previous.input_snapshot?.inputs??{};
    const inputs=evaluation.inputs??{};
    return previous.formula_version_id===evaluation.method?.id && oldSource?.id===evaluation.source?.id &&
      oldSource?.revision===evaluation.source?.revision && Object.keys(oldInputs).length===Object.keys(inputs).length &&
      Object.entries(inputs).every(([key,value])=>oldInputs[key]===value);
  }

  private async hasNewApplications(ctx:AuthRequest,cropId:string,after:string|undefined) {
    if(!after) return false;
    return !!unwrap(await ctx.db.from('activities').select('id').eq('crop_id',cropId).eq('category','fertilization')
      .in('status',['completed','partial','skipped']).gt('created_at',after).limit(1).maybeSingle());
  }

  async runs(ctx:AuthRequest,cropId:string) {
    const [evaluation,runs]=await Promise.all([this.evaluate(ctx,cropId),ctx.db.from('agronomic_calculations')
      .select('id,crop_id,requested_by,formula_version_id,plan_revision,parent_id,status,input_snapshot,result,created_at')
      .eq('crop_id',cropId).order('created_at',{ascending:false}).limit(100)]);
    const records=unwrap<Row[]>(runs);
    const latest=records.find(row=>row.status==='calculated');
    const requiresRecalculation=evaluation.continuation||await this.hasNewApplications(ctx,cropId,latest?.created_at);
    const needsReview=!!latest && !this.sameInputs(latest,evaluation);
    const pilotReady=evaluation.method?.version===coffeePilotVersion&&!!evaluation.result&&!latest;
    const saved=latest&&!needsReview&&!requiresRecalculation&&evaluation.result ? latest : null;
    return {...evaluation,result:needsReview || requiresRecalculation || pilotReady ? null : saved?.result??evaluation.result,
      proposed_result:needsReview && !requiresRecalculation ? evaluation.result : null,
      status:requiresRecalculation ? 'pending_configuration' : needsReview ? 'pending_plan_review' : pilotReady ? 'ready_to_calculate' : evaluation.status,
      message:requiresRecalculation ? 'Recálculo posterior pendiente' : needsReview ? 'El plan tiene una revisión pendiente' :
        pilotReady ? 'Requisitos completos. Genera tu plan de fertilización.' : evaluation.result ? 'Resultado del método publicado' : 'Pendiente de configuración agronómica',
      saved_plan:saved ? {id:saved.id,plan_revision:saved.plan_revision,created_at:saved.created_at} : null,
      requires_recalculation:requiresRecalculation,
      needs_plan_review:needsReview,runs:records};
  }

  async calculate(ctx:AuthRequest,cropId:string,analysisId?:string|null,parentId?:string|null) {
    await this.domain.ownCrop(ctx,cropId);
    const evaluation=await this.evaluate(ctx,cropId,analysisId);
    if(!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const pending=unwrap<Row>(await ctx.db.rpc('request_agronomic_calculation',{
        p_crop_id:cropId,p_analysis_id:analysisId??null,p_parent_id:parentId??null,
      }));
      return {...pending,diagnostics:evaluation.diagnostics};
    }
    if(parentId && !unwrap(await ctx.db.from('agronomic_calculations').select('id').eq('id',parentId).eq('crop_id',cropId).maybeSingle()))
      throw new BadRequestException('El cálculo que deseas revisar no pertenece a la parcela.');
    const previous=unwrap<Row|null>(await ctx.db.from('agronomic_calculations').select('*')
      .eq('crop_id',cropId).eq('status','calculated').order('created_at',{ascending:false}).limit(1).maybeSingle());
    const requiresRecalculation=evaluation.continuation||await this.hasNewApplications(ctx,cropId,previous?.created_at);
    const revisionRequired=previous && !this.sameInputs(previous,evaluation);
    const planVersion=evaluation.plan_id ? unwrap<Row|null>(await ctx.db.from('plan_versions').select('revision')
      .eq('crop_id',cropId).eq('plan_id',evaluation.plan_id).order('revision',{ascending:false}).limit(1).maybeSingle()) : null;
    const reuse=previous && !parentId && !revisionRequired && !requiresRecalculation && evaluation.result && previous.plan_revision===(planVersion?.revision??null);
    const saved:Row=reuse ? previous : unwrap(await this.factory.admin().rpc('persist_agronomic_calculation',{p_value:{crop_id:cropId,requested_by:ctx.user.id,
      formula_version_id:evaluation.method?.id??null,plan_revision:planVersion?.revision??null,parent_id:parentId??((revisionRequired||requiresRecalculation) ? previous?.id : null),
      status:requiresRecalculation?'pending_configuration':evaluation.status,result:requiresRecalculation?null:evaluation.result,
      input_snapshot:{source:evaluation.source,source_status:evaluation.source_status,
        reason:requiresRecalculation?recalcIssue.message:evaluation.reason,missing:requiresRecalculation?[recalcIssue.message,...evaluation.missing]:evaluation.missing,
        inputs:evaluation.inputs,input_details:evaluation.input_details,diagnostics:evaluation.diagnostics,interpretations:evaluation.interpretations,
        method:evaluation.method,plan_revision:planVersion?.revision??null},
    }}));
    if(saved.status!=='calculated') return saved;
    const agenda=await ctx.db.rpc('evaluate_field_agenda',{p_crop_id:cropId});
    return {...saved,agenda_synced:!agenda.error};
  }
}
