import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { root, validateConfig } from './config-lib.mjs';

export function localNetworkPolicy(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('La API debe usar HTTP/HTTPS sin credenciales en la URL.');
  }
  let domain = '';
  if (url.protocol === 'http:') {
    const host = url.hostname;
    const parts = host.split('.').map(Number);
    const ipv4 = /^\d+\.\d+\.\d+\.\d+$/.test(host) && parts.every(n => n >= 0 && n <= 255);
    const local = host === 'localhost' || ipv4 && (
      parts[0] === 10 || parts[0] === 127 ||
      parts[0] === 192 && parts[1] === 168 ||
      parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31
    );
    if (!local) throw new Error('HTTP sólo está permitido para una IP privada/local. Usa HTTPS para una API pública.');
    domain = `\n    <domain-config cleartextTrafficPermitted="true">\n        <domain includeSubdomains="false">${host}</domain>\n    </domain-config>`;
  }
  return `<?xml version="1.0" encoding="utf-8"?>\n<network-security-config>\n    <base-config cleartextTrafficPermitted="false" />${domain}\n</network-security-config>\n`;
}

function build() {
  const mobile = path.join(root, 'apps/mobile');
  const config = JSON.parse(readFileSync(path.join(mobile, 'config/local.json'), 'utf8'));
  const errors = validateConfig({ ...config, MOBILE_API_URL: config.API_BASE_URL });
  if (errors.length) throw new Error(errors.join('\n'));
  if (!config.API_BASE_URL) throw new Error('Configura API_BASE_URL antes de compilar.');
  const policy = localNetworkPolicy(config.API_BASE_URL);
  const directory = path.join(root, '.local/android-release/res/xml');
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, 'agrocic_network_security.xml'), policy);
  console.log('Compilación RELEASE para teléfono ARM64, firmada con el certificado de desarrollo existente.');
  console.log('La excepción HTTP local se limita al host de la API configurada. No es una firma de publicación.');
  const result = spawnSync(process.platform === 'win32' ? 'flutter.bat' : 'flutter', [
    'build', 'apk', '--release', '--target-platform', 'android-arm64',
    '--dart-define-from-file=config/local.json',
    '--dart-define=AGROCIC_LOCAL_RELEASE=true',
  ], {
    cwd: mobile, stdio: 'inherit', shell: process.platform === 'win32',
  });
  if (result.error) throw new Error('No se pudo ejecutar Flutter. Comprueba su instalación y el PATH.');
  process.exitCode = result.status ?? 1;
  if (process.exitCode === 0) {
    const metadata = JSON.parse(readFileSync(path.join(mobile, 'build/app/outputs/apk/release/output-metadata.json'), 'utf8'));
    if (!metadata.elements?.length || metadata.elements.some(item => item.outputFile.includes('unsigned'))) {
      throw new Error('La salida release no está firmada. No se debe entregar ni instalar este APK.');
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { build(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
