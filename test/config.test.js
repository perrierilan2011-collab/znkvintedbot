import test from 'node:test';
import assert from 'node:assert/strict';

const PRODUCTION_URL = 'https://znkvintedcop.up.railway.app';

let caseId = 0;

async function loadConfig(env = {}) {
  process.env.PUBLIC_URL = env.publicUrl || '';
  process.env.RAILWAY_PUBLIC_DOMAIN = env.railwayDomain || '';
  process.env.RAILWAY_ENVIRONMENT = env.railwayEnvironment || '';
  process.env.DISCORD_MEMBER_INTENT = env.memberIntent ?? '';
  process.env.DISCORD_VIP_SYNC_SECONDS = env.vipSyncSeconds ?? '';
  const { config } = await import(`../src/config.js?case=${caseId++}`);
  return config;
}

test('a localhost PUBLIC_URL never leaks on Railway', async () => {
  const config = await loadConfig({
    publicUrl: 'http://localhost:3000',
    railwayDomain: 'znkvintedcop.up.railway.app',
  });
  assert.equal(config.publicUrl, PRODUCTION_URL);
  assert.equal(config.discordRedirectUri, `${PRODUCTION_URL}/api/auth/discord/callback`);
});

test('Railway public domain is detected when PUBLIC_URL is empty', async () => {
  const config = await loadConfig({
    railwayDomain: 'znkvintedcop.up.railway.app',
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
    railwayDomain: 'znkvintedcop.up.railway.app',
  });
  assert.equal(config.publicUrl, 'https://cop.example.com');
});

test('localhost stays available for local development', async () => {
  const config = await loadConfig({ publicUrl: 'http://localhost:3000' });
  assert.equal(config.publicUrl, 'http://localhost:3000');
});

test('instant VIP updates request the Server Members intent by default', async () => {
  const config = await loadConfig({});
  assert.equal(config.discordMemberIntent, true);
  assert.equal(config.discordVipSyncSeconds, 60);
  assert.match(config.userAgent, /Electron\//);

  // Une ancienne valeur « false » copiée de .env.example ne coupe plus l'instantané.
  const legacy = await loadConfig({ memberIntent: 'false' });
  assert.equal(legacy.discordMemberIntent, true);

  const disabled = await loadConfig({ memberIntent: 'off' });
  assert.equal(disabled.discordMemberIntent, false);
});
