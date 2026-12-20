import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeDatabase, db, initDatabase } from '../src/db.js';
import {
  DEFAULT_NOTIFICATION_PREFS,
  buildNotificationCopy,
  inQuietHours,
  normalizeNotificationPrefs,
  notificationMatchesItem,
} from '../public/js/notification-prefs.js';
import { buildPushPayload } from '../src/push.js';
import { toPublicItem } from '../src/engine.js';

function makeDirectory(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeItem(overrides = {}) {
  return {
    id: 9,
    vintedId: '12345',
    title: 'Veste Nike vintage',
    brand: 'Nike',
    size: 'M',
    condition: 'Bon état',
    category: 'outerwear',
    priceCents: 4500,
    currency: 'EUR',
    imageUrl: 'https://images1.vinted.net/test.webp',
    url: 'https://www.vinted.fr/items/12345',
    discoveredAt: '2026-01-01T10:00:00.000Z',
    monitor: { id: 'monitor-1', name: 'Nike 42' },
    ...overrides,
  };
}

test('notification preferences are normalized and clamped', () => {
  const prefs = normalizeNotificationPrefs({
    volume: 3,
    duration: 90,
    position: 'middle',
    soundStyle: 'unknown',
    minPrice: 120,
    maxPrice: 30,
    monitorIds: ['a', 'a', 'b', '', null],
    includeKeywords: '  Nike, Vintage  ',
    quietStart: '25:00',
    language: 'de',
  });
  assert.equal(prefs.volume, 1);
  assert.equal(prefs.duration, 30);
  assert.equal(prefs.position, 'top-right');
  assert.equal(prefs.soundStyle, 'chime');
  assert.equal(prefs.minPrice, 30);
  assert.equal(prefs.maxPrice, 120);
  assert.deepEqual(prefs.monitorIds, ['a', 'b']);
  assert.equal(prefs.includeKeywords, 'Nike, Vintage');
  assert.equal(prefs.quietStart, '22:00');
  assert.equal(prefs.language, 'fr');
  assert.equal(prefs.inApp, true);
  assert.equal(prefs.system, true);
  assert.equal(prefs.customSoundUrl, '');

  const customSound = normalizeNotificationPrefs({
    customSoundUrl: 'https://www.myinstants.com/media/sounds/vine-boom.mp3',
  });
  assert.equal(customSound.customSoundUrl, 'https://www.myinstants.com/media/sounds/vine-boom.mp3');
  assert.equal(
    normalizeNotificationPrefs({ customSoundUrl: 'javascript:alert(1)' }).customSoundUrl,
    '',
  );
  assert.equal(
    normalizeNotificationPrefs({ customSoundUrl: 'http://www.myinstants.com/sound.mp3' }).customSoundUrl,
    '',
  );
});

test('notification filters respect searches, prices, keywords and quiet hours', () => {
  const base = normalizeNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS, allMonitors: false, monitorIds: ['monitor-1'] });
  assert.equal(notificationMatchesItem(base, makeItem()), true);
  assert.equal(notificationMatchesItem(base, makeItem({ monitor: { id: 'other', name: 'Autre' } })), false);

  const price = normalizeNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS, minPrice: 50, maxPrice: 100 });
  assert.equal(notificationMatchesItem(price, makeItem({ priceCents: 7500 })), true);
  assert.equal(notificationMatchesItem(price, makeItem({ priceCents: 4500 })), false);

  const keywords = normalizeNotificationPrefs({
    ...DEFAULT_NOTIFICATION_PREFS,
    includeKeywords: 'jordan, nike',
    excludeKeywords: 'enfant, lot',
  });
  assert.equal(notificationMatchesItem(keywords, makeItem()), true);
  assert.equal(notificationMatchesItem(keywords, makeItem({ title: 'Lot Nike enfant' })), false);
  assert.equal(notificationMatchesItem(keywords, makeItem({ title: 'Veste Adidas', brand: 'Adidas' })), false);

  const quiet = normalizeNotificationPrefs({
    ...DEFAULT_NOTIFICATION_PREFS,
    quietEnabled: true,
    quietStart: '22:00',
    quietEnd: '08:00',
    timezoneOffset: 0,
  });
  assert.equal(inQuietHours(quiet, new Date('2026-01-01T23:00:00.000Z')), true);
  assert.equal(inQuietHours(quiet, new Date('2026-01-01T03:00:00.000Z')), true);
  assert.equal(inQuietHours(quiet, new Date('2026-01-01T12:00:00.000Z')), false);
  const allDayQuiet = normalizeNotificationPrefs({
    ...DEFAULT_NOTIFICATION_PREFS,
    quietEnabled: true,
    quietStart: '00:00',
    quietEnd: '23:59',
    timezoneOffset: 0,
  });
  assert.equal(notificationMatchesItem(allDayQuiet, makeItem()), false);
});

