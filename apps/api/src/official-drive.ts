// Fingerprints of the owner-designated AgroCIC Drive snapshot, not document contents.
import {BadRequestException} from '@nestjs/common';
import {coffee191SourceHash} from './coffee-191-catalog';
import {measuredField,type SoilField} from './soil-methods';
export const officialKnowledgeHash = '808554b83977e9373670366c39452530a2ceb08bc747986285d06f9f95851dcf';
export const officialInterpretationHash = 'a4458d6116289eea22aef86a91389052b72774d8a2f81ad019b41c04c2aa8438';
export const officialSoilSourceHashes = ["059a50e05a54cddd32effe2c726118efe507c14af0a84fe3be167efb693b0cd6", "11a16f80f4a76421186f615f0f40e9398524ea664fabfc0004c1ea61a7e07e00", "177217c29e53016eb9bcdb336842f6b7339c197a45150bac5372479ed4521752", "17b8bfb0bd3f125c3a459401e209562fdb677bb798b4beaaf679b36be438ab89", "2ced71dff0e22152e1deb920810e8f16feef482061e3f33b789bc31e2dd8386b", "364dd9ecb1350406c72e630b429fd54bc59c450b5fa3a898cd11b5da3314b343", "3883a01861ad741fd404e794138b21792ecbf235a211bb0b52268b5c1d5e0655", "3f6ebdc4c0de28b689bfd945c3cd10495ee3edaf84052405c2143db09aefec7c", "47a0a650c576aee896cf1d95e7ce523bc906ebc8bcb5c8cb70eea9fda2b172cb", "592628e4802ae07c4a12cff54c8110d6e92ff5845cb331672dc0d892222e76b8", "809daa701c431f53c7fbfe484d17e4e78c5f95c313bfc5cd29b9d4e5e4f6a08f", "90dffe3be376ba362e1a43574535b1710aa6a36f08e8abbd5b3553bca8f52956", "9895f451502e99a8093a3bf0a5949fbaab2dc56574b81a7028d6b596f702498f", "9d470558e662beb0da9f1f8ee1a73c6b48f38cfcc4e37a2bd18003173af9cc6d", "a0cac69918a88df9cea7c019e3be71c94691b5f99275d4d9d51667f8fe5839a6", "a4458d6116289eea22aef86a91389052b72774d8a2f81ad019b41c04c2aa8438", "a8d5dad28a6d66db10b69aff009d59502919ce65db66f5fc9a0774fb0621d506", "b825af941c30120be31bee3c021ef32ec16c93f1898bf48c5aa1b6d97a26c8f3", "ba0863f88146fa5e2d2590ffb801d3abb798c98fbbeeb15ad7f1faa6620dfaba", "d788e472a6bdce4005b76ea04bd43af46e01b9628e5604271b4cd6522a2125e9", "ee373c6f9bc320e86740275593f2d61a1cae15b91336e319b2537d794510a9db", "f5cf10f131b8b7fcc12cde3f9c340ce99ed0043a26fce70206703eb8800e2ff9", "f9f06f707fa7a6b6866839ee0e77a76f8429c270d0c030243860c7fabe3f96c5"];
export const officialCalculationUnavailable = 'Este cálculo anterior está fuera del catálogo oficial. Solo se habilitan fórmulas reproducidas y comprobadas contra el Excel del Drive.';
export function requireOfficialKnowledge(hash:string) {
 if(hash!==officialKnowledgeHash)throw new BadRequestException('El paquete no coincide con la versión oficial del Drive de AgroCIC.');
}
// Independent classifications, transcribed from the original workbook without filling its gaps.
// D20 (CaCO3) and D25 (CIC) have no explicit units in the source header.
type Band = [number,number,string];
const range=(value:number,bands:Band[])=>bands.find(([low,high])=>value>=low&&value<=high)?.[2]??'Sin intervalo definido en el Excel oficial';
export function officialSoilReadings(fields:SoilField[]) {
 const crop=fields.find(f=>f.code==='sample_crop')?.value;
 if(crop==null || String(crop).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase()!=='cafe')return [];
 const three=(v:number,low:number,high:number)=>v<low?'Bajo':v<=high?'Medio':'Alto';
 const definitions: [string,string,string,string,(v:number)=>string][]=[
 ['ph','pH','pH','D18',v=>v>5.1&&v<=5.5?'Fuertemente ácido':range(v,[[0,4.5,'Extremadamente ácido'],[4.6,5,'Muy fuertemente ácido'],[5.6,6,'Moderadamente ácido'],[6.1,6.9,'Ligeramente ácido'],[7,7,'Neutro'],[7.1,7.8,'Ligeramente alcalino'],[7.9,8.4,'Moderadamente alcalino'],[8.5,9,'Fuertemente alcalino']])],
 ['organic_matter','Materia orgánica','%','D21',v=>three(v,2,4)],
 ['nitrogen','Nitrógeno','%','D22',v=>v<0.1?'Bajo':v>=0.2?'Alto':range(v,[[0.1,0.19,'Medio']])],
 ['phosphorus','Fósforo disponible','ppm','D23',v=>three(v,7,14)],
 ['potassium_available','Potasio disponible','ppm','D24',v=>three(v,250,600)],
 ['calcium_exchangeable','Calcio intercambiable','meq/100 g','D26',v=>v<2?'Bajo':v>6?'Alto':range(v,[[5,6,'Medio']])],
 ['magnesium_exchangeable','Magnesio intercambiable','meq/100 g','D27',v=>three(v,0.5,1)],
 ['potassium_exchangeable','Potasio intercambiable','meq/100 g','D28',v=>three(v,0.3,0.5)]
 ];
 return definitions.map(([code,label,unit,cell,classify])=>{
  const value=measuredField(fields,code,unit);
  return {label,unit,value,reading:value==null?'Sin dato único en la unidad indicada':value<0?'Revisar valor':classify(value),source:'AGROCIC-VERSION-1.9.1.xlsx, Interpretación!'+cell,source_sha256:coffee191SourceHash};
 });
}
