import * as cheerio from 'cheerio';
import { config } from '../config.js';
import { inferItemColor, inferItemTypeFromListing } from './item-taxonomy.js';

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
const sessionBootstrappedAt = new Map();
let lastGlobalRequestAt = 0;
let hostChain = Promise.resolve();
const lastHostRequestAt = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function baseHost(hostname) {
  let host = String(hostname || '').toLowerCase();
  host = host.replace(/^www\./, '').replace(/^api\./, '').replace(/^www\./, '');
  return host;
}

function apiHost(hostname) {
  const host = baseHost(hostname);
  return host === 'vinted.com' ? 'api.www.vinted.com' : `api.${host}`;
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
    throw new Error("Cette page Vinted ne peut pas être suivie. Utilisez une recherche, un dressing ou une marque.");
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
  return 'Recherche Vinted';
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
    throw new Error('Vinted a refusé la requête. La recherche réessaiera automatiquement.');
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

async function ensureVintedSession(hostname, { force = false } = {}) {
  const host = baseHost(hostname);
  const jar = cookieJar.get(host);
  const bootedAt = sessionBootstrappedAt.get(host) || 0;
  if (!force && jar?.get('access_token_web') && Date.now() - bootedAt < 30 * 60_000) return;

  if (force && jar) {
    jar.delete('access_token_web');
    jar.delete('anon_id');
    jar.delete('anonymous-iso-locale');
  }

  await fetchVintedPage(`https://www.${host}/`);
  sessionBootstrappedAt.set(host, Date.now());
  const refreshed = cookieJar.get(host);
  if (!refreshed?.get('access_token_web')) {
    throw new Error("Vinted n'a pas fourni de session. La recherche réessaiera automatiquement.");
  }
}

async function fetchVintedJson(url, { style = 'catalogue', retryAuth = true } = {}) {
  const target = new URL(url);
  const host = baseHost(target.hostname);
  await ensureVintedSession(host);

  const site = `https://www.${host}`;
  const jar = cookieJar.get(host);
  const locale = jar?.get('anonymous-iso-locale') || languageForHost(host).split(',')[0];
  const anonId = jar?.get('anon_id');
  const headers =
    style === 'catalogue'
      ? {
          'user-agent': config.userAgent,
          accept: 'application/json, text/plain, */*',
          'accept-language': languageForHost(host),
          origin: site,
          referer: `${site}/`,
          locale,
          platform: 'web',
          'x-next-app': 'marketplace-web',
          ...(anonId ? { 'x-anon-id': anonId } : {}),
          'sec-fetch-dest': 'empty',
          'sec-fetch-mode': 'cors',
          'sec-fetch-site': 'same-site',
        }
      : {
          'user-agent': config.userAgent,
          accept: 'application/json, text/plain, */*',
          'accept-language': languageForHost(host),
          'x-requested-with': 'XMLHttpRequest',
          origin: site,
          referer: `${site}/catalog`,
          'sec-fetch-dest': 'empty',
          'sec-fetch-mode': 'cors',
          'sec-fetch-site': 'same-origin',
        };

  const cookies = cookieHeader(host);
  if (cookies) headers.cookie = cookies;

  await throttleHost(host);
  const response = await fetch(target, {
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(30000),
  });
  parseSetCookies(response, host);

  if ((response.status === 401 || response.status === 403) && retryAuth) {
    await ensureVintedSession(host, { force: true });
    return fetchVintedJson(url, { style, retryAuth: false });
  }
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after')) || 60;
    const error = new Error(`Vinted limite temporairement les scans (nouvel essai dans ${retryAfter} s).`);
    error.code = 'RATE_LIMITED';
    error.retryAfter = retryAfter;
    throw error;
  }
  if (!response.ok) {
    throw new Error(`Vinted est indisponible (erreur ${response.status}).`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error("Vinted n'a pas renvoyé de données JSON.");
  }
  return { json: await response.json(), response };
}

function buildCatalogueApiUrl(normalized) {
  const source = new URL(normalized.url);
  const host = baseHost(source.hostname);
  const params = new URLSearchParams();
  const both = source.pathname.match(/^\/catalog\/(\d+)[^/]*\/brand\/(\d+)/);
  const brand = source.pathname.match(/^\/brands?\/(\d+)/);
  const catalog = source.pathname.match(/^\/catalog\/(\d+)/);

  if (both) {
    params.set('attribute_ids[catalog]', both[1]);
    params.set('attribute_ids[brand]', both[2]);
  } else if (brand) {
    params.set('attribute_ids[brand]', brand[1]);
  } else if (catalog) {
    params.set('attribute_ids[catalog]', catalog[1]);
  }

  for (const [key, value] of source.searchParams) {
    if (!value) continue;
    if (key === 'search_text' || key === 'order' || key === 'page' || key === 'per_page' || key === 'time') continue;
    if (key === 'price_from' || key === 'price_to' || key === 'currency') {
      params.set(key, value);
      continue;
    }
    if (key.endsWith('_ids')) {
      const name = key.slice(0, -4);
      const apiKey = `attribute_ids[${name}]`;
      const existing = params.get(apiKey);
      params.set(apiKey, existing ? `${existing},${value}` : value);
      continue;
    }
    if (key.startsWith('attribute_ids[')) params.set(key, value);
  }

  const now = Math.floor(Date.now() / 1000);
  const padding = ' '.repeat((now % 180) + 1);
  const searchText = source.searchParams.get('search_text') || '';
  params.set('search_text', `${searchText}${padding}`);
  params.set('order', 'newest_first');
  params.set('page', '1');
  params.set('per_page', '96');
  params.set('time', String(now - Math.floor(Math.random() * 180)));

  return `https://${apiHost(host)}/svc-catalogue/items?${params.toString()}`;
}

function buildWardrobeApiUrl(normalized) {
  const source = new URL(normalized.url);
  const host = baseHost(source.hostname);
  const memberId = source.pathname.match(/^\/member\/(\d+)/)?.[1];
  if (!memberId) throw new Error("Ce dressing Vinted n'est pas valide.");
  return `https://www.${host}/api/v2/wardrobe/${memberId}/items?page=1&per_page=96&order=newest_first`;
}

function apiText(value) {
  if (typeof value === 'string') return clean(value);
  if (value && typeof value === 'object' && typeof value.title === 'string') return clean(value.title);
  return '';
}

function moneyCents(value) {
  if (!value) return { cents: null, currency: null };
  if (typeof value === 'object') {
    const amount = Number(value.amount);
    return {
      cents: Number.isFinite(amount) ? Math.round(amount * 100) : null,
      currency: typeof value.currency_code === 'string' ? value.currency_code : null,
    };
  }
  const amount = Number(value);
  return { cents: Number.isFinite(amount) ? Math.round(amount * 100) : null, currency: null };
}

export function parseVintedApiItems(payload, pageUrl = 'https://www.vinted.fr/catalog', { now = Date.now() } = {}) {
  const base = new URL(pageUrl);
  const site = base.origin;
  const items = [];
  const seen = new Set();
  const rawItems = Array.isArray(payload?.items) ? payload.items : [];

  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const rawId = entry.id ?? entry.item_id;
    const vintedId = String(rawId ?? '');
    if (!/^\d+$/.test(vintedId) || seen.has(vintedId)) continue;

    const title = (apiText(entry.title) || 'Annonce Vinted').slice(0, 240);
    const box = entry.item_box && typeof entry.item_box === 'object' ? entry.item_box : {};
    const boxParts = apiText(box.second_line)
      .split(/\s*[·•]\s*/)
      .map((part) => part.trim())
      .filter(Boolean);
    let brand = apiText(entry.brand_title) || apiText(entry.brand?.title) || apiText(entry.brand);
    if (!brand) {
      const firstLine = apiText(box.first_line);
      if (firstLine && firstLine !== title) brand = firstLine;
    }
    const size =
      apiText(entry.size_title) ||
      apiText(entry.size?.title) ||
      apiText(entry.size) ||
      (boxParts.length >= 2 ? boxParts[0] : '');
    const condition =
      apiText(entry.status) ||
      apiText(entry.condition) ||
      (boxParts.length ? boxParts[boxParts.length - 1] : '');
    const rawCategory =
      apiText(entry.catalog_title) ||
      apiText(entry.category?.title) ||
      apiText(entry.category) ||
      apiText(entry.catalog?.title) ||
      apiText(entry.catalog);
    const rawColor =
      apiText(entry.color?.title) ||
      apiText(entry.color) ||
      apiText(entry.colour?.title) ||
      apiText(entry.colour);

    const price = moneyCents(entry.price);
    const total = moneyCents(entry.total_item_price);
    const photo =
      (entry.photo && typeof entry.photo === 'object' ? entry.photo : null) ||
      (Array.isArray(entry.photos) && entry.photos[0] && typeof entry.photos[0] === 'object' ? entry.photos[0] : {});

    let itemUrl = entry.url || entry.path || `/items/${vintedId}`;
    try {
      const url = new URL(itemUrl, site);
      if (!isVintedHost(url.hostname)) continue;
      itemUrl = new URL(url.pathname, url.origin).toString();
    } catch {
      continue;
    }

    const timestamp = Number(photo?.high_resolution?.timestamp);
    const postedAt = Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp * 1000).toISOString() : null;
    const postedAgeMinutes = postedAt ? Math.max(0, (now - new Date(postedAt).getTime()) / 60_000) : null;
    const favouriteCount = Number(entry.favourite_count);

    items.push({
      vintedId,
      title,
      brand: brand || null,
      size: size || null,
      condition: condition || null,
      category: inferItemTypeFromListing({ title, brand, size, condition }, [rawCategory]),
      color: inferItemColor(title, rawColor),
      priceCents: price.cents,
      totalPriceCents: total.cents ?? null,
      currency: total.currency || price.currency || 'EUR',
      imageUrl: normalizeImage(photo.full_size_url || photo.url, site),
      url: itemUrl,
      favouriteCount: Number.isFinite(favouriteCount) ? favouriteCount : null,
      promoted: Boolean(entry.promoted),
      postedAt,
      postedAgeMinutes,
      ageMaxMinutes: postedAgeMinutes,
    });
    seen.add(vintedId);
  }

  return { items, pageTitle: '', bytes: 0, api: true };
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
      category: inferItemTypeFromListing({ title, brand: descriptionTitle, size: subtitle.size, condition: subtitle.condition }),
      color: inferItemColor(title),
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
    throw new Error('Vinted a affiché une vérification de sécurité. La recherche réessaiera automatiquement.');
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