test('notification copy follows language and content toggles', () => {
  const english = normalizeNotificationPrefs({ language: 'en', showMonitor: true, showPrice: true, showBrand: true });
  const copy = buildNotificationCopy(english, makeItem());
  assert.match(copy.title, /^New listing · Nike 42$/);
  assert.match(copy.body, /Veste Nike vintage/);
  assert.match(copy.body, /€45/);

  const french = normalizeNotificationPrefs({ language: 'fr', showMonitor: false, showPrice: false, showBrand: false });
  const simple = buildNotificationCopy(french, makeItem());
  assert.equal(simple.title, 'Nouvelle annonce');
  assert.equal(simple.body, 'Veste Nike vintage');
});

test('push payload opens Vinted or the dashboard and keeps the image setting', () => {
  const prefs = normalizeNotificationPrefs({
    ...DEFAULT_NOTIFICATION_PREFS,
    language: 'fr',
    showImage: true,
    clickOpensVinted: true,
    requireInteraction: true,
    sound: false,
  });
  const payload = buildPushPayload(prefs, makeItem());
  assert.equal(payload.url, 'https://www.vinted.fr/items/12345');
  assert.equal(payload.image, 'https://images1.vinted.net/test.webp');
  assert.equal(payload.requireInteraction, true);
  assert.equal(payload.silent, true);
  assert.equal(payload.tag, 'znk-12345');

  const site = buildPushPayload(normalizeNotificationPrefs({ ...prefs, clickOpensVinted: false }), makeItem());
  assert.equal(site.url, '/annonces');
  const noImage = buildPushPayload(normalizeNotificationPrefs({ ...prefs, showImage: false }), makeItem());
  assert.equal(noImage.image, undefined);
  const testPayload = buildPushPayload(prefs, null, { test: true });
  assert.equal(testPayload.url, '/notifications');
  assert.equal(testPayload.test, true);
});

test('live item payloads from inserted rows keep image and price for push notifications', () => {
  const live = toPublicItem({
    id: 77,
    vintedId: '987654',
    title: 'Nike Vomero 5',
    brand: 'Nike',
    size: '42,5',
    condition: 'Très bon état',
    priceCents: 4500,
    totalPriceCents: 5400,
    currency: 'EUR',
    imageUrl: 'https://images1.vinted.net/live.webp?s=abc',
    url: 'https://www.vinted.fr/items/987654-nike-vomero-5',
    domain: 'www.vinted.fr',
    favouriteCount: 2,
    monitorId: 'monitor-1',
    discoveredAt: new Date().toISOString(),
    notificationStatus: 'queued',
    monitor_name: 'Nike 42',
    monitor_domain: 'www.vinted.fr',
    monitor_is_public: false,
  });
  const prefs = normalizeNotificationPrefs({
    ...DEFAULT_NOTIFICATION_PREFS,
    language: 'fr',
    showImage: true,
    showPrice: true,
    showBrand: true,
    showMonitor: true,
    minPrice: 30,
    maxPrice: 60,
  });

  assert.equal(notificationMatchesItem(prefs, live), true);
  const payload = buildPushPayload(prefs, live);
  assert.equal(payload.image, 'https://images1.vinted.net/live.webp?s=abc');
  assert.match(payload.body, /45,00\s€/);
  assert.match(payload.body, /Nike Vomero 5/);
  assert.equal(payload.monitorName, 'Nike 42');
});

