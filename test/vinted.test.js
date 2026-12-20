import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeVintedUrl,
  parsePrice,
  parseVintedApiItems,
  parseVintedPage,
  parseVintedUploadAge,
} from '../src/lib/vinted.js';

test('normalizeVintedUrl accepts a Vinted search and forces newest order', () => {
  const result = normalizeVintedUrl(
    'www.vinted.fr/catalog?search_text=jordan%204&utm_source=newsletter&referrer=home&order=',
  );

  assert.equal(result.domain, 'www.vinted.fr');
  assert.equal(result.kind, 'search');
  assert.equal(result.url, 'https://www.vinted.fr/catalog?search_text=jordan+4&order=newest');
  assert.equal(result.suggestedName, 'Recherche · Jordan 4');
});

test('normalizeVintedUrl handles literal percent signs in searches', () => {
  const result = normalizeVintedUrl('https://www.vinted.fr/catalog?search_text=100%25%20nike');
  assert.equal(result.suggestedName, 'Recherche · 100% Nike');
});

test('normalizeVintedUrl preserves an explicit sort order', () => {
  const result = normalizeVintedUrl('https://vinted.fr/catalog?search_text=nike&order=price_low_to_high');
  assert.equal(result.url, 'https://www.vinted.fr/catalog?search_text=nike&order=price_low_to_high');
});

test('normalizeVintedUrl cleans tracking parameters and trailing slashes', () => {
  const result = normalizeVintedUrl(
    'https://www.vinted.de/catalog?search_text=levis&utm_campaign=x&fbclid=abc&gclid=def&search_id=12',
  );

  assert.equal(result.domain, 'www.vinted.de');
  assert.equal(result.path, '/catalog');
  assert.equal(result.url, 'https://www.vinted.de/catalog?search_text=levis&order=newest');
});

test('normalizeVintedUrl understands member closets without duplicating the label', () => {
  const named = normalizeVintedUrl('https://www.vinted.fr/member/12345-marie-dupont');
  assert.equal(named.suggestedName, 'Dressing · Marie Dupont');
  assert.equal(named.kind, 'closet');

  const generic = normalizeVintedUrl('https://www.vinted.fr/member/12345-dressing');
  assert.equal(generic.suggestedName, 'Dressing');
});

test('normalizeVintedUrl understands brand pages', () => {
  const result = normalizeVintedUrl('https://www.vinted.fr/brand/42-nike');
  assert.equal(result.suggestedName, 'Marque · Nike');
  assert.equal(result.kind, 'brand');
});