const AGE_UNITS = new Map([
  ['seconde', 1 / 60],
  ['secondes', 1 / 60],
  ['second', 1 / 60],
  ['seconds', 1 / 60],
  ['sekunde', 1 / 60],
  ['sekunden', 1 / 60],
  ['segundo', 1 / 60],
  ['segundos', 1 / 60],
  ['secondo', 1 / 60],
  ['secondi', 1 / 60],
  ['seconden', 1 / 60],
  ['minute', 1],
  ['minutes', 1],
  ['minuten', 1],
  ['minuto', 1],
  ['minutos', 1],
  ['minuti', 1],
  ['heure', 60],
  ['heures', 60],
  ['hour', 60],
  ['hours', 60],
  ['stunde', 60],
  ['stunden', 60],
  ['hora', 60],
  ['horas', 60],
  ['ora', 60],
  ['ore', 60],
  ['uur', 60],
  ['uren', 60],
  ['jour', 1440],
  ['jours', 1440],
  ['day', 1440],
  ['days', 1440],
  ['tag', 1440],
  ['tage', 1440],
  ['tagen', 1440],
  ['dia', 1440],
  ['dias', 1440],
  ['giorno', 1440],
  ['giorni', 1440],
  ['dag', 1440],
  ['dagen', 1440],
  ['semaine', 10080],
  ['semaines', 10080],
  ['week', 10080],
  ['weeks', 10080],
  ['woche', 10080],
  ['wochen', 10080],
  ['semana', 10080],
  ['semanas', 10080],
  ['settimana', 10080],
  ['settimane', 10080],
  ['weken', 10080],
  ['mois', 43200],
  ['month', 43200],
  ['months', 43200],
  ['monat', 43200],
  ['monate', 43200],
  ['mes', 43200],
  ['meses', 43200],
  ['mese', 43200],
  ['mesi', 43200],
  ['maand', 43200],
  ['maanden', 43200],
  ['an', 525600],
  ['ans', 525600],
  ['annee', 525600],
  ['annees', 525600],
  ['year', 525600],
  ['years', 525600],
  ['jahr', 525600],
  ['jahre', 525600],
  ['ano', 525600],
  ['anos', 525600],
  ['anno', 525600],
  ['anni', 525600],
  ['jaar', 525600],
  ['jaren', 525600],
]);

