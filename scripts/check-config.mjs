import { readConfig, validateConfig } from './config-lib.mjs';
const config = readConfig();
if (!config) { console.error('Falta .env. Ejecuta npm run setup para crear la plantilla.'); process.exit(1); }
const errors = validateConfig(config);
if (errors.length) { errors.forEach(error => console.error(error)); process.exit(1); }
console.log('Configuración local válida. Las claves no se han mostrado.');
if (process.argv.includes('--online')) {
  const base = (config.API_URL || 'http://localhost:4000/v1').replace(/\/$/, '');
  for (const endpoint of ['/health', '/health/ready', '/catalog/crop-types']) {
    try {
      const result = await fetch(base + endpoint, { signal: AbortSignal.timeout(20000) });
      if (!result.ok) throw new Error(`HTTP ${result.status}`);
      console.log(`OK ${endpoint}`);
    } catch (error) { console.error(`No disponible ${endpoint}: ${error.message}`); process.exitCode = 1; }
  }
}
