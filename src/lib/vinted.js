import * as cheerio from 'cheerio';
import { config } from '../config.js';

const VINTED_HOSTS = new Set([
  'vinted.fr',
  'vinted.be',
  'vinted.lu',
  'vinted.de',
  'vinted.at',
  'vinted.es',
  'vinted.it',
  'vinted.nl',
  'vinted.pt',
  'vinted.co.uk',
  'vinted.com',
  'vinted.cz',
  'vinted.sk',
  'vinted.pl',
  'vinted.lt',
  'vinted.lv',
  'vinted.ee',
  'vinted.se',
  'vinted.ro',
  'vinted.hu',
  'vinted.dk',
  'vinted.fi',
  'vinted.hr',
  'vinted.gr',
  'vinted.ie',
  'vinted.bg',
  'vinted.si',
  'vinted.com.au',
]);

const RESERVED_PATHS = [
  '/items/',
  '/login',
  '/signup',
  '/help',
  '/settings',
  '/wallet',
  '/inbox',
  '/my_orders',
  '/notifications',
  '/terms',
  '/privacy',
];

const TRACKING_PARAMS = [
  'referrer',
  'search_id',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'fbclid',
  'gclid',
  'is_for_swap',
];

const cookieJar = new Map();
const pageCache = new Map();
let lastGlobalRequestAt = 0;
let hostChain = Promise.resolve();
const lastHostRequestAt = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function baseHost(hostname) {
  return hostname.replace(/^www\./i, '').toLowerCase();
}

export function isVintedHost(hostname) {
  const host = baseHost(hostname || '');
  return VINTED_HOSTS.has(host);
}

