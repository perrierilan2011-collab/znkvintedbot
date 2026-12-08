import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'discord-only-session-secret';
delete process.env.DISCORD_CLIENT_ID;
delete process.env.DISCORD_CLIENT_SECRET;
delete process.env.DASHBOARD_PASSWORD;

const {
  actorFromSessionToken,
  authRequired,
  createSessionToken,
  oauthConfigured,
} = await import('../src/auth.js');

test('Discord-only mode never falls back to open or password access', () => {
  assert.equal(oauthConfigured(), false);
  assert.equal(authRequired(), true);
  assert.equal(actorFromSessionToken(null), null);
});

test('legacy password sessions are rejected', () => {
  const legacy = createSessionToken({ mode: 'admin' });
  assert.equal(actorFromSessionToken(legacy), null);
});
