// Agronomist source: Fertilizantes segun pH del suelo.docx (2026-12-28).
export const coffeePhSourceHash='f51b6c5ddf3d02a0e797a4b3838cd2c33f9b8eb0e440e1a3a4ac8262b0382d8a';
export const coffeeAnswersSourceHash='05e185b6a79baa63f6b8f7b014d1eb20ecb856b3806e7a2596e435ef8190c59a';
type Fit='yes'|'caution'|'no'|'review';
type Product={name:string;acid:Fit;alkaline:Fit;note:string;group:string};
const product=(name:string,acid:Fit,alkaline:Fit,note:string,group:string):Product=>({name,acid,alkaline,note,group});
export const coffeePhProducts=[
 product('Magnocal','yes','no','Sube el pH y aporta Mg.','Enmiendas y fósforo'),
 product('Silicato de Mg','yes','no','Acción lenta.','Enmiendas y fósforo'),
 product('Roca fosfórica','yes','no','Solo se solubiliza bien en medio ácido.','Enmiendas y fósforo'),
 product('Superfosfato triple','caution','yes','En ácidos el P se fija; localizar.','Enmiendas y fósforo'),
 product('Fosfato diamónico','caution','yes','Acidifica a largo plazo; enterrar en alcalinos.','Enmiendas y fósforo'),
 product('Sulfato de amonio','no','yes','El que más acidifica; enterrar en alcalinos.','Nitrogenados'),
 product('Urea','caution','caution','Acidifica; enterrar para no perder N.','Nitrogenados'),
 product('Nitrato de amonio','caution','yes','Acidifica.','Nitrogenados'),
 product('Salitre','yes','caution','Sube levemente el pH.','Nitrogenados'),
 product('Cloruro de potasio','yes','caution','Evitar si hay salinidad.','Potasio y magnesio'),
 product('Sulfato de potasio','yes','yes','Preferible en suelos salinos.','Potasio y magnesio'),
 product('K-Mag / Sulpomag','yes','yes','Casi no cambia el pH.','Potasio y magnesio'),
 product('Kieserita','yes','yes','Casi no cambia el pH.','Potasio y magnesio'),
 product('Sulfato de magnesio','yes','yes','Casi no cambia el pH.','Potasio y magnesio'),
 product('Magnesoil','review','review','Confirmar composición en la ficha técnica.','Potasio y magnesio'),
 ...['Molimax 20-20-20','Molimax frutales','Yaramila Complex','Yaramila Hydran','Compomaster'].map(n=>product(n,'yes','yes','Según análisis de suelo.','Compuestos')),
 product('Guano de isla','yes','yes','Enterrar en suelos alcalinos.','Orgánicos'),
 product('Compost','yes','yes','Mejora el suelo y amortigua el pH.','Orgánicos'),
 product('Ulexita','yes','caution','Aporta boro; no exceder la dosis.','Micronutrientes'),
 product('Sulfato de cobre','yes','caution','En alcalinos, mejor foliar.','Micronutrientes'),
 product('Sulfato de zinc','yes','caution','En alcalinos, mejor foliar.','Micronutrientes'),
 product('Sulfato de manganeso','caution','caution','Según análisis; en alcalinos, mejor foliar.','Micronutrientes')
];
const key=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[^a-z0-9]/g,'').replace('sullfato','sulfato');
export const coffeePhProduct=(name:string)=>coffeePhProducts.find(p=>key(p.name)===key(name));
export function coffeePhBand(ph:number|null):'acid'|'alkaline'|'undetermined' {
 // Official document gives an acidic threshold range 5.5–6, not a single threshold.
 // Do not invent a classification at the boundary or for intermediate pH.
 return ph!=null&&Number.isFinite(ph)&&ph>=0&&ph<5.5?'acid':ph!=null&&Number.isFinite(ph)&&ph>7.5&&ph<=14?'alkaline':'undetermined';
}
export function coffeePhGuidance(ph:number|null,basis:'own'|'reference'|'general'){
 const band=coffeePhBand(ph);
 return {source_sha256:coffeePhSourceHash,ph,band,basis,
  note:band==='undetermined'?'La guía considera ácido un pH menor a 5,5–6 y alcalino mayor a 7,5. En valores intermedios no define una elección automática.':'La elección final depende del análisis de suelo y del cultivo.',
  products:coffeePhProducts.map(p=>({...p,fit:band==='undetermined'?null:p[band]}))};
}
