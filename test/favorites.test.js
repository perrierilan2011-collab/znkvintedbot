import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, db, initDatabase } from '../src/db.js';

function makeDirectory(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createMonitor(ownerId) {
  const url = 'https://www.vinted.fr/catalog?search_text=favoris&order=newest';
  return db.createMonitor({
    id: 'favorites-monitor',
    ownerId,
    name: 'Recherche favoris',
    url,
    normalizedUrl: url,
    domain: 'www.vinted.fr',
    links: [{ url, normalizedUrl: url, domain: 'www.vinted.fr' }],
    intervalSeconds: 300,
    filters: {},
  });
}

function makeItem(vintedId) {
  return {
    vintedId,
    title: `Annonce ${vintedId}`,
    brand: 'Stone Island',
    size: 'M',
    condition: 'Bon état',
    priceCents: 4500,
    totalPriceCents: 4500,
    currency: 'EUR',
    imageUrl: 'https://images1.vinted.net/test.webp',
    url: `https://www.vinted.fr/items/${vintedId}`,
    favouriteCount: 3,
  };
}

test('favorites are personal snapshots that survive search deletion', () => {
  const directory = makeDirectory('znk-cop-favorites-');
  try {
    initDatabase(directory);
    db.upsertUser({ id: 'favorite-user', username: 'favorite_user' });
    const monitor = createMonitor('favorite-user');
    const inserted = db.insertItems(monitor, [makeItem('777')], { baseline: false, notify: false });
    assert.equal(inserted.length, 1);

    const item = db.getItem(inserted[0].id);
    const favorite = db.addFavorite('favorite-user', item);
    assert.equal(favorite.vinted_id, '777');
    assert.equal(favorite.title, 'Annonce 777');
    assert.equal(favorite.brand, 'Stone Island');
    assert.equal(favorite.monitor_name, 'Recherche favoris');
    assert.equal(favorite.url, 'https://www.vinted.fr/items/777');
    assert.equal(db.countFavorites('favorite-user'), 1);
    assert.deepEqual(db.getFavoriteVintedIds('favorite-user'), ['777']);
    assert.equal(db.getFavorite('favorite-user', '777').id, favorite.id);

    db.addFavorite('favorite-user', item);
    assert.equal(db.countFavorites('favorite-user'), 1);

    assert.equal(db.countFavorites('other-user'), 0);
    assert.equal(db.getFavorite('other-user', '777'), null);
    assert.equal(db.removeFavorite('other-user', '777'), false);

    const removed = db.toggleFavorite('favorite-user', item);
    assert.equal(removed.favorited, false);
    assert.equal(db.countFavorites('favorite-user'), 0);

    const added = db.toggleFavorite('favorite-user', item);
    assert.equal(added.favorited, true);
    assert.equal(db.countFavorites('favorite-user'), 1);

    db.deleteMonitor(monitor.id);
    const favorites = db.listFavorites('favorite-user');
    assert.equal(favorites.length, 1);
    assert.equal(favorites[0].title, 'Annonce 777');
    assert.equal(favorites[0].url, 'https://www.vinted.fr/items/777');

    assert.equal(db.removeFavorite('favorite-user', '777'), true);
    assert.equal(db.countFavorites('favorite-user'), 0);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
