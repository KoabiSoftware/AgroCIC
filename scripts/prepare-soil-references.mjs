import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';

// A private manifest names the PDF corresponding to each WGS84 Point feature.
// Output intentionally excludes filenames, personal details and document bytes.
async function prepare(featurePath, manifestPath) {
  const geo = JSON.parse(await readFile(featurePath, 'utf8'));
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (geo.type !== 'FeatureCollection' || geo.crs || !Array.isArray(geo.features) || !Array.isArray(manifest)) {
    throw new Error('Se requiere GeoJSON FeatureCollection WGS84 y un manifiesto JSON.');
  }
  const byId = new Map(manifest.map(row => [String(row.id), row]));
  if (byId.size !== manifest.length || geo.features.length !== byId.size) {
    throw new Error('El manifiesto y los puntos deben tener los mismos identificadores, sin duplicados.');
  }
  const ids = new Set();
  const hashes = new Set();
  const records = [];
  for (const feature of geo.features) {
    const id = String(feature.id ?? feature.properties?.id ?? '').trim();
    const row = byId.get(id);
    const point = feature.geometry?.coordinates;
    if (!id || id.length > 160 || ids.has(id) || !row || feature.geometry?.type !== 'Point' ||
        !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite) ||
        Math.abs(point[0]) > 180 || Math.abs(point[1]) > 90) {
      throw new Error('Hay un punto inválido, repetido o sin PDF correspondiente.');
    }
    if (row.region !== 'San Martín' || !Number.isFinite(row.altitude_m) ||
        row.altitude_m < -500 || row.altitude_m > 9000 || !Array.isArray(row.fields) ||
        row.fields.length < 1 || row.fields.length > 100 ||
        row.fields.some(field => !field || !Number.isFinite(field.value) ||
          ['label','unit','table'].some(key => typeof field[key] !== 'string' || !field[key].trim()))) {
      throw new Error('Cada punto necesita región, altitud y campos medidos con unidad y tabla.');
    }
    if (typeof row.pdf !== 'string' || basename(row.pdf) !== row.pdf || !/\.pdf$/i.test(row.pdf)) {
      throw new Error('Indica solo el nombre de un PDF ubicado junto al manifiesto.');
    }
    const bytes = await readFile(resolve(dirname(manifestPath), row.pdf));
    if (bytes.subarray(0, 5).toString() !== '%PDF-') throw new Error('El archivo indicado no es un PDF.');
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (hashes.has(hash)) throw new Error('El lote contiene el mismo PDF más de una vez.');
    ids.add(id);
    hashes.add(hash);
    records.push({
      external_id:id, document_sha256:hash, source:'Lote territorial de San Martín',
      region:row.region, altitude_m:row.altitude_m, latitude:point[1], longitude:point[0],
      parameters:row.fields.map(({label,value,unit,table})=>({label,value,unit,table})),
    });
  }
  return {records};
}

const [geojson, manifest] = process.argv.slice(2);
if (!geojson || !manifest) {
  console.error('Uso: node scripts/prepare-soil-references.mjs puntos.geojson manifiesto.json');
  process.exitCode = 1;
} else {
  try {
    console.log(JSON.stringify(await prepare(geojson, manifest), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'No se pudo preparar el lote.');
    process.exitCode = 1;
  }
}
