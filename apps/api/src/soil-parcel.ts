import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { DomainService, unwrap } from './domain';
import { AuthRequest, SupabaseFactory } from './security';
import { sampleAge } from './coffee-program';
import { coffeeProgram191 } from './coffee-191';
import { coffee191PlanFields } from './coffee-191-setup';
import {regionalObservations,coffeeReferenceCandidates,coffeeReferenceMissingReason,coffeeReferencePolicy,type OfficialReference} from './regional-observations';
import {coffeePhGuidance} from './coffee-ph-guidance';
import {officialSoilSourceHashes} from './official-drive';
import { parcelDistrict } from './parcel-location';
import { chooseReference, measuredField, normalized, runMethod, type Method, type Reference, type SoilField } from './soil-methods';
import type { SoilIssue } from './soil-review';

type Row=Record<string,any>;
type PublicSource={id:string;revision:number;sampled_on:string|null;locality:string;distance_km?:number;difference_m?:number};
const limaDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const messages:Record<string,string>={
  own:'Análisis propio validado por el equipo técnico.',
  reference:'Referencia de suelo de tu zona aprobada por AgroCIC.',
  weak_reference:'La muestra de tu zona tiene similitud limitada con las condiciones de tu parcela.',
  no_reference:'Por ahora, AgroCIC no tiene una muestra aprobada que sea adecuada para tu parcela.',
  pending_criteria:'El equipo técnico está preparando el método para usar las muestras de tu zona.',
  missing_data:'Completa los datos de tu parcela para buscar una referencia de suelo.',
};
const recalcIssue:SoilIssue={code:'recalculation_not_configured',title:'Recálculo posterior pendiente',
  message:'Actualiza los fertilizantes y cantidades realmente aplicados para evaluar el saldo pendiente.',
  responsible:'Agrónomo con permiso técnico'};

@Injectable()
export class SoilParcelService {
  constructor(@Inject(DomainService) private readonly domain:DomainService,@Inject(SupabaseFactory) private readonly factory:SupabaseFactory) {}