const NUMBER_WORDS = new Map([
  ['un', 1],
  ['une', 1],
  ['one', 1],
  ['a', 1],
  ['an', 1],
  ['ein', 1],
  ['eine', 1],
  ['uno', 1],
  ['una', 1],
  ['deux', 2],
  ['two', 2],
  ['zwei', 2],
  ['dos', 2],
  ['due', 2],
  ['drie', 2],
  ['trois', 3],
  ['three', 3],
  ['drei', 3],
  ['tres', 3],
  ['tre', 3],
  ['quatre', 4],
  ['four', 4],
  ['vier', 4],
  ['cuatro', 4],
  ['quattro', 4],
  ['cinq', 5],
  ['five', 5],
  ['funf', 5],
  ['cinco', 5],
  ['cinque', 5],
  ['vijf', 5],
  ['six', 6],
  ['sechs', 6],
  ['seis', 6],
  ['sei', 6],
  ['zes', 6],
  ['sept', 7],
  ['seven', 7],
  ['sieben', 7],
  ['siete', 7],
  ['sette', 7],
  ['zeven', 7],
  ['huit', 8],
  ['eight', 8],
  ['acht', 8],
  ['ocho', 8],
  ['otto', 8],
  ['neuf', 9],
  ['nine', 9],
  ['neun', 9],
  ['nueve', 9],
  ['nove', 9],
  ['negen', 9],
  ['dix', 10],
  ['ten', 10],
  ['zehn', 10],
  ['diez', 10],
  ['dieci', 10],
  ['tien', 10],
]);

