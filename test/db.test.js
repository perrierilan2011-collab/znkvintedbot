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
