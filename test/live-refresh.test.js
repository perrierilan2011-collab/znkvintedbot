import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IMAGE_RETRY_LIMIT,
  listingsSignature,
  normalizeListingView,
  readListingView,
  retryDelay,
  writeListingView,
} from '../public/js/live-refresh.js';

function listing(overrides = {}) {
  return {
    id: 1,
    vintedId: '111',
    title: 'Robe Nike',
    brand: 'Nike',
    size: 'M',
    condition: 'Bon état',
    priceCents: 2500,
    totalPriceCents: 2900,
    currency: 'EUR',
    imageUrl: 'https://images1.vinted.net/a.webp?s=abc',
    discoveredAt: '2026-12-11T10:00:00.000Z',
    isNew: true,
    isFavorite: false,
    favouriteCount: 3,
    monitor: { name: 'Nike femme' },
    ...overrides,
  };
}

test('listingsSignature changes when a listing image changes', () => {
  const base = { page: 1, total: 1, items: [listing()] };
  const same = { page: 1, total: 1, items: [listing()] };
  const changed = {
    page: 1,
    total: 1,
    items: [listing({ imageUrl: 'https://images1.vinted.net/b.webp?s=def' })],
  };

  assert.equal(listingsSignature(base), listingsSignature(same));
  assert.notEqual(listingsSignature(base), listingsSignature(changed));
});

test('listingsSignature tracks totals, page and facet counts', () => {
  const item = listing();
  const base = { page: 2, total: 30, items: [item] };
  assert.notEqual(listingsSignature(base), listingsSignature({ ...base, total: 31 }));
  assert.notEqual(listingsSignature(base), listingsSignature({ ...base, page: 3 }));
  assert.notEqual(
    listingsSignature({ ...base, facets: { brands: [{ value: 'Nike', count: 2 }] } }),
    listingsSignature({ ...base, facets: { brands: [{ value: 'Nike', count: 3 }] } }),
  );
});

test('listing view preference is normalized and persisted safely', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };

  assert.equal(readListingView(storage), 'grid');
  assert.equal(writeListingView('feed', storage), 'feed');
  assert.equal(readListingView(storage), 'feed');
  assert.equal(writeListingView('unknown', storage), 'grid');
  assert.equal(readListingView(storage), 'grid');
  assert.equal(normalizeListingView('feed'), 'feed');
  assert.equal(normalizeListingView('grid'), 'grid');
  assert.equal(readListingView({ getItem: () => { throw new Error('blocked'); } }), 'grid');
});

test('retryDelay grows exponentially and stays bounded', () => {
  assert.equal(retryDelay(1, () => 0), 1200);
  assert.equal(retryDelay(2, () => 0), 2400);
  assert.equal(retryDelay(3, () => 0), 4800);
  assert.equal(retryDelay(IMAGE_RETRY_LIMIT, () => 0), 9600);
  assert.equal(retryDelay(99, () => 0), 30_000);
  assert.equal(retryDelay(1, () => 0.5), 1500);
});
