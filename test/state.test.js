import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, db, initDatabase } from '../src/db.js';

const EPOCH = '1970-01-01T00:00:00.000Z';

function makeDirectory(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createMonitor(id, ownerId, links) {
  return db.createMonitor({
    id,
    ownerId,
    name: `Recherche ${id}`,
    url: links[0].url,
    normalizedUrl: links[0].url,
    domain: links[0].domain,
    links,
    intervalSeconds: 300,
    filters: {},
  });
}

function makeItem(vintedId) {
  return {
    vintedId,
    title: `Annonce ${vintedId}`,
    brand: 'Nike',
    size: 'M',
    condition: 'Bon état',
    priceCents: 2000,
    totalPriceCents: 2000,
    currency: 'EUR',
    imageUrl: 'https://images1.vinted.net/test.webp',
    url: `https://www.vinted.fr/items/${vintedId}-test`,
    favouriteCount: 0,
  };
}

test('monitors store multiple links and remain searchable by any link', () => {
  const directory = makeDirectory('znk-cop-links-');
  try {
    initDatabase(directory);
    const monitor = createMonitor('multi', 'owner-1', [
      { url: 'https://www.vinted.fr/catalog?search_text=nike', normalizedUrl: 'https://www.vinted.fr/catalog?search_text=nike', domain: 'www.vinted.fr' },
      { url: 'https://www.vinted.fr/catalog?search_text=jordan', normalizedUrl: 'https://www.vinted.fr/catalog?search_text=jordan', domain: 'www.vinted.fr' },
    ]);

    assert.equal(monitor.links.length, 2);
    assert.equal(db.getMonitor('multi').links.length, 2);
    assert.equal(db.findMonitorByUrl('https://www.vinted.fr/catalog?search_text=jordan').id, 'multi');

    const updated = db.replaceMonitorLinks('multi', [
      { url: 'https://www.vinted.fr/catalog?search_text=adidas', normalizedUrl: 'https://www.vinted.fr/catalog?search_text=adidas', domain: 'www.vinted.fr' },
      { url: 'https://www.vinted.fr/catalog?search_text=nike', normalizedUrl: 'https://www.vinted.fr/catalog?search_text=nike', domain: 'www.vinted.fr' },
    ]);
    assert.equal(updated.url, 'https://www.vinted.fr/catalog?search_text=adidas');
    assert.deepEqual(updated.links.map((link) => link.normalizedUrl), [
      'https://www.vinted.fr/catalog?search_text=adidas',
      'https://www.vinted.fr/catalog?search_text=nike',
    ]);
    assert.equal(db.findMonitorByUrl('https://www.vinted.fr/catalog?search_text=jordan'), null);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('accounts, VIP status, feature flags and webhook template persist in SQLite', () => {
  const directory = makeDirectory('znk-cop-accounts-');
  try {
    initDatabase(directory);
    const user = db.upsertUser({
      id: '12345678901234567',
      username: 'searcher_user',
      globalName: 'Searcher User',
      isAdmin: false,
    });
    assert.equal(user.is_vip, 0);
    assert.equal(user.is_admin, 0);

    const vip = db.setUserVip(user.id, true);
    assert.equal(vip.is_vip, 1);
    assert.ok(vip.vip_since);
    assert.equal(db.countVipUsers(), 1);
    assert.equal(db.listUsers({ search: 'searcher' }).length, 1);
    assert.equal(db.listUsers({ search: 'aucun' }).length, 0);

    assert.equal(db.getFeatureFlags().interval_5, 'vip');
    assert.equal(db.getFeatureFlags().interval_300, 'free');
    db.setFeatureVipOnly('interval_5', false);
    assert.equal(db.getFeatureFlags().interval_5, 'free');
    db.setFeatureLevel('interval_300', 'admin');
    assert.equal(db.getFeatureFlags().interval_300, 'admin');
    db.setFeatureLevel('interval_300', 'free');

    assert.equal(db.getWebhookTemplate().title, '{titre}');
    db.setWebhookTemplate({ ...db.getWebhookTemplate(), title: '🔥 {titre}', color: '#112233' });
    const template = db.getWebhookTemplate();
    assert.equal(template.title, '🔥 {titre}');
    assert.equal(template.color, '#112233');
    assert.equal(db.setUserVip('inconnu', true), null);

    db.setUserOAuth(user.id, {
      accessToken: 'encrypted-access',
      refreshToken: 'encrypted-refresh',
      expiresAt: '2026-12-31T00:00:00.000Z',
      scopes: 'identify guilds.join',
    });
    assert.equal(db.getUserOAuth(user.id).oauth_access_token, 'encrypted-access');
    assert.equal(db.countGuildJoinUsers(), 1);
    assert.equal(db.listGuildJoinUsers()[0].id, user.id);
    db.clearUserOAuth(user.id);
    assert.equal(db.countGuildJoinUsers(), 0);
    assert.equal(db.getUserOAuth(user.id).oauth_access_token, null);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('monitor, item and activity queries are scoped to their owner', () => {
  const directory = makeDirectory('znk-cop-scope-');
  try {
    initDatabase(directory);
    const first = createMonitor('first', 'owner-a', [
      { url: 'https://www.vinted.fr/catalog?search_text=first', normalizedUrl: 'https://www.vinted.fr/catalog?search_text=first', domain: 'www.vinted.fr' },
    ]);
    const second = createMonitor('second', 'owner-b', [
      { url: 'https://www.vinted.fr/catalog?search_text=second', normalizedUrl: 'https://www.vinted.fr/catalog?search_text=second', domain: 'www.vinted.fr' },
    ]);
    db.insertItems(first, [makeItem('1')], { baseline: false, notify: false });
    db.insertItems(second, [makeItem('2')], { baseline: false, notify: false });
    db.addActivity('monitor_created', 'Créée A', first);
    db.addActivity('monitor_created', 'Créée B', second);

    assert.equal(db.getItems({ ownerId: 'owner-a' }).total, 1);
    assert.equal(db.getItems({ ownerId: 'owner-a' }).rows[0].title, 'Annonce 1');
    assert.equal(db.getLatestItems(5, 'owner-b').length, 1);
    assert.equal(db.getActivity(10, 'owner-a').length, 1);
    assert.equal(db.getDeliveries(10, 'owner-a').length, 0);
    assert.equal(db.getStats(EPOCH, 'owner-a').totalItems, 1);
    assert.equal(db.listMonitorsWithCounts(EPOCH, 'owner-b')[0].id, 'second');
    assert.equal(db.getItems({ ownerId: 'owner-a' }).rows[0].monitor_name, 'Recherche first');
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('state snapshot round-trips accounts, links, flags and settings', () => {
  const source = makeDirectory('znk-cop-export-');
  const target = makeDirectory('znk-cop-import-');
  try {
    initDatabase(source);
    assert.equal(db.hasLocalState(), false);
    const monitor = createMonitor('snapshot', '12345678901234567', [
      { url: 'https://www.vinted.fr/catalog?search_text=one', normalizedUrl: 'https://www.vinted.fr/catalog?search_text=one', domain: 'www.vinted.fr' },
      { url: 'https://www.vinted.fr/catalog?search_text=two', normalizedUrl: 'https://www.vinted.fr/catalog?search_text=two', domain: 'www.vinted.fr' },
    ]);
    db.upsertUser({
      id: '12345678901234567',
      username: 'snapshot_user',
      globalName: 'Snapshot User',
      isAdmin: true,
    });
    db.setUserVip('12345678901234567', true);
    db.setUserOAuth('12345678901234567', {
      accessToken: 'encrypted-access',
      refreshToken: 'encrypted-refresh',
      expiresAt: '2026-12-31T00:00:00.000Z',
      scopes: 'identify guilds.join',
    });
    db.setFeatureVipOnly('interval_300', true);
    db.setWebhookTemplate({ ...db.getWebhookTemplate(), content: 'Notification {titre}' });
    db.addFavorite('12345678901234567', {
      vinted_id: 'snapshot-item',
      title: 'Annonce snapshot',
      url: 'https://www.vinted.fr/items/snapshot-item',
      domain: 'www.vinted.fr',
      monitor_name: 'Recherche snapshot',
    });
    assert.equal(db.hasLocalState(), true);

    const state = db.exportState();
    assert.equal(state.format, 'znk-cop-state');
    assert.equal(state.tables.monitors.length, 1);
    assert.equal(state.tables.monitor_links.length, 2);
    assert.equal(state.tables.users.length, 1);
    assert.equal(state.tables.favorites.length, 1);

    closeDatabase();

    initDatabase(target);
    db.importState(state);
    const restoredMonitor = db.getMonitor(monitor.id);
    assert.equal(restoredMonitor.links.length, 2);
    assert.equal(restoredMonitor.owner_id, '12345678901234567');
    assert.equal(db.getUser('12345678901234567').is_vip, 1);
    assert.equal(db.getUser('12345678901234567').is_admin, 1);
    assert.equal(db.getUserOAuth('12345678901234567').oauth_access_token, 'encrypted-access');
    assert.equal(db.getUserOAuth('12345678901234567').oauth_scopes, 'identify guilds.join');
    assert.equal(db.getFeatureFlags().interval_300, 'vip');
    assert.equal(db.getWebhookTemplate().content, 'Notification {titre}');
    assert.equal(db.listFavorites('12345678901234567').length, 1);
    assert.equal(db.listFavorites('12345678901234567')[0].title, 'Annonce snapshot');
    assert.equal(db.hasLocalState(), true);
  } finally {
    closeDatabase();
    fs.rmSync(source, { recursive: true, force: true });
    fs.rmSync(target, { recursive: true, force: true });
  }
});
