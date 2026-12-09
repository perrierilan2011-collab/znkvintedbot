import test from 'node:test';
import assert from 'node:assert/strict';
import { supabaseHeaders } from '../src/persistence.js';

test('new Supabase secret keys are sent on the apikey header only', () => {
  const headers = supabaseHeaders('  sb_secret_example  ');
  assert.equal(headers.apikey, 'sb_secret_example');
  assert.equal(headers.authorization, undefined);
  assert.equal(headers['content-type'], 'application/json');
});

test('publishable keys stay on the apikey header only', () => {
  const headers = supabaseHeaders('sb_publishable_example');
  assert.equal(headers.apikey, 'sb_publishable_example');
  assert.equal(headers.authorization, undefined);
});

test('legacy service_role JWTs keep both headers', () => {
  const headers = supabaseHeaders('eyJhbGciOiJIUzI1NiJ9.example.signature');
  assert.equal(headers.apikey, 'eyJhbGciOiJIUzI1NiJ9.example.signature');
  assert.equal(
    headers.authorization,
    'Bearer eyJhbGciOiJIUzI1NiJ9.example.signature',
  );
});

test('an empty key never sends a malformed authorization header', () => {
  const headers = supabaseHeaders('   ');
  assert.equal(headers.apikey, '');
  assert.equal(headers.authorization, undefined);
});
