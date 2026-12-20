export const CONSENT_STORAGE_KEY = 'znk-cookie-consent';

export const OPTIONAL_STORAGE_KEYS = Object.freeze({
  preferences: ['znk-language', 'znk-theme', 'znk-notification-prefs'],
  comfort: ['znk-listing-view'],
});

function storage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function normalizeConsent(value) {
  return {
    necessary: true,
    preferences: value?.preferences !== false,
    comfort: value?.comfort !== false,
    updatedAt: value?.updatedAt || null,
  };
}

export function readConsent() {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return normalizeConsent(parsed);
  } catch {
    return null;
  }
}

export function hasConsent(category) {
  if (category === 'necessary') return true;
  const consent = readConsent();
  if (!consent) return false;
  return Boolean(consent[category]);
}

function pruneOptionalKeys(category) {
  const store = storage();
  if (!store) return;
  for (const key of OPTIONAL_STORAGE_KEYS[category] || []) {
    try {
      store.removeItem(key);
    } catch {}
  }
}

export function writeConsent(patch = {}) {
  const store = storage();
  const current = readConsent();
  const next = normalizeConsent({
    ...(current || {}),
    ...patch,
    necessary: true,
    updatedAt: new Date().toISOString(),
  });
  if (store) {
    try {
      store.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }
  if (!next.preferences) pruneOptionalKeys('preferences');
  if (!next.comfort) pruneOptionalKeys('comfort');
  return next;
}
