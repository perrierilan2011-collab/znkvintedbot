import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

test('public monitors are readable by other accounts while private ones stay scoped', () => {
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

    const item = (vintedId, monitorId, title) => ({
      vintedId,
      title,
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

    db.insertItems(publicMonitor, [item('public-1', publicMonitor.id, 'Nike Air Max')], { baseline: true });
    db.insertItems(privateMonitor, [item('private-1', privateMonitor.id, 'Nike tee')], { baseline: true });

    const memberView = db.getItems({ ownerId: 'owner-admin' });
    assert.deepEqual(memberView.rows.map((row) => row.title), ['Nike Air Max']);
    assert.equal(db.getItems({ ownerId: 'owner-admin', monitorId: privateMonitor.id }).total, 0);

    const publicMonitorView = db.getItems({ ownerId: 'owner-other' });
    assert.deepEqual(publicMonitorView.rows.map((row) => row.title).sort(), ['Nike Air Max', 'Nike tee']);

    const monitors = db.listMonitorsWithCounts(EPOCH, 'owner-other');
    assert.deepEqual(monitors.map((monitor) => monitor.id).sort(), ['monitor-private', 'monitor-public']);

    db.updateMonitor(publicMonitor.id, { isPublic: false });
    const after = db.getItems({ ownerId: 'owner-other' });
    assert.deepEqual(after.rows.map((row) => row.title), ['Nike tee']);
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
