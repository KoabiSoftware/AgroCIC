import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCoffeePilotPublication, coffeePilotDecisions, coffeePilotProposal, compareCoffeePilotInputs } from '../src/coffee-pilot';
import { runMethod } from '../src/soil-methods';
import { readSoilWorkbook, workbookMethodPreview } from '../src/soil-workbook';

test('Chemical pilot stays confined to the documented case and shows its five nutrient outcomes',()=>{
  const pilot=coffeePilotProposal();
  const example=pilot.definition.examples[0];
  assert.equal(pilot.checks.passed,true);
  assert.deepEqual(pilot.definition.stages,['productive']);
  assert.equal(pilot.definition.references,null);
  assert.equal(Object.keys(example.expected).filter(key=>key.startsWith('saldo_')).length,5);
  assert.equal(example.expected.calcio_fuente_g_planta,0);
  assert.equal(runMethod(pilot.definition,{...example.input,rendimiento_objetivo:81}).result,null);
  assert.equal(runMethod(pilot.definition,{...example.input,potasio_disponible:null}).result,null);
  assert.equal(runMethod(pilot.definition,{...example.input,potasio_disponible:132.2}).result,null);
});

test('Technical publication needs explicit decisions about every part of the chemical scope',()=>{
  assert.throws(()=>checkCoffeePilotPublication({scope:'Cotejo local'}),/Q31/);
  const entries=Object.fromEntries(coffeePilotDecisions.map(item=>[item.id,'Caso automatizado y aislado']));
  assert.deepEqual(checkCoffeePilotPublication(entries),entries);
  assert.ok(!coffeePilotDecisions.some(item=>item.cells.includes('Q23')));
});

test('The workbook comparison leaves eligibility to the rules of the version',()=>{
  const {definition}=coffeePilotProposal();
  const original=definition.examples[0];
  const changed={...original.input,potasio_disponible:132.2};
  const potassium=(method:typeof definition)=>compareCoffeePilotInputs(method,changed).find(row=>row.key==='potasio_disponible');
  const comparison=potassium(definition);
  assert.equal(comparison?.status,'differs');
  assert.equal(comparison?.within_scope,false);
  assert.match(comparison?.scope_reason??'',/Q31 usa el literal 138/);

  // Isolated test of a configured interval. It does not change the scope of V1.
  const alternative={...definition,conditions:definition.conditions.map(rule=>rule.key==='potasio_disponible' ? {...rule,min:132.2} : rule)};
  const result=runMethod(alternative,changed).result;
  assert.equal(potassium(alternative)?.within_scope,true);
  assert.ok(result);
  assert.notEqual(result.saldo_k2o.value,original.expected.saldo_k2o);
  assert.equal(result.cloruro_de_potasio_kg_ha.value,original.expected.cloruro_de_potasio_kg_ha);
});

test('The pilot outputs match the actual chemical Excel cells',{skip:!process.env.AGROCIC_VALIDATION_XLSX},async()=>{
  const book=await readSoilWorkbook(await readFile(process.env.AGROCIC_VALIDATION_XLSX!));
  const compared=workbookMethodPreview(book.worksheets[0]);
  const expected=coffeePilotProposal().definition.examples[0].expected;
  const cells={K29:'saldo_n',K30:'saldo_p2o5',K31:'saldo_k2o',K32:'saldo_mgo',K33:'saldo_cao',
    Q29:'urea_kg_ha',T29:'urea_g_planta',Q30:'superfosfato_triple_kg_ha',T30:'superfosfato_triple_g_planta',
    Q31:'cloruro_de_potasio_kg_ha',T31:'cloruro_de_potasio_g_planta',Q32:'magnesita_kg_ha',T32:'magnesita_g_planta',
    T33:'calcio_fuente_g_planta'};
  assert.ok(compared.known_case);
  for(const [cell,output] of Object.entries(cells)) assert.equal(compared.known_case.checks.find(row=>row.cell===cell)?.stored,expected[output]);
  assert.equal(book.worksheets[0].getCell('Q33').value,null);
  assert.equal(book.worksheets[0].getCell('Q34').value,0);
  assert.equal(book.worksheets[0].getCell('T34').result,expected.complemento_g_planta);
});
