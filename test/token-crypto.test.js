import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'token-crypto-test-secret';
process.env.PUBLIC_URL = 'http://localhost:3000';

const { decryptToken, encryptToken } = await import('../src/token-crypto.js');

test('OAuth tokens round-trip through AES-256-GCM', () => {
  const value = 'discord-access-token-1234567890';
  const encrypted = encryptToken(value);
  assert.match(encrypted, /^v1\./);
  assert.notEqual(encrypted, value);
  assert.equal(decryptToken(encrypted), value);

  const second = encryptToken(value);
  assert.notEqual(second, encrypted);
  assert.equal(decryptToken(second), value);
});

test('token decryption rejects missing or tampered values', () => {
  assert.equal(encryptToken(''), null);
  assert.equal(decryptToken(''), null);
  assert.equal(decryptToken('v1.invalide'), null);
  const encrypted = encryptToken('secret');
  assert.equal(decryptToken(`${encrypted}x`), null);
  assert.equal(decryptToken(encrypted.replace(/^v1\./, 'v2.')), null);
});
