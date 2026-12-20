import { inferItemTypeFromListing, isItemTypeId } from './item-taxonomy.js';

const MAX_TERMS = 12;
const MAX_TERM_LENGTH = 80;
const MAX_EXCLUDED_TYPES = 24;

function normalizeTerm(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TERM_LENGTH);
}

function normalizeMoney(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number.parseFloat(String(value).replace(',', '.'));
  if (!Number.isFinite(number) || number < 0) return null;
  return Math.round(number * 100);
}

function uniqueTerms(terms) {
  const seen = new Set();
  const result = [];
  for (const term of terms.map(normalizeTerm).filter(Boolean)) {
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(term);
    if (result.length >= MAX_TERMS) break;
  }
  return result;
}

function normalizeExcludedTypes(values) {
  const source = Array.isArray(values) ? values : [];
  const seen = new Set();
  const result = [];
  for (const value of source) {
    const id = String(value || '').trim().toLowerCase();
    if (!isItemTypeId(id) || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    if (result.length >= MAX_EXCLUDED_TYPES) break;
  }
  return result;
}

export function parsePriceToCents(value) {
  if (typeof value !== 'string') return null;
  const cents = normalizeMoney(value);
  return cents !== null && cents <= 1_000_000_000 ? cents : null;
}

export function normalizeFilters(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const rawInclude = Array.isArray(source.include) ? source.include : [];
  const rawExclude = Array.isArray(source.exclude) ? source.exclude : [];

  const include = uniqueTerms(rawInclude);
  const exclude = uniqueTerms(rawExclude);
  let minPriceCents = normalizeMoney(source.minPrice);
  let maxPriceCents = normalizeMoney(source.maxPrice);

  if (minPriceCents !== null && maxPriceCents !== null && minPriceCents > maxPriceCents) {
    [minPriceCents, maxPriceCents] = [maxPriceCents, minPriceCents];
  }

  return {
    include,
    exclude,
    minPriceCents,
    maxPriceCents,
    excludedTypes: normalizeExcludedTypes(source.excludedTypes),
  };
}

export function filtersToPublic(filters) {
  return {
    include: Array.isArray(filters?.include) ? filters.include : [],
    exclude: Array.isArray(filters?.exclude) ? filters.exclude : [],
    minPrice: Number.isInteger(filters?.minPriceCents) ? filters.minPriceCents / 100 : null,
    maxPrice: Number.isInteger(filters?.maxPriceCents) ? filters.maxPriceCents / 100 : null,
    excludedTypes: normalizeExcludedTypes(filters?.excludedTypes),
  };
}

export function filtersFromDb(json) {
  try {
    const parsed = JSON.parse(json || '{}');
    const source = parsed && typeof parsed === 'object' ? parsed : {};
    const include = uniqueTerms(Array.isArray(source.include) ? source.include : []);
    const exclude = uniqueTerms(Array.isArray(source.exclude) ? source.exclude : []);
    let minPriceCents = Number.isInteger(source.minPriceCents)
      ? Math.max(0, source.minPriceCents)
      : normalizeMoney(source.minPrice);
    let maxPriceCents = Number.isInteger(source.maxPriceCents)
      ? Math.max(0, source.maxPriceCents)
      : normalizeMoney(source.maxPrice);

    if (minPriceCents !== null && maxPriceCents !== null && minPriceCents > maxPriceCents) {
      [minPriceCents, maxPriceCents] = [maxPriceCents, minPriceCents];
    }

    return {
      include,
      exclude,
      minPriceCents,
      maxPriceCents,
      excludedTypes: normalizeExcludedTypes(source.excludedTypes),
    };
  } catch {
    return normalizeFilters({});
  }
}

export function itemMatchesFilters(item, filters) {
  const normalized = filters?.include ? filters : normalizeFilters(filters);
  const haystack = `${item.title || ''} ${item.brand || ''} ${item.size || ''} ${item.condition || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (normalized.include.length && !normalized.include.some((term) => haystack.includes(term.toLowerCase()))) {
    return false;
  }
  if (normalized.exclude.length && normalized.exclude.some((term) => haystack.includes(term.toLowerCase()))) {
    return false;
  }

  if (normalized.excludedTypes?.length) {
    const itemType = inferItemTypeFromListing(item) || item.category || null;
    if (itemType && normalized.excludedTypes.includes(itemType)) return false;
  }

  const price = item.priceCents ?? item.price_cents ?? item.price ?? null;
  if (price !== null && normalized.minPriceCents !== null && price < normalized.minPriceCents) return false;
  if (price !== null && normalized.maxPriceCents !== null && price > normalized.maxPriceCents) return false;
  return true;
}

export function describeFilters(filters) {
  const normalized = filters?.include ? filters : normalizeFilters(filters);
  const parts = [];
  if (normalized.include.length) parts.push(`Inclut ${normalized.include.join(', ')}`);
  if (normalized.exclude.length) parts.push(`Exclut ${normalized.exclude.join(', ')}`);
  if (normalized.excludedTypes?.length) parts.push(`Sans ${normalized.excludedTypes.join(', ')}`);
  if (normalized.minPriceCents !== null) parts.push(`Min. ${(normalized.minPriceCents / 100).toFixed(2)} €`);
  if (normalized.maxPriceCents !== null) parts.push(`Max. ${(normalized.maxPriceCents / 100).toFixed(2)} €`);
  return parts.length ? parts.join(' · ') : 'Toutes les annonces';
}
