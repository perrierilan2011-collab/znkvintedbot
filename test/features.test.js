import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAccess,
  featureAllowed,
  featureForAge,
  featureForInterval,
  featureLockMessage,
  featureMeta,
} from '../src/features.js';

const vip = { id: '1', isVip: true, isAdmin: false };
const admin = { id: '2', isVip: false, isAdmin: true };
const standard = { id: '3', isVip: false, isAdmin: false };
const defaults = {
  interval_5: true,
  interval_60: true,
  interval_120: true,
  interval_300: false,
  interval_900: false,
  interval_1800: false,
  age_only_new: false,
  age_1h: false,
  age_6h: false,
  age_24h: false,
  age_72h: false,
  age_168h: false,
  age_720h: false,
  multiple_links: true,
  filters: false,
  discord_alerts: false,
  manual_scan: false,
  webhook_test: false,
};

test('feature catalogue maps intervals and ages', () => {
  assert.equal(featureForInterval(5), 'interval_5');
  assert.equal(featureForInterval(300), 'interval_300');
  assert.equal(featureForInterval(42), 'interval_5');
  assert.equal(featureForInterval(90), 'interval_60');
  assert.equal(featureForInterval(180), 'interval_120');
  assert.equal(featureForInterval(301), 'interval_300');
  assert.equal(featureForInterval(5000), 'interval_1800');
  assert.equal(featureForAge(-1), 'age_only_new');
  assert.equal(featureForAge(24), 'age_24h');
  assert.equal(featureMeta('multiple_links').group, 'Recherches');
});

test('standard accounts only get free features', () => {
  assert.equal(featureAllowed(standard, 'interval_5', defaults), false);
  assert.equal(featureAllowed(standard, 'interval_300', defaults), true);
  assert.equal(featureAllowed(standard, 'multiple_links', defaults), false);
  assert.equal(featureAllowed(standard, 'filters', defaults), true);

  const access = buildAccess(standard, defaults);
  assert.equal(access.intervals['5'], false);
  assert.equal(access.intervals['60'], false);
  assert.equal(access.intervals['120'], false);
  assert.equal(access.intervals['300'], true);
  assert.equal(access.ages['-1'], true);
  assert.equal(access.multipleLinks, false);
  assert.equal(access.manualScan, true);
  assert.equal(access.limits.rank, 'free');
  assert.equal(access.limits.maxMonitors, 5);
  assert.equal(access.limits.maxMonitorLinks, 1);
});

test('VIP and admin accounts bypass VIP-only flags', () => {
  for (const actor of [vip, admin]) {
    const access = buildAccess(actor, defaults);
    assert.equal(access.intervals['5'], true);
    assert.equal(access.multipleLinks, true);
    assert.equal(access.isVip, actor.isVip);
    assert.equal(access.isAdmin, actor.isAdmin);
    assert.equal(access.limits.maxMonitorLinks, actor.isAdmin ? 100 : 10);
    assert.equal(access.limits.maxMonitors, actor.isAdmin ? 1000 : 50);
  }
});

test('admin-only features stay reserved to the administrator account', () => {
  const flags = { ...defaults, interval_5: 'admin', filters: 'admin' };
  assert.equal(featureAllowed(standard, 'interval_5', flags), false);
  assert.equal(featureAllowed(vip, 'interval_5', flags), false);
  assert.equal(featureAllowed(admin, 'interval_5', flags), true);
  assert.equal(featureAllowed(standard, 'filters', flags), false);
  assert.equal(featureAllowed(admin, 'filters', flags), true);

  const access = buildAccess(admin, flags);
  assert.equal(access.features.interval_5.level, 'admin');
  assert.equal(access.features.interval_5.adminOnly, true);
  assert.equal(buildAccess(vip, flags).features.interval_5.allowed, false);
});

test('open mode without an account keeps every feature available', () => {
  const access = buildAccess({ id: null, isVip: false, isAdmin: true }, defaults);
  assert.equal(access.intervals['5'], true);
  assert.equal(access.multipleLinks, true);
  assert.equal(access.features.interval_5.allowed, true);
});

test('freeing a VIP feature unlocks it for standard accounts', () => {
  const flags = { ...defaults, interval_5: false, multiple_links: false };
  const access = buildAccess(standard, flags);
  assert.equal(access.intervals['5'], true);
  assert.equal(access.multipleLinks, true);
});

test('lock messages name the feature', () => {
  assert.match(featureLockMessage('multiple_links'), /Plusieurs liens/);
  assert.match(featureLockMessage('interval_5'), /VIP/);
});