test('the PWA exposes installable icons, a manifest and push handlers', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public', 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.purpose === 'any'));
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'));
  for (const icon of ['icon-192.png', 'icon-512.png', 'maskable-192.png', 'maskable-512.png', 'apple-touch-icon.png', 'badge-96.png']) {
    assert.ok(fs.statSync(path.join(root, 'public', 'icons', icon)).size > 0, `${icon} is missing`);
  }
  const serviceWorker = fs.readFileSync(path.join(root, 'public', 'sw.js'), 'utf8');
  assert.match(serviceWorker, /addEventListener\('push'/);
  assert.match(serviceWorker, /addEventListener\('notificationclick'/);
  assert.match(serviceWorker, /showNotification/);
  assert.match(serviceWorker, /pushsubscriptionchange/);
  assert.match(serviceWorker, /push:ack/);
  assert.match(serviceWorker, /notificationId/);
  const index = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  const packageVersion = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version.replace(/\./g, '\\.');
  assert.match(index, /manifest\.webmanifest/);
  assert.match(index, /data-action="install-app"/);
  assert.match(index, /data-install-only/);
  assert.match(index, /data-nav="app"[^>]*data-app-only[^>]*hidden/);
  assert.match(index, /data-nav="alerts"[^>]*data-app-only[^>]*hidden/);
  assert.match(index, /Télécharger l’app/);
  assert.match(index, new RegExp(`styles\\.css\\?v=${packageVersion}`));
  assert.match(index, new RegExp(`app\\.js\\?v=${packageVersion}`));
  assert.doesNotMatch(index, /<img[^>]+src="\/logo\.png"/);
  assert.match(index, /class="boot-wordmark wordmark"/);
  assert.match(index, /class="wordmark sidebar-wordmark"/);
  assert.match(index, /class="desktop-titlebar"/);
  assert.match(index, /data-action="window-minimize"/);
  assert.match(index, /data-action="window-maximize"/);
  assert.match(index, /data-action="window-close"/);
  assert.doesNotMatch(index, /class="nav-item" href="\/application"/);
  const core = fs.readFileSync(path.join(root, 'public', 'js', 'core.js'), 'utf8');
  assert.match(core, /APP_ONLY_ROUTES/);
  assert.match(core, /isAppMode/);
  assert.match(core, /window\.znkDesktop\?\.isDesktop/);
  const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
  assert.match(app, /function notifyDesktop/);
  assert.match(app, /window\.znkDesktop\?\.notify/);
  assert.match(app, /window\.location\.href = '\/telecharger'/);
  assert.match(app, /data-app-only/);
  const server = fs.readFileSync(path.join(root, 'src', 'server.js'), 'utf8');
  assert.match(server, /'\/telecharger'/);
  assert.match(server, /res\.redirect\(302, config\.desktopDownloadUrl\)/);
  const config = fs.readFileSync(path.join(root, 'src', 'config.js'), 'utf8');
  assert.match(config, /desktopDownloadUrl/);
  const desktopPackage = JSON.parse(
    fs.readFileSync(path.join(root, 'desktop', 'package.json'), 'utf8'),
  );
  assert.equal(desktopPackage.build.appId, 'app.znkcop.desktop');
  assert.equal(desktopPackage.build.nsis.artifactName, 'ZNK-COP-Setup.${ext}');
  assert.ok(desktopPackage.build.files.includes('notification.html'));
  assert.ok(desktopPackage.build.files.includes('notification-preload.cjs'));
  assert.ok(desktopPackage.build.win.target.some((target) => target.target === 'nsis'));
  assert.ok(desktopPackage.build.win.target.some((target) => target.target === 'portable'));
  const desktopMain = fs.readFileSync(path.join(root, 'desktop', 'main.cjs'), 'utf8');
  assert.match(desktopMain, /frame: false/);
  assert.match(desktopMain, /isTrustedSender/);
  assert.match(desktopMain, /setPermissionRequestHandler/);
  assert.match(desktopMain, /znk:window-toggle-maximize/);
  assert.doesNotMatch(desktopMain, /new Notification/);
  assert.match(desktopMain, /notification\.html/);
  assert.match(desktopMain, /alwaysOnTop: true/);
  assert.match(desktopMain, /showInactive/);
  assert.match(desktopMain, /znk:notification:add/);
  assert.match(desktopMain, /startHidden/);
  assert.match(desktopMain, /ensureNotificationWindow\(\);/);
  const overlay = fs.readFileSync(path.join(root, 'desktop', 'notification.html'), 'utf8');
  assert.match(overlay, /znkNotification/);
  assert.match(overlay, /customSoundUrl/);
  assert.match(overlay, /alwaysOnTop|card-out/);
  assert.ok(fs.statSync(path.join(root, 'desktop', 'notification-preload.cjs')).size > 0);
  const preload = fs.readFileSync(path.join(root, 'desktop', 'preload.cjs'), 'utf8');
  assert.match(preload, /toggleMaximizeWindow/);
  assert.match(preload, /getWindowState/);
  const views = fs.readFileSync(path.join(root, 'public', 'js', 'views.js'), 'utf8');
  assert.doesNotMatch(views, /logo\.png/);
  assert.match(views, /app-phone-top[\s\S]*class="wordmark"/);
  assert.match(views, /app-phone-appicon">\$\{ICON\('radar'\)\}/);
  assert.match(views, /data-action="use-myinstants-sound"/);
  assert.match(views, /data-pref="customSoundUrl"/);
  assert.match(server, /\/api\/sounds\/myinstants/);
  assert.ok(fs.statSync(path.join(root, 'desktop', 'main.cjs')).size > 0);
  assert.ok(fs.statSync(path.join(root, 'desktop', 'preload.cjs')).size > 0);
});

test('push subscriptions and preferences are stored per account and exported', () => {
  const directory = makeDirectory('znk-cop-push-');
  try {
    initDatabase(directory);
    db.upsertUser({ id: 'push-user', username: 'push_user' });
    db.upsertUser({ id: 'other-user', username: 'other_user' });
    const subscription = {
      endpoint: 'https://push.example.com/subscription/abc',
      keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
      userAgent: 'Mozilla/5.0 Test',
    };
    const saved = db.upsertPushSubscription('push-user', subscription);
    assert.equal(saved.endpoint, subscription.endpoint);
    assert.equal(saved.user_agent, subscription.userAgent);
    assert.equal(db.countPushSubscriptions('push-user'), 1);
    assert.equal(db.countPushSubscriptions('other-user'), 0);
    assert.equal(db.listPushSubscriptions('push-user').length, 1);
    assert.equal(db.getPushSubscription('push-user', subscription.endpoint).p256dh, 'p256dh-key');

    db.upsertPushSubscription('push-user', subscription);
    assert.equal(db.countPushSubscriptions('push-user'), 1);

    const preferences = normalizeNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS, language: 'en', volume: 0.4 });
    db.setPushPreferences('push-user', preferences);
    assert.equal(db.getPushPreferences('push-user').language, 'en');
    assert.equal(db.getPushPreferences('push-user').volume, 0.4);
    assert.equal(db.getPushPreferences('other-user'), null);

    db.markPushSubscriptionSent(saved.id);
    assert.ok(db.getPushSubscription('push-user', subscription.endpoint).last_success_at);
    db.markPushSubscriptionError(saved.id, 'test error');
    assert.equal(db.getPushSubscription('push-user', subscription.endpoint).last_error, 'test error');

    const state = db.exportState();
    assert.equal(state.tables.push_subscriptions.length, 1);
    assert.equal(state.tables.push_preferences.length, 1);

    assert.equal(db.deletePushSubscription('push-user', subscription.endpoint), true);
    assert.equal(db.countPushSubscriptions('push-user'), 0);
    db.upsertPushSubscription('push-user', subscription);
    assert.equal(db.deleteAllPushSubscriptions('push-user'), 1);
    assert.equal(db.countPushSubscriptions('push-user'), 0);
  } finally {
    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