test('normalizeVintedUrl rejects item pages, reserved pages and other hosts', () => {
  assert.throws(
    () => normalizeVintedUrl('https://www.vinted.fr/items/123-nike'),
    /pointe vers une annonce/i,
  );
  assert.throws(() => normalizeVintedUrl('https://www.vinted.fr/login'), /ne peut pas être suivie/i);
  assert.throws(() => normalizeVintedUrl('https://www.vinted.fr/'), /page d'accueil/i);
  assert.throws(() => normalizeVintedUrl('https://example.com/catalog?search_text=nike'), /lien Vinted/i);
  assert.throws(() => normalizeVintedUrl('not a url'), /pas valide/i);
});

const AGE_HTML = (value) =>
  `<div class="details-list__item-value" itemProp="upload_date"><span class="web_ui__Text__text">${value}</span></div>`;

test('parseVintedUploadAge extracts the age shown on an item page', () => {
  const now = Date.UTC(2026, 11, 6, 22, 0, 0);
  const result = parseVintedUploadAge(AGE_HTML('Il y a 9 heures'), { now });

  assert.equal(result.raw, 'Il y a 9 heures');
  assert.equal(result.ageMinutes, 570);
  assert.equal(result.ageMaxMinutes, 600);
  assert.equal(result.uploadedAt, '2026-12-06T12:30:00.000Z');
});

test('parseVintedUploadAge understands days, weeks and other Vinted locales', () => {
  const now = Date.UTC(2026, 11, 6, 22, 0, 0);
  const bounds = (value) => {
    const result = parseVintedUploadAge(AGE_HTML(value), { now });
    return { ageMinutes: result.ageMinutes, ageMaxMinutes: result.ageMaxMinutes };
  };

  assert.deepEqual(bounds('Il y a 3 jours'), { ageMinutes: 5040, ageMaxMinutes: 5760 });
  assert.deepEqual(bounds('Il y a une semaine'), { ageMinutes: 15120, ageMaxMinutes: 20160 });
  assert.deepEqual(bounds('Added 2 hours ago'), { ageMinutes: 150, ageMaxMinutes: 180 });
});

test('parseVintedUploadAge falls back to an absolute date and rejects missing ages', () => {
  const now = Date.UTC(2026, 11, 6, 22, 0, 0);
  const result = parseVintedUploadAge(AGE_HTML('le 5 décembre 2026'), { now });
  assert.equal(result.ageMinutes, 2040);
  assert.equal(result.ageMaxMinutes, 3480);
  assert.equal(parseVintedUploadAge('<html></html>', { now }), null);
});

test('parsePrice handles French and international formats', () => {
  assert.deepEqual(parsePrice('25,00 €'), { cents: 2500, currency: 'EUR' });
  assert.deepEqual(parsePrice('1 234,56 €'), { cents: 123456, currency: 'EUR' });
  assert.deepEqual(parsePrice('1.234,56 €'), { cents: 123456, currency: 'EUR' });
  assert.deepEqual(parsePrice('10,5 €'), { cents: 1050, currency: 'EUR' });
  assert.deepEqual(parsePrice('12 €'), { cents: 1200, currency: 'EUR' });
  assert.deepEqual(parsePrice('£12.99'), { cents: 1299, currency: 'GBP' });
  assert.deepEqual(parsePrice('USD 20'), { cents: 2000, currency: 'USD' });
  assert.deepEqual(parsePrice('12,345.67'), { cents: 1234567, currency: 'EUR' });
  assert.deepEqual(parsePrice(''), { cents: null, currency: 'EUR' });
  assert.deepEqual(parsePrice('Gratuit'), { cents: null, currency: 'EUR' });
});

const CARD_HTML = `
  <div data-testid="product-item-id-123456">
    <a data-testid="product-item-id-123456--overlay-link" href="/items/123456-nike-tee?referrer=search" title="Nike tee, M"></a>
    <div data-testid="product-item-id-123456--image">
      <img src="https://images1.vinted.net/t/01_123/310x430/picture.webp" alt="Nike tee, 20,00 €" />
    </div>
    <div data-testid="product-item-id-123456--description-title">Nike</div>
    <div data-testid="product-item-id-123456--description-subtitle">M · Très bon état</div>
    <div data-testid="product-item-id-123456--price-text">20,00 €</div>
    <div data-testid="total-combined-price">22,50 €</div>
    <div data-testid="product-item-id-123456--favourite">
      <span data-testid="favourite-count-text">12</span>
    </div>
  </div>
`;

test('parseVintedPage extracts a product card', () => {
  const html = `<!doctype html><html><head><title>Nike | Vinted</title></head><body><main>${CARD_HTML}</main></body></html>`;
  const result = parseVintedPage(html, 'https://www.vinted.fr/catalog?search_text=nike');

  assert.equal(result.pageTitle, 'Nike | Vinted');
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0], {
    vintedId: '123456',
    title: 'Nike tee',
    brand: 'Nike',
    size: 'M',
    condition: 'Très bon état',
    category: 'tops',
    color: null,
    priceCents: 2000,
    totalPriceCents: 2250,
    currency: 'EUR',
    imageUrl: 'https://images1.vinted.net/t/01_123/310x430/picture.webp',
    url: 'https://www.vinted.fr/items/123456-nike-tee',
    favouriteCount: 12,
  });
});

test('parseVintedPage rejects challenge pages', () => {
  assert.throws(
    () => parseVintedPage('<html><title>Just a moment...</title><body>Vinted enable JavaScript and cookies to continue</body></html>'),
    /vérification de sécurité/i,
  );
});

