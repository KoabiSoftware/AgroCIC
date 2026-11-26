import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { root, readConfig, validateConfig, publicKeyRole } from './config-lib.mjs';

const file = path.join(root, '.local', 'test-accounts.json');
let serverKey = '';
const save = (state) => {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
};

async function main() {
  if (!process.argv.includes('--confirm')) {
    throw new Error('Solo para un proyecto de pruebas. Para crear tres cuentas con correo confirmado ejecuta npm run setup:test-users -- --confirm.');
  }
  const config = readConfig();
  const errors = validateConfig(config || {});
  if (errors.length) throw new Error(errors.join('\n'));
  serverKey = config.SUPABASE_SERVICE_ROLE_KEY || config.SUPABASE_SECRET_KEY || '';
  if (publicKeyRole(serverKey) !== 'service_role' || /YOUR|TU_CLAVE|[\u2022<>]/i.test(serverKey)) {
    throw new Error('Falta una clave secreta real de backend en SUPABASE_SERVICE_ROLE_KEY del .env raiz. No la compartas en el chat ni la pongas en web o movil.');
  }
  const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (url, init) => fetch(url, { ...init, signal: init?.signal || AbortSignal.timeout(20000) }) } };
  const admin = createClient(config.SUPABASE_URL, serverKey, options);
  const catalog = await admin.from('crop_types').select('id').limit(1);
  if (catalog.error || !catalog.data?.length) throw new Error('No se puede leer el catalogo inicial. Instala primero supabase/bootstrap.sql en una base nueva, o aplica las migraciones; comprueba tambien la clave de backend.');
  const profiles = await admin.from('profiles').select('id,role').limit(1);
  if (profiles.error) throw new Error('Falta el esquema de perfiles o sus permisos. Completa las migraciones antes de crear usuarios.');

  const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {
    projectUrl: config.SUPABASE_URL,
    marker: randomUUID(),
    accounts: [
      { email: 'agricultor@agrocic.test', name: 'Agricultor de prueba', role: 'farmer' },
      { email: 'agronomo@agrocic.test', name: 'Agronomo de prueba', role: 'agronomist' },
      { email: 'admin@agrocic.test', name: 'Administrador de prueba', role: 'admin' },
    ].map(account => ({ ...account, password: randomBytes(18).toString('base64url') + 'aA7!', status: 'planned' })),
  };
  if (state.projectUrl !== config.SUPABASE_URL || !state.marker || state.accounts?.length !== 3) {
    throw new Error('El archivo local de cuentas no corresponde a este proyecto. Se conserva sin modificar.');
  }
  save(state);
  const users = [];
  for (let page = 1; ; page++) {
    if (page > 100) throw new Error('Demasiados usuarios para este script de pruebas. No se modificaron cuentas ajenas.');
    const result = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (result.error) throw result.error;
    users.push(...result.data.users);
    if (result.data.users.length < 1000) break;
  }
  for (const account of state.accounts) {
    if (!account.email.endsWith('@agrocic.test') || !['farmer', 'agronomist', 'admin'].includes(account.role) || !account.password) {
      throw new Error('El archivo local contiene una cuenta no valida. No se continuara.');
    }
    let user = users.find(user => user.email?.toLowerCase() === account.email);
    if (user && user.user_metadata?.agrocic_test_setup !== state.marker) {
      throw new Error(`Ya existe ${account.email} y no pertenece a esta ejecucion. No se cambia su clave ni su rol.`);
    }
    if (!user) {
      const result = await admin.auth.admin.createUser({
        email: account.email,
        password: account.password,
        email_confirm: true,
        user_metadata: { full_name: account.name, agrocic_test_setup: state.marker },
      });
      if (result.error) throw result.error;
      user = result.data.user;
    }
    account.id = user.id;
    account.status = 'created';
    save(state);
    const profile = await admin.from('profiles').update({ role: account.role }).eq('id', user.id).select('id,role').single();
    if (profile.error) throw profile.error;
    if (profile.data.role !== account.role) throw new Error(`No se pudo asignar el rol de ${account.email}.`);
    const client = createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY || config.SUPABASE_ANON_KEY, options);
    try {
      const login = await client.auth.signInWithPassword({ email: account.email, password: account.password });
      if (login.error) throw login.error;
      if (login.data.user.id !== user.id) throw new Error('El acceso devolvio una identidad inesperada.');
      const ownProfile = await client.from('profiles').select('role').eq('id', user.id).single();
      if (ownProfile.error || ownProfile.data?.role !== account.role) throw new Error('No se pudo verificar el perfil con la sesion del usuario.');
      if (config.API_URL) {
        const response = await fetch(config.API_URL.replace(/\/$/, '') + '/me', { headers: { Authorization: `Bearer ${login.data.session.access_token}` }, signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error(`La API /me devuelve HTTP ${response.status}. La cuenta queda guardada para reintentar.`);
      }
      account.status = 'verified';
      save(state);
      console.log(`Acceso y rol verificados: ${account.email} (${account.role}).`);
    } finally {
      await client.auth.signOut().catch(() => {});
    }
  }
  console.log('Cuentas reales creadas y comprobadas. Correos y contrasenas guardados solo en .local/test-accounts.json (excluido de Git).');
  console.log('No uses estas cuentas de prueba en produccion. No se agregaron cultivos ni datos de ejemplo.');
}

main().catch(error => {
  const message = error instanceof Error ? error.message : 'No se pudo completar la creacion de cuentas.';
  console.error(serverKey ? message.replaceAll(serverKey, '[redacted]') : message);
  process.exitCode = 1;
});
