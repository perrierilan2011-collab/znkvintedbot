import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, initDatabase } from '../src/db.js';
import { MonitorEngine } from '../src/engine.js';

const URL_A = 'https://www.vinted.fr/catalog?search_text=nike&order=newest';

function createEngine() {
  const engine = new MonitorEngine();
  engine.trigger = () => null;
  return engine;
}

test('only administrators can scan every 2 seconds', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-interval-'));
  try {
    initDatabase(directory);
    const engine = createEngine();
    const admin = { id: 'admin-1', isAdmin: true, isVip: false };
    const vip = { id: 'vip-1', isAdmin: false, isVip: true };

    const turbo = engine.createMonitor(
      { name: 'Turbo', url: URL_A, intervalSeconds: 2 },
      { actor: admin, trigger: false },
    );
    assert.equal(turbo.interval_seconds, 2);

    const updated = engine.updateMonitor(turbo.id, { intervalSeconds: 3 }, { actor: admin });
    assert.equal(updated.interval_seconds, 3);

    assert.throws(
      () =>
        engine.createMonitor(
          { name: 'Trop rapide', url: URL_A, intervalSeconds: 2 },
          { actor: vip, trigger: false },
        ),
      (error) => error.status === 403 && /administrateur/.test(error.message),
    );

    assert.throws(
      () =>
        engine.createMonitor(
          { name: 'Encore plus rapide', url: URL_A, intervalSeconds: 1 },
          { actor: admin, trigger: false },
        ),
      (error) => error.status === 400,
    );

    const vipMonitor = engine.createMonitor(
      { name: 'Normal', url: URL_A },
      { actor: vip, trigger: false },
    );
    assert.equal(vipMonitor.interval_seconds, 5);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
