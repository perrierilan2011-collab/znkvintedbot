import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'test-session-secret';
process.env.DISCORD_CLIENT_ID = '123456789012345678';
process.env.DISCORD_CLIENT_SECRET = 'test-client-secret';
process.env.PUBLIC_URL = 'http://localhost:3000';
process.env.ADMIN_DISCORD = '123456789012345678,@Modo';

const {
  adminIdentities,
  authRequired,
  avatarUrl,
  buildAuthorizeUrl,
  createOAuthState,
  createSessionToken,
  isAdminIdentity,
  joinConfiguredGuild,
  oauthConfigured,
  readSessionToken,
  publicUser,
  verifyOAuthState,
} = await import('../src/auth.js');
const { config } = await import('../src/config.js');

test('discord OAuth is detected and the authorize URL is complete', () => {
  assert.equal(oauthConfigured(), true);
  assert.equal(authRequired(), true);
  const url = new URL(buildAuthorizeUrl('state-token'));
  assert.equal(url.origin, 'https://discord.com');
  assert.equal(url.searchParams.get('client_id'), '123456789012345678');
  assert.equal(url.searchParams.get('scope'), 'identify guilds.join');
  assert.equal(url.searchParams.get('state'), 'state-token');
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:3000/api/auth/discord/callback');
});

test('signed sessions round-trip and reject tampering', () => {
  const token = createSessionToken({ mode: 'discord', userId: '123456789012345678' });
  const session = readSessionToken(token);
  assert.equal(session.mode, 'discord');
  assert.equal(session.userId, '123456789012345678');
  assert.ok(session.expiresAt > Date.now());

  assert.equal(readSessionToken(`${token}x`), null);
  assert.equal(readSessionToken(token.replace('123456789012345678', '999999999999999999')), null);
  assert.equal(readSessionToken('v2.invalid'), null);
  assert.equal(readSessionToken(''), null);

  const admin = createSessionToken({ mode: 'admin' });
  assert.equal(readSessionToken(admin).mode, 'admin');
  assert.equal(readSessionToken(admin).userId, null);
});

test('OAuth state tokens are signed and time-limited', () => {
  const state = createOAuthState();
  assert.equal(verifyOAuthState(state), true);
  assert.equal(verifyOAuthState(`${state}x`), false);
  assert.equal(verifyOAuthState('v1.invalide'), false);
});

test('automatic guild join uses the bot token and the user OAuth token', async () => {
  const originalFetch = global.fetch;
  const originalToken = config.discordToken;
  let request = null;
  config.discordToken = 'bot-token';
  global.fetch = async (url, options) => {
    request = { url, options };
    return new Response(null, { status: 201 });
  };
  try {
    assert.equal(
      await joinConfiguredGuild('123456789012345678', 'user-token', '987654321098765432'),
      'added',
    );
    assert.match(request.url, /\/guilds\/987654321098765432\/members\/123456789012345678$/);
    assert.equal(request.options.method, 'PUT');
    assert.equal(request.options.headers.authorization, 'Bot bot-token');
    assert.deepEqual(JSON.parse(request.options.body), { access_token: 'user-token' });
  } finally {
    global.fetch = originalFetch;
    config.discordToken = originalToken;
  }
});

test('admin matching accepts Discord IDs and @handles', () => {
  assert.equal(isAdminIdentity({ id: '123456789012345678' }), true);
  assert.equal(isAdminIdentity({ id: '1', username: 'modo' }), true);
  assert.equal(isAdminIdentity({ id: '1', username: 'Modo' }), true);
  assert.equal(isAdminIdentity({ id: '1', username: 'modo', global_name: 'Modo' }), true);
  assert.equal(isAdminIdentity({ id: '1', username: 'autre' }), false);
  assert.equal(isAdminIdentity({ id: '123' }), false);

  const identities = adminIdentities();
  assert.equal(identities.ids.has('123456789012345678'), true);
  assert.equal(identities.handles.has('modo'), true);
});

test('public profiles and avatars use the Discord CDN safely', () => {
  const user = {
    id: '123456789012345678',
    username: 'searcher',
    global_name: 'Searcher',
    avatar: 'abc123',
    discriminator: '0',
    is_admin: 0,
    is_vip: 1,
    vip_since: '2026-01-01T00:00:00.000Z',
    created_at: '2026-01-01T00:00:00.000Z',
    last_login_at: '2026-01-02T00:00:00.000Z',
  };
  const profile = publicUser(user);
  assert.equal(profile.globalName, 'Searcher');
  assert.equal(profile.isVip, true);
  assert.equal(profile.avatarUrl, 'https://cdn.discordapp.com/avatars/123456789012345678/abc123.png?size=128');
  assert.match(avatarUrl({ id: '123456789012345678' }), /^https:\/\/cdn\.discordapp\.com\/embed\/avatars\/\d\.png$/);
  assert.equal(avatarUrl(null), null);
});