  async evaluate(ctx:AuthRequest,cropId:string) {
    const crop=await this.domain.crop(ctx,cropId);
    const plan=unwrap<Row|null>(await ctx.db.from('plans').select('id,details,created_at,updated_at').eq('crop_id',cropId)
      .order('updated_at',{ascending:false}).order('id').limit(1).maybeSingle());
    const selectedMode=plan?.details?.fertilization_mode;
    const mode=selectedMode==='organic'||selectedMode==='chemical' ? selectedMode : null;
    const admin=process.env.SUPABASE_SERVICE_ROLE_KEY ? this.factory.admin() : null;
    const version=admin&&mode ? unwrap<Row|null>(await admin.from('agronomic_formula_versions')
      .select('id,version,managed_definition').eq('crop_type_id',crop.crop_type_id).eq('modality',mode)
      .eq('status','approved').not('managed_definition','is',null).is('superseded_at',null).maybeSingle()) : null;
    const method=version?.managed_definition as Method|undefined;
    const criteria=method?.references;
    const soilInputs=method?.inputs.filter(input=>input.from==='soil')??[];
    const point={latitude:crop.latitude??null,longitude:crop.longitude??null,altitude_m:crop.soil_altitude_m??null};
    const parcel={...point,stage:crop.stage};
    const planVersion=plan ? unwrap<Row|null>(await ctx.db.from('plan_versions').select('revision')
      .eq('crop_id',cropId).eq('plan_id',plan.id).order('revision',{ascending:false}).limit(1).maybeSingle()) : null;
    const diagnostics:SoilIssue[]=[];
    const add=(code:string,title:string,message:string,responsible:string)=>diagnostics.push({code,title,message,responsible});
    let status='pending_criteria';
    let chosen:PublicSource|undefined;
    let fields:SoilField[]=[];
    let allowed=false;

    const today=limaDate();
    const own=unwrap<Row|null>(await ctx.db.from('soil_analyses').select('id,revision,sampled_on,validated_parameters,crop_id,sample_type,review_status,retired_at,depth_cm,altitude_m')
      .eq('crop_id',cropId).eq('sample_type','own').eq('review_status','validated').is('retired_at',null)
      .lte('sampled_on',today).order('sampled_on',{ascending:false}).order('validated_at',{ascending:false}).order('id').limit(1).maybeSingle());
    let workbook:Row|null=null;
    const isCoffee191=crop.crop_type?.slug==='cafe';
    if(isCoffee191&&plan){
      const missing=coffee191PlanFields(plan.details??{});
      if(missing.length)add('official_191_setup','Actualiza los datos de tu plan','Completa: '+missing.join(', ')+'. Tus demás datos se conservan.','Agricultor');
    }
    const pendingOwn=isCoffee191&&(!own||sampleAge(own.sampled_on,today)!=='current')?unwrap<Row|null>(await ctx.db.from('soil_analyses').select('id,review_status,sampled_on')
      .eq('crop_id',cropId).eq('sample_type','own').in('review_status',['pending','draft']).is('retired_at',null)
      .order('created_at',{ascending:false}).limit(1).maybeSingle()):null;
    if(own&&(isCoffee191?sampleAge(own.sampled_on,today)==='current':sampleAge(own.sampled_on,today)!=='historical')){
      status='own';
      fields=own.validated_parameters??[];
      chosen={id:own.id,revision:own.revision,sampled_on:own.sampled_on,locality:crop.name};
      if(crop.crop_type?.slug==='cafe'&&admin){
        try{
          if(!plan)throw new BadRequestException('Completa la configuración de tu plan.');
          if(await this.hasNewApplications(ctx,cropId,plan.details?.application_history==='none'?plan.created_at:plan.updated_at))throw new BadRequestException('Actualiza los abonamientos realizados antes de consultar una nueva dosis.');
          workbook=coffeeProgram191(own,crop,plan.details??{},today);
        }catch(error){
          if(!(error instanceof BadRequestException))throw error;
          add('official_191_required','Completa tu plan de fertilización',error.message,'Agricultor y equipo técnico');
        }
      }else add('own_pending','Análisis propio validado','El programa oficial de este cultivo aún no está disponible.','Agrónomo');
    }else if(isCoffee191&&pendingOwn){
      status='pending_criteria';
      if(pendingOwn.review_status==='pending')add('own_soil_pending','Análisis en revisión','Tu análisis propio está en revisión. Mientras tanto, AgroCIC consulta las referencias y guías oficiales disponibles.','Equipo técnico');
      else add('own_soil_draft','Análisis sin enviar','Tu análisis está como borrador; puedes enviarlo después. AgroCIC también consulta su información oficial.','Agricultor');
    }else if(isCoffee191&&!method){
      status='pending_criteria';
      add('own_soil_optional','Análisis propio opcional',own?'Tu análisis anterior ya no está vigente. Usamos información regional y guías oficiales mientras tanto.':'No necesitas subir un análisis para recibir orientación. AgroCIC consulta la información oficial de tu zona.','Agricultor');
    }else if(!mode) add('modality_missing','Datos incompletos','Selecciona la modalidad de fertilización en Aplicar.','Agricultor');
    else if(!admin) add('method_service_unavailable','Evaluación no disponible','El equipo debe revisar la configuración del servidor de cálculos.','Administración');
    else if(!method) add('method_unpublished','Método sin publicar','Publica un método operativo para el cultivo y modalidad.','Agrónomo con permiso técnico');
    else if(!criteria) add('reference_criteria_pending','Método pendiente de habilitar para referencias',
      'Publica una versión del método que apruebe el uso de muestras georreferenciadas y sus criterios de selección.','Agrónomo con permiso técnico');

    // MUESTREOS Y REGLAS.xlsx, Reglas C6–C11. Regional guidance without an approved managed method is never a specific dose.
    const referenceFields=isCoffee191?[{code:'ph',unit:'pH'},{code:'organic_matter',unit:'%'},{code:'cec',unit:'meq/100 g'},{code:'phosphorus',unit:'ppm'},{code:'potassium_available',unit:'ppm'},{code:'calcium_exchangeable',unit:'meq/100 g'},{code:'magnesium_exchangeable',unit:'meq/100 g'}]:[];
    const limits=criteria??{strong:{max_km:5,max_altitude_m:50},weak:{max_km:15,max_altitude_m:200},
      weak_behavior:'warn_only' as const,max_age_days:731,required_fields:referenceFields,excluded_departments:[]};
    if(!chosen && admin && !isCoffee191) {
      if(point.latitude==null||point.longitude==null) {
        status='missing_data';
        add('reference_location_pending','Falta ubicar la parcela','Marca la ubicación de tu parcela para buscar muestras en tu zona.','Agricultor');
      }else if(point.altitude_m==null){
        status='missing_data';
        add('reference_altitude_pending','Altitud pendiente','Si conoces la altitud de tu parcela, regístrala para buscar referencias más representativas.','Equipo técnico');
      }else {
        const territory=await parcelDistrict(String(point.latitude),String(point.longitude));
        const candidates:Reference[]=[];
        const neighbors=new Set<string>();
        {
          const latitudeMargin=15/110;
          for(let start=0;;start+=500) {
            const rows=unwrap<Row[]>(await admin.from('soil_analyses').select('id,revision,sampled_on,latitude,longitude,altitude_m,validated_parameters')
              .eq('sample_type','reference').in('source_sha256',officialSoilSourceHashes).eq('review_status','validated').not('reference_authorized_at','is',null)
              .is('retired_at',null).is('owner_id',null)
              .gte('latitude',point.latitude-latitudeMargin).lte('latitude',point.latitude+latitudeMargin)
              .order('id').range(start,start+499));
            for(const row of rows) {
              if(row.latitude==null||row.longitude==null||sampleAge(row.sampled_on,today)==='historical') continue;
              const cropLabel=row.validated_parameters?.find((field:SoilField)=>field.code==='sample_crop')?.value;
              if(!cropLabel||normalized(String(cropLabel))!==normalized(crop.crop_type?.slug??''))neighbors.add(row.id);
              const place=await parcelDistrict(String(row.latitude),String(row.longitude));
              if(!place)continue;
              if(!territory||(['district','province','department'] as const).some(key=>normalized(place[key])!==normalized(territory[key])))neighbors.add(row.id);
              candidates.push({...row,fields:row.validated_parameters??[],department:place.department} as Reference);
            }
            if(rows.length<500) break;
          }
        }
        const match=chooseReference(point,candidates,{...limits,required_fields:[...limits.required_fields,
          ...soilInputs.map(input=>({code:input.field,unit:input.unit}))]},limaDate());
        status=match.status;
        if(match.status==='no_reference') add('reference_no_match','Sin referencia elegible',messages.no_reference,'Equipo técnico');
        if('item' in match && match.item && territory) {
          chosen={id:match.item.id,revision:match.item.revision,sampled_on:match.item.sampled_on,
            distance_km:match.distance_km,difference_m:match.difference_m,
            locality:[...new Set([territory.district,territory.province,territory.department])].join(', ')};
          fields=match.item.fields; allowed=!!criteria&&match.can_calculate&&!neighbors.has(match.item.id)&&sampleAge(match.item.sampled_on,today)==='current';
          if(!allowed)status='weak_reference';
          if(neighbors.has(match.item.id))chosen.locality='zona cercana pendiente de cotejo';
        }
      }
    }
    // Agronomist reply 2026-12-28: unknown prior crop and missing dates are allowed for official
    // regional coffee references; rice is incompatible, altitude is required for doses.
    // Follow-up agronomist approval: use eligible official samples automatically. Preserve source/measurement validation.
    let regionalSummary:ReturnType<typeof regionalObservations>=null;
    let regionalBlock:string|null=null;
    if(isCoffee191&&status!=='own'&&admin){
      if(point.latitude==null||point.longitude==null){
        status='missing_data';
        regionalBlock=coffeeReferenceMissingReason(point,[]);
        add('reference_location_pending','Falta ubicar la parcela','Marca la ubicación de tu parcela para buscar muestras en tu zona.','Agricultor');
      }else{
        if(point.altitude_m==null){
          status='missing_data';
          add('reference_altitude_pending','Altitud pendiente','Registra la altitud de tu parcela para buscar referencias representativas.','Agricultor');
        }
        const latitudeMargin=coffeeReferencePolicy.maxKm/110;
        const regionalRows:OfficialReference[]=[];
        for(let start=0;;start+=500){
          const rows=unwrap<OfficialReference[]>(await admin.from('soil_analyses').select('id,revision,sample_type,review_status,owner_id,crop_id,retired_at,source_sha256,reference_authorized_at,depth_cm,latitude,longitude,altitude_m,sampled_on,validated_parameters')
            .eq('sample_type','reference').in('source_sha256',officialSoilSourceHashes).eq('review_status','validated')
            .is('retired_at',null).is('owner_id',null).is('crop_id',null).gte('latitude',point.latitude-latitudeMargin).lte('latitude',point.latitude+latitudeMargin)
            .order('id').range(start,start+499));
          regionalRows.push(...rows);if(rows.length<500)break;
        }
        regionalSummary=regionalObservations(point,regionalRows,today);
        const candidates=coffeeReferenceCandidates(point,regionalRows);
        regionalBlock=coffeeReferenceMissingReason(point,regionalRows);
        // The nearest eligible sample is chosen before testing fertilizer choices.
        // A missing result cannot cause a fictitious value or a change of soils to fit a product.
        const match=candidates.find(c=>c.canCalculate);
        if(match){
          chosen={id:match.item.id,revision:match.item.revision,sampled_on:match.item.sampled_on,distance_km:match.distance_km,difference_m:match.difference_m,locality:'zona de tu parcela'};
          fields=match.item.validated_parameters;status='reference';
          if(plan&&mode==='chemical'){
            try{
              if(await this.hasNewApplications(ctx,cropId,plan.details?.application_history==='none'?plan.created_at:plan.updated_at))throw new BadRequestException('Actualiza los abonamientos realizados antes de consultar una nueva dosis.');
              workbook=coffeeProgram191(match.item,crop,plan.details??{},today,true);
            }catch(error){
              if(!(error instanceof BadRequestException))throw error;
              add('reference_calculation_blocked','Referencia sin dosis disponible',error.message,'Equipo técnico');
            }
          }
        }
        if(!chosen&&(regionalSummary||candidates.length)&&point.altitude_m!=null&&!diagnostics.some(d=>d.code==='reference_calculation_blocked')){
          status='weak_reference';
          add('reference_compatibility_pending','Referencia regional orientativa',regionalBlock??messages.no_reference,'Equipo técnico');
        }else if(!chosen&&point.altitude_m!=null&&status!=='missing_data'&&!candidates.length){
          status='no_reference';
          add('reference_no_match','Sin referencia elegible',regionalBlock??messages.no_reference,'Equipo técnico');
        }
      }
    }
    if(isCoffee191&&mode==='organic')add('organic_pending','Cálculo orgánico en preparación','Tu plan orgánico está guardado. El equipo agronómico está preparando su fórmula independiente; por ahora puedes consultar las guías oficiales.','Equipo técnico');
    const phGuidance=isCoffee191?coffeePhGuidance(chosen?measuredField(fields,'ph','pH'):null,chosen?(status==='own'?'own':'reference'):'general'):null;
    const publicSource=chosen && {...chosen,type:status,message:messages[status],measurements:{
      ph:measuredField(fields,'ph','pH'),cec:measuredField(fields,'cec','meq/100 g'),organic_matter:measuredField(fields,'organic_matter','%')
    }};
    if(admin) unwrap(await admin.from('soil_parcel_assessments').upsert({crop_id:cropId,status,public_source:publicSource??null,evaluated_at:new Date().toISOString()}));
    let result:ReturnType<typeof runMethod>['result']=null;
    let interpretations;
    let inputs:Record<string,number|null>|undefined;
    const continuation=plan?.details?.application_history==='previous';
    if(continuation&&!workbook&&!isCoffee191&&!diagnostics.some(i=>i.code==='official_191_required')) diagnostics.push(recalcIssue);
    if(!isCoffee191&&status!=='own'&&method?.stages.length && !method.stages.includes(crop.stage)) {
      add('stage_not_covered','Etapa sin método aplicable','Comprueba la etapa de la parcela y la cobertura de la versión publicada.','Agricultor y equipo técnico');
    }else if(!isCoffee191&&method && allowed && chosen && !continuation) {
      const parcelValues:Row={area_ha:crop.area_ha,density_plants_ha:plan?.details?.plants_per_ha,target_yield_qq_ha:plan?.details?.target_yield_qq_ha,
        altitude_m:crop.soil_altitude_m};
      inputs=Object.fromEntries(method.inputs.map(variable=>[variable.key,variable.from==='soil' ? measuredField(fields,variable.field,variable.unit) : parcelValues[variable.field]??null]));
      const evaluated=runMethod(method,inputs);
      result=evaluated.result; interpretations=evaluated.interpretations;
      if(evaluated.missing.length) add('required_values_missing','Datos incompletos o fuera de las condiciones del método',
        evaluated.missing.join(' · '),'Agricultor y equipo técnico');
    }else if(!isCoffee191&&chosen && !allowed && status!=='own') {
      add('weak_reference_no_dose','Referencia débil con dosis retenida','El método requiere revisión técnica antes de mostrar cantidades.','Equipo técnico');
    }
    const farmerMessages:Record<string,string>={
      modality_missing:'Elige cómo vas a fertilizar en la configuración del plan.',
      reference_location_pending:'Marca la ubicación de tu parcela para buscar muestras en tu zona.',
      reference_altitude_pending:'El equipo técnico debe confirmar la altitud de tu parcela.',
      reference_no_match:messages.no_reference,
      required_values_missing:'Revisa los datos de tu parcela y la configuración de tu plan.',
      stage_not_covered:'El equipo técnico todavía no tiene un método publicado para esta etapa del cultivo.',
      weak_reference_no_dose:'El equipo técnico debe revisar la referencia antes de recomendar cantidades.',
      recalculation_not_configured:'El equipo técnico debe revisar cómo continuar con las aplicaciones que registraste.',
    };
    const coffeeBlock=diagnostics.find(i=>i.code==='official_191_setup');
    const guidanceBasis=isCoffee191&&status!=='own'?{kind:chosen?'regional':regionalSummary?'regional_observations':'official_guides',label:chosen?'Referencia de suelo de tu zona':regionalSummary?'Datos de suelo de la zona':'Orientación con información oficial',message:chosen?'AgroCIC consulta una muestra regional oficial compatible. No es una medición de tu parcela.':regionalSummary?'Consulta los rangos observados en las muestras oficiales de la zona. Son orientativos, no resultados de tu parcela ni una base para indicar dosis.':'AgroCIC utiliza las guías oficiales y tus observaciones. Aún no hay una referencia de suelo compatible confirmada para indicar cantidades.',own_analysis_status:pendingOwn?.review_status??(own?'historical':'none')}:null;
    const organicBlock=diagnostics.find(i=>i.code==='organic_pending');
    const referenceBlocked=diagnostics.find(i=>i.code==='reference_calculation_blocked');
    const farmerMessage=organicBlock?organicBlock.message:workbook&&status==='reference'?'Tu plan referencial se calculó automáticamente con una muestra regional oficial.':coffeeBlock&&!workbook?coffeeBlock.message:referenceBlocked&&!workbook?referenceBlocked.message:!workbook&&isCoffee191&&status!=='own'&&regionalBlock?regionalBlock:guidanceBasis?guidanceBasis.message:status==='own'?(workbook?'Tu plan de fertilización se calculó automáticamente con tu análisis de suelo validado.':diagnostics.find(i=>i.code==='official_191_required')?.message??'Tu análisis fue validado. Completa la configuración del plan.'):farmerMessages[diagnostics[0]?.code]??messages.pending_criteria;
    return {status:result||workbook?'calculated':'pending_configuration',result,interpretations,source:publicSource??null,source_status:status,
      source_message:messages[status],missing:diagnostics.map(item=>item.message),diagnostics,recalculation:recalcIssue,
      farmer_message:farmerMessage,parcel,plan_revision:planVersion?.revision??null,
      workbook,ph_guidance:phGuidance,guidance_basis:guidanceBasis,regional_summary:regionalSummary,own_reviewed_analysis:status==='own'?chosen?.id:null,method:!isCoffee191&&status!=='own'&&version ? {id:version.id,version:version.version} : null,continuation,
      inputs,input_details:method?.inputs.map(variable=>({key:variable.key,field:variable.field,unit:variable.unit,from:variable.from,value:inputs?.[variable.key]??null})),
      reason:messages[status]};
  }

