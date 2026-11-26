import test from 'node:test';
import assert from 'node:assert/strict';
import { localNetworkPolicy } from './build-mobile-local-release.mjs';

test('local release permits HTTP only to the exact private API host', () => {
  for (const host of ['10.22.43.229', '192.168.1.2', '172.16.0.2', '172.31.255.2', '127.0.0.1', 'localhost']) {
    const xml = localNetworkPolicy(`http://${host}:4001/v1`);
    assert.ok(xml.includes(`<domain includeSubdomains="false">${host}</domain>`));
    assert.match(xml, /base-config cleartextTrafficPermitted="false"/);
  }
});
test('HTTPS does not require any cleartext exception', () => {
  assert.doesNotMatch(localNetworkPolicy('https://api.example.com/v1'), /cleartextTrafficPermitted="true"/);
});
test('public HTTP, credentials and non-HTTP protocols cannot enable an exception', () => {
  for (const url of ['http://example.com/v1', 'http://8.8.8.8/v1', 'http://172.32.0.1/v1', 'http://user:password@10.1.1.1/v1', 'file:///tmp/api']) {
    assert.throws(() => localNetworkPolicy(url));
  }
});