const MONTHS = new Map([
  ['janvier', 1],
  ['fevrier', 2],
  ['mars', 3],
  ['avril', 4],
  ['mai', 5],
  ['juin', 6],
  ['juillet', 7],
  ['aout', 8],
  ['septembre', 9],
  ['octobre', 10],
  ['novembre', 11],
  ['decembre', 12],
  ['january', 1],
  ['february', 2],
  ['march', 3],
  ['april', 4],
  ['may', 5],
  ['june', 6],
  ['july', 7],
  ['august', 8],
  ['september', 9],
  ['october', 10],
  ['november', 11],
  ['december', 12],
  ['januar', 1],
  ['februar', 2],
  ['marz', 3],
  ['juni', 6],
  ['juli', 7],
  ['oktober', 10],
  ['dezember', 12],
  ['enero', 1],
  ['febrero', 2],
  ['marzo', 3],
  ['abril', 4],
  ['mayo', 5],
  ['junio', 6],
  ['julio', 7],
  ['agosto', 8],
  ['septiembre', 9],
  ['octubre', 10],
  ['noviembre', 11],
  ['diciembre', 12],
  ['gennaio', 1],
  ['febbraio', 2],
  ['aprile', 4],
  ['maggio', 5],
  ['giugno', 6],
  ['luglio', 7],
  ['settembre', 9],
  ['ottobre', 10],
  ['dicembre', 12],
  ['januari', 1],
  ['februari', 2],
  ['maart', 3],
  ['mei', 5],
  ['augustus', 8],
]);