export function normalizeVintedUrl(input, { addNewest = true } = {}) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new Error('Ajoutez une URL Vinted.');
  }

  let candidate = input.trim();
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`;

  let url;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error("Cette URL n'est pas valide.");
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Seules les URL Vinted sont acceptées.');
  }
  if (!isVintedHost(url.hostname)) {
    throw new Error('Utilisez un lien Vinted (vinted.fr, vinted.de, vinted.be…).');
  }
  if (url.username || url.password) {
    throw new Error("Cette URL Vinted n'est pas valide.");
  }

  url.protocol = 'https:';
  const host = baseHost(url.hostname);
  url.hostname = `www.${host}`;
  url.hash = '';

  for (const param of TRACKING_PARAMS) url.searchParams.delete(param);
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith('utm_')) url.searchParams.delete(key);
  }

  let path = url.pathname.replace(/\/{2,}/g, '/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  url.pathname = path || '/';

  if (RESERVED_PATHS.some((reserved) => path.startsWith(reserved))) {
    if (path.startsWith('/items/')) {
      throw new Error(
        "Ce lien pointe vers une annonce. Utilisez plutôt l'URL d'une recherche, d'un dressing ou d'une marque.",
      );
    }
    throw new Error("Cette page Vinted ne peut pas être surveillée. Utilisez une recherche, un dressing ou une marque.");
  }

  if (path === '/') {
    throw new Error(
      "Utilisez l'URL d'une recherche, d'un dressing ou d'une marque Vinted — pas la page d'accueil.",
    );
  }

  if (addNewest && path === '/catalog' && !url.searchParams.get('order')) {
    url.searchParams.set('order', 'newest');
  }

  return {
    url: url.toString(),
    domain: url.hostname,
    path,
    kind: detectKind(path),
    suggestedName: suggestName(url),
  };
}

function detectKind(path) {
  if (path.startsWith('/catalog')) return 'search';
  if (path.startsWith('/member/')) return 'closet';
  if (path.startsWith('/brand/') || path.startsWith('/brands/')) return 'brand';
  return 'page';
}

function titleCase(value) {
  return value
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function decodeSlug(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function suggestName(url) {
  const search = url.searchParams.get('search_text')?.trim();
  if (search) return `Recherche · ${titleCase(search)}`;

  const member = url.pathname.match(/^\/member\/\d+(?:-([^/]+))?/);
  if (member) {
    const slug = member[1] ? titleCase(decodeSlug(member[1])) : '';
    if (!slug || slug.toLowerCase() === 'dressing') return 'Dressing';
    return `Dressing · ${slug}`;
  }

  const brand = url.pathname.match(/^\/brands?\/\d+(?:-([^/]+))?/);
  if (brand) {
    const slug = brand[1] ? titleCase(decodeSlug(brand[1])) : '';
    if (!slug || slug.toLowerCase() === 'marque') return 'Marque';
    return `Marque · ${slug}`;
  }

  if (url.pathname === '/catalog') return 'Catalogue Vinted';
  return 'Surveillance Vinted';
}

function languageForHost(hostname) {
  const host = baseHost(hostname);
  if (host.endsWith('.fr') || host.endsWith('.be') || host.endsWith('.lu')) return 'fr-FR,fr;q=0.9,en;q=0.7';
  if (host.endsWith('.de') || host.endsWith('.at')) return 'de-DE,de;q=0.9,en;q=0.7';
  if (host.endsWith('.es')) return 'es-ES,es;q=0.9,en;q=0.7';
  if (host.endsWith('.it')) return 'it-IT,it;q=0.9,en;q=0.7';
  if (host.endsWith('.nl')) return 'nl-NL,nl;q=0.9,en;q=0.7';
  if (host.endsWith('.pt')) return 'pt-PT,pt;q=0.9,en;q=0.7';
  if (host.endsWith('.co.uk') || host.endsWith('.ie')) return 'en-GB,en;q=0.9';
  return 'en-US,en;q=0.9';
}

function parseSetCookies(response, host) {
  let cookies = [];
  if (typeof response.headers.getSetCookie === 'function') {
    cookies = response.headers.getSetCookie();
  } else {
    const raw = response.headers.get('set-cookie');
    if (raw) cookies = [raw];
  }
  if (!cookies.length) return;

  const hostKey = baseHost(host);
  if (!cookieJar.has(hostKey)) cookieJar.set(hostKey, new Map());
  const jar = cookieJar.get(hostKey);
  for (const raw of cookies) {
    const pair = raw.split(';')[0];
    const index = pair.indexOf('=');
    if (index <= 0) continue;
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    if (value) jar.set(name, value);
    else jar.delete(name);
  }
}

function cookieHeader(host) {
  const jar = cookieJar.get(baseHost(host));
  const built = jar ? [...jar.entries()].map(([key, value]) => `${key}=${value}`).join('; ') : '';
  const customRaw = config.vintedCookie.trim();
  return [customRaw, built].filter(Boolean).join('; ');
}

async function throttleHost(host) {
  const hostKey = baseHost(host);
  const run = async () => {
    const now = Date.now();
    const waitGlobal = Math.max(0, 700 - (now - lastGlobalRequestAt));
    const waitHost = Math.max(0, 1400 - (now - (lastHostRequestAt.get(hostKey) || 0)));
    const wait = Math.max(waitGlobal, waitHost);
    if (wait > 0) await sleep(wait);
    lastGlobalRequestAt = Date.now();
    lastHostRequestAt.set(hostKey, lastGlobalRequestAt);
  };
  const current = hostChain.then(run, run);
  hostChain = current.catch(() => {});
  await current;
}

async function fetchVintedPage(url, { timeoutMs = 30000 } = {}) {
  const target = new URL(url);
  await throttleHost(target.hostname);

  const headers = {
    'user-agent': config.userAgent,
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'accept-language': languageForHost(target.hostname),
    'cache-control': 'no-cache',
    pragma: 'no-cache',
    'upgrade-insecure-requests': '1',
    'sec-fetch-dest': 'document',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-site': 'none',
    'sec-fetch-user': '?1',
  };
  const cookies = cookieHeader(target.hostname);
  if (cookies) headers.cookie = cookies;

  const response = await fetch(target, {
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });

  parseSetCookies(response, target.hostname);
  if (response.url) {
    let finalUrl;
    try {
      finalUrl = new URL(response.url);
    } catch {
      throw new Error('Vinted a renvoyé une réponse invalide.');
    }
    if (!isVintedHost(finalUrl.hostname)) {
      throw new Error('La redirection Vinted est invalide.');
    }
  }

  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after')) || 60;
    const error = new Error(`Vinted limite temporairement les scans (nouvel essai dans ${retryAfter} s).`);
    error.code = 'RATE_LIMITED';
    error.retryAfter = retryAfter;
    throw error;
  }
  if (response.status === 404) {
    throw new Error("Cette page Vinted est introuvable. Vérifiez l'URL.");
  }
  if (response.status === 403) {
    throw new Error('Vinted a refusé la requête. La surveillance réessaiera automatiquement.');
  }
  if (!response.ok) {
    throw new Error(`Vinted est indisponible (erreur ${response.status}).`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) {
    throw new Error("Vinted n'a pas renvoyé une page valide.");
  }

  const text = await response.text();
  if (text.length > 12_000_000) {
    throw new Error('La page Vinted est trop volumineuse pour être analysée.');
  }
  return { text, response };
}

export function parsePrice(raw) {
  if (!raw) return { cents: null, currency: 'EUR' };
  const text = String(raw)
    .replace(/\u00a0|\u202f/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let currency = 'EUR';
  if (/£|GBP/i.test(text)) currency = 'GBP';
  else if (/\$|USD/i.test(text)) currency = 'USD';
  else if (/zł|PLN/i.test(text)) currency = 'PLN';
  else if (/CHF/i.test(text)) currency = 'CHF';
  else if (/dkk|kr\.?/i.test(text) && /dk/i.test(text)) currency = 'DKK';
  else if (/SEK|kr/i.test(text)) currency = 'SEK';

  const numeric = text.replace(/[^\d.,-]/g, '');
  if (!numeric) return { cents: null, currency };

  const lastComma = numeric.lastIndexOf(',');
  const lastDot = numeric.lastIndexOf('.');
  const separatorIndex = Math.max(lastComma, lastDot);
  let normalized = numeric;

  const decimalsLength = separatorIndex >= 0 ? numeric.length - separatorIndex - 1 : 0;
  if (decimalsLength === 1 || decimalsLength === 2) {
    const integerPart = numeric.slice(0, separatorIndex).replace(/[.,]/g, '');
    const decimals = numeric.slice(separatorIndex + 1);
    normalized = `${integerPart}.${decimals}`;
  } else {
    normalized = numeric.replace(/[.,]/g, '');
  }

  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value)) return { cents: null, currency };
  return { cents: Math.round(value * 100), currency };
}

function clean(value) {
  return String(value || '')
    .replace(/\u00a0|\u202f/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSubtitle(value) {
  const bits = clean(value)
    .split(/\s*[·•]\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (bits.length >= 2) return { size: bits[0], condition: bits.slice(1).join(' · ') };
  if (bits.length === 1) {
    if (/état|condition|zustand|estado|stato|staat|condição|stan|stanie/i.test(bits[0])) {
      return { size: '', condition: bits[0] };
    }
    return { size: bits[0], condition: '' };
  }
  return { size: '', condition: '' };
}

function normalizeImage(raw, base) {
  if (!raw) return '';
  const value = String(raw).trim();
  if (!value || value.startsWith('data:')) return '';
  try {
    const url = new URL(value.startsWith('//') ? `https:${value}` : value, base);
    if (!/(^|\.)vinted\.net$/i.test(url.hostname)) return '';
    return url.toString();
  } catch {
    return '';
  }
}

export function parseVintedPage(html, pageUrl = 'https://www.vinted.fr/catalog') {
  const $ = cheerio.load(html);
  const pageTitle = clean($('title').first().text());
  const items = [];
  const seen = new Set();

  $('[data-testid^="product-item-id-"]').each((_, element) => {
    const $element = $(element);
    const testId = $element.attr('data-testid') || '';
    const idMatch = testId.match(/^product-item-id-(\d+)$/);
    if (!idMatch) return;
    const vintedId = idMatch[1];
    if (seen.has(vintedId)) return;

    const $card = $element;
    const $image = $card.find(`[data-testid="product-item-id-${vintedId}--image"] img`).first();
    if (!$image.length) return;

    const $link = $card.find(`a[data-testid="product-item-id-${vintedId}--overlay-link"]`).first();
    const href = $link.attr('href') || $card.find('a[href*="/items/"]').first().attr('href');
    if (!href) return;

    let itemUrl;
    try {
      const url = new URL(href, pageUrl);
      if (!isVintedHost(url.hostname)) return;
      const canonical = new URL(url.pathname, url.origin);
      itemUrl = canonical.toString();
    } catch {
      return;
    }

    const alt = clean($image.attr('alt'));
    const overlayTitle = clean($link.attr('title'));
    const descriptionTitle = clean($card.find(`[data-testid="product-item-id-${vintedId}--description-title"]`).first().text());
    const descriptionSubtitle = clean(
      $card.find(`[data-testid="product-item-id-${vintedId}--description-subtitle"]`).first().text(),
    );
    const rawPrice = clean($card.find(`[data-testid="product-item-id-${vintedId}--price-text"]`).first().text());
    const rawTotalPrice = clean($card.find('[data-testid="total-combined-price"]').first().text());
    const subtitle = splitSubtitle(descriptionSubtitle);

    let title = '';
    const altTitle = alt.split(',')[0]?.trim();
    if (altTitle && altTitle !== descriptionTitle) title = altTitle;
    if (!title && overlayTitle) title = overlayTitle.split(',')[0]?.trim();
    if (!title) title = descriptionTitle || 'Annonce Vinted';
    if (title.length > 240) title = title.slice(0, 240);

    const price = parsePrice(rawPrice || alt);
    const total = parsePrice(rawTotalPrice);
    const favouriteText = clean(
      $card.find(`[data-testid="product-item-id-${vintedId}--favourite"] [data-testid="favourite-count-text"]`).first().text(),
    );

    items.push({
      vintedId,
      title,
      brand: descriptionTitle || null,
      size: subtitle.size || null,
      condition: subtitle.condition || null,
      priceCents: price.cents,
      totalPriceCents: total.cents ?? null,
      currency: total.cents ? total.currency : price.currency,
      imageUrl: normalizeImage($image.attr('src') || $image.attr('data-src'), pageUrl),
      url: itemUrl,
      favouriteCount: Number.parseInt(favouriteText.replace(/\D/g, ''), 10) || null,
    });
    seen.add(vintedId);
  });

  const lower = html.toLowerCase();
  const blocked =
    lower.includes('just a moment') ||
    lower.includes('enable javascript and cookies to continue') ||
    lower.includes('captcha challenge') ||
    lower.includes('access denied');

  if (blocked && !items.length) {
    throw new Error('Vinted a affiché une vérification de sécurité. La surveillance réessaiera automatiquement.');
  }

  if (!items.length) {
    const emptyMarkers = [
      'aucun résultat',
      'aucun resultat',
      'aucun article',
      'pas encore publié',
      'no results',
      'no items',
      'keine ergebnisse',
      'keine artikel',
      'sin resultados',
      'nessun risultato',
      'geen resultaten',
      'sem resultados',
      'hittade inga',
      'ei tuloksia',
      'ingen resultater',
    ];
    const looksLikeVinted = lower.includes('vinted') && !blocked;
    const explicitlyEmpty = emptyMarkers.some((marker) => lower.includes(marker));
    if (!looksLikeVinted) {
      throw new Error("Cette page Vinted n'a pas pu être analysée.");
    }
    if (!explicitlyEmpty) {
      throw new Error(
        'Aucune annonce détectée sur cette page. Vérifiez que le lien pointe bien vers une recherche, un dressing ou une marque Vinted.',
      );
    }
  }

  return { items, pageTitle, bytes: Buffer.byteLength(html) };
}

export async function scrapeVintedPage(rawUrl, { useCache = false } = {}) {
  const normalized = normalizeVintedUrl(rawUrl);
  const cacheKey = normalized.url;
  if (useCache) {
    const cached = pageCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 25_000) {
      return { ...cached.value, cached: true };
    }
  }

  const startedAt = Date.now();
  const { text } = await fetchVintedPage(normalized.url);
  const parsed = parseVintedPage(text, normalized.url);
  const result = {
    ...parsed,
    durationMs: Date.now() - startedAt,
    url: normalized.url,
    domain: normalized.domain,
    kind: normalized.kind,
  };

  pageCache.set(cacheKey, { at: Date.now(), value: result });
  if (pageCache.size > 120) {
    const oldestKey = pageCache.keys().next().value;
    pageCache.delete(oldestKey);
  }
  return result;
}

export function clearScrapeCache() {
  pageCache.clear();
  cookieJar.clear();
}

export const vinted = {
  normalizeVintedUrl,
  parseVintedPage,
  parsePrice,
  scrapeVintedPage,
  isVintedHost,
};
