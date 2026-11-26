import test from 'node:test';
import assert from 'node:assert/strict';
import { authErrorMessage } from '../src/lib/auth-errors.ts';

test('authentication errors explain incorrect credentials without identifying an account', () => {
  assert.equal(authErrorMessage({code:'invalid_credentials'}), 'El correo o la contraseña no son correctos.');
  assert.equal(authErrorMessage(new Error('Invalid login credentials')), 'El correo o la contraseña no son correctos.');
});
test('email confirmation, rate limits and connection errors have actionable messages', () => {
  assert.match(authErrorMessage({code:'email_not_confirmed'}), /Confirma tu correo/);
  assert.match(authErrorMessage({status:429}), /Demasiados intentos/);
  assert.match(authErrorMessage(new TypeError('Failed to fetch')), /conexión/);
});
test('application errors are preserved and unknown failures receive a fallback', () => {
  assert.equal(authErrorMessage(new Error('Abre el enlace de recuperación.')), 'Abre el enlace de recuperación.');
  assert.match(authErrorMessage(null), /Vuelve a intentarlo/);
});