const UNIT_PATTERN = [...AGE_UNITS.keys()].sort((left, right) => right.length - left.length).join('|');
const NUMBER_PATTERN = [...NUMBER_WORDS.keys()].sort((left, right) => right.length - left.length).join('|');
const RELATIVE_AGE_RE = new RegExp(`\\b(\\d+|${NUMBER_PATTERN})\\s+(${UNIT_PATTERN})\\b`, 'i');

function normalizeAgeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanHtmlText(value) {
  return clean(
    String(value || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/\\"/g, '"'),
  );
}

function extractUploadDateText(html) {
  const patterns = [
    /itemprop=["']upload_date["'][^>]*>\s*<span[^>]*>([^<]+)<\/span>/i,
    /itemprop=["']upload_date["'][^>]*>([\s\S]{0,500}?)<\/div>/i,
    /\\?"upload_date\\?"[\s\S]{0,300}?\\?"value\\?"\s*:\s*\\?"([^"\\]+)\\?"/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) {
      const value = cleanHtmlText(match[1]);
      if (value) return value;
    }
  }
  return '';
}

function parseAbsoluteAge(text, now) {
  const normalized = normalizeAgeText(text);
  let year;
  let month;
  let day;

  const iso = normalized.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const numeric = normalized.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/);
  const monthName = normalized.match(
    new RegExp(`\\b(\\d{1,2})(?:er)?\\s+(${[...MONTHS.keys()].join('|')})\\s+(\\d{4})\\b`),
  );

  if (iso) {
    [, year, month, day] = iso;
  } else if (numeric) {
    [, day, month, year] = numeric;
  } else if (monthName) {
    [, day] = monthName;
    month = MONTHS.get(monthName[2]);
    year = monthName[3];
  } else {
    return null;
  }

  const timestamp = Date.UTC(Number(year), Number(month) - 1, Number(day), 12, 0, 0);
  if (!Number.isFinite(timestamp)) return null;
  const ageMinutes = Math.max(0, (now - timestamp) / 60_000);
  return { ageMinutes, ageMaxMinutes: ageMinutes + 1440 };
}

function parseRelativeAge(text) {
  const normalized = normalizeAgeText(text);

  if (/\b(a l'instant|just now|gerade eben|ahora mismo|adesso|nu net)\b/.test(normalized)) {
    return { ageMinutes: 0, ageMaxMinutes: 5 };
  }
  if (/\b(aujourd'hui|today|heute|hoy|oggi|vandaag)\b/.test(normalized)) {
    return { ageMinutes: 720, ageMaxMinutes: 1440 };
  }
  if (/\b(avant-hier|day before yesterday|vorgestern|anteayer|l'altro ieri|eergisteren)\b/.test(normalized)) {
    return { ageMinutes: 3600, ageMaxMinutes: 4320 };
  }
  if (/\b(hier|yesterday|gestern|ayer|ieri|gisteren)\b/.test(normalized)) {
    return { ageMinutes: 2160, ageMaxMinutes: 2880 };
  }

  const match = normalized.match(RELATIVE_AGE_RE);
  if (!match) return null;
  const count = /^\d+$/.test(match[1]) ? Number(match[1]) : NUMBER_WORDS.get(match[1]);
  const unitMinutes = AGE_UNITS.get(match[2]);
  if (!Number.isFinite(count) || !Number.isFinite(unitMinutes)) return null;

  return {
    ageMinutes: count * unitMinutes + unitMinutes / 2,
    ageMaxMinutes: (count + 1) * unitMinutes,
  };
}

export function parseVintedUploadAge(html, { now = Date.now() } = {}) {
  const text = extractUploadDateText(html);
  if (!text) return null;
  const parsed = parseAbsoluteAge(text, now) || parseRelativeAge(text);
  if (!parsed) return null;
  return {
    raw: text,
    ...parsed,
    uploadedAt: new Date(now - parsed.ageMinutes * 60_000).toISOString(),
  };
}

const itemAgeCache = new Map();
const ITEM_AGE_CACHE_MS = 6 * 60 * 60 * 1000;

export function normalizeItemUrl(input) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new Error("L'annonce Vinted n'est pas valide.");
  }
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error("L'annonce Vinted n'est pas valide.");
  }
  if (!isVintedHost(url.hostname) || !/^\/items\/\d+(?:[-/]|$)/.test(url.pathname)) {
    throw new Error("L'annonce Vinted n'est pas valide.");
  }
  url.protocol = 'https:';
  url.hash = '';
  return url.toString();
}

