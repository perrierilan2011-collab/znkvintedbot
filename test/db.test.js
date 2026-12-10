import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { closeDatabase, db, initDatabase } from '../src/db.js';

const EPOCH = '1970-01-01T00:00:00.000Z';

test('database stats keep baseline items out of new captures', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-test-'));
  try {
    initDatabase(directory);
    const monitor = db.createMonitor({
      id: 'monitor-test',
      name: 'Recherche test',
      url: 'https://www.vinted.fr/catalog?search_text=test&order=newest',
      normalizedUrl: 'https://www.vinted.fr/catalog?search_text=test&order=newest',
      domain: 'www.vinted.fr',
      intervalSeconds: 120,
      filters: {},
    });

    const item = (vintedId) => ({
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
    });

    assert.equal(db.insertItems(monitor, [item('1'), item('2')], { baseline: true }).length, 2);
    assert.equal(db.insertItems(monitor, [item('3')], { baseline: false }).length, 1);

    const stats = db.getStats(EPOCH);
    assert.equal(stats.totalItems, 3);
    assert.equal(stats.todayItems, 1);

    const [withCounts] = db.listMonitorsWithCounts(EPOCH);
    assert.equal(withCounts.item_count, 3);
    assert.equal(withCounts.today_count, 1);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('listing filters and facets follow Vinted criteria', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-filters-test-'));
  try {
    initDatabase(directory);
    const monitor = db.createMonitor({
      id: 'monitor-filters-test',
      name: 'Recherche filtres',
      url: 'https://www.vinted.fr/catalog?search_text=sneakers&order=newest',
      normalizedUrl: 'https://www.vinted.fr/catalog?search_text=sneakers&order=newest',
      domain: 'www.vinted.fr',
      intervalSeconds: 60,
      filters: {},
    });

    const item = (vintedId, { brand, size, condition, priceCents }) => ({
      vintedId,
      title: `Annonce ${vintedId}`,
      brand,
      size,
      condition,
      priceCents,
      totalPriceCents: priceCents,
      currency: 'EUR',
      imageUrl: 'https://images1.vinted.net/test.webp',
      url: `https://www.vinted.fr/items/${vintedId}-test`,
      favouriteCount: 0,
    });

    db.insertItems(
      monitor,
      [
        item('1', { brand: 'Nike', size: 'M', condition: 'Très bon état', priceCents: 3000 }),
        item('2', { brand: 'Adidas', size: 'L', condition: 'Bon état', priceCents: 1500 }),
        item('3', { brand: 'Nike', size: 'L', condition: 'Neuf avec étiquette', priceCents: 5500 }),
      ],
      { baseline: true },
    );

    assert.equal(db.getItems({ minPriceCents: 2000, maxPriceCents: 5000 }).total, 1);
    assert.equal(db.getItems({ condition: 'bon état' }).total, 1);
    assert.equal(db.getItems({ brand: 'nike' }).total, 2);
    assert.equal(db.getItems({ size: 'L' }).total, 2);
    assert.equal(db.getItems({ brand: 'Nike', size: 'L', condition: 'Neuf avec étiquette' }).total, 1);

    const firstPage = db.getItems({ limit: 2, page: 1 });
    const secondPage = db.getItems({ limit: 2, page: 2 });
    assert.equal(firstPage.total, 3);
    assert.equal(firstPage.rows.length, 2);
    assert.equal(secondPage.rows.length, 1);
    assert.ok(!firstPage.rows.some((row) => row.id === secondPage.rows[0].id));

    const facets = db.getItemFacets();
    assert.deepEqual(
      facets.brands.map((entry) => entry.value).sort(),
      ['Adidas', 'Nike'],
    );
    assert.equal(facets.brands.find((entry) => entry.value === 'Nike').count, 2);
    assert.deepEqual(
      facets.sizes.map((entry) => entry.value).sort(),
      ['L', 'M'],
    );
    assert.ok(facets.conditions.some((entry) => entry.value === 'Bon état'));

    const other = db.createMonitor({
      id: 'monitor-other-owner',
      name: 'Autre utilisateur',
      url: 'https://www.vinted.fr/catalog?search_text=test&order=newest',
      normalizedUrl: 'https://www.vinted.fr/catalog?search_text=test&order=newest',
      domain: 'www.vinted.fr',
      intervalSeconds: 60,
      ownerId: 'owner-other',
      filters: {},
    });
    db.insertItems(other, [item('4', { brand: 'Puma', size: 'S', condition: 'Bon état', priceCents: 900 })], {
      baseline: true,
    });
    const scoped = db.getItemFacets('owner-other');
    assert.deepEqual(
      scoped.brands.map((entry) => entry.value),
      ['Puma'],
    );
    assert.equal(db.getItems({ ownerId: 'owner-other', brand: 'Nike' }).total, 0);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('public monitors stay out of personal feeds but open on explicit public views', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-public-test-'));
  try {
    initDatabase(directory);
    const base = {
      intervalSeconds: 60,
      filters: {},
    };
    const publicMonitor = db.createMonitor({
      ...base,
      id: 'monitor-public',
      name: 'Veille publique',
      url: 'https://www.vinted.fr/catalog?search_text=public&order=newest',
      normalizedUrl: 'https://www.vinted.fr/catalog?search_text=public&order=newest',
      domain: 'www.vinted.fr',
      ownerId: 'owner-admin',
      isPublic: true,
    });
    const privateMonitor = db.createMonitor({
      ...base,
      id: 'monitor-private',
      name: 'Veille privée',
      url: 'https://www.vinted.fr/catalog?search_text=private&order=newest',
      normalizedUrl: 'https://www.vinted.fr/catalog?search_text=private&order=newest',
      domain: 'www.vinted.fr',
      ownerId: 'owner-other',
      isPublic: false,
    });

    const item = (vintedId, monitorId, title, brand = 'Nike') => ({
      vintedId,
      title,
      brand,
      size: 'M',
      condition: 'Bon état',
      priceCents: 2000,
      totalPriceCents: 2000,
      currency: 'EUR',
      imageUrl: 'https://images1.vinted.net/test.webp',
      url: `https://www.vinted.fr/items/${vintedId}-test`,
      favouriteCount: 0,
    });

    db.insertItems(publicMonitor, [item('public-1', publicMonitor.id, 'Nike Air Max', 'Adidas')], { baseline: true });
    db.insertItems(privateMonitor, [item('private-1', privateMonitor.id, 'Nike tee')], { baseline: true });

    const memberView = db.getItems({ ownerId: 'owner-admin' });
    assert.deepEqual(memberView.rows.map((row) => row.title), ['Nike Air Max']);
    assert.equal(db.getItems({ ownerId: 'owner-admin', monitorId: privateMonitor.id }).total, 0);

    const ownView = db.getItems({ ownerId: 'owner-other' });
    assert.deepEqual(ownView.rows.map((row) => row.title), ['Nike tee']);

    const publicOnlyView = db.getItems({ ownerId: 'owner-other', monitorId: publicMonitor.id });
    assert.deepEqual(publicOnlyView.rows.map((row) => row.title), ['Nike Air Max']);

    assert.deepEqual(
      db.getItemFacets('owner-other').brands.map((entry) => entry.value),
      ['Nike'],
    );
    assert.deepEqual(
      db.getItemFacets('owner-other', publicMonitor.id).brands.map((entry) => entry.value),
      ['Adidas'],
    );
    assert.deepEqual(db.getLatestItems(5, 'owner-other').map((row) => row.title), ['Nike tee']);
    assert.equal(db.getStats(EPOCH, 'owner-other').totalItems, 1);

    const monitors = db.listMonitorsWithCounts(EPOCH, 'owner-other');
    assert.deepEqual(monitors.map((monitor) => monitor.id), ['monitor-private']);

    const catalog = db.listPublicMonitorsWithCounts(EPOCH, 'owner-other');
    assert.deepEqual(catalog.map((monitor) => monitor.id), ['monitor-public']);
    assert.equal(catalog[0].copy_id, null);

    db.updateMonitor(publicMonitor.id, { isPublic: false });
    const after = db.getItems({ ownerId: 'owner-other' });
    assert.deepEqual(after.rows.map((row) => row.title), ['Nike tee']);
    assert.equal(db.getItems({ ownerId: 'owner-other', monitorId: publicMonitor.id }).total, 0);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('database age limit only queues recent listings', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-age-test-'));
  try {
    initDatabase(directory);
    const monitor = db.createMonitor({
      id: 'monitor-age-test',
      name: 'Recherche âge',
      url: 'https://www.vinted.fr/catalog?search_text=nike&order=newest',
      normalizedUrl: 'https://www.vinted.fr/catalog?search_text=nike&order=newest',
      domain: 'www.vinted.fr',
      intervalSeconds: 60,
      webhookUrl: 'https://discord.com/api/webhooks/123456789/token',
      maxAgeHours: 24,
      filters: {},
    });

    const item = (vintedId, ageMaxMinutes) => ({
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
      postedAgeMinutes: ageMaxMinutes - 30,
      ageMaxMinutes,
      postedAt: new Date(Date.now() - (ageMaxMinutes - 30) * 60_000).toISOString(),
    });

    const inserted = db.insertItems(monitor, [item('1', 120), item('2', 48 * 60)], {
      baseline: false,
      notify: true,
    });

    assert.equal(inserted.length, 2);
    assert.equal(inserted[0].notificationStatus, 'queued');
    assert.equal(inserted[1].notificationStatus, 'skipped_age');
    assert.equal(db.getMonitor(monitor.id).max_age_hours, 24);
    assert.equal(db.updateMonitor(monitor.id, { maxAgeHours: 72 }).max_age_hours, 72);

    const deliveries = db.getDeliveries(10);
    assert.equal(deliveries.length, 1);
    assert.equal(deliveries[0].item_title, 'Annonce 1');

    assert.equal(db.updateMonitor(monitor.id, { maxAgeHours: -1 }).max_age_hours, -1);
    const onlyNew = db.insertItems(db.getMonitor(monitor.id), [item('3', 48 * 60)], {
      baseline: false,
      notify: true,
    });
    assert.equal(onlyNew[0].notificationStatus, 'queued');
    assert.equal(db.getDeliveries(10).length, 2);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('different accounts can follow the same Vinted URL and public copies are tracked', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-copy-test-'));
  try {
    initDatabase(directory);
    const sharedUrl = 'https://www.vinted.fr/catalog?search_text=shared&order=newest';
    const publicMonitor = db.createMonitor({
      id: 'public-shared',
      ownerId: 'admin-1',
      name: 'Partagée',
      url: sharedUrl,
      normalizedUrl: sharedUrl,
      domain: 'www.vinted.fr',
      intervalSeconds: 300,
      isPublic: true,
      filters: {},
    });
    const personalMonitor = db.createMonitor({
      id: 'personal-shared',
      ownerId: 'member-1',
      name: 'Ma recherche',
      url: sharedUrl,
      normalizedUrl: sharedUrl,
      domain: 'www.vinted.fr',
      intervalSeconds: 300,
      copiedFromId: publicMonitor.id,
      filters: {},
    });

    assert.equal(db.findMonitorByUrl(sharedUrl, 'member-1').id, personalMonitor.id);
    assert.equal(db.findMonitorByUrl(sharedUrl, 'admin-1').id, publicMonitor.id);
    assert.equal(db.findCopyMonitor('member-1', publicMonitor.id).id, personalMonitor.id);

    const catalog = db.listPublicMonitorsWithCounts(EPOCH, 'member-1');
    assert.equal(catalog.length, 1);
    assert.equal(catalog[0].id, publicMonitor.id);
    assert.equal(catalog[0].copy_id, personalMonitor.id);
    assert.equal(db.getMonitor(personalMonitor.id).copied_from_id, publicMonitor.id);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('an older SQLite database is migrated to per-owner Vinted URL uniqueness', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-migration-test-'));
  const file = path.join(directory, 'znk-cop.sqlite');
  const legacy = new DatabaseSync(file);
  try {
    legacy.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE monitors (
        id TEXT PRIMARY KEY,
        owner_id TEXT,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        normalized_url TEXT NOT NULL UNIQUE,
        domain TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        interval_seconds INTEGER NOT NULL DEFAULT 120,
        webhook_url TEXT,
        discord_channel_id TEXT,
        notify INTEGER NOT NULL DEFAULT 1,
        max_age_hours INTEGER NOT NULL DEFAULT 0,
        filters_json TEXT NOT NULL DEFAULT '{}',
        is_public INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'dashboard',
        initial_sync_done INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_checked_at TEXT,
        last_success_at TEXT,
        last_error TEXT,
        last_duration_ms INTEGER,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        next_check_at TEXT NOT NULL,
        last_item_at TEXT
      );
      CREATE TABLE monitor_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
        url TEXT NOT NULL,
        normalized_url TEXT NOT NULL,
        domain TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX idx_monitor_links_normalized ON monitor_links(normalized_url);
      INSERT INTO monitors (
        id, owner_id, name, url, normalized_url, domain, interval_seconds, is_public,
        created_at, updated_at, next_check_at
      ) VALUES (
        'legacy-monitor', 'admin-1', 'Ancienne recherche',
        'https://www.vinted.fr/catalog?search_text=legacy&order=newest',
        'https://www.vinted.fr/catalog?search_text=legacy&order=newest',
        'www.vinted.fr', 300, 1, '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'
      );
      INSERT INTO monitor_links (monitor_id, url, normalized_url, domain, created_at)
      VALUES (
        'legacy-monitor',
        'https://www.vinted.fr/catalog?search_text=legacy&order=newest',
        'https://www.vinted.fr/catalog?search_text=legacy&order=newest',
        'www.vinted.fr', '2026-01-01T00:00:00.000Z'
      );
    `);
  } finally {
    legacy.close();
  }

  try {
    initDatabase(directory);
    const migrated = db.getMonitor('legacy-monitor');
    assert.ok(migrated);
    assert.equal(migrated.owner_id, 'admin-1');
    assert.equal(migrated.links.length, 1);

    const sharedUrl = 'https://www.vinted.fr/catalog?search_text=legacy&order=newest';
    const copy = db.createMonitor({
      id: 'member-copy',
      ownerId: 'member-1',
      name: 'Copie membre',
      url: sharedUrl,
      normalizedUrl: sharedUrl,
      domain: 'www.vinted.fr',
      intervalSeconds: 300,
      copiedFromId: 'legacy-monitor',
      filters: {},
    });
    assert.equal(copy.copied_from_id, 'legacy-monitor');
    assert.equal(db.getMonitor('legacy-monitor').links.length, 1);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
