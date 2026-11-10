import { parseEnv } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function readConfig() {
  const source = path.join(root, '.env');
  return existsSync(source) ? parseEnv(readFileSync(source, 'utf8')) : null;
}
export function publicKeyRole(value) {
  if (!value) return null;
  if (value.startsWith('sb_secret_')) return 'service_role';
  if (value.startsWith('sb_publishable_')) return 'anon';
  try { return JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString()).role; }
  catch { return null; }
}
export function validateConfig(config) {
  const errors = [];
  const url = config.SUPABASE_URL || '';
  const key = config.SUPABASE_PUBLISHABLE_KEY || config.SUPABASE_ANON_KEY || '';
  if (!/^https?:\/\//.test(url) || /YOUR_PROJECT|your-project|example/i.test(url)) errors.push('SUPABASE_URL: introduce la URL de tu proyecto Supabase.');
  if (!key || /YOUR_|your-/i.test(key)) errors.push('SUPABASE_PUBLISHABLE_KEY: introduce la clave pública/publishable.');
  else if (publicKeyRole(key) !== 'anon') errors.push('La clave de cliente debe ser publishable/anon. Una service_role o secret NO puede ir a web o móvil.');
  for (const name of ['WEB_URL', 'API_URL', 'MOBILE_API_URL']) {
    if (!config[name]) continue;
    try {
      const parsed = new URL(config[name]);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
    } catch { errors.push(`${name}: utiliza una URL http/https válida sin credenciales.`); }
  }
  const port = Number(config.API_PORT || 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push('API_PORT debe ser un puerto entre 1 y 65535.');
  return errors;
}
export const envLine = (key, value) => `${key}=${JSON.stringify(String(value ?? ''))}`;
