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

test('the retry headers add a bearer token for opaque secret keys', async () => {
  const { supabaseFallbackHeaders } = await import('../src/persistence.js');
  const headers = supabaseFallbackHeaders('sb_secret_example');
  assert.equal(headers.apikey, 'sb_secret_example');
  assert.equal(headers.authorization, 'Bearer sb_secret_example');
  const legacy = supabaseFallbackHeaders('eyJhbGciOiJIUzI1NiJ9.example.signature');
  assert.equal(legacy.authorization, 'Bearer eyJhbGciOiJIUzI1NiJ9.example.signature');
});

test('supabase env values tolerate quotes, Bearer prefix and missing protocol', async () => {
  process.env.SUPABASE_URL = '"abc123.supabase.co/rest/v1/"';
  process.env.SUPABASE_SECRET_KEY = ' "Bearer sb_secret_quoted" ';
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const { config } = await import(`../src/config.js?supabase-alias=${Date.now()}`);
  assert.equal(config.supabaseUrl, 'https://abc123.supabase.co');
  assert.equal(config.supabaseServiceKey, 'sb_secret_quoted');
});
