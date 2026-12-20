import { getLanguage, locale, t } from './i18n.js';
import { readListingView } from './live-refresh.js';
import { readLocalPrefs } from './notification-prefs.js';

export { getLanguage, locale, t };

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const app = $('#app');
export const boot = $('#boot-screen');
export const authScreen = $('#auth-screen');
export const main = $('#main-content');
export const monitorDialog = $('#monitor-dialog');
export const confirmDialog = $('#confirm-dialog');
export const guideDialog = $('#guide-dialog');
export const monitorForm = $('#monitor-form');
export const toastStack = $('#toast-stack');

export const ROUTES = {
  '/': { key: 'overview', label: "Vue d'ensemble", title: "Vue d'ensemble" },
  '/annonces': { key: 'listings', label: 'Annonces', title: 'Annonces captées' },
  '/favoris': { key: 'favorites', label: 'Favoris', title: 'Favoris' },
  '/recherches': { key: 'monitors', label: 'Recherches', title: 'Recherches' },
  '/publiques': { key: 'public', label: 'Publiques', title: 'Recherches publiques' },
  '/notifications': { key: 'notifications', label: 'Notifications', title: 'Notifications' },
  '/application': { key: 'app', label: 'Réglages', title: 'Réglages des notifications' },
  '/admin': { key: 'admin', label: 'Panel admin', title: 'Panel administrateur' },
};

export const STATUS = {
  active: { label: 'Actif', pill: 'pill-green', dot: 'green' },
  paused: { label: 'En pause', pill: '', dot: 'idle' },
  scanning: { label: 'Scan en cours', pill: 'pill-accent is-scanning', dot: 'accent' },
  error: { label: 'Erreur', pill: 'pill-red', dot: 'warning' },
  setup: { label: 'Initialisation', pill: 'pill-accent is-scanning', dot: 'accent' },
};

export const ITEM_TYPE_LABELS = {
  shoes: 'Chaussures',
  bottoms: 'Bas',
  tops: 'Hauts',
  dresses: 'Robes',
  outerwear: 'Vestes et manteaux',
  bags: 'Sacs',
  accessories: 'Accessoires',
  swimwear: 'Maillots de bain',
  underwear: 'Sous-vêtements',
  kids: 'Enfant',
  beauty: 'Beauté',
  home: 'Maison',
  tech: 'Tech',
  collectibles: 'Collection',
};

export const ITEM_COLOR_LABELS = {
  black: 'Noir',
  white: 'Blanc',
  grey: 'Gris',
  beige: 'Beige',
  brown: 'Marron',
  red: 'Rouge',
  pink: 'Rose',
  orange: 'Orange',
  yellow: 'Jaune',
  green: 'Vert',
  blue: 'Bleu',
  purple: 'Violet',
  gold: 'Doré',
  silver: 'Argenté',
  multicolor: 'Multicolore',
};

