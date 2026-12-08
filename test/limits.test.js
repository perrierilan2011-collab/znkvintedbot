import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, db, initDatabase } from '../src/db.js';
import { MonitorEngine } from '../src/engine.js';
import { buildAccess } from '../src/features.js';

function createEngine() {
  const engine = new MonitorEngine();
  engine.trigger = () => null;
  return engine;
}

function url(term) {
  return `https://www.vinted.fr/catalog?search_text=${term}&order=newest`;
}

test('rank limits expose the number of searches and links allowed', () => {
  const free = buildAccess({ id: 'free', isVip: false, isAdmin: false });
  const vip = buildAccess({ id: 'vip', isVip: true, isAdmin: false });
  const admin = buildAccess({ id: 'admin', isVip: false, isAdmin: true });
  assert.equal(free.limits.rank, 'free');
  assert.equal(free.limits.maxMonitors, 5);
  assert.equal(free.limits.maxMonitorLinks, 1);
  assert.equal(vip.limits.rank, 'vip');
  assert.equal(vip.limits.maxMonitors, 50);
  assert.equal(vip.limits.maxMonitorLinks, 10);
  assert.equal(admin.limits.rank, 'admin');
  assert.ok(admin.limits.maxMonitors >= vip.limits.maxMonitors);
});

test('free accounts cannot exceed their search and link quotas, but may reuse a URL', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-limits-'));
  try {
    initDatabase(directory);
    const engine = createEngine();
    const member = { id: 'member-1', isVip: false, isAdmin: false };

    const first = engine.createMonitor(
      { name: 'Stone Island 50', urls: [url('stone-island-50')], notify: false },
      { actor: member },
    );
    const second = engine.createMonitor(
      { name: 'Stone Island 100', urls: [url('stone-island-50')], notify: false },
      { actor: member },
    );
    assert.notEqual(first.id, second.id);
    assert.equal(first.links[0].url, second.links[0].url);

    assert.throws(
      () => engine.createMonitor({ urls: [url('too-many'), url('too-many-2')], notify: false }, { actor: member }),
      (error) => error.status === 403 && /1 lien/.test(error.message),
    );

    for (let index = 3; index <= 5; index += 1) {
      engine.createMonitor({ name: `Recherche ${index}`, urls: [url(`limit-${index}`)], notify: false }, { actor: member });
    }
    assert.throws(
      () => engine.createMonitor({ name: 'Trop', urls: [url('limit-over')], notify: false }, { actor: member }),
      (error) => error.status === 403 && /Limite de 5 recherches/.test(error.message),
    );

    assert.throws(
      () => engine.updateMonitor(first.id, { urls: [url('stone-island-50'), url('stone-island-100')] }, { actor: member }),
      (error) => error.status === 403 && /1 lien/.test(error.message),
    );
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
