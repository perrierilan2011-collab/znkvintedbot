import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, db, initDatabase } from '../src/db.js';
import { MonitorEngine } from '../src/engine.js';

const URL_A = 'https://www.vinted.fr/catalog?search_text=nike&order=newest';
const URL_B = 'https://www.vinted.fr/catalog?search_text=jordan&order=newest';
const URL_C = 'https://www.vinted.fr/catalog?search_text=adidas&order=newest';
const URL_D = 'https://www.vinted.fr/catalog?search_text=puma&order=newest';

function createEngine() {
  const engine = new MonitorEngine();
  engine.trigger = () => null;
  return engine;
}

function createSource({ id, ownerId, urls = [URL_A, URL_B], intervalSeconds = 5, name = 'Nike' }) {
  return db.createMonitor({
    id,
    ownerId,
    name,
    url: urls[0],
    normalizedUrl: urls[0],
    domain: 'www.vinted.fr',
    links: urls.map((url) => ({ url, normalizedUrl: url, domain: 'www.vinted.fr' })),
    intervalSeconds,
    webhookUrl: 'https://discord.com/api/webhooks/123456/secret-token',
    discordChannelId: '123456789012345678',
    notify: true,
    maxAgeHours: 24,
    filters: { include: ['nike'], maxPrice: 50 },
  });
}

test('duplicating a search keeps usable settings, strips notifications and respects rank limits', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-duplicate-'));
  try {
    initDatabase(directory);
    const engine = createEngine();
    const member = { id: 'member-1', isVip: false, isAdmin: false };
    const vip = { id: 'vip-1', isVip: true, isAdmin: false };

    const source = createSource({ id: 'source-search', ownerId: member.id });
    const copy = engine.duplicateMonitor(source.id, { actor: member });
    assert.notEqual(copy.id, source.id);
    assert.equal(copy.name, 'Nike (copie)');
    assert.equal(copy.owner_id, member.id);
    assert.equal(copy.interval_seconds, 300);
    assert.equal(copy.links.length, 1);
    assert.equal(copy.max_age_hours, 24);
    assert.match(copy.filters_json, /nike/);
    assert.equal(copy.notify, 0);
    assert.equal(copy.webhook_url, null);
    assert.equal(copy.discord_channel_id, null);
    assert.equal(copy.copied_from_id, null);

    const secondCopy = engine.duplicateMonitor(source.id, { actor: member, name: 'Nike copie 2' });
    assert.notEqual(secondCopy.id, copy.id);
    assert.equal(secondCopy.links[0].url, URL_A);
    assert.equal(db.listMonitorsWithCounts('1970-01-01T00:00:00.000Z', member.id).length, 3);

    const vipSource = createSource({ id: 'vip-source', ownerId: vip.id, urls: [URL_C, URL_D], name: 'Adidas' });
    const vipCopy = engine.duplicateMonitor(vipSource.id, { actor: vip, name: 'Adidas complète' });
    assert.equal(vipCopy.name, 'Adidas complète');
    assert.equal(vipCopy.interval_seconds, 5);
    assert.equal(vipCopy.links.length, 2);
    assert.equal(vipCopy.notify, 0);
    assert.equal(vipCopy.webhook_url, null);

    assert.throws(
      () => engine.duplicateMonitor(source.id, { actor: { id: 'member-2', isVip: true } }),
      (error) => error.status === 403,
    );
    assert.throws(
      () => engine.duplicateMonitor(source.id, { actor: null }),
      (error) => error.status === 401,
    );
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
