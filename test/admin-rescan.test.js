import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, db, initDatabase } from '../src/db.js';
import { MonitorEngine } from '../src/engine.js';

const URL_A = 'https://www.vinted.fr/catalog?search_text=nike&order=newest';
const URL_B = 'https://www.vinted.fr/catalog?search_text=jordan&order=newest';

test('an administrator can reschedule every active search', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-cop-rescan-'));
  try {
    initDatabase(directory);
    const engine = new MonitorEngine();
    engine.tick = () => null;
    const admin = { id: 'admin-1', isAdmin: true, isVip: false };
    const active = engine.createMonitor(
      { name: 'Nike', url: URL_A },
      { actor: admin, trigger: false },
    );
    const paused = engine.createMonitor(
      { name: 'Jordan', url: URL_B },
      { actor: admin, trigger: false },
    );
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    db.updateMonitor(active.id, { nextCheckAt: future });
    db.updateMonitor(paused.id, { nextCheckAt: future, enabled: false });

    const before = Date.now();
    const scheduled = engine.rescheduleAllMonitors();
    assert.equal(scheduled, 1);

    const updated = db.getMonitor(active.id);
    assert.ok(Date.parse(updated.next_check_at) >= before - 1000);
    assert.ok(Date.parse(updated.next_check_at) <= Date.now() + 1000);
    assert.equal(db.getMonitor(paused.id).next_check_at, future);

    const activity = db.getActivity(5);
    assert.ok(
      activity.some(
        (entry) =>
          entry.type === 'monitors_rescheduled' && entry.message.includes('1 recherche relancée'),
      ),
    );

    db.updateMonitor(active.id, { enabled: false });
    assert.equal(engine.rescheduleAllMonitors(), 0);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
