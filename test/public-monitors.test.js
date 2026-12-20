import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, db, initDatabase } from '../src/db.js';
import { MonitorEngine } from '../src/engine.js';

test('copying a public search respects locked features and stays idempotent', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-public-copy-'));
  try {
    initDatabase(directory);
    const source = db.createMonitor({
      id: 'public-source',
      ownerId: 'admin-1',
      name: 'Veille publique',
      url: 'https://www.vinted.fr/catalog?search_text=nike&order=newest',
      normalizedUrl: 'https://www.vinted.fr/catalog?search_text=nike&order=newest',
      domain: 'www.vinted.fr',
      links: [
        {
          url: 'https://www.vinted.fr/catalog?search_text=nike&order=newest',
          normalizedUrl: 'https://www.vinted.fr/catalog?search_text=nike&order=newest',
          domain: 'www.vinted.fr',
        },
        {
          url: 'https://www.vinted.fr/catalog?search_text=jordan&order=newest',
          normalizedUrl: 'https://www.vinted.fr/catalog?search_text=jordan&order=newest',
          domain: 'www.vinted.fr',
        },
      ],
      intervalSeconds: 5,
      maxAgeHours: 24,
      isPublic: true,
      filters: { include: ['nike'], minPrice: 10, maxPrice: 50 },
    });

    const engine = new MonitorEngine();
    engine.trigger = () => null;
    const member = { id: 'member-1', isVip: false, isAdmin: false };

    const first = engine.copyPublicMonitor(source.id, { actor: member });
    assert.equal(first.created, true);
    assert.equal(first.monitor.copied_from_id, source.id);
    assert.equal(first.monitor.owner_id, 'member-1');
    assert.equal(first.monitor.interval_seconds, 300);
    assert.equal(first.monitor.links.length, 1);
    assert.equal(first.monitor.notify, 0);
    assert.match(first.monitor.filters_json, /nike/);

    const second = engine.copyPublicMonitor(source.id, { actor: member });
    assert.equal(second.created, false);
    assert.equal(second.monitor.id, first.monitor.id);

    db.setFeatureLevel('interval_5', 'free');
    const vipCopy = engine.copyPublicMonitor(source.id, { actor: { id: 'member-2', isVip: true, isAdmin: false } });
    assert.equal(vipCopy.created, true);
    assert.equal(vipCopy.monitor.interval_seconds, 5);

    const catalog = db.listPublicMonitorsWithCounts('1970-01-01T00:00:00.000Z', member.id);
    assert.equal(catalog.length, 1);
    assert.equal(catalog[0].copy_id, first.monitor.id);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('public searches can be created directly by an administrator only', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-public-create-'));
  try {
    initDatabase(directory);
    const engine = new MonitorEngine();
    engine.trigger = () => null;
    const admin = { id: 'admin-1', isAdmin: true, isVip: true };
    const member = { id: 'member-1', isAdmin: false, isVip: false };

    const direct = engine.createMonitor(
      {
        name: 'Sélection publique',
        urls: ['https://www.vinted.fr/catalog?search_text=nike&order=newest'],
        isPublic: true,
        notify: false,
      },
      { source: 'dashboard', actor: admin },
    );
    assert.equal(direct.is_public, 1);
    const catalog = db.listPublicMonitorsWithCounts('1970-01-01T00:00:00.000Z', admin.id);
    assert.equal(catalog.length, 1);
    assert.equal(catalog[0].id, direct.id);
    assert.equal(catalog[0].owner_id, 'admin-1');

    const forced = engine.createMonitor(
      {
        name: 'Privée',
        urls: ['https://www.vinted.fr/catalog?search_text=jordan&order=newest'],
        isPublic: true,
        notify: false,
      },
      { source: 'dashboard', actor: member },
    );
    assert.equal(forced.is_public, 0);
    assert.equal(db.listPublicMonitorsWithCounts('1970-01-01T00:00:00.000Z', member.id).length, 1);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