export async function scrapeVintedItemAge(itemUrl, { now = Date.now() } = {}) {
  const canonical = normalizeItemUrl(itemUrl);
  const cacheKey = canonical.match(/\/items\/(\d+)/)?.[1] || canonical;
  const cached = itemAgeCache.get(cacheKey);
  if (cached && now - cached.fetchedAt < ITEM_AGE_CACHE_MS) {
    const elapsed = (now - cached.fetchedAt) / 60_000;
    const ageMinutes = cached.value.ageMinutes + elapsed;
    const ageMaxMinutes = cached.value.ageMaxMinutes + elapsed;
    return {
      ...cached.value,
      ageMinutes,
      ageMaxMinutes,
      uploadedAt: new Date(now - ageMinutes * 60_000).toISOString(),
      cached: true,
    };
  }

  const { text } = await fetchVintedPage(canonical);
  const parsed = parseVintedUploadAge(text, { now });
  if (!parsed) return null;
  itemAgeCache.set(cacheKey, { fetchedAt: now, value: parsed });
  if (itemAgeCache.size > 500) {
    const oldestKey = itemAgeCache.keys().next().value;
    itemAgeCache.delete(oldestKey);
  }
  return { ...parsed, cached: false };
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
  let parsed = null;
  let via = 'html';

  if (['search', 'brand', 'closet'].includes(normalized.kind)) {
    try {
      const apiUrl =
        normalized.kind === 'closet' ? buildWardrobeApiUrl(normalized) : buildCatalogueApiUrl(normalized);
      const { json } = await fetchVintedJson(apiUrl, {
        style: normalized.kind === 'closet' ? 'api' : 'catalogue',
      });
      if (!Array.isArray(json?.items)) throw new Error('Réponse API sans liste d’annonces.');
      parsed = parseVintedApiItems(json, normalized.url);
      via = 'api';
      if (!parsed.items.length) {
        const total = Number(json?.pagination?.total_entries);
        if (Number.isFinite(total) && total > 0) {
          throw new Error('Réponse API incomplète.');
        }
      }
    } catch (error) {
      if (error.code === 'RATE_LIMITED') throw error;
      console.warn(`[vinted:api] ${normalized.url} : ${error.message}`);
      parsed = null;
    }
  }

  if (!parsed) {
    const fallbackUrl = new URL(normalized.url);
    if (['search', 'brand', 'closet'].includes(normalized.kind)) {
      fallbackUrl.searchParams.set('order', 'newest');
    }
    const { text } = await fetchVintedPage(fallbackUrl.toString());
    parsed = parseVintedPage(text, fallbackUrl.toString());
  }

  const result = {
    ...parsed,
    durationMs: Date.now() - startedAt,
    url: normalized.url,
    domain: normalized.domain,
    kind: normalized.kind,
    via,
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
  itemAgeCache.clear();
  cookieJar.clear();
  sessionBootstrappedAt.clear();
}

export const vinted = {
  normalizeVintedUrl,
  normalizeItemUrl,
  parseVintedPage,
  parseVintedApiItems,
  parseVintedUploadAge,
  parsePrice,
  scrapeVintedItemAge,
  scrapeVintedPage,
  isVintedHost,
};
