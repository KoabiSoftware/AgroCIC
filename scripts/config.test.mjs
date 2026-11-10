import test from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig } from './config-lib.mjs';
const base = {SUPABASE_URL: 'https://demo.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example_test'};
test('permite publishable y rechaza service_role para evitar exponer secretos en los clientes', () => {
  assert.equal(validateConfig(base).length, 0);
  assert.ok(validateConfig({...base, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_do_not_expose'}).length);
  const jwt = 'e30.' + Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url') + '.test';
  assert.ok(validateConfig({...base, SUPABASE_PUBLISHABLE_KEY: jwt}).length);
});
test('rechaza URLs con credenciales y protocolo ajeno a HTTP', () => {
  assert.ok(validateConfig({...base, API_URL: 'https://user:secret@example.org/v1'}).length);
  assert.ok(validateConfig({...base, API_URL: 'file:///etc/passwd'}).length);
});
