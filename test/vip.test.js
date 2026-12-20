import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, db, initDatabase } from '../src/db.js';
import { config } from '../src/config.js';
import { vipSourceFor } from '../src/auth.js';
import { handleVipMemberUpdate } from '../src/discord.js';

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

test('admin VIP config overrides environment and persists per guild and role', async () => {
  await withTempDatabase(() => {
    config.discordToken = 'bot-token';
    config.discordVipRoles = ['111111111111111111'];
    config.discordGuildId = '222222222222222222';

    assert.equal(vipSync.resolveGuildId(), '222222222222222222');
    assert.deepEqual(vipSync.describe().roles, ['111111111111111111']);

    vipSync.setConfig({ guildId: '333333333333333333' });
    let info = vipSync.describe();
    assert.equal(info.storedGuildId, '333333333333333333');
    assert.equal(info.roleId, null);
    assert.equal(info.configured, false);
    assert.equal(vipSync.resolveGuildId(), '333333333333333333');

    vipSync.setConfig({ roleId: '444444444444444444' });
    info = vipSync.describe();
    assert.equal(info.roleId, '444444444444444444');
    assert.equal(info.configured, true);
    assert.equal(info.active, true);
    assert.equal(info.roleSource, 'admin');
    assert.deepEqual(info.roles, ['444444444444444444']);
    assert.equal(db.getSetting('discord_vip_config').guildId, '333333333333333333');

    // Changer de serveur oblige à choisir un nouveau rôle.
    vipSync.setConfig({ guildId: '555555555555555555' });
    info = vipSync.describe();
    assert.equal(info.roleId, null);
    assert.equal(info.configured, false);
    assert.throws(() => vipSync.setConfig({ guildId: 'pas-un-id' }), /invalide/);
  });
});

test('syncUser uses the admin selected guild and role before environment values', async () => {
  await withTempDatabase(async () => {
    config.discordToken = 'bot-token';
    config.discordGuildId = '222222222222222222';
    config.discordVipRoles = ['111111111111111111'];
    vipSync.setConfig({ guildId: '333333333333333333', roleId: '444444444444444444' });
    db.upsertUser({ id: '100000000000000001', username: 'alice' });

    const fetchImpl = async (url) => {
      assert.match(String(url), /\/guilds\/333333333333333333\/members\/100000000000000001$/);
      return new Response(JSON.stringify({ roles: ['444444444444444444'] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const result = await vipSync.syncUser('100000000000000001', { fetchImpl });
    assert.equal(result.hasRole, true);
    assert.equal(db.getUser('100000000000000001').vip_discord, 1);
  });
});

test('bot guild and role listings come from Discord and exclude @everyone', async () => {
  await withTempDatabase(async () => {
    config.discordToken = 'bot-token';
    const guildId = '111111111111111111';
    const fetchImpl = async (url, options) => {
      const target = String(url);
      assert.match(options.headers.authorization, /^Bot bot-token$/);
      if (target.includes('/users/@me/guilds')) {
        return Response.json([
          { id: guildId, name: 'Beta', icon: 'a_abc', approximate_member_count: 12 },
          { id: '222222222222222222', name: 'Alpha', icon: null },
        ]);
      }
      if (target.endsWith(`/guilds/${guildId}/roles`)) {
        return Response.json([
          { id: guildId, name: '@everyone', color: 0, position: 0 },
          { id: '999999999999999999', name: 'Membre', color: 0, position: 1 },
          { id: '888888888888888888', name: 'VIP', color: 0xff7a45, position: 5, managed: false },
        ]);
      }
      throw new Error(`Unexpected URL ${target}`);
    };

    const guilds = await vipSync.fetchBotGuilds({ fetchImpl });
    assert.equal(guilds.error, null);
    assert.deepEqual(guilds.guilds.map((guild) => guild.name), ['Alpha', 'Beta']);
    assert.equal(guilds.guilds[1].memberCount, 12);
    assert.match(guilds.guilds[1].iconUrl, /icons\/111111111111111111\/a_abc\.gif/);

    const roles = await vipSync.fetchGuildRoles(guildId, { fetchImpl });
    assert.deepEqual(roles.map((role) => role.name), ['VIP', 'Membre']);
    assert.equal(roles[0].colorHex, '#ff7a45');
    assert.equal(vipSync.roleColorHex(0), null);
    assert.match(
      vipSync.botInviteUrl('123456789012345678'),
      /client_id=123456789012345678&permissions=84992&scope=bot%20applications\.commands$/,
    );
  });
});

test('guildMemberUpdate applies VIP immediately when the Discord role changes', async () => {
  await withTempDatabase(async () => {
    config.discordToken = 'bot-token';
    config.discordGuildId = '999999999999999999';
    config.discordVipRoles = ['123456789012345678'];
    const userId = '100000000000000001';
    db.upsertUser({ id: userId, username: 'alice' });
    const guild = { id: '999999999999999999', roles: { cache: new Map(), fetch: async () => {} } };
    const member = (roleIds) => ({
      id: userId,
      guild,
      roles: { cache: new Map(roleIds.map((id) => [id, {}])) },
    });
    const changes = [];
    vipSync.setChangeHandler((user, granted) => changes.push([user.username, granted]));

    await handleVipMemberUpdate(member([]), member(['123456789012345678']));
    assert.equal(db.getUser(userId).is_vip, 1);
    assert.equal(vipSourceFor(db.getUser(userId)), 'discord');
    assert.deepEqual(changes, [['alice', true]]);

    await handleVipMemberUpdate(member(['123456789012345678']), member([]));
    assert.equal(db.getUser(userId).is_vip, 0);
    assert.equal(vipSourceFor(db.getUser(userId)), null);
    assert.deepEqual(changes, [['alice', true], ['alice', false]]);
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
