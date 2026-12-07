import assert from 'node:assert/strict';
import test from 'node:test';
import { reproduceLamasWorkbook } from '../src/lamas-reference';

test('Lamas keeps organic and chemical branches, signs and empty cells separate', () => {
  const row = reproduceLamasWorkbook();
  const near = (actual:number, expected:number) => assert.ok(Math.abs(actual-expected)<1e-9, `${actual} != ${expected}`);
  assert.equal(row.silt,26.5);
  assert.equal(row.soilKg,2560000);
  near(row.available.N,17.3376);
  near(row.balance.N,-150.7824);
  near(row.balance.K,-222.58816);
  assert.equal(row.organic.P,null);
  assert.equal(row.workbookGramsPerPlant(row.organic.P),0);
  near(row.organic.K,394.28571428571428);
  near(row.chemical.K,328.57142857142856);
  near(row.workbookGramsPerPlant(row.organic.N),411.26585385811308);
  near(row.workbookGramsPerPlant(row.chemical.N),140.49454634904484);
  near(row.workbookGramsPerPlant(row.chemical.P),16.508761435149736);
});
