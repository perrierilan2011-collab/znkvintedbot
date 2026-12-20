import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, db, initDatabase } from '../src/db.js';
import { MonitorEngine } from '../src/engine.js';
import { itemMatchesFilters, normalizeFilters } from '../src/lib/filters.js';
import { inferItemTypeFromListing, isShoeSize } from '../src/lib/item-taxonomy.js';

test('shoe size detection accepts common Vinted formats', () => {
  for (const value of ['42', '42,5', '38.5', 'EU 42', 'T38', 'P.39 1/2', '42 2/3', 'Gr. 44', 'Maat 44,5']) {
    assert.equal(isShoeSize(value), true, value);
  }
  for (const value of ['M', 'XL', 'Taille unique', '12 ans / 152 cm', '3-6 mois / 62 cm', '90B', 'Autre', null]) {
    assert.equal(isShoeSize(value), false, String(value));
  }
});

test('banned shoes are detected from complete titles, sizes and composite words', () => {
  const filters = normalizeFilters({ excludedTypes: ['shoes'] });
  const base = { brand: 'Nike', condition: 'Très bon état', priceCents: 3000, category: null };
  const shoes = [
    { title: 'Nike Air', brand: 'Nike', size: '42' },
    { title: 'Nike Vomero', brand: 'Nike', size: '42,5' },
    { title: 'Nike airmax', brand: 'Nike', size: null },
    { title: 'Nike Shox', brand: 'Nike', size: null },
    { title: 'Nike gymschoenen', brand: 'Nike', size: '44' },
    { title: 'Babysneaker Nike Größe 21', brand: 'Nike', size: '21' },
    { title: 'Deportivas Nike Tn talla 39', brand: 'Nike', size: '39' },
    { title: 'Zapatillas Nike Renew Ride 2', brand: 'Nike', size: '38' },
    { title: 'New Balance 530', brand: 'New Balance', size: null },
    { title: 'New Balance 9060 Creme', brand: 'New Balance', size: null },
    { title: 'Asics', brand: null, size: '40.5' },
    { title: 'Asics junior', brand: 'Asics', size: '37.5' },
    { title: 'Asics Gel', brand: 'Asics', size: '40' },
    { title: 'Asics Kayano 14', brand: 'Asics', size: null },
    { title: 'Air Jordan 1 Retro', brand: 'Jordan', size: '42' },
    { title: 'Puma ultra ultimate', brand: 'Puma', size: null },
    { title: 'Nike Revolution 4 Triple Black – maat 49,5', brand: 'Nike', size: 'Autre' },
    { title: 'Zapatillas Adidas de colaboración con Maison Margiela', brand: 'adidas', size: '37' },
    { title: 'Nike sb dunk low', brand: 'Nike', size: '42' },
  ];
  for (const item of shoes) {
    assert.equal(
      inferItemTypeFromListing(item),
      'shoes',
      `${item.title} should be inferred as shoes`,
    );
    assert.equal(
      itemMatchesFilters({ ...base, ...item }, filters),
      false,
      `${item.title} should be filtered out when shoes are banned`,
    );
  }
});

