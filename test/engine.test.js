import test from 'node:test';
import assert from 'node:assert/strict';
import { toPublicItem } from '../src/engine.js';

test('live item payload carries the monitor id used by SSE filtering', () => {
  const item = toPublicItem({
    id: 42,
    monitor_id: 'monitor-1',
    monitor_name: 'Nike femme',
    monitor_domain: 'www.vinted.fr',
    monitor_is_public: true,
    vinted_id: '123456',
    title: 'Robe Nike',
    image_url: 'https://images1.vinted.net/a.webp?s=abc',
    url: 'https://www.vinted.fr/items/123456-robe-nike',
    domain: 'www.vinted.fr',
    discovered_at: '2026-12-11T10:00:00.000Z',
  });

  assert.equal(item.monitor.id, 'monitor-1');
  assert.equal(item.monitor.name, 'Nike femme');
  assert.equal(item.monitor.isPublic, true);
  assert.equal(item.imageUrl, 'https://images1.vinted.net/a.webp?s=abc');

  const fallback = toPublicItem({ monitorId: 'monitor-2', vinted_id: '2', title: 'Test', url: 'https://www.vinted.fr/items/2' });
  assert.equal(fallback.monitor.id, 'monitor-2');
});
