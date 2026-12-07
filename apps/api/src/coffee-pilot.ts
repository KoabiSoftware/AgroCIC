import { BadRequestException } from '@nestjs/common';
import { methodChecks, verifyMethod, type Method } from './soil-methods';

export const coffeePilotVersion='CAFE-QUIMICO-LAMAS-PILOTO-1';

export const coffeePilotDecisions=[
  {id:'scope',cells:'D21, E22:E26, A35 y S39',role:'Cálculo inicial',effect:'Extracción y conversión a gramos por planta',
    evidence:'El Excel documenta 80 qq/ha y 3333 plantas/ha. Respuestas, p. 1, confirma las modalidades por separado. La equivalencia del quintal económico sigue abierta en p. 5.',
    decision:'Confirma la base del quintal agronómico y la aplicabilidad de las extracciones del escenario a la parcela real. La meta y la densidad se contrastan con sus datos auténticos.'},
  {id:'nitrogen',cells:'J14, K14, B22, B29 y Q29',role:'Cálculo inicial',effect:'Disponibilidad de N, saldo y cantidad de urea',
    evidence:'El Excel estima el N con materia orgánica. Amazonas, p. 1, contiene dos valores reportados de N en tablas distintas.',
    decision:'Justifica usar N derivado de materia orgánica y los factores del libro dentro de este alcance, incluyendo cómo excluir resultados de N reportado que contradigan la premisa.'},
  {id:'potassium',cells:'M14, Q14, B24, K31 y Q31',role:'Cálculo inicial',effect:'Saldo de K y cantidad de cloruro de potasio',
    evidence:'B24 usa K disponible en ppm. El informe de Amazonas, p. 1, separa ese resultado del K intercambiable. Q31 usa 138 y no enlaza con K31.',
    decision:'Documenta el origen de 138 y decide si se admite para este alcance o si debe revisarse la fórmula antes de publicar.'},
  {id:'factors',cells:'AA13, C19, B23:B26, M29:M32 y Q29:Q32',role:'Cálculo inicial',effect:'Masa de suelo, saldos y cantidades de las fuentes químicas',
    evidence:'AA13 fija la profundidad en 0,20 m. C19 aporta la densidad aparente medida. Ambas determinan la masa de suelo que usan B22:B26.',
    decision:'Autoriza la profundidad metodológica, los factores y las composiciones. Las densidades de otras muestras requieren cobertura y casos comprobados.'},
  {id:'calcium',cells:'K33, Q33, T33, Q34 y T34',role:'Cálculo inicial',effect:'Tratamiento del calcio y del producto complementario',
    evidence:'K33 tiene saldo positivo, Q33 está vacía y T33 devuelve cero. Q34 contiene un cero explícito.',
    decision:'Justifica la decisión para el saldo positivo de CaO, el cero de T33 que sale de Q33 vacía y el cero explícito del complemento. Si se requiere una fuente o cambia la regla, crea otra versión.'},
] as const;

export const coffeePilotUnrelated=[
  {cells:'Q23/T23 y Q24/T24',effect:'Reposición orgánica de P y K',decision:'Aclarar el fósforo orgánico vacío y la aplicación del literal de potasio en esa modalidad por separado.'},
  {cells:'A18 y tabla inferior del PDF de Amazonas',effect:'Interpretación de pH',decision:'Aprobar umbrales y redondeo si se incorpora esa clasificación. Las operaciones químicas propuestas no la consumen.'},
  {cells:'Aplicaciones posteriores registradas',effect:'Recálculo',decision:'Definir aportes, equivalencias y casos aprobados de aplicación completa, parcial, omitida y sustituciones.'},
  {cells:'Muestras territoriales y geometrías autorizadas',effect:'Selección de referencias',decision:'Aprobar distancia, altitud, vigencia, calidad y exclusiones si se amplía el método a referencias. El piloto requiere análisis propio.'},
] as const;

const inputDependencies:Record<string,string>={
  materia_organica:'J14 determina el N estimado con K14. Afecta el saldo de N y la urea.',
  fosforo_disponible:'L14 entra en B23. Afecta el saldo de P₂O₅ y el superfosfato triple.',
  potasio_disponible:'M14 en ppm entra en B24 y cambia el saldo K31. Q31 usa el literal 138. El K intercambiable corresponde a otra medición.',
  magnesio_intercambiable:'B25 convierte el Mg intercambiable y afecta el saldo de MgO y la magnesita.',
  calcio_intercambiable:'B26 convierte el Ca intercambiable y afecta el saldo de CaO. La salida de fuente de calcio requiere interpretar Q33 vacía.',
  densidad_aparente:'C19 multiplica el volumen de suelo calculado con AA13. Cambia la disponibilidad y los saldos de los cinco nutrientes.',
  densidad_plantas:'S39 es el divisor para convertir kg/ha a g/planta.',
  rendimiento_objetivo:'D21 identifica el escenario. E22:E26 contiene extracciones fijadas para 80 qq/ha. La propuesta requiere una regla de extracción para otra meta.',
};

