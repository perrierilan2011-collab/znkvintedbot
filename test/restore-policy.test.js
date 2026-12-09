import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseRestoreSource, countStateMonitors } from '../src/restore-policy.js';

function stateWithMonitors(count) {
  return {
    format: 'znk-cop-state',
    tables: {
      monitors: Array.from({ length: count }, (_, index) => ({ id: `monitor-${index}` })),
    },
  };
}

test('a fresh login never overwrites remote searches', () => {
  assert.equal(
    chooseRestoreSource({
      localHasData: true,
      localMonitors: 0,
      remoteState: stateWithMonitors(3),
    }),
    'remote',
  );
});

test('local searches stay in front of an older remote snapshot', () => {
  assert.equal(
    chooseRestoreSource({
      localHasData: true,
      localMonitors: 2,
      remoteState: stateWithMonitors(3),
    }),
    'local',
  );
});

test('an empty local database restores a remote settings-only snapshot', () => {
  assert.equal(
    chooseRestoreSource({
      localHasData: false,
      localMonitors: 0,
      remoteState: { format: 'znk-cop-state', tables: { monitors: [] } },
    }),
    'remote',
  );
});

test('an empty local database without a remote snapshot stays empty', () => {
  assert.equal(
    chooseRestoreSource({ localHasData: false, localMonitors: 0, remoteState: null }),
    'empty',
  );
  assert.equal(
    chooseRestoreSource({ localHasData: false, localMonitors: 0, remoteState: {} }),
    'empty',
  );
});

test('only a valid exported snapshot can bring searches back', () => {
  assert.equal(countStateMonitors(stateWithMonitors(2)), 2);
  assert.equal(countStateMonitors({ tables: { monitors: [{ id: 'x' }] } }), 0);
  assert.equal(countStateMonitors({ format: 'znk-cop-state', tables: {} }), 0);
  assert.equal(countStateMonitors(null), 0);
});
