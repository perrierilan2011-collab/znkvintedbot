import { hasConsent } from './consent.js';

export const NOTIFICATION_SOUND_STYLES = Object.freeze([
  'chime',
  'ping',
  'pop',
  'arcade',
  'triple',
  'none',
]);

export const NOTIFICATION_POSITIONS = Object.freeze([
  'top-right',
  'top-left',
  'bottom-right',
  'bottom-left',
]);

export const DEFAULT_NOTIFICATION_PREFS = Object.freeze({
  enabled: true,
  inApp: true,
  system: true,
  sound: true,
  soundStyle: 'chime',
  customSoundUrl: '',
  volume: 0.7,
  position: 'top-right',
  duration: 8,
  showImage: true,
  showPrice: true,
  showBrand: true,
  showMonitor: true,
  showTime: true,
  clickOpensVinted: true,
  requireInteraction: false,
  allMonitors: true,
  monitorIds: [],
  minPrice: null,
  maxPrice: null,
  includeKeywords: '',
  excludeKeywords: '',
  quietEnabled: false,
  quietStart: '22:00',
  quietEnd: '08:00',
  timezoneOffset: 0,
  language: 'fr',
});

function clampNumber(value, min, max, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function booleanValue(value, fallback) {
  return value === undefined || value === null ? fallback : Boolean(value);
}

function priceValue(value) {
  if (value === '' || value === null || value === undefined) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100) / 100;
}

function timeValue(value, fallback) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || '')) ? String(value) : fallback;
}

function textValue(value) {
  return String(value ?? '').trim().slice(0, 300);
}

function audioUrl(value) {
  const raw = String(value ?? '').trim().slice(0, 800);
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return '';
    if (!/\.(mp3|wav|ogg|m4a)$/i.test(url.pathname)) return '';
    return url.href;
  } catch {
    return '';
  }
}

function terms(value) {
  return String(value || '')
    .split(',')
    .map((term) => term.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 20);
}

export function normalizeNotificationPrefs(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const monitorIds = Array.isArray(source.monitorIds)
    ? [...new Set(source.monitorIds.map((id) => String(id ?? '').trim()).filter(Boolean))].slice(0, 120)
    : [];
  let minPrice = priceValue(source.minPrice);
  let maxPrice = priceValue(source.maxPrice);
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
  }
  return {
    enabled: booleanValue(source.enabled, true),
    inApp: booleanValue(source.inApp, true),
    system: booleanValue(source.system, true),
    sound: booleanValue(source.sound, true),
    soundStyle: NOTIFICATION_SOUND_STYLES.includes(source.soundStyle) ? source.soundStyle : 'chime',
    customSoundUrl: audioUrl(source.customSoundUrl),
    volume: clampNumber(source.volume, 0, 1, 0.7),
    position: NOTIFICATION_POSITIONS.includes(source.position) ? source.position : 'top-right',
    duration: Math.round(clampNumber(source.duration, 3, 30, 8)),
    showImage: booleanValue(source.showImage, true),
    showPrice: booleanValue(source.showPrice, true),
    showBrand: booleanValue(source.showBrand, true),
    showMonitor: booleanValue(source.showMonitor, true),
    showTime: booleanValue(source.showTime, true),
    clickOpensVinted: booleanValue(source.clickOpensVinted, true),
    requireInteraction: booleanValue(source.requireInteraction, false),
    allMonitors: booleanValue(source.allMonitors, true),
    monitorIds,
    minPrice,
    maxPrice,
    includeKeywords: textValue(source.includeKeywords),
    excludeKeywords: textValue(source.excludeKeywords),
    quietEnabled: booleanValue(source.quietEnabled, false),
    quietStart: timeValue(source.quietStart, '22:00'),
    quietEnd: timeValue(source.quietEnd, '08:00'),
    timezoneOffset: Math.round(clampNumber(source.timezoneOffset, -840, 840, 0)),
    language: source.language === 'en' ? 'en' : 'fr',
  };
}

function minutesOfDay(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ''));
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function inQuietHours(prefs, date = new Date()) {
  if (!prefs?.quietEnabled) return false;
  const start = minutesOfDay(prefs.quietStart);
  const end = minutesOfDay(prefs.quietEnd);
  if (start === end) return false;
  const offset = Number(prefs.timezoneOffset) || 0;
  const local = new Date(date.getTime() - offset * 60 * 1000);
  const current = local.getUTCHours() * 60 + local.getUTCMinutes();
  return start < end
    ? current >= start && current < end
    : current >= start || current < end;
}

export function notificationMatchesItem(prefs, item) {
  if (!prefs || !item) return false;
  if (!prefs.allMonitors) {
    const monitorId = item.monitor?.id;
    if (!monitorId || !prefs.monitorIds.includes(monitorId)) return false;
  }

  if (prefs.minPrice !== null || prefs.maxPrice !== null) {
    const price = Number(item.priceCents) / 100;
    if (!Number.isFinite(price)) return false;
    if (prefs.minPrice !== null && price < prefs.minPrice) return false;
    if (prefs.maxPrice !== null && price > prefs.maxPrice) return false;
  }

  const searchable = [item.title, item.brand, item.size, item.condition, item.category, item.color]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const includes = terms(prefs.includeKeywords);
  if (includes.length && !includes.some((term) => searchable.includes(term))) return false;
  const excludes = terms(prefs.excludeKeywords);
  if (excludes.some((term) => searchable.includes(term))) return false;

  return !inQuietHours(prefs);
}

const STORAGE_KEY = 'znk-notification-prefs';

function storageAllowed(storage) {
  if (!storage) return false;
  return hasConsent('preferences');
}

export function readLocalPrefs(storage = globalThis.localStorage) {
  try {
    if (!storageAllowed(storage)) return normalizeNotificationPrefs({});
    const raw = storage.getItem(STORAGE_KEY);
    return normalizeNotificationPrefs(raw ? JSON.parse(raw) : {});
  } catch {
    return normalizeNotificationPrefs({});
  }
}

export function writeLocalPrefs(preferences, storage = globalThis.localStorage) {
  try {
    if (!storageAllowed(storage)) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify(normalizeNotificationPrefs(preferences)));
    return true;
  } catch {
    return false;
  }
}

function formatNotificationPrice(item, language) {
  if (!Number.isFinite(Number(item.priceCents))) return '';
  try {
    return new Intl.NumberFormat(language === 'en' ? 'en-GB' : 'fr-FR', {
      style: 'currency',
      currency: item.currency || 'EUR',
      maximumFractionDigits: 2,
    }).format(Number(item.priceCents) / 100);
  } catch {
    return `${(Number(item.priceCents) / 100).toFixed(2)} €`;
  }
}

export function buildNotificationCopy(prefs, item) {
  const language = prefs?.language === 'en' ? 'en' : 'fr';
  const baseTitle = language === 'en' ? 'New listing' : 'Nouvelle annonce';
  const title =
    prefs?.showMonitor && item?.monitor?.name
      ? `${baseTitle} · ${item.monitor.name}`
      : baseTitle;
  const parts = [];
  if (item?.title) parts.push(item.title);
  if (prefs?.showPrice) {
    const price = formatNotificationPrice(item || {}, language);
    if (price) parts.push(price);
  }
  if (prefs?.showBrand) {
    const details = [item?.brand, item?.size, item?.condition].filter(Boolean).join(' · ');
    if (details) parts.push(details);
  }
  return {
    title,
    body: parts.join(' · ') || (language === 'en' ? 'A listing just arrived.' : 'Une annonce vient d’arriver.'),
    language,
  };
}
