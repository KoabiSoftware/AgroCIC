import test from 'node:test';
import assert from 'node:assert/strict';
const { extractSoilText, readExplicitParameters } = require('../dist/soil-extraction');

test('review candidates retain the original decimal and unit and omit ambiguous lines', () => {
  assert.deepEqual(readExplicitParameters('Humedad: 23,10 %\nCódigo: No consta\nSin etiqueta 99\npH = 5,8'), [
    {label:'Humedad',value:'23,10',unit:'%',original_line:'Humedad: 23,10 %'},
    {label:'pH',value:'5,8',unit:null,original_line:'pH = 5,8'},
  ]);
});

test('a damaged PDF produces no invented text or values', async () => {
  const output = await extractSoilText(Buffer.from('%PDF- damaged'), 'application/pdf');
  assert.ok(['unreadable','unavailable'].includes(output.extraction_status));
  assert.equal(output.extracted_text,null);
  assert.equal(output.extracted_parameters,null);
});