export function compareCoffeePilotInputs(definition:Method,values:Record<string,number|null>) {
  return definition.inputs.map(input=>{
    const received=values[input.key];
    const actual=typeof received==='number' && Number.isFinite(received) ? received : null;
    const expected=definition.examples[0].input[input.key];
    const failed=actual==null ? [] : definition.conditions.filter(rule=>rule.key===input.key &&
      (actual<(rule.min??-Infinity) || actual>(rule.max??Infinity)));
    return {key:input.key,unit:input.unit,from:input.from,actual,expected,
      status:actual==null?'missing':actual===expected?'matches':'differs',
      within_scope:actual!=null&&failed.length===0,scope_reason:failed.map(rule=>rule.reason).join(' ')||null,
      dependency:inputDependencies[input.key]};
  });
}

// Transcribes the chemical column. Only the documented point is eligible in this proposal.
export function coffeePilotDefinition():Method {
  const inputs:Method['inputs']=[
    {key:'materia_organica',unit:'%',from:'soil',field:'organic_matter'},
    {key:'fosforo_disponible',unit:'ppm',from:'soil',field:'phosphorus'},
    {key:'potasio_disponible',unit:'ppm',from:'soil',field:'potassium_available'},
    {key:'magnesio_intercambiable',unit:'meq/100 g',from:'soil',field:'magnesium_exchangeable'},
    {key:'calcio_intercambiable',unit:'meq/100 g',from:'soil',field:'calcium_exchangeable'},
    {key:'densidad_aparente',unit:'t/m³',from:'soil',field:'bulk_density'},
    {key:'densidad_plantas',unit:'plantas/ha',from:'parcel',field:'density_plants_ha'},
    {key:'rendimiento_objetivo',unit:'qq/ha',from:'parcel',field:'target_yield_qq_ha'},
  ];
  const plots:{[key:string]:number}={materia_organica:2.15,fosforo_disponible:6.12,potasio_disponible:136.5,
    magnesio_intercambiable:.56,calcio_intercambiable:9.56,densidad_aparente:1.28,densidad_plantas:3333,rendimiento_objetivo:80};
  const constants:Method['constants']=[];
  const operations:Method['operations']=[];
  const c=(key:string,value:number,unit:string,note:string)=>{constants.push({key,value,unit,note});return key;};
  const op=(key:string,operation:Method['operations'][number]['operation'],left:string,right:string,unit='factor',output=false)=>{
    operations.push({key,operation,left,right,unit,output});return key;
  };
  const chain=(name:string,start:string,factors:string[])=>factors.reduce((left,right,i)=>op(`${name}_${i+1}`,'multiply',left,right),start);
  c('cien',100,'factor','100 de las conversiones porcentuales del libro');
  c('superficie_convencional',10000,'m²/ha','Y13 × Z13, una hectárea');
  c('profundidad',.20,'m','AA13, profundidad de cálculo del escenario');
  c('mil',1000,'factor','Conversión t a kg o kg a g, según la operación');
  c('millon',1000000,'factor','Conversión de ppm sobre la masa de suelo a kg');
  c('menos_uno',-1,'factor','Conserva la operación de cambio de signo del Excel');
  c('setenta',70,'factor','Denominador de los cocientes 100/70 en Q29 y Q31');
  c('cero_salida',0,'g/planta','T33 da cero al operar con Q33 vacía. No se crea un valor para Q33.');
  c('cero_complemento',0,'kg/ha','Q34 es cero explícito en el libro');
  const volume=op('volumen','multiply','superficie_convencional','profundidad','m³/ha');
  const mass=op('masa_suelo','multiply',op('masa_toneladas','multiply',volume,'densidad_aparente','t/ha'),'mil','kg/ha');
  const ppm=op('ppm_a_kg','divide',mass,'millon');
  const percent=op('porcentaje_a_kg','divide',mass,'cien');
  const derivedN=op('nitrogeno_calculado','divide',op('materia_organica_por_cinco','multiply','materia_organica',c('cinco',5,'factor','K14 = J14 × 5 / 100')),'cien','%');
  const availability=[
    chain('b29',derivedN,[percent,c('mineralizacion_n',.03,'factor','B22'),c('factor_n_1',.3,'factor','B22'),c('factor_n_2',.7,'factor','B22')]),
    chain('b30','fosforo_disponible',[c('factor_p',2.29,'factor','B23, conversión a P₂O₅'),ppm,c('factor_p_1',.25,'factor','B23'),c('factor_p_2',.25,'factor','B23')]),
    chain('b31','potasio_disponible',[c('factor_k',1.2,'factor','B24, conversión a K₂O'),ppm,c('factor_k_1',.4,'factor','B24'),c('factor_k_2',.7,'factor','B24')]),
    chain('b32','magnesio_intercambiable',[c('factor_mg',12.16,'factor','B25'),c('diez',10,'factor','B25/B26'),ppm,c('factor_mg_1',.2,'factor','B25'),c('factor_mg_2',.2,'factor','B25'),c('factor_mg_3',1.66,'factor','B25, conversión a MgO')]),
    chain('b33','calcio_intercambiable',[c('factor_ca',20,'factor','B26'), 'diez',c('factor_ca_1',.2,'factor','B26'),c('factor_ca_2',.2,'factor','B26'),ppm,c('factor_ca_3',1.4,'factor','B26, conversión a CaO')]),
  ];
  const salts=['n','p2o5','k2o','mgo','cao'];
  const balances=[168.12,19.96,340,66.6,61.48].map((value,i)=>op(`saldo_${salts[i]}`,'subtract',availability[i],
    c(`extraccion_${salts[i]}`,value,'kg/ha',`E${22+i}/E${29+i}, escenario de D21`),'kg/ha de saldo',true));
  const availabilityFactor=op('cien_sobre_setenta','divide','cien','setenta');
  const formulaSources=[
    ['urea',chain('q29',balances[0],[availabilityFactor,op('cien_sobre_cuarenta_seis','divide','cien',c('cuarenta_seis',46,'factor','Q29, fuente Urea')),'menos_uno'])],
    ['superfosfato_triple',chain('q30',balances[1],[c('eficiencia_q30_q32',1.42857142857143,'factor','Q30 y Q32'),c('composicion_q30',2.17391304347826,'factor','Q30, coeficiente escrito'),'menos_uno'])],
    ['cloruro_de_potasio',chain('q31',c('literal_k',138,'factor','Literal de Q31, sin vínculo con K31'),[availabilityFactor,op('cien_sobre_sesenta','divide','cien',c('sesenta',60,'factor','Q31, cloruro de potasio'))])],
    ['magnesita',chain('q32',balances[3],['eficiencia_q30_q32',op('cien_sobre_treinta_cinco','divide','cien',c('treinta_cinco',35,'factor','Q32, magnesita')),'menos_uno'])],
  ];
  for(const [name,value] of formulaSources) {
    op(`${name}_kg_ha`,'min',value,value,'kg/ha',true);
    op(`${name}_g_planta`,'multiply',op(`${name}_por_planta`,'divide',value,'densidad_plantas'),'mil','g/planta',true);
  }
  op('calcio_fuente_g_planta','min','cero_salida','cero_salida','g/planta',true);
  op('complemento_g_planta','multiply',op('complemento_por_planta','divide','cero_complemento','densidad_plantas'),'mil','g/planta',true);
  return verifyMethod({inputs,constants,operations,stages:['productive'],references:null,interpretations:[],
    conditions:inputs.map(row=>({key:row.key,min:plots[row.key],max:plots[row.key],
      reason:`V1 solo tiene comprobado el punto de Lamas para ${row.key.replaceAll('_',' ')} (${plots[row.key]} ${row.unit}). ${inputDependencies[row.key]}`})),
    examples:[{name:'Lamas químico · valores guardados de K29:T34',input:plots,tolerance:1e-8,expected:{
      saldo_n:-150.7824,saldo_p2o5:-17.717632000000002,saldo_k2o:-222.58816000000002,saldo_mgo:-55.024769535999994,saldo_cao:212.62432000000004,
      urea_kg_ha:468.26832298136645,urea_g_planta:140.49454634904484,
      superfosfato_triple_kg_ha:55.02370186335407,superfosfato_triple_g_planta:16.508761435149736,
      cloruro_de_potasio_kg_ha:328.57142857142856,cloruro_de_potasio_g_planta:98.581286700098588,
      magnesita_kg_ha:224.59089606530631,magnesita_g_planta:67.384007220313933,calcio_fuente_g_planta:0,complemento_g_planta:0,
    }}],
  });
}

export function checkCoffeePilotPublication(decisions:Record<string,string>={}) {
  const missing=coffeePilotDecisions.filter(item=>!decisions[item.id]?.trim());
  if(missing.length) throw new BadRequestException(`Completa las decisiones técnicas de ${missing.map(item=>item.cells).join(' · ')} antes de publicar.`);
  return Object.fromEntries(coffeePilotDecisions.map(item=>[item.id,decisions[item.id].trim()]));
}

export function coffeePilotProposal() {
  const definition=coffeePilotDefinition();
  return {version:coffeePilotVersion,modality:'chemical' as const,definition,decisions:coffeePilotDecisions,separate:coffeePilotUnrelated,checks:methodChecks(definition)};
}