test('banning shoes keeps clothing, jerseys and accessories', () => {
  const filters = normalizeFilters({ excludedTypes: ['shoes'] });
  const base = { condition: 'Très bon état', priceCents: 3000, category: null };
  const clothes = [
    { title: 'T-shirt Nike', brand: 'Nike', size: 'M' },
    { title: 'Veste Nike', brand: 'Nike', size: 'L' },
    { title: 'Nike sac à dos', brand: 'Nike', size: 'Taille unique' },
    { title: 'Short de basket Adidas', brand: 'adidas', size: 'M' },
    { title: 'T-shirts Jordan pour homme.', brand: 'Jordan', size: 'M' },
    { title: 'Nike Jordan Hoodie', brand: 'Jordan', size: 'L' },
    { title: 'Air Jordan Hoodie', brand: 'Jordan', size: 'M' },
    { title: 'Jordan Puffer Jacke Schwarz', brand: 'Jordan', size: 'L' },
    { title: 'Adidas Predator Veste à capuche', brand: 'adidas', size: 'M' },
    { title: 'Polo Nike Tennis Roger Federer', brand: 'Nike', size: 'L' },
    { title: 'Nike tennis short', brand: 'Nike', size: 'L' },
    { title: 'canottiera da basket', brand: 'Jordan', size: '14 ans / 164 cm' },
    { title: 'Maillot bain une pièce adidas', brand: 'adidas', size: 'EU 34' },
    { title: 'New Balance Sweatjacke', brand: 'New Balance', size: 'XS' },
    { title: 'New Balance 2024 Sweat', brand: 'New Balance', size: 'XS' },
    { title: 'Doudoune garçons', brand: 'adidas', size: '10 ans / 140 cm' },
  ];
  for (const item of clothes) {
    assert.notEqual(
      inferItemTypeFromListing(item),
      'shoes',
      `${item.title} should not be inferred as shoes`,
    );
    assert.equal(
      itemMatchesFilters({ ...base, ...item }, filters),
      true,
      `${item.title} should not be filtered out when shoes are banned`,
    );
  }
});

test('restoring an old snapshot reclassifies items and prunes banned shoes', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-shoe-ban-'));
  try {
    initDatabase(directory);
    const url = 'https://www.vinted.fr/catalog?search_text=nike&order=newest';
    const monitor = db.createMonitor({
      id: 'monitor-shoe-ban',
      name: 'Nike',
      url,
      normalizedUrl: url,
      domain: 'www.vinted.fr',
      intervalSeconds: 60,
      filters: {},
    });
    const item = (vintedId, title, brand, size) => ({
      vintedId,
      title,
      brand,
      size,
      condition: 'Très bon état',
      priceCents: 3000,
      totalPriceCents: 3000,
      currency: 'EUR',
      imageUrl: 'https://images1.vinted.net/test.webp',
      url: `https://www.vinted.fr/items/${vintedId}-test`,
      favouriteCount: 0,
    });
    db.insertItems(
      monitor,
      [
        item('1', 'Nike Vomero', 'Nike', '42'),
        item('2', 'New Balance 530', 'New Balance', '38'),
        item('3', 'Jordan Hoodie', 'Jordan', 'L'),
      ],
      { baseline: true },
    );

    const state = db.exportState();
    state.tables.monitors[0].filters_json = JSON.stringify({ excludedTypes: ['shoes'] });
    for (const row of state.tables.items) row.category = null;
    db.importState(state);

    const remaining = db.getItems({});
    assert.equal(remaining.total, 1);
    assert.equal(remaining.rows[0].title, 'Jordan Hoodie');
    assert.equal(remaining.rows[0].category, 'tops');
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('editing a search to ban shoes removes already stored listings', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-shoe-edit-'));
  try {
    initDatabase(directory);
    const engine = new MonitorEngine();
    engine.trigger = () => null;
    const url = 'https://www.vinted.fr/catalog?search_text=nike&order=newest';
    const monitor = db.createMonitor({
      id: 'monitor-shoe-edit',
      name: 'Nike',
      url,
      normalizedUrl: url,
      domain: 'www.vinted.fr',
      intervalSeconds: 60,
      filters: {},
    });
    const item = (vintedId, title, brand, size) => ({
      vintedId,
      title,
      brand,
      size,
      condition: 'Très bon état',
      priceCents: 3000,
      totalPriceCents: 3000,
      currency: 'EUR',
      imageUrl: 'https://images1.vinted.net/test.webp',
      url: `https://www.vinted.fr/items/${vintedId}-test`,
      favouriteCount: 0,
    });
    db.insertItems(
      monitor,
      [
        item('1', 'Nike Vomero', 'Nike', '42'),
        item('2', 'Nike gymschoenen', 'Nike', '44'),
        item('3', 'Jordan Hoodie', 'Jordan', 'L'),
      ],
      { baseline: true },
    );

    engine.updateMonitor(monitor.id, { filters: { excludedTypes: ['shoes'] } });

    const remaining = db.getItems({ monitorId: monitor.id });
    assert.equal(remaining.total, 1);
    assert.equal(remaining.rows[0].title, 'Jordan Hoodie');
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
