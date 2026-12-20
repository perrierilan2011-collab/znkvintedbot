import { hasConsent } from './consent.js';

export const IMAGE_RETRY_LIMIT = 4;
export const LISTING_VIEW_STORAGE_KEY = 'znk-listing-view';

const FACET_KEYS = ['brands', 'sizes', 'conditions', 'categories', 'colors'];
const RETRY_BASE_MS = 1200;
const RETRY_MAX_MS = 30_000;

export function normalizeListingView(value) {
  return value === 'feed' ? 'feed' : 'grid';
}

export function readListingView(storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    return normalizeListingView(target?.getItem(LISTING_VIEW_STORAGE_KEY));
  } catch {
    return 'grid';
  }
}

export function writeListingView(view, storage) {
  const normalized = normalizeListingView(view);
  try {
    // Le stockage explicite (tests, migrations) reste autorisé ; le stockage
    // navigateur par défaut dépend du consentement « confort ».
    if (!storage && !hasConsent('comfort')) return normalized;
    const target = storage ?? globalThis.localStorage;
    target?.setItem(LISTING_VIEW_STORAGE_KEY, normalized);
  } catch {}
  return normalized;
}

function facetSignature(facets) {
  if (!facets) return null;
  return FACET_KEYS.map((key) =>
    (Array.isArray(facets[key]) ? facets[key] : []).map((entry) => [entry?.value ?? '', Number(entry?.count) || 0]),
  );
}

export function listingsSignature(data) {
  if (!data) return '';
  const items = Array.isArray(data.items) ? data.items : [];
  return JSON.stringify({
    page: Number(data.page) || 1,
    total: Number(data.total) || 0,
    facets: facetSignature(data.facets),
    items: items.map((item) => [
      item?.id ?? '',
      item?.vintedId ?? '',
      item?.title ?? '',
      item?.brand ?? '',
      item?.size ?? '',
      item?.condition ?? '',
      item?.priceCents ?? null,
      item?.totalPriceCents ?? null,
      item?.currency ?? '',
      item?.imageUrl ?? '',
      item?.discoveredAt ?? '',
      item?.isNew ? 1 : 0,
      item?.isFavorite ? 1 : 0,
      item?.favouriteCount ?? null,
      item?.monitor?.name ?? '',
    ]),
  });
}

export function retryDelay(attempt, random = Math.random) {
  const safeAttempt = Math.max(1, Number(attempt) || 1);
  const base = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.min(safeAttempt - 1, 10));
  const jitter = Math.round(Math.max(0, Math.min(1, Number(random()) || 0)) * 600);
  return base + jitter;
}
