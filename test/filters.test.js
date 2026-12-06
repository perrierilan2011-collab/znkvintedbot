import test from 'node:test';
import assert from 'node:assert/strict';
import { filtersFromDb, filtersToPublic, itemMatchesFilters, normalizeFilters } from '../src/lib/filters.js';

test('normalizeFilters trims, deduplicates and caps terms', () => {
  const filters = normalizeFilters({
    include: ['  Nike ', 'nike', '', 'Jordan', ...Array.from({ length: 20 }, (_, index) => `terme-${index}`)],
    exclude: ['lot', ' lot ', 'enfant'],
    minPrice: '10,50',
    maxPrice: 25,
  });

  assert.deepEqual(filters.include.slice(0, 3), ['Nike', 'Jordan', 'terme-0']);
  assert.equal(filters.include.length, 12);
  assert.deepEqual(filters.exclude, ['lot', 'enfant']);
  assert.equal(filters.minPriceCents, 1050);
  assert.equal(filters.maxPriceCents, 2500);
});

test('normalizeFilters swaps inverted price bounds', () => {
  const filters = normalizeFilters({ minPrice: 100, maxPrice: 20 });
  assert.equal(filters.minPriceCents, 2000);
  assert.equal(filters.maxPriceCents, 10000);
});

test('filtersToPublic converts cents back to euros', () => {
  assert.deepEqual(filtersToPublic({ include: ['Nike'], exclude: [], minPriceCents: 1050, maxPriceCents: null }), {
    include: ['Nike'],
    exclude: [],
    minPrice: 10.5,
    maxPrice: null,
  });
});

test('filtersFromDb restores stored cents without converting them twice', () => {
  assert.deepEqual(
    filtersFromDb('{"include":["Nike"],"exclude":["lot"],"minPriceCents":1000,"maxPriceCents":3000}'),
    {
      include: ['Nike'],
      exclude: ['lot'],
      minPriceCents: 1000,
      maxPriceCents: 3000,
    },
  );
});

test('filtersFromDb tolerates invalid JSON', () => {
  assert.deepEqual(filtersFromDb('{oops'), {
    include: [],
    exclude: [],
    minPriceCents: null,
    maxPriceCents: null,
  });
});

test('itemMatchesFilters applies include, exclude and price filters', () => {
  const filters = normalizeFilters({ include: ['nike', 'jordan'], exclude: ['enfant', 'lot'], minPrice: 10, maxPrice: 50 });
  const base = { title: 'Veste Nike', brand: 'Nike', size: 'M', condition: 'Bon état', priceCents: 2500 };

  assert.equal(itemMatchesFilters(base, filters), true);
  assert.equal(itemMatchesFilters({ ...base, title: 'Veste Adidas', brand: 'Adidas' }, filters), false);
  assert.equal(itemMatchesFilters({ ...base, title: 'Veste Nike enfant' }, filters), false);
  assert.equal(itemMatchesFilters({ ...base, priceCents: 500 }, filters), false);
  assert.equal(itemMatchesFilters({ ...base, priceCents: 9000 }, filters), false);
  assert.equal(itemMatchesFilters({ ...base, priceCents: null }, filters), true);
});

test('itemMatchesFilters supports a single include term as OR', () => {
  const filters = normalizeFilters({ include: ['jordan'] });
  assert.equal(itemMatchesFilters({ title: 'Air Jordan 4', priceCents: 8000 }, filters), true);
  assert.equal(itemMatchesFilters({ title: 'Air Max 90', priceCents: 8000 }, filters), false);
});
