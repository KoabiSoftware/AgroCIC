// Internal example from FORMATO CAFE.xlsx, Hoja 1. Never called by the public calculation route.
// Keep spreadsheet literal branches intact until the principal agronomist confirms corrections.
export function reproduceLamasWorkbook() {
  const soilKg = 100 * 100 * .20 * 1.28 * 1000;
  const ppmToKg = soilKg / 1_000_000;
  const percentToKg = soilKg / 100;
  const plants = 3333;
  const available = {
    N: (2.15 * .05) * percentToKg * .03 * .3 * .7,
    P: 6.12 * 2.29 * ppmToKg * .25 * .25,
    K: 136.5 * 1.2 * ppmToKg * .4 * .7,
    Mg: .56 * 12.16 * 10 * ppmToKg * .2 * .2 * 1.66,
    Ca: 9.56 * 20 * 10 * .2 * .2 * ppmToKg * 1.4,
  };
  const extraction = {N:168.12,P:19.96,K:340,Mg:66.6,Ca:61.48};
  const balance = {
    N: available.N-extraction.N, P: available.P-extraction.P,
    K: available.K-extraction.K, Mg: available.Mg-extraction.Mg,
    Ca: available.Ca-extraction.Ca,
  };
  const organic = {N:-balance.N*100/11,P:null,K:138*(100/70)*(100/50),Mg:-balance.Mg*1.42857142857143*(100/35),Ca:0};
  const chemical = {N:-balance.N*(100/70)*(100/46),P:-balance.P*1.42857142857143*2.17391304347826,
    K:138*(100/70)*(100/60),Mg:organic.Mg,Ca:0};
  const workbookGramsPerPlant = (amount:number|null) => (amount ?? 0)/plants*1000;
  return {silt:100-(31.5+42),soilKg,plants,available,extraction,balance,organic,chemical,workbookGramsPerPlant};
}
