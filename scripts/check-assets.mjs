import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { root } from './config-lib.mjs';
const manifest = JSON.parse(readFileSync(path.join(root, 'assets/manifest.json'), 'utf8'));
let failures = 0;
for (const item of manifest) {
  for (const target of ['assets/images', 'apps/web/public/images', 'apps/mobile/assets/images']) {
    const file = path.join(root, target, item.file);
    if (!existsSync(file)) { console.error(`Falta ${target}/${item.file}`); failures++; continue; }
    const bytes = readFileSync(file);
    if (bytes.subarray(0, 4).toString() !== 'RIFF' || bytes.subarray(8, 12).toString() !== 'WEBP' || createHash('sha256').update(bytes).digest('hex') !== item.sha256) {
      console.error(`Contenido o copia desactualizada: ${target}/${item.file}`); failures++;
    }
  }
}
if (failures) process.exitCode = 1;
else console.log(`OK: ${manifest.length} imágenes WebP y sus dos copias, verificadas por SHA-256.`);
