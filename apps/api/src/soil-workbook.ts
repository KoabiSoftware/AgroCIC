import { BadRequestException } from '@nestjs/common';
import { Workbook, type Worksheet } from 'exceljs';
import { inflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { reproduceLamasWorkbook } from './lamas-reference';
import type { SoilField } from './soil-methods';

export const xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const hashOriginal=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
const workbookError = () => new BadRequestException('Usa un XLSX válido, sin macros, de hasta 10 MB y 24 MB descomprimidos.');

// ExcelJS reads the full archive. Inspect the bounded ZIP members before handing over the workbook.
export function inspectSoilWorkbookArchive(bytes:Buffer) {
  try {
    if (bytes.length<22 || bytes.length>10*1024*1024) throw workbookError();
    const end=bytes.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
    if (end<0 || end+22+bytes.readUInt16LE(end+20)!==bytes.length || bytes.readUInt32LE(end+4)!==0) throw workbookError();
    const count=bytes.readUInt16LE(end+10);
    let at=bytes.readUInt32LE(end+16);
    let total=0;
    let externalLinks=false;
    const names=new Set<string>();
    if (count>180 || at+bytes.readUInt32LE(end+12)!==end) throw workbookError();
    for(let i=0;i<count;i++) {
      if(bytes.readUInt32LE(at)!==0x02014b50) throw workbookError();
      const compressed=bytes.readUInt32LE(at+20), size=bytes.readUInt32LE(at+24), nameLength=bytes.readUInt16LE(at+28);
      const name=bytes.toString('utf8',at+46,at+46+nameLength), local=bytes.readUInt32LE(at+42), method=bytes.readUInt16LE(at+10);
      if(names.has(name)||name.startsWith('/')||name.includes('\\')||name.split('/').includes('..'))throw workbookError();
      names.add(name);
      total+=size;
      externalLinks ||= /externallinks/i.test(name);
      const printerMetadata=/^xl\/printerSettings\/printerSettings\d+\.bin$/i.test(name);
      if(total>24*1024*1024 || size>10*1024*1024 || /vbaproject/i.test(name) || (/\.bin$/i.test(name) && !printerMetadata) ||
        bytes.readUInt32LE(local)!==0x04034b50 || ![0,8].includes(method)) throw workbookError();
      const start=local+30+bytes.readUInt16LE(local+26)+bytes.readUInt16LE(local+28);
      if(start+compressed>end) throw workbookError();
      const encoded=bytes.subarray(start,start+compressed);
      const decoded=method===0 ? encoded : inflateRawSync(encoded,{maxOutputLength:Math.max(1,size)});
      if(decoded.length!==size || (/\.xml$/i.test(name) && /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(decoded.toString()))) throw workbookError();
      at+=46+nameLength+bytes.readUInt16LE(at+30)+bytes.readUInt16LE(at+32);
    }
    if (at!==end || !names.has("[Content_Types].xml") || !names.has("xl/workbook.xml")) throw workbookError();
    return {externalLinks,memberCount:count,uncompressedBytes:total};
  } catch { throw workbookError(); }
}

export async function readSoilWorkbook(bytes:Buffer) {
  try {
    const archive=inspectSoilWorkbookArchive(bytes);
    if(archive.externalLinks)throw workbookError();
    const book=new Workbook();
    await book.xlsx.load(Uint8Array.from(bytes).buffer);
    if(!book.worksheets.length || book.worksheets.length>25) throw workbookError();
    return book;
  } catch { throw workbookError(); }
}

export const fieldCatalog=[
  ['sand','Arena','%'],['clay','Arcilla','%'],['silt','Limo','%'],['texture','Clase textural','clase'],
  ['ph','pH','pH'],['conductivity','Conductividad eléctrica','µS/cm'],['organic_matter','Materia orgánica','%'],
  ['nitrogen','Nitrógeno reportado','%'],['nitrogen_calculated','Nitrógeno calculado','%'],['phosphorus','Fósforo','ppm'],
  ['potassium_available','Potasio disponible','ppm'],['cec','Capacidad de intercambio catiónico','meq/100 g'],
  ['calcium_exchangeable','Calcio intercambiable','meq/100 g'],['magnesium_exchangeable','Magnesio intercambiable','meq/100 g'],
  ['potassium_exchangeable','Potasio intercambiable','meq/100 g'],['sodium_exchangeable','Sodio intercambiable','meq/100 g'],
  ['aluminium_exchangeable','Aluminio intercambiable','meq/100 g'],['acidity_exchangeable','Aluminio + hidrógeno','meq/100 g'],
  ['base_saturation','Saturación de bases','%'],['acidity_saturation','Acidez intercambiable','%'],['bulk_density','Densidad aparente','t/m³'],['sample_crop','Cultivo de la muestra','texto'],
] as const;
export const metadataColumns=['sample_code','report_code','department','province','district','locality','source','sampled_on','report_date','depth_cm','latitude','longitude','altitude_m','observations'] as const;

function readCell(sheet:Worksheet,address:string):string|number|null {
  const requested=sheet.getCell(address);
  const cell=requested.isMerged ? requested.master : requested;
  if (cell.value==null) return null;
  if (typeof cell.result==='number' || typeof cell.result==='string') return cell.result;
  if (cell.formula) return null;
  if (typeof cell.value==='number') return cell.value;
  if (cell.value instanceof Date) return cell.value.toISOString().slice(0,10);
  return cell.text.trim() || null;
}
const validAddress=/^[A-Z]{1,2}[1-9]\d{0,4}$/;
export function workbookRows(sheet:Worksheet, headerRow:number) {
  if(sheet.rowCount>1500 || sheet.columnCount>80) throw new BadRequestException('Divide el libro en hojas de hasta 1500 filas y 80 columnas.');
  const columns=Array.from({length:sheet.columnCount},(_,i)=>{
    const letter=sheet.getColumn(i+1).letter;
    return {letter,label:String(readCell(sheet,`${letter}${headerRow}`)??letter)};
  });
  return {columns,rows:Array.from({length:Math.min(250,Math.max(0,sheet.rowCount-headerRow))},(_,i)=>{
    const row=headerRow+i+1;
    return {row,values:Object.fromEntries(columns.map(c=>[c.letter,readCell(sheet,`${c.letter}${row}`)]))};
  }).filter(entry=>Object.values(entry.values).some(value=>value!==null)),truncated:sheet.rowCount>headerRow+250};
}

const lamasCells=['B14','C14','D14','E14','G14','H14','J14',null,'K14','L14','M14','N14','O14','P14','Q14','R14','S14','T14','U14','V14','C19'];
export function coffeeForm(sheet:Worksheet) {
  if (sheet.getCell('D14').formula?.replace(/\s+/g,'')!=='100-(B14+C14)' ||
    !sheet.getCell('D21').text.includes('80') || !sheet.getCell('S39').text.includes('3333')) return null;
  const valueAfterLabel=(address:string)=>String(readCell(sheet,address)??'').split(':').slice(1).join(':').trim();
  const day=(address:string)=>{
    const [d,m,y]=valueAfterLabel(address).split('/');
    return y ? `${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}` : null;
  };
  const fields=fieldCatalog.flatMap<SoilField>(([code,label,unit],i)=>{
    const address=lamasCells[i];
    return address ? [{code,label,unit,value:readCell(sheet,address),table:`${sheet.name}!${address}`,kind:sheet.getCell(address).formula?'calculated':'reported'}] : [];
  });
  return {sample_code:String(readCell(sheet,'A14')??'Muestra 1'),province:valueAfterLabel('A8'),district:valueAfterLabel('A9'),
    source:readCell(sheet,'D4'),sampled_on:day('P8'),report_date:day('P9'),fields,
    observations:'Formulario de caracterización. Confirma la relación con una parcela y la ubicación exacta.'};
}

export function mappedWorkbookRow(sheet:Worksheet,row:number,mapping:Record<string,string>) {
  const get=(key:string)=>{
    const address=`${mapping[key] ?? ''}${row}`;
    return validAddress.test(address) ? readCell(sheet,address) : null;
  };
  const fields=fieldCatalog.flatMap(([code,label,unit])=>{
    if (!mapping[code]) return [];
    const address=`${mapping[code]}${row}`;
    const original=get(code);
    const value=typeof original==='string' && !['texture','sample_crop'].includes(code)&&/^[-+]?\d+(?:[.,]\d+)?$/.test(original)
     ?Number(original.replace(',','.')):original;
    return [{code,label,unit,value,table:`${sheet.name}!${address}`,kind:code==='sample_crop'?'interpretation':sheet.getCell(address).formula?'calculated':'reported'}];
  });
  return {...Object.fromEntries(metadataColumns.map(key=>[key,get(key)])),fields};
}

export function workbookMethodPreview(sheet:Worksheet) {
  const formulas:Array<{cell:string;expression:string;cached:string|number|null}>=[];
  sheet.eachRow(row=>row.eachCell(cell=>{
    if(cell.formula && formulas.length<250) formulas.push({cell:cell.address,expression:cell.formula,cached:readCell(sheet,cell.address)});
  }));
  const lamas=coffeeForm(sheet);
  if (!lamas) return {formulas,known_case:null};
  const replay=reproduceLamasWorkbook();
  const expected:Array<{cell:string;calculated:number|null;unit:string;group:string}>=[];
  const add=(cell:string,calculated:number|null,unit:string,group:string)=>expected.push({cell,calculated,unit,group});
  add('D14',replay.silt,'%','Caracterización');
  add('AA13',.20,'m','Caracterización');
  add('C19',1.28,'t/m³','Caracterización');
  for(const [index,nutrient] of (['N','P','K','Mg','Ca'] as const).entries()) {
    for(const [mode,offset] of [['organic',22],['chemical',29]] as const) {
      const row=offset+index;
      const group=mode==='organic'?'Reposición orgánica':'Reposición química';
      const amount=replay[mode][nutrient];
      add(`B${row}`,replay.available[nutrient],'kg/ha',group);
      add(`E${row}`,replay.extraction[nutrient],'kg/ha',group);
      add(`K${row}`,replay.balance[nutrient],'kg/ha de saldo',group);
      if(nutrient!=='Ca') add(`Q${row}`,amount,'kg/ha de fuente',group);
      add(`T${row}`,replay.workbookGramsPerPlant(amount),'g/planta',group);
    }
  }
  const checks=expected.map(({cell,calculated,unit,group})=>{
    const stored=readCell(sheet,cell);
    return {cell,stored,calculated,unit,group,passed:calculated===null ? stored===null : typeof stored==='number' && Math.abs(stored-calculated)<1e-8};
  });
  return {formulas,known_case:{checks,extraction_qq_ha:80,density_plants_ha:3333,
    operations_for_review:[
      {cells:'Q23 y T23',reason:'Q23 está vacía. La hoja convierte ese vacío en cero al calcular T23.',impact:'Cantidad de fuente fosfatada y gramos por planta en la rama orgánica.'},
      {cells:'Q24, Q31, K24 y K31',reason:'Q24 y Q31 usan el literal 138 sin tomar los saldos K24 y K31. Confirmar su origen y cuándo se debe aplicar.',impact:'Cantidad de fuente potásica y gramos por planta de las dos ramas, T24 y T31.'},
      {cells:'K14, B22 y B29',reason:'El Excel deriva N de materia orgánica. Confirmar qué valor y coeficientes usar si el laboratorio declara N.',impact:'N disponible, saldo de N y reposición nitrogenada en las dos ramas.'},
      {cells:'M14 y Q14',reason:'Confirmar unidades, conversiones y el uso de potasio disponible frente a potasio intercambiable.',impact:'Disponibilidad de K y saldo en B24/K24 y B31/K31. Las fórmulas actuales de reposición de K usan el literal 138.'},
      {cells:'D21 y E22:E26',reason:'Confirmar unidad de quintal, tabla de extracción y regla para rendimientos distintos de 80 qq/ha.',impact:'Extracción objetivo y saldos de los cinco nutrientes.'},
      {cells:'C19, AA13 y S39',reason:'Confirmar qué se toma del informe o de la parcela y qué valores pueden usarse cuando faltan profundidad, densidad aparente o densidad de plantas.',impact:'Masa de suelo, nutrientes disponibles y todas las conversiones a g/planta.'},
      {cells:'B22:B26 y Q22:Q32',reason:'Confirmar factores de disponibilidad, composiciones y eficiencias de cada fuente bajo la modalidad y etapa aplicables.',impact:'Disponibilidad y cantidad por fuente orgánica o química.'},
      {cells:'A18',reason:'Confirmar umbrales de pH y redondeo. El informe de Amazonas usa otro límite.',impact:'Clasificación de reacción del suelo.'},
    ]}};
}

export async function soilWorkbookTemplate() {
  const book=new Workbook();
  const sheet=book.addWorksheet('Análisis');
  sheet.addRow([...metadataColumns,...fieldCatalog.map(([code])=>code)]);
  const definitions=book.addWorksheet('Campos y unidades');
  definitions.addRow(['Código','Nombre','Unidad']);
  for (const field of fieldCatalog) definitions.addRow([...field]);
  return Buffer.from(await book.xlsx.writeBuffer());
}
