import { readdirSync, mkdirSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './config-lib.mjs';
const source = path.join(root, 'assets/images');
const files = readdirSync(source).filter(file => file.endsWith('.webp'));
for (const relative of ['apps/web/public/images', 'apps/mobile/assets/images']) {
  const destination = path.join(root, relative);
  mkdirSync(destination, { recursive: true });
  files.forEach(file => copyFileSync(path.join(source, file), path.join(destination, file)));
  console.log(`${relative}: ${files.length} imágenes WebP sincronizadas.`);
}
