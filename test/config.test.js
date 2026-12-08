import test from 'node:test';
import assert from 'node:assert/strict';

const PRODUCTION_URL = 'https://znkvintedbot-production.up.railway.app';

let caseId = 0;

async function loadConfig(env = {}) {
  process.env.PUBLIC_URL = env.publicUrl || '';
  process.env.RAILWAY_PUBLIC_DOMAIN = env.railwayDomain || '';
  process.env.RAILWAY_ENVIRONMENT = env.railwayEnvironment || '';
  const { config } = await import(`../src/config.js?case=${caseId++}`);
  return config;
}

test('a localhost PUBLIC_URL never leaks on Railway', async () => {
  const config = await loadConfig({
    publicUrl: 'http://localhost:3000',
    railwayDomain: 'znkvintedbot-production.up.railway.app',
  });
  assert.equal(config.publicUrl, PRODUCTION_URL);
  assert.equal(config.discordRedirectUri, `${PRODUCTION_URL}/api/auth/discord/callback`);
});

test('Railway public domain is detected when PUBLIC_URL is empty', async () => {
  const config = await loadConfig({
    railwayDomain: 'znkvintedbot-production.up.railway.app',
    railwayEnvironment: 'production',
  });
  assert.equal(config.publicUrl, PRODUCTION_URL);
});

test('Railway environment falls back to the production URL without a local domain', async () => {
  const config = await loadConfig({
    publicUrl: 'http://localhost:3000',
    railwayEnvironment: 'production',
  });
  assert.equal(config.publicUrl, PRODUCTION_URL);
});

test('a custom public URL is kept on Railway', async () => {
  const config = await loadConfig({
    publicUrl: 'https://cop.example.com',
    railwayDomain: 'znkvintedbot-production.up.railway.app',
  });
  assert.equal(config.publicUrl, 'https://cop.example.com');
});

test('localhost stays available for local development', async () => {
  const config = await loadConfig({ publicUrl: 'http://localhost:3000' });
  assert.equal(config.publicUrl, 'http://localhost:3000');
});