  private sameInputs(previous:Row,evaluation:Awaited<ReturnType<SoilParcelService['evaluate']>>) {
    const oldSource=previous.input_snapshot?.source;
    const oldInputs=previous.input_snapshot?.inputs??{};
    const inputs=evaluation.inputs??{};
    const oldParcel=previous.input_snapshot?.parcel;
    return previous.formula_version_id===evaluation.method?.id && oldSource?.type===evaluation.source?.type &&
      oldSource?.id===evaluation.source?.id && Object.entries(evaluation.parcel).every(([key,value])=>oldParcel?.[key]===value) &&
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
    const requiresRecalculation=!evaluation.workbook&&(evaluation.continuation||await this.hasNewApplications(ctx,cropId,latest?.created_at));
    const saved=latest && !requiresRecalculation && evaluation.result && this.sameInputs(latest,evaluation) &&
      latest.plan_revision===evaluation.plan_revision ? latest : null;
    const ready=!!evaluation.result && !saved && !requiresRecalculation;
    const farmerMessage=evaluation.diagnostics.find(i=>i.code==='organic_pending')?.message??(requiresRecalculation ? evaluation.diagnostics.find(i=>i.code==='official_191_setup'||i.code==='official_191_required')?.message??evaluation.guidance_basis?.message??'Actualiza los abonamientos registrados para recalcular tu plan.' :
      saved ? 'Tu recomendación de fertilización está disponible.' : ready ? 'Tu recomendación está en preparación.' : evaluation.farmer_message);
    return {...evaluation,result:saved?.result??null,farmer_message:farmerMessage,
      proposed_result:null,
      status:requiresRecalculation ? 'pending_configuration' : saved||evaluation.workbook ? 'calculated' : ready ? 'ready_to_calculate' : 'pending_configuration',
      message:farmerMessage,
      saved_plan:saved ? {id:saved.id,plan_revision:saved.plan_revision,created_at:saved.created_at} : null,
      requires_recalculation:requiresRecalculation,
      needs_plan_review:false,runs:records};
  }