test('parseVintedPage accepts an explicitly empty Vinted result page', () => {
  const result = parseVintedPage(
    '<html><head><title>Vinted</title></head><body><h1>Aucun résultat</h1><p>Essayez une autre recherche.</p></body></html>',
  );
  assert.deepEqual(result.items, []);
});

test('parseVintedPage rejects pages that are not Vinted search results', () => {
  assert.throws(
    () => parseVintedPage('<html><body><h1>Something else</h1></body></html>'),
    /n'a pas pu être analysée/i,
  );
});

test('parseVintedApiItems reads the catalogue response and photo timestamp', () => {
  const uploadedAt = 1796627474;
  const now = uploadedAt * 1000 + 5 * 60_000;
  const payload = {
    items: [
      {
        id: 11120594813,
        title: 'Nike Air schoenen',
        item_box: {
          first_line: 'Nike',
          second_line: '44 · Neuf sans étiquette',
          accessibility_label: 'Nike Air schoenen, marque: Nike, état: Neuf sans étiquette, taille: 44',
        },
        price: { amount: '20.00', currency_code: 'EUR' },
        total_item_price: { amount: '21.70', currency_code: 'EUR' },
        photo: {
          full_size_url: 'https://images1.vinted.net/t/01_02670/58604c87.webp?s=abc',
          high_resolution: { timestamp: uploadedAt },
        },
        url: '/items/11120594813-nike-air-schoenen',
        favourite_count: 3,
        promoted: false,
      },
    ],
  };

  const result = parseVintedApiItems(payload, 'https://www.vinted.fr/catalog?search_text=nike', { now });

  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0], {
    vintedId: '11120594813',
    title: 'Nike Air schoenen',
    brand: 'Nike',
    size: '44',
    condition: 'Neuf sans étiquette',
    category: 'shoes',
    color: null,
    priceCents: 2000,
    totalPriceCents: 2170,
    currency: 'EUR',
    imageUrl: 'https://images1.vinted.net/t/01_02670/58604c87.webp?s=abc',
    url: 'https://www.vinted.fr/items/11120594813-nike-air-schoenen',
    favouriteCount: 3,
    promoted: false,
    postedAt: new Date(uploadedAt * 1000).toISOString(),
    postedAgeMinutes: 5,
    ageMaxMinutes: 5,
  });
});

test('parseVintedApiItems leaves the age empty when the API has no timestamp', () => {
  const payload = {
    items: [
      {
        id: 42,
        title: 'Veste',
        price: { amount: '10.00', currency_code: 'EUR' },
        photo: { full_size_url: 'https://images1.vinted.net/t/01_1/photo.webp' },
        url: '/items/42-veste',
      },
    ],
  };

  const result = parseVintedApiItems(payload, 'https://www.vinted.fr/catalog?search_text=veste');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].postedAt, null);
  assert.equal(result.items[0].postedAgeMinutes, null);
  assert.equal(result.items[0].brand, null);
  assert.equal(result.items[0].size, null);
  assert.equal(result.items[0].condition, null);
});

test('parseVintedApiItems classifies shoes from size when the catalogue has no category', () => {
  const payload = {
    items: [
      {
        id: 201,
        title: 'Nike Vomero',
        brand_title: 'Nike',
        size_title: '42,5',
        price: { amount: '45.00', currency_code: 'EUR' },
        photo: { full_size_url: 'https://images1.vinted.net/t/01_1/shoe.webp' },
        url: '/items/201-nike-vomero',
      },
      {
        id: 202,
        title: 'Jordan Hoodie',
        brand_title: 'Jordan',
        size_title: 'L',
        price: { amount: '35.00', currency_code: 'EUR' },
        photo: { full_size_url: 'https://images1.vinted.net/t/01_1/hoodie.webp' },
        url: '/items/202-jordan-hoodie',
      },
    ],
  };

  const result = parseVintedApiItems(payload, 'https://www.vinted.fr/catalog?search_text=nike');

  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].category, 'shoes');
  assert.equal(result.items[1].category, 'tops');
});
