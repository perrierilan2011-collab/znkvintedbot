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

function createEngine() {
  const engine = new MonitorEngine();
  engine.trigger = () => null;
  return engine;
}

test('search exports are portable and never include Discord secrets', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-transfer-export-'));
  try {
    initDatabase(directory);
    const source = db.createMonitor({
      id: 'export-source',
      ownerId: 'admin-1',
      name: 'Veille partagée',
      url: URL_A,
      normalizedUrl: URL_A,
      domain: 'www.vinted.fr',
      links: [
        { url: URL_A, normalizedUrl: URL_A, domain: 'www.vinted.fr' },
        { url: URL_B, normalizedUrl: URL_B, domain: 'www.vinted.fr' },
      ],
      intervalSeconds: 5,
      webhookUrl: 'https://discord.com/api/webhooks/123456/secret-token',
      discordChannelId: '123456789012345678',
      notify: true,
      maxAgeHours: 24,
      isPublic: true,
      filters: { include: ['nike'], exclude: ['jordan'], minPrice: 10, maxPrice: 50, excludedTypes: ['shoes'] },
    });

    const engine = createEngine();
    const backup = engine.exportMonitors({ actor: { id: 'admin-1', isAdmin: true } });
    assert.equal(backup.type, 'znk-cop-searches');
    assert.equal(backup.version, 1);
    assert.equal(backup.searches.length, 1);

    const entry = backup.searches[0];
    assert.equal(entry.name, 'Veille partagée');
    assert.deepEqual(entry.urls, [URL_A, URL_B]);
    assert.equal(entry.intervalSeconds, 5);
    assert.equal(entry.maxAgeHours, 24);
    assert.deepEqual(entry.filters, {
      include: ['nike'],
      exclude: ['jordan'],
      minPrice: 10,
      maxPrice: 50,
      excludedTypes: ['shoes'],
    });
    assert.equal(entry.webhookUrl, undefined);
    assert.equal(entry.discordChannelId, undefined);
    assert.equal(entry.isPublic, undefined);
    assert.equal(entry.notify, undefined);

    const single = engine.exportMonitor(source.id, { actor: { id: 'admin-1', isAdmin: true } });
    assert.equal(single.searches.length, 1);
    assert.equal(single.searches[0].name, 'Veille partagée');

    assert.throws(
      () => engine.exportMonitor(source.id, { actor: { id: 'member-1', isAdmin: false } }),
      (error) => error.status === 403,
    );
    assert.throws(
      () => engine.exportMonitors({ actor: { id: 'nobody', isAdmin: false } }),
      /Aucune recherche à exporter/,
    );
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('importing searches applies access locks and skips unusable entries', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-transfer-import-'));
  try {
    initDatabase(directory);
    const engine = createEngine();
    const member = { id: 'member-1', isVip: false, isAdmin: false };

    const payload = {
      type: 'znk-cop-searches',
      version: 1,
      searches: [
        {
          name: 'Nike partagée',
          urls: [URL_A, URL_B],
          intervalSeconds: 5,
          maxAgeHours: 24,
          filters: { include: ['nike'], minPrice: 10, maxPrice: 50, excludedTypes: ['shoes'] },
        },
        {
          name: 'Doublon',
          urls: [URL_A],
          filters: { include: ['nike'], minPrice: 10, maxPrice: 50, excludedTypes: ['shoes'] },
        },
        { name: 'Sans lien', urls: [] },
        { name: 'Lien invalide', urls: ['https://example.com/not-vinted'] },
        { name: 'Nike 100 €', urls: [URL_A], filters: { include: ['nike'], maxPrice: 100 } },
      ],
    };

    const result = engine.importMonitors(payload, { actor: member });
    assert.equal(result.total, 5);
    assert.equal(result.imported.length, 2);
    assert.equal(result.skipped.length, 3);

    const copy = db.getMonitor(result.imported[0].id);
    assert.equal(copy.owner_id, 'member-1');
    assert.equal(copy.name, 'Nike partagée');
    assert.equal(copy.links.length, 1);
    assert.equal(copy.links[0].url, URL_A);
    assert.equal(copy.interval_seconds, 300);
    assert.equal(copy.max_age_hours, 24);
    assert.equal(copy.notify, 0);
    assert.equal(copy.webhook_url, null);
    assert.equal(copy.discord_channel_id, null);
    assert.equal(copy.is_public, 0);
    const filters = JSON.parse(copy.filters_json);
    assert.deepEqual(filters.include, ['nike']);
    assert.equal(filters.minPriceCents, 1000);
    assert.equal(filters.maxPriceCents, 5000);
    assert.deepEqual(filters.excludedTypes, ['shoes']);

    const variant = db.getMonitor(result.imported[1].id);
    assert.equal(variant.links[0].url, URL_A);
    assert.equal(JSON.parse(variant.filters_json).maxPriceCents, 10000);

    const again = engine.importMonitors(payload, { actor: member });
    assert.equal(again.imported.length, 0);
    assert.equal(again.skipped.length, 5);

    const vip = engine.importMonitors(
      {
        searches: [
          {
            name: 'VIP',
            urls: [URL_C, URL_B],
            intervalSeconds: 5,
            maxAgeHours: 24,
          },
        ],
      },
      { actor: { id: 'member-vip', isVip: true, isAdmin: false } },
    );
    assert.equal(vip.imported.length, 1);
    const vipMonitor = db.getMonitor(vip.imported[0].id);
    assert.equal(vipMonitor.links.length, 2);
    assert.equal(vipMonitor.interval_seconds, 5);

    db.setFeatureLevel('multiple_links', 'admin');
    db.setFeatureLevel('filters', 'admin');
    const locked = engine.importMonitors(
      {
        searches: [
          {
            name: 'Verrouillée',
            urls: [
              'https://www.vinted.fr/catalog?search_text=locked-a&order=newest',
              'https://www.vinted.fr/catalog?search_text=locked-b&order=newest',
            ],
            filters: { include: ['adidas'] },
          },
        ],
      },
      { actor: member },
    );
    assert.equal(locked.imported.length, 1);
    const lockedMonitor = db.getMonitor(locked.imported[0].id);
    assert.equal(lockedMonitor.links.length, 1);
    assert.equal(JSON.parse(lockedMonitor.filters_json).include.length, 0);

    assert.throws(
      () => engine.importMonitors(payload, { actor: null }),
      (error) => error.status === 401,
    );
    assert.throws(
      () => engine.importMonitors({ type: 'other-app', searches: [] }, { actor: member }),
      /ne vient pas de ZNK COP/,
    );
    assert.throws(
      () => engine.importMonitors({ type: 'znk-cop-searches', searches: [] }, { actor: member }),
      /Aucune recherche à importer/,
    );
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
