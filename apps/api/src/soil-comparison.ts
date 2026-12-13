import type {SoilField} from './soil-methods';
import {normalized} from './soil-methods';
import {fieldCatalog} from './soil-workbook';

// Read only numeric comparisons against the designated input. No Excel evaluation.
const inputs:Record<string,[string,string,string]>={
 D18:['ph','H14','ph'],D21:['organic_matter','K14','mo'],D22:['nitrogen','L14','n'],
 D23:['phosphorus','M14','p'],D24:['potassium_available','N14','k'],D25:['cec','O14','cic'],
 D26:['calcium_exchangeable','P14','ca'],D27:['magnesium_exchangeable','Q14','mg'],D28:['potassium_exchangeable','R14','k_cambiable']
};
export function compareSheet(fields:SoilField[],rules:{cell:string;expression:string}[]){
 const crop=fields.find(f=>f.code==='sample_crop')?.value;
 if(normalized(String(crop))!=='cafe')return [];
 return rules.flatMap(({cell,expression})=>{
  if(!Object.hasOwn(inputs,cell))return [];
  const [code,address,tag]=inputs[cell];
  const definition=fieldCatalog.find(f=>f[0]===code)!;
  const values=fields.filter(f=>f.code===code&&f.kind!=='interpretation'&&typeof f.value==='number'&&f.unit===definition[2]);
  const original=fields.find(f=>f.code===tag+'_interpretacion')?.value;
  const value=values.length===1?values[0].value as number:null;
  const labels=[...expression.matchAll(/IF\(AND\(([^()]+)\),"([^"]+)"/g)].filter(([,tests])=>value!=null&&tests.split(',').every(t=>{
   const parts=t.match(/^([A-Z]+\d+)(<=|>=|=|<|>)(\d+(?:\.\d+)?)$/);
   if(!parts||parts[1]!==address)return false;
   const n=Number(parts[3]);
   return ({'<=':value<=n,'>=':value>=n,'=':value===n,'<':value<n,'>':value>n} as Record<string,boolean>)[parts[2]];
  }));
  return [{cell,label:definition[1],unit:definition[2],value,original,reading:value==null?'Revisar valores':labels.length===1?labels[0][2]:'Sin intervalo único'}];
 });
}
