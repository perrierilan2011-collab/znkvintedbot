import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, db, initDatabase } from '../src/db.js';
import { config } from '../src/config.js';
import { vipSourceFor } from '../src/auth.js';

const { vipSync } = await import('../src/vip.js');

async function withTempDatabase(fn) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-vip-test-'));
  const original = {
    roles: config.discordVipRoles,
    token: config.discordToken,
    guildId: config.discordGuildId,
  };
  initDatabase(directory);
  try {
    return await fn();
  } finally {
    closeDatabase();
    config.discordVipRoles = original.roles;
    config.discordToken = original.token;
    config.discordGuildId = original.guildId;
    vipSync.resetForTests();
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test('VIP role configuration accepts IDs and role names', () => {
  const parsed = vipSync.parseVipRoles(['123456789012345678', '@VIP', 'vip', ' 987654321098765432 ']);
  assert.deepEqual([...parsed.ids], ['123456789012345678', '987654321098765432']);
  assert.deepEqual([...parsed.names], ['vip']);
  assert.equal(vipSync.memberHasVipRole(['111', '123456789012345678'], parsed), true);
  assert.equal(vipSync.memberHasVipRole([{ id: '1', name: 'VIP' }], parsed), false);
  assert.equal(vipSync.parseVipRoles('').ids.size, 0);
});

test('Discord role VIP and manual VIP are tracked independently', async () => {
  await withTempDatabase(() => {
    db.upsertUser({ id: '100000000000000001', username: 'alice' });
    db.upsertUser({ id: '100000000000000002', username: 'bob' });

    // Rôle Discord : VIP activé puis retiré.
    let result = db.setUserDiscordVip('100000000000000001', true);
    assert.equal(result.changed, true);
    assert.equal(result.user.is_vip, 1);
    assert.equal(vipSourceFor(result.user), 'discord');

    result = db.setUserDiscordVip('100000000000000001', false);
    assert.equal(result.user.is_vip, 0);
    assert.equal(vipSourceFor(result.user), null);

    // Attribution manuelle : résiste au retrait du rôle.
    db.setUserVip('100000000000000002', true);
    db.setUserDiscordVip('100000000000000002', true);
    result = db.setUserDiscordVip('100000000000000002', false);
    assert.equal(result.user.is_vip, 1);
    assert.equal(vipSourceFor(result.user), 'manual');

    // Retrait manuel alors que le rôle Discord est présent : le VIP reste actif.
    db.setUserVip('100000000000000002', true);
    result = db.setUserDiscordVip('100000000000000002', true);
    assert.equal(vipSourceFor(result.user), 'manual+discord');
    db.setUserVip('100000000000000002', false);
    assert.equal(db.getUser('100000000000000002').is_vip, 1);
    assert.equal(vipSourceFor(db.getUser('100000000000000002')), 'discord');
    result = db.setUserDiscordVip('100000000000000002', false);
    assert.equal(result.user.is_vip, 0);
  });
});

test('syncUser reads guild member roles through the Discord REST API', async () => {
  await withTempDatabase(async () => {
    config.discordToken = 'bot-token';
    config.discordGuildId = '999999999999999999';
    config.discordVipRoles = ['123456789012345678'];
    db.upsertUser({ id: '100000000000000001', username: 'alice' });

    let hasRole = true;
    const fetchImpl = async (url) => {
      assert.match(String(url), /\/guilds\/999999999999999999\/members\/100000000000000001$/);
      if (!hasRole) return new Response(null, { status: 404 });
      return new Response(JSON.stringify({ roles: ['123456789012345678'] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const changes = [];
    vipSync.setChangeHandler((user, granted) => changes.push([user.username, granted]));

    let result = await vipSync.syncUser('100000000000000001', { fetchImpl });
    assert.equal(result.status, 'updated');
    assert.equal(result.hasRole, true);
    assert.equal(db.getUser('100000000000000001').is_vip, 1);
    assert.deepEqual(changes, [['alice', true]]);

    result = await vipSync.syncUser('100000000000000001', { fetchImpl });
    assert.equal(result.status, 'unchanged');
    assert.equal(changes.length, 1);

    hasRole = false;
    result = await vipSync.syncUser('100000000000000001', { fetchImpl });
    assert.equal(result.status, 'updated');
    assert.equal(result.hasRole, false);
    assert.equal(db.getUser('100000000000000001').is_vip, 0);
    assert.deepEqual(changes[1], ['alice', false]);
  });
});

test('syncUser resolves VIP roles configured by name', async () => {
  await withTempDatabase(async () => {
    config.discordToken = 'bot-token';
    config.discordGuildId = '999999999999999999';
    config.discordVipRoles = ['Vendeur VIP'];
    db.upsertUser({ id: '100000000000000001', username: 'alice' });

    const fetchImpl = async (url) => {
      if (String(url).endsWith('/guilds/999999999999999999/roles')) {
        return new Response(
          JSON.stringify([
            { id: '111111111111111111', name: 'Membre' },
            { id: '222222222222222222', name: 'vendeur vip' },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ roles: ['222222222222222222'] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const result = await vipSync.syncUser('100000000000000001', { fetchImpl });
    assert.equal(result.status, 'updated');
    assert.equal(result.hasRole, true);
    assert.equal(db.getUser('100000000000000001').vip_discord, 1);
  });
});

test('applyMemberRoles updates cached guild member roles', async () => {
  await withTempDatabase(() => {
    config.discordVipRoles = ['123456789012345678'];
    db.upsertUser({ id: '100000000000000001', username: 'alice' });

    let result = vipSync.applyMemberRoles({
      id: '100000000000000001',
      roles: { cache: new Map([['123456789012345678', {}]]) },
    });
    assert.equal(result.changed, true);
    assert.equal(db.getUser('100000000000000001').is_vip, 1);

    result = vipSync.applyMemberRoles({
      id: '100000000000000001',
      roles: { cache: new Map() },
    });
    assert.equal(result.changed, true);
    assert.equal(db.getUser('100000000000000001').is_vip, 0);
  });
});
