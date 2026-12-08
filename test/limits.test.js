import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, db, initDatabase } from '../src/db.js';
import { MonitorEngine, toPublicItem } from '../src/engine.js';
import { buildAccess, normalizeRankLimits } from '../src/features.js';

function createEngine() {
  const engine = new MonitorEngine();
  engine.trigger = () => null;
  return engine;
}

function url(term) {
  return `https://www.vinted.fr/catalog?search_text=${term}&order=newest`;
}

test('rank limits expose the number of searches and links allowed', () => {
  const free = buildAccess({ id: 'free', isVip: false, isAdmin: false });
  const vip = buildAccess({ id: 'vip', isVip: true, isAdmin: false });
  const admin = buildAccess({ id: 'admin', isVip: false, isAdmin: true });
  assert.equal(free.limits.rank, 'free');
  assert.equal(free.limits.maxMonitors, 5);
  assert.equal(free.limits.maxMonitorLinks, 1);
  assert.equal(vip.limits.rank, 'vip');
  assert.equal(vip.limits.maxMonitors, 50);
  assert.equal(vip.limits.maxMonitorLinks, 10);
  assert.equal(admin.limits.rank, 'admin');
  assert.ok(admin.limits.maxMonitors >= vip.limits.maxMonitors);
});

test('free accounts cannot exceed their search and link quotas, but may reuse a URL', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-limits-'));
  try {
    initDatabase(directory);
    const engine = createEngine();
    const member = { id: 'member-1', isVip: false, isAdmin: false };

    const first = engine.createMonitor(
      { name: 'Stone Island 50', urls: [url('stone-island-50')], notify: false },
      { actor: member },
    );
    const second = engine.createMonitor(
      { name: 'Stone Island 100', urls: [url('stone-island-50')], notify: false },
      { actor: member },
    );
    assert.notEqual(first.id, second.id);
    assert.equal(first.links[0].url, second.links[0].url);

    assert.throws(
      () => engine.createMonitor({ urls: [url('too-many'), url('too-many-2')], notify: false }, { actor: member }),
      (error) => error.status === 403 && /1 lien/.test(error.message),
    );

    for (let index = 3; index <= 5; index += 1) {
      engine.createMonitor({ name: `Recherche ${index}`, urls: [url(`limit-${index}`)], notify: false }, { actor: member });
    }
    assert.throws(
      () => engine.createMonitor({ name: 'Trop', urls: [url('limit-over')], notify: false }, { actor: member }),
      (error) => error.status === 403 && /Limite de 5 recherches/.test(error.message),
    );

    assert.throws(
      () => engine.updateMonitor(first.id, { urls: [url('stone-island-50'), url('stone-island-100')] }, { actor: member }),
      (error) => error.status === 403 && /1 lien/.test(error.message),
    );
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('rank quotas saved from the admin panel are persisted and enforced', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-rank-limits-'));
  try {
    initDatabase(directory);
    const engine = createEngine();
    const member = { id: 'member-1', isVip: false, isAdmin: false };

    const defaults = db.getRankLimits();
    assert.equal(defaults.free.monitors, 5);
    assert.equal(defaults.free.links, 1);

    const saved = db.setRankLimits({
      free: { monitors: 2, links: 2 },
      vip: { monitors: 12, links: 4 },
      admin: { monitors: 30, links: 100 },
    });
    assert.deepEqual(saved.free, { monitors: 2, links: 2 });
    assert.deepEqual(saved.vip, { monitors: 12, links: 4 });
    assert.equal(saved.admin.links, 100);
    assert.deepEqual(db.getRankLimits(), saved);
    assert.equal(db.getFeatureFlags().multiple_links, 'free');

    const access = buildAccess(member, {}, db.getRankLimits());
    assert.equal(access.limits.maxMonitors, 2);
    assert.equal(access.limits.maxMonitorLinks, 2);
    assert.equal(buildAccess({ ...member, isVip: true }, {}, db.getRankLimits()).limits.maxMonitors, 12);

    const first = engine.createMonitor(
      { name: 'Deux liens', urls: [url('free-a'), url('free-b')], notify: false },
      { actor: member, trigger: false },
    );
    assert.equal(first.links.length, 2);
    engine.createMonitor(
      { name: 'Deuxième recherche', urls: [url('free-c')], notify: false },
      { actor: member, trigger: false },
    );
    assert.throws(
      () => engine.createMonitor({ name: 'Trop', urls: [url('free-d')], notify: false }, { actor: member }),
      (error) => error.status === 403 && /Limite de 2 recherches/.test(error.message),
    );

    const clamped = normalizeRankLimits({ vip: { monitors: '999999', links: '999' } });
    assert.equal(clamped.vip.monitors, 10000);
    assert.equal(clamped.vip.links, 100);

    const adminActor = { id: 'admin-1', isVip: false, isAdmin: true };
    const hundred = engine.createMonitor(
      {
        name: 'Admin 100 URLs',
        urls: Array.from({ length: 100 }, (_, index) => url(`admin-bulk-${index}`)),
        notify: false,
      },
      { actor: adminActor, trigger: false },
    );
    assert.equal(hundred.links.length, 100);
    assert.throws(
      () =>
        engine.createMonitor(
          {
            name: 'Admin 101 URLs',
            urls: Array.from({ length: 101 }, (_, index) => url(`admin-over-${index}`)),
            notify: false,
          },
          { actor: adminActor, trigger: false },
        ),
      /100 liens/,
    );
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('public items expose when they were received on ZNK COP', () => {
  const item = toPublicItem({
    id: 'item-1',
    vinted_id: '123',
    title: 'Stone Island',
    price_cents: 5000,
    total_price_cents: 5000,
    currency: 'EUR',
    url: 'https://www.vinted.fr/items/123-stone-island',
    domain: 'www.vinted.fr',
    discovered_at: '2026-12-08T10:30:00.000Z',
    is_baseline: 0,
    monitor_id: 'monitor-1',
    monitor_name: 'Stone Island 50',
    monitor_domain: 'www.vinted.fr',
  });
  assert.equal(item.discoveredAt, '2026-12-08T10:30:00.000Z');
  assert.equal(item.monitor.name, 'Stone Island 50');
});