export const ICON = (name, className = 'icon') =>
  `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

export const state = {
  auth: { required: true, authenticated: false, oauth: false, autoJoin: false, user: null, version: '1.25.1' },
  access: null,
  overview: null,
  monitors: [],
  favorites: [],
  favoritesLoaded: false,
  favoritesLoading: false,
  favoriteCount: 0,
  deliveries: [],
  deliveriesLoading: false,
  route: '/',
  selectedInterval: 5,
  editingMonitor: null,
  publicMode: false,
  clearWebhook: false,
  webhookWasConfigured: false,
  sourceIsDiscord: false,
  autoName: '',
  listingRequest: 0,
  listingLoaded: false,
  listingFilters: {
    monitor: '',
    search: '',
    sort: 'recent',
    minPrice: '',
    maxPrice: '',
    condition: [],
    brand: [],
    size: [],
    category: [],
    color: [],
  },
  listingFacets: { brands: [], sizes: [], conditions: [], categories: [], colors: [] },
  priceTimer: null,
  listingItems: [],
  listingPage: 1,
  listingTotal: 0,
  listingLimit: 24,
  listingLoading: false,
  listingSignature: '',
  listingView: readListingView(),
  liveItemBuffer: [],
  liveToastTimer: null,
  eventSource: null,
  sseOpen: false,
  notificationPrefs: readLocalPrefs(),
  pushConfig: null,
  pushLoading: false,
  pushBusy: false,
  pushPermission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  pushPrefsTimer: null,
  installPrompt: null,
  installed: false,
  swRegistration: null,
  confirmAction: null,
  syncTimer: null,
  searchTimer: null,
  countdownTimer: null,
  relativeTimer: null,
  pollTimer: null,
  listingSyncTimer: null,
  clockOffsetMs: 0,
  lastOverviewFetch: 0,
  admin: null,
  adminUsers: [],
  adminUsersTotal: 0,
  adminLoading: false,
  adminUsersLoading: false,
  adminSearch: '',
  adminSearchTimer: null,
  adminVip: {
    loading: false,
    loaded: false,
    configured: false,
    ready: false,
    bot: null,
    inviteUrl: '',
    guilds: [],
    error: '',
    selectedGuildId: '',
    roles: [],
    rolesLoading: false,
    rolesError: '',
    rolesGuildId: '',
    rolesRequest: 0,
    roleId: '',
    memberIntent: false,
    memberIntentBlocked: false,
    roleSearch: '',
    savingGuild: false,
    savingRole: false,
  },
  templateFocus: 'description',
  accountDialog: document.querySelector('#account-dialog'),
};

const numberFormats = new Map();
const compactNumberFormats = new Map();
const priceFormats = new Map();

function numberFormat(options = {}) {
  const key = `${locale()}|${JSON.stringify(options)}`;
  const cache = options.notation ? compactNumberFormats : numberFormats;
  if (!cache.has(key)) cache.set(key, new Intl.NumberFormat(locale(), options));
  return cache.get(key);
}

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatNumber(value) {
  return numberFormat().format(Number(value) || 0);
}

export function formatCompact(value) {
  const numeric = Number(value) || 0;
  return numeric > 999
    ? numberFormat({ notation: 'compact', maximumFractionDigits: 1 }).format(numeric)
    : String(numeric);
}

export function formatPrice(cents, currency = 'EUR', fallback = '—') {
  if (cents === null || cents === undefined || Number.isNaN(Number(cents))) return fallback;
  const key = `${locale()}|${currency || 'EUR'}`;
  if (!priceFormats.has(key)) {
    try {
      priceFormats.set(
        key,
        new Intl.NumberFormat(locale(), {
          style: 'currency',
          currency: currency || 'EUR',
          minimumFractionDigits: 0,
          maximumFractionDigits: 2,
        }),
      );
    } catch {
      priceFormats.set(key, new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }));
    }
  }
  try {
    return priceFormats.get(key).format(Number(cents) / 100);
  } catch {
    return fallback;
  }
}

export function formatDateEyebrow(date = new Date()) {
  return new Intl.DateTimeFormat(locale(), { weekday: 'short', day: '2-digit', month: 'short' })
    .format(date)
    .replace(/\./g, '')
    .toUpperCase();
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(locale(), {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
      .format(new Date(iso))
      .replace('.', '');
  } catch {
    return '—';
  }
}

function serverNow() {
  return Date.now() + (Number(state.clockOffsetMs) || 0);
}

export function relativeTime(iso) {
  if (!iso) return '—';
  const timestamp = new Date(iso).getTime();
  if (!Number.isFinite(timestamp)) return '—';
  const english = getLanguage() === 'en';
  const delta = Math.max(0, serverNow() - timestamp);
  if (delta < 45_000) return english ? 'just now' : "à l'instant";
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 60) return english ? `${minutes} min ago` : `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return english ? `${hours} h ago` : `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return english ? 'yesterday' : 'hier';
  if (days < 30) return english ? `${days} d ago` : `il y a ${days} j`;
  return formatDateTime(iso);
}

export const INTERVAL_FEATURE = {
  5: 'interval_5',
  60: 'interval_60',
  120: 'interval_120',
  300: 'interval_300',
  900: 'interval_900',
  1800: 'interval_1800',
};

export const MIN_INTERVAL_SECONDS = 5;
export const ADMIN_MIN_INTERVAL_SECONDS = 2;
export const MAX_INTERVAL_SECONDS = 3600;
export const SCAN_INTERVAL_PRESETS = Object.freeze([5, 60, 120, 300, 900, 1800]);

export function intervalFeatureKey(seconds) {
  const value = Math.max(MIN_INTERVAL_SECONDS, Math.floor(Number(seconds) || MIN_INTERVAL_SECONDS));
  const tier = [...SCAN_INTERVAL_PRESETS].reverse().find((preset) => value >= preset) || MIN_INTERVAL_SECONDS;
  return INTERVAL_FEATURE[tier] || null;
}

export const AGE_FEATURE = {
  '-1': 'age_only_new',
  1: 'age_1h',
  6: 'age_6h',
  24: 'age_24h',
  72: 'age_72h',
  168: 'age_168h',
  720: 'age_720h',
};

export function formatInterval(seconds) {
  const value = Number(seconds) || 0;
  if (value === MIN_INTERVAL_SECONDS) return t('Instantané');
  if (value < 60) return `${value} s`;
  if (value % 60 === 0) return `${value / 60} min`;
  return `${Math.floor(value / 60)} min ${value % 60} s`;
}

export function featureAllowed(key) {
  return state.access?.features?.[key]?.allowed !== false;
}

export function featureLockText(key) {
  const level = state.access?.features?.[key]?.level;
  return level === 'admin'
    ? t('Réservé au compte administrateur')
    : t('Réservé aux comptes VIP');
}

export function nextScanLabel(iso, status) {
  if (!iso) return '—';
  const english = getLanguage() === 'en';
  if (status === 'paused') return english ? 'Paused' : 'En pause';
  if (status === 'scanning') return english ? 'In progress' : 'En cours';
  const delta = new Date(iso).getTime() - serverNow();
  if (!Number.isFinite(delta)) return '—';
  if (delta <= 0) return english ? 'Imminent' : 'Imminent';
  const seconds = Math.ceil(delta / 1000);
  if (seconds < 60) return english ? `In ${seconds}s` : `Dans ${seconds} s`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return english ? `In ${minutes} min` : `Dans ${minutes} min`;
  return english ? `In ${Math.ceil(minutes / 60)} h` : `Dans ${Math.ceil(minutes / 60)} h`;
}

export function plural(count, singular, pluralValue = `${singular}s`) {
  return Number(count) > 1 ? pluralValue : singular;
}

export function shortDomain(value) {
  try {
    const url = new URL(value);
    return url.hostname.replace(/^www\./, '');
  } catch {
    return String(value || '').replace(/^www\./, '');
  }
}

export function monitorPath(value) {
  try {
    const url = new URL(value);
    const query = url.searchParams.get('search_text');
    if (query) return `${url.hostname.replace(/^www\./, '')} · « ${query} »`;
    return `${url.hostname.replace(/^www\./, '')}${url.pathname === '/' ? '' : url.pathname}`;
  } catch {
    return String(value || '');
  }
}

export function monitorStatus(monitor) {
  const meta = STATUS[monitor.status] || STATUS.active;
  return { ...meta, label: t(meta.label) };
}

export function destinationLabel(monitor) {
  if (monitor.webhookConfigured) {
    return getLanguage() === 'en'
      ? `Webhook ${monitor.webhookHint || 'configured'}`
      : `Webhook ${monitor.webhookHint || 'configuré'}`;
  }
  if (monitor.discordConfigured) return t('Salon Discord');
  return t('Dashboard uniquement');
}

export function filtersSummary(filters) {
  if (!filters) return '';
  const english = getLanguage() === 'en';
  const parts = [];
  if (filters.include?.length) parts.push(`+ ${filters.include.join(', ')}`);
  if (filters.exclude?.length) parts.push(`− ${filters.exclude.join(', ')}`);
  if (filters.excludedTypes?.length) {
    const types = filters.excludedTypes
      .map((id) => t(ITEM_TYPE_LABELS[id] || id))
      .join(', ');
    parts.push(english ? `Without ${types}` : `Sans ${types}`);
  }
  if (filters.minPrice !== null && filters.minPrice !== undefined) {
    parts.push(english ? `from ${filters.minPrice} €` : `dès ${filters.minPrice} €`);
  }
  if (filters.maxPrice !== null && filters.maxPrice !== undefined) {
    parts.push(english ? `max ${filters.maxPrice} €` : `max ${filters.maxPrice} €`);
  }
  return parts.join(' · ');
}

export function statusPill(monitor) {
  const meta = monitorStatus(monitor);
  return `<span class="pill status-pill ${meta.pill}"><span class="status-pill-dot"></span>${esc(meta.label)}</span>`;
}

export function emptyState({ icon = 'radar', title, copy, action = '', secondary = '' }) {
  return `
    <div class="empty-state">
      <div class="empty-icon">${ICON(icon)}</div>
      <h3>${esc(title)}</h3>
      <p>${esc(copy)}</p>
      ${action || secondary ? `<div class="empty-actions">${action}${secondary}</div>` : ''}
    </div>
  `;
}

export function itemCard(item, { compact = false, arriving = false, priority = false } = {}) {
  const title = item.title || t('Annonce Vinted');
  const monitorName = item.monitor?.name || t('Recherche');
  const meta = [];
  if (item.brand) meta.push(item.brand);
  if (item.size) meta.push(getLanguage() === 'en' ? `Size ${item.size}` : `Taille ${item.size}`);
  if (item.condition) meta.push(item.condition);
  const image = item.imageUrl
    ? `<img src="${esc(item.imageUrl)}" alt="${esc(title)}" loading="eager" decoding="async"${priority ? ' fetchpriority="high"' : ''} referrerpolicy="no-referrer" />`
    : '';
  const openLabel =
    getLanguage() === 'en' ? `View ${title} on Vinted` : `Voir ${title} sur Vinted`;
  const favorite = Boolean(item.isFavorite);
  const favoriteLabel = favorite ? t('Retirer des favoris') : t('Ajouter aux favoris');
  return `
    <article class="listing-card${arriving ? ' is-arriving' : ''}${compact ? ' is-compact' : ''}" data-item-id="${esc(String(item.id ?? ''))}">
      <a class="listing-media${image ? '' : ' is-image-failed'}" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(openLabel)}">
        <div class="listing-image-fallback">${ICON('tag')}<span>${esc(t('Image indisponible'))}</span></div>
        ${image}
        <span class="listing-scanline" aria-hidden="true"></span>
        ${item.isNew ? `<span class="badge-new"><span class="live-dot"></span>${esc(t('Nouveau'))}</span>` : ''}
        ${item.favouriteCount ? `<span class="listing-fav">${ICON('heart')}${formatCompact(item.favouriteCount)}</span>` : ''}
        <span class="listing-source" data-i18n-skip>${esc(monitorName)}</span>
      </a>
      <button class="listing-save${favorite ? ' is-active' : ''}" type="button" data-action="toggle-favorite" data-item-id="${esc(String(item.id ?? ''))}" data-vinted-id="${esc(item.vintedId || '')}" aria-pressed="${favorite ? 'true' : 'false'}" aria-label="${esc(favoriteLabel)}" title="${esc(favoriteLabel)}">
        ${ICON('heart')}
      </button>
      <div class="listing-body">
        <div class="listing-heading">
          <h3 class="listing-title" title="${esc(title)}" data-i18n-skip>${esc(title)}</h3>
          <span class="listing-price">${formatPrice(item.priceCents, item.currency)}</span>
        </div>
        <div class="listing-meta">
          ${meta
            .slice(0, 2)
            .map((value, index) => `${index ? '<span class="meta-separator"></span>' : ''}<span${item.brand && value === item.brand ? ' data-i18n-skip' : ''}>${esc(value)}</span>`)
            .join('')}
        </div>
        <div class="listing-received" title="${esc(formatDateTime(item.discoveredAt))}">
          ${ICON('clock')}
          <span>${esc(t('Envoyé sur ZNK COP'))} <span data-relative="${esc(item.discoveredAt)}">${esc(relativeTime(item.discoveredAt))}</span></span>
        </div>
        <div class="listing-foot">
          <span class="listing-domain">${esc(shortDomain(item.url))}</span>
          <a class="listing-open" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">
            ${esc(t('Ouvrir'))} ${ICON('arrow-up-right')}
          </a>
        </div>
      </div>
    </article>
  `;
}

let pendingRequests = 0;
let busyTimer = null;

function trackRequestStart() {
  pendingRequests += 1;
  if (pendingRequests === 1) {
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => {
      if (pendingRequests > 0) document.documentElement.classList.add('is-busy');
    }, 140);
  }
}

function trackRequestEnd() {
  pendingRequests = Math.max(0, pendingRequests - 1);
  if (pendingRequests === 0) {
    clearTimeout(busyTimer);
    document.documentElement.classList.remove('is-busy');
  }
}

export async function api(path, { method = 'GET', body, headers = {}, authAware = true } = {}) {
  const requestHeaders = { accept: 'application/json', ...headers };
  if (method !== 'GET') {
    requestHeaders['x-znk-client'] = 'dashboard';
    if (body !== undefined) requestHeaders['content-type'] = 'application/json';
  }
  const options = { method, headers: requestHeaders, credentials: 'same-origin' };
  if (body !== undefined) options.body = JSON.stringify(body);

  trackRequestStart();
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    trackRequestEnd();
    throw new Error('Connexion impossible. Vérifiez votre réseau puis réessayez.');
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  }
  trackRequestEnd();

  if (response.status === 401 && authAware) {
    showLogin();
    const error = new Error('Votre session a expiré. Reconnectez-vous.');
    error.code = 'AUTH_REQUIRED';
    throw error;
  }
  if (!response.ok) {
    const error = new Error(data?.error || `La requête a échoué (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export function toast({ title, message = '', type = 'info', duration = 4200 } = {}) {
  if (!toastStack) return;
  const icon = type === 'success' ? 'check-circle' : type === 'error' ? 'alert' : type === 'live' ? 'zap' : 'bell';
  const element = document.createElement('div');
  element.className = `toast is-${type}`;
  element.innerHTML = `
    <span class="toast-icon">${ICON(icon)}</span>
    <div class="toast-copy">
      <strong>${esc(title)}</strong>
      ${message ? `<span>${esc(message)}</span>` : ''}
    </div>
    <button class="toast-close" type="button" aria-label="Fermer">${ICON('x')}</button>
  `;
  const remove = () => {
    if (!element.isConnected) return;
    element.classList.add('is-leaving');
    setTimeout(() => element.remove(), 220);
  };
  element.querySelector('.toast-close').addEventListener('click', remove);
  toastStack.appendChild(element);
  const removeTimer = setTimeout(remove, duration);
  element.addEventListener('mouseenter', () => clearTimeout(removeTimer));
  while (toastStack.children.length > 4) toastStack.firstElementChild.remove();
}

export function applyAuthMode(auth = state.auth) {
  state.auth = { ...state.auth, ...auth };
  const oauth = Boolean(state.auth.oauth);
  const autoJoin = Boolean(state.auth.autoJoin);
  const discordButton = $('#discord-login');
  const lede = $('#auth-lede');
  const scopeNote = $('#discord-scope-note');
  if (discordButton) discordButton.hidden = !oauth;
  if (scopeNote) {
    scopeNote.hidden = !oauth;
    scopeNote.innerHTML = `<svg class="icon"><use href="#i-shield"></use></svg>${esc(
      autoJoin
        ? t('La connexion vous ajoute automatiquement au serveur Discord officiel.')
        : t('La connexion autorise un administrateur à vous ajouter au serveur Discord officiel.'),
    )}`;
  }
  if (lede) {
    const english = getLanguage() === 'en';
    lede.textContent = oauth
      ? english
        ? 'Connect your Discord account to get back to your Vinted searches, notifications and VIP status.'
        : 'Connectez votre compte Discord pour retrouver vos recherches Vinted, vos notifications et votre statut VIP.'
      : english
        ? 'Discord sign-in is not configured on this server. Access stays locked until an administrator configures it.'
        : "La connexion Discord n'est pas configurée sur ce serveur. L'accès reste verrouillé jusqu'à la configuration par un administrateur.";
  }
}

export function showLogin(auth = null) {
  if (auth) applyAuthMode(auth);
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
  if (app) app.hidden = true;
  if (authScreen) authScreen.hidden = false;
  hideBoot();
  document.body.classList.add('is-login');
  setTimeout(() => {
    $('#discord-login')?.focus();
  }, 80);
}

export function hideBoot() {
  if (!boot) return;
  boot.classList.add('is-leaving');
  setTimeout(() => boot.remove(), 380);
}

const LEGACY_ROUTES = {
  '/surveillances': '/recherches',
  '/alertes': '/notifications',
  '/favorites': '/favoris',
  '/app': '/application',
};

// Notifications et réglages ne sont accessibles que dans l'application installée.
export const APP_ONLY_ROUTES = new Set(['/notifications', '/application']);

export function isAppMode() {
  try {
    if (window.znkDesktop?.isDesktop === true) return true;
    return Boolean(
      window.matchMedia?.('(display-mode: standalone)').matches ||
        window.matchMedia?.('(display-mode: window-controls-overlay)').matches ||
        window.navigator?.standalone === true,
    );
  } catch {
    return false;
  }
}

export function routeInfo() {
  const requested = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  let path = LEGACY_ROUTES[requested] || requested;
  if (APP_ONLY_ROUTES.has(path) && !isAppMode()) path = '/';
  return { path: ROUTES[path] ? path : '/', ...(ROUTES[path] || ROUTES['/']) };
}

export function isEditableElement() {
  const active = document.activeElement;
  return active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName);
}

export function dialogIsOpen() {
  return Boolean(document.querySelector('dialog[open]'));
}
