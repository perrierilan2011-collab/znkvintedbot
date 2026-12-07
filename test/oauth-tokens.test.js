import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SESSION_SECRET = 'oauth-token-test-secret';
process.env.PUBLIC_URL = 'http://localhost:3000';
process.env.DISCORD_CLIENT_ID = '123456789012345678';
process.env.DISCORD_CLIENT_SECRET = 'oauth-token-test-client-secret';

const { closeDatabase, db, initDatabase } = await import('../src/db.js');
const { getDiscordAccessToken, storeDiscordOAuth } = await import('../src/auth.js');
const { decryptToken } = await import('../src/token-crypto.js');

test('OAuth tokens are stored encrypted and reused while valid', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-oauth-tokens-'));
  try {
    initDatabase(directory);
    db.upsertUser({ id: '11111111111111111', username: 'oauth_user' });
    assert.equal(await getDiscordAccessToken('11111111111111111'), null);

    storeDiscordOAuth('11111111111111111', {
      access_token: 'access-token-one',
      refresh_token: 'refresh-token-one',
      expires_in: 3600,
      scope: 'identify guilds.join',
    });
    assert.equal(await getDiscordAccessToken('11111111111111111'), 'access-token-one');

    const stored = db.getUserOAuth('11111111111111111');
    assert.notEqual(stored.oauth_access_token, 'access-token-one');
    assert.equal(decryptToken(stored.oauth_access_token), 'access-token-one');
    assert.equal(decryptToken(stored.oauth_refresh_token), 'refresh-token-one');
    assert.equal(stored.oauth_scopes, 'identify guilds.join');
    assert.equal(db.countGuildJoinUsers(), 1);
    assert.equal(db.listGuildJoinUsers()[0].username, 'oauth_user');

    storeDiscordOAuth('11111111111111111', {
      access_token: 'access-token-two',
      expires_in: 3600,
    });
    const refreshed = db.getUserOAuth('11111111111111111');
    assert.equal(decryptToken(refreshed.oauth_access_token), 'access-token-two');
    assert.equal(decryptToken(refreshed.oauth_refresh_token), 'refresh-token-one');
    assert.equal(refreshed.oauth_scopes, 'identify guilds.join');

    db.upsertUser({ id: '22222222222222222', username: 'identify_only' });
    storeDiscordOAuth('22222222222222222', {
      access_token: 'access-token-three',
      expires_in: 3600,
      scope: 'identify',
    });
    assert.equal(await getDiscordAccessToken('22222222222222222'), null);
    assert.equal(db.countGuildJoinUsers(), 1);

    db.clearUserOAuth('11111111111111111');
    assert.equal(db.countGuildJoinUsers(), 0);
    assert.equal(await getDiscordAccessToken('11111111111111111'), null);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