  async calculate(ctx:AuthRequest,cropId:string,analysisId?:string|null,parentId?:string|null) {
    await this.domain.ownCrop(ctx,cropId);
    if(analysisId) throw new BadRequestException('AgroCIC selecciona la referencia de suelo según la ubicación de tu parcela.');
    const evaluation=await this.evaluate(ctx,cropId);
    if(evaluation.workbook)return {...evaluation,status:'calculated'};
    if(!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const pending=unwrap<Row>(await ctx.db.rpc('request_agronomic_calculation',{
        p_crop_id:cropId,p_analysis_id:null,p_parent_id:parentId??null,
      }));
      return {...pending,diagnostics:evaluation.diagnostics};
    }
    if(parentId && !unwrap(await ctx.db.from('agronomic_calculations').select('id').eq('id',parentId).eq('crop_id',cropId).maybeSingle()))
      throw new BadRequestException('El cálculo que deseas revisar no pertenece a la parcela.');
    const previous=unwrap<Row|null>(await ctx.db.from('agronomic_calculations').select('*')
      .eq('crop_id',cropId).eq('status','calculated').order('created_at',{ascending:false}).limit(1).maybeSingle());
    const requiresRecalculation=evaluation.continuation||await this.hasNewApplications(ctx,cropId,previous?.created_at);
    const revisionRequired=previous && !this.sameInputs(previous,evaluation);
    const reuse=previous && !parentId && !revisionRequired && !requiresRecalculation && evaluation.result && previous.plan_revision===evaluation.plan_revision;
    const saved:Row=reuse ? previous : unwrap(await this.factory.admin().rpc('persist_agronomic_calculation',{p_value:{crop_id:cropId,requested_by:ctx.user.id,
      formula_version_id:evaluation.method?.id??null,plan_revision:evaluation.plan_revision,parent_id:parentId??((revisionRequired||requiresRecalculation) ? previous?.id : null),
      status:requiresRecalculation?'pending_configuration':evaluation.status,result:requiresRecalculation?null:evaluation.result,
      input_snapshot:{source:evaluation.source,source_status:evaluation.source_status,parcel:evaluation.parcel,
        reason:requiresRecalculation?recalcIssue.message:evaluation.reason,missing:requiresRecalculation?[recalcIssue.message,...evaluation.missing]:evaluation.missing,
        inputs:evaluation.inputs,input_details:evaluation.input_details,diagnostics:evaluation.diagnostics,interpretations:evaluation.interpretations,
        method:evaluation.method,plan_revision:evaluation.plan_revision},
    }}));
    if(saved.status!=='calculated') return saved;
    const agenda=await ctx.db.rpc('evaluate_field_agenda',{p_crop_id:cropId});
    return {...saved,agenda_synced:!agenda.error};
  }
}
