import {officialSoilSourceHashes} from './official-drive';
import {automaticCoffeeReferenceEligible,coffeeReferenceReadingsComplete,compatibleCoffeeCrop,type OfficialReference} from './regional-observations';
export type SoilIssue = {code:string;title:string;message:string;responsible:string};

export const lamasWorkbookHash='b825af941c30120be31bee3c021ef32ec16c93f1898bf48c5aa1b6d97a26c8f3';
const amazonasReportHash='364dd9ecb1350406c72e630b429fd54bc59c450b5fa3a898cd11b5da3314b343';
const reviewer='Administración o agrónomo autorizado';

// These names are transcribed from the identified source, never used to look up an account.
const sources:Record<string,{applicant:string;citation:string}>={
  [lamasWorkbookHash]:{applicant:'Leuder Linares Pérez',citation:'FORMATO CAFE.xlsx, A7'},
  [amazonasReportHash]:{applicant:'Robert Cuachapa Chiarmanchi',citation:'Informe de Amazonas, p. 1, solicitante impreso'},
};

export function sampleReview(sample:Record<string,any>) {
  const issues:SoilIssue[]=[];
  const add=(code:string,title:string,message:string,responsible=reviewer)=>issues.push({code,title,message,responsible});
  const validated=sample.review_status==='validated';
  const autoReference=automaticCoffeeReferenceEligible(sample as OfficialReference);
  const documentary=validated && sample.sample_type==='reference' && !sample.retired_at &&
    !sample.owner_id && !sample.crop_id && !sample.reference_authorized_at;
  const parameters=validated ? sample.validated_parameters : sample.proposed_parameters;
  const fields=Array.isArray(parameters) ? parameters : [];
  if(!validated) add(sample.review_status==='draft'?'draft':'review_pending',sample.review_status==='draft'?'Análisis en borrador':'Revisión de resultados pendiente',
    'Cotejar los valores, las unidades y su procedencia con el original y confirmar la revisión.');
  const missingUnits=fields.filter((field:Record<string,any>)=>typeof field.value==='number' && (!field.unit || /por confirmar|no indicada/i.test(field.unit)));
  if(!fields.some((field:Record<string,any>)=>typeof field.value==='number' && field.kind!=='interpretation'))
    add('incomplete_data','Datos incompletos','Registrar resultados medidos con sus unidades y tabla de origen.');
  else if(missingUnits.length) add('incomplete_data','Datos incompletos',`Confirmar la unidad de ${missingUnits.map((field:Record<string,any>)=>field.label).join(', ')}.`);

  const hasPoint=sample.latitude!=null && sample.longitude!=null;
  if(!hasPoint) add('location_pending',documentary?'Sin punto geográfico verificado':'Ubicación exacta pendiente',sample.coordinates_origin?.system==='UTM'
    ? 'Confirmar el punto, la zona, el hemisferio y el datum antes de registrar WGS84. El original y los resultados se pueden consultar y revisar.'
    : 'Registrar latitud y longitud verificadas para ubicar el punto. El original y los resultados se pueden consultar y revisar.');
  if(sample.sample_type==='reference' && !sample.retired_at) {
    const officialDateWaived=!sample.owner_id&&!sample.crop_id&&officialSoilSourceHashes.includes(sample.source_sha256);
    const pending=[!validated?'revisión de resultados':null,!sample.sampled_on&&!officialDateWaived?'fecha de muestreo':null,!hasPoint?'coordenadas verificadas':null,
      sample.altitude_m==null?'altitud':null,sample.owner_id && !sample.reference_consent_at?'consentimiento del propietario':null,
      officialDateWaived?(compatibleCoffeeCrop(fields)?(sample.altitude_m!=null&&!coffeeReferenceReadingsComplete(sample as OfficialReference)?'resultados numéricos y unidades verificadas':null):'cultivo incompatible con café (arroz)'):!sample.reference_authorized_at?'habilitación de la muestra':null].filter(Boolean);
    if(pending.length) add('reference_not_evaluable',documentary?'Uso limitado a consulta':'Referencia no evaluable',
      documentary?`Para usarla en un cálculo se requiere ${pending.join(', ')}.`:`Pendiente: ${pending.join(', ')}.`,
      sample.owner_id && !sample.reference_consent_at ? 'Propietario para el consentimiento y equipo técnico para la revisión' : reviewer);
  }
  const source=Object.hasOwn(sources,sample.source_sha256??'') ? sources[sample.source_sha256] : null;
  if(source && !sample.crop_id && !documentary) add('unverified_link','Vinculación pendiente','Confirmar por separado la cuenta propietaria y la parcela antes de asociar el informe.',
    'Administración, con confirmación del titular de la parcela');
  return {issues,source_identity:source,documentary,automatic_coffee_reference:autoReference};
}
