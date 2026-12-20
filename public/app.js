import {
  $,
  $$,
  ADMIN_MIN_INTERVAL_SECONDS,
  AGE_FEATURE,
  APP_ONLY_ROUTES,
  ICON,
  INTERVAL_FEATURE,
  MAX_INTERVAL_SECONDS,
  MIN_INTERVAL_SECONDS,
  api,
  app,
  applyAuthMode,
  authScreen,
  boot,
  confirmDialog,
  dialogIsOpen,
  esc,
  featureLockText,
  formatNumber,
  formatPrice,
  getLanguage,
  guideDialog,
  hideBoot,
  intervalFeatureKey,
  isAppMode,
  isEditableElement,
  itemCard,
  main,
  monitorDialog,
  monitorForm,
  nextScanLabel,
  plural,
  relativeTime,
  routeInfo,
  showLogin,
  state,
  t,
  toast,
} from './js/core.js';
import { initI18n } from './js/i18n.js';
import { linksToText, parseLinksText } from './js/link-transfer.js';
import { IMAGE_RETRY_LIMIT, listingsSignature, retryDelay, writeListingView } from './js/live-refresh.js';
import {
  DEFAULT_NOTIFICATION_PREFS,
  buildNotificationCopy,
  inQuietHours,
  normalizeNotificationPrefs,
  notificationMatchesItem,
  writeLocalPrefs,
} from './js/notification-prefs.js';
import {
  playNotificationSound,
  showListingNotification,
  showPushNotification,
  showTestNotification,
  unlockNotificationAudio,
} from './js/notification-center.js';
import {
  facetSearch,
  renderAdminUsers,
  renderAdminVipPanel,
  renderPublicDetail,
  renderRoute,
  renderTemplatePreview,
  serializeTemplateForm,
  updateChrome,
  updateListingsMetaUI,
  updateListingsUI,
} from './js/views.js';
import {
  copyWithFeedback,
  flashButtonState,
  initUiEffects,
  openCookieDialog,
} from './js/ui-effects.js';

let started = false;
let overviewPromise = null;
let favoritesPromise = null;
let listingsTransitioning = false;
let deliveryRequest = 0;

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

function titleCase(value) {
  return String(value || '')
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function analyzeVintedUrl(input) {
  let raw = String(input || '').trim();
  if (!raw) return { valid: false, message: 'Collez une URL Vinted pour continuer.' };
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { valid: false, message: "Cette URL n'est pas valide." };
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (!VINTED_HOSTS.has(host)) {
    return { valid: false, message: 'Utilisez un lien Vinted (vinted.fr, vinted.de, vinted.be…).' };
  }
  if (url.pathname.startsWith('/items/')) {
    return {
      valid: false,
      message: "Ce lien pointe vers une annonce. Utilisez l'URL d'une recherche ou d'un dressing.",
    };
  }
  if (url.pathname === '/' || !url.pathname) {
    return {
      valid: false,
      message: "Utilisez une recherche, un dressing ou une marque — pas la page d'accueil.",
    };
  }
  if (['/login', '/signup', '/help', '/settings', '/inbox', '/wallet'].some((path) => url.pathname.startsWith(path))) {
    return { valid: false, message: "Cette page Vinted ne peut pas être suivie." };
  }

  let suggestion = 'Recherche Vinted';
  let kind = 'Page Vinted';
  if (url.pathname.startsWith('/catalog')) {
    const search = url.searchParams.get('search_text');
    suggestion = search ? `Recherche · ${titleCase(decodeURIComponent(search))}` : 'Catalogue Vinted';
    kind = search ? 'Recherche Vinted reconnue' : 'Catalogue Vinted reconnu';
  } else if (url.pathname.startsWith('/member/')) {
    const match = url.pathname.match(/^\/member\/\d+(?:-([^/]+))?/);
    suggestion = `Dressing · ${match?.[1] ? titleCase(decodeURIComponent(match[1])) : `#${match?.[0]?.split('/')[2] || ''}`}`;
    kind = 'Dressing Vinted reconnu';
  } else if (url.pathname.startsWith('/brand/') || url.pathname.startsWith('/brands/')) {
    const match = url.pathname.match(/^\/brands?\/\d+(?:-([^/]+))?/);
    suggestion = `Marque · ${match?.[1] ? titleCase(decodeURIComponent(match[1])) : 'Vinted'}`;
    kind = 'Marque Vinted reconnue';
  }

  return { valid: true, message: kind, suggestion, host };
}

function setFormLoading(button, loading, label = '') {
  if (!button) return;
  if (loading) {
    button.dataset.previousLabel = button.querySelector('span')?.textContent || '';
    button.classList.add('is-loading');
    button.disabled = true;
    if (label && button.querySelector('span')) button.querySelector('span').textContent = label;
  } else {
    button.classList.remove('is-loading');
    button.disabled = false;
    const previous = button.dataset.previousLabel;
    if (previous && button.querySelector('span')) button.querySelector('span').textContent = previous;
  }
}

function setFormError(message = '') {
  const error = $('#monitor-form-error');
  if (!error) return;
  error.textContent = message;
  error.classList.toggle('is-visible', Boolean(message));
}

function startTimers() {
  if (state.countdownTimer) clearInterval(state.countdownTimer);
  if (state.relativeTimer) clearInterval(state.relativeTimer);
  if (state.pollTimer) clearInterval(state.pollTimer);
  if (state.listingSyncTimer) clearInterval(state.listingSyncTimer);

  state.relativeTimer = setInterval(() => {
    $$('[data-relative]').forEach((element) => {
      const text = element.textContent;
      if (text && element.dataset.relative) element.textContent = relativeTime(element.dataset.relative);
    });
  }, 30_000);

  state.countdownTimer = setInterval(() => {
    $$('[data-countdown]').forEach((element) => {
      const iso = element.getAttribute('data-countdown');
      const status = element.getAttribute('data-status') || '';
      element.textContent = nextScanLabel(iso, status);
    });
  }, 1000);

  state.pollTimer = setInterval(() => {
    if (document.hidden) return;
    void backgroundRefresh({ render: true, deliveries: state.route === '/notifications' });
  }, 45_000);

  state.listingSyncTimer = setInterval(() => {
    if (document.hidden || state.route !== '/annonces') return;
    // En direct, les nouvelles annonces arrivent déjà une par une via SSE.
    // Ce filet de sécurité ne sert que si la connexion directe est coupée.
    if (state.sseOpen) return;
    void syncListings();
  }, 30_000);
}

async function init() {
  bindStaticEvents();
  state.installed = isAppMode();
  applyAppMode();
  setupDesktopTitlebar();
  try {
    const auth = await api('/api/auth/status', { authAware: false });
    applyAuthMode(auth);
    hideBoot();
    const authError = new URLSearchParams(window.location.search).get('auth');
    if (authError) {
      const messages = {
        discord_denied: 'Connexion Discord annulée.',
        discord_state: 'La session de connexion Discord a expiré. Réessayez.',
        discord_error: 'Discord n’a pas pu confirmer votre compte. Réessayez dans un instant.',
        discord_unconfigured: 'La connexion Discord n’est pas encore configurée sur ce serveur.',
      };
      toast({ type: 'error', title: 'Connexion impossible', message: messages[authError] || 'Réessayez.' });
      history.replaceState({}, '', window.location.pathname);
    }
    if (auth.required && !auth.authenticated) {
      showLogin(auth);
      return;
    }
    await startApp();
  } catch (error) {
    hideBoot();
    if (app) app.hidden = false;
    if (authScreen) authScreen.hidden = true;
    if (main) {
      main.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${ICON('alert')}</div>
          <h3>Impossible de charger les recherches.</h3>
          <p>${esc(error.message)}</p>
          <button class="btn btn-primary" type="button" data-action="retry-app">Réessayer</button>
        </div>
      `;
    }
  }
}

async function startApp() {
  if (started) return;
  started = true;
  if (authScreen) authScreen.hidden = true;
  if (app) app.hidden = false;
  document.body.classList.remove('is-login');

  try {
    await Promise.all([
      loadOverviewData(),
      state.installed ? loadPushConfig({ silent: true }) : Promise.resolve(),
    ]);
  } catch (error) {
    if (error.code === 'AUTH_REQUIRED') return;
    renderFatal(error);
    return;
  }

  const info = routeInfo();
  if (window.location.pathname !== info.path) history.replaceState({}, '', info.path);
  state.route = info.path;
  void registerServiceWorker();
  document.dispatchEvent(new CustomEvent('znk:route-start'));
  renderRoute();
  updateChrome();
  hideBoot();

  if (state.route === '/annonces') await loadListings({ reset: true });
  if (state.route === '/favoris') await loadFavorites();
  if (state.route === '/notifications') await loadDeliveries({ skeleton: true });
  if (state.route === '/admin') await loadAdmin();

  connectStream();
  startTimers();
}

function renderFatal(error) {
  if (!main) return;
  main.innerHTML = `
    <div class="empty-state">
      <div class="empty-icon">${ICON('alert')}</div>
      <h3>Les recherches n'ont pas pu démarrer.</h3>
      <p>${esc(error.message || 'Erreur inconnue.')}</p>
      <button class="btn btn-primary" type="button" data-action="retry-app">Réessayer</button>
    </div>
  `;
}

async function loadOverviewData() {
  if (overviewPromise) return overviewPromise;
  const requestedAt = Date.now();
  overviewPromise = api('/api/overview')
    .then((data) => {
      const receivedAt = Date.now();
      const serverTime = Date.parse(data.serverTime || '');
      if (Number.isFinite(serverTime)) {
        state.clockOffsetMs = serverTime - Math.round((requestedAt + receivedAt) / 2);
      }
      state.overview = data;
      state.monitors = data.monitors || [];
      state.access = data.access || state.access;
      state.favoriteCount = Number(data.favoritesCount) || 0;
      state.lastOverviewFetch = Date.now();
      updateChrome();
      return data;
    })
    .finally(() => {
      overviewPromise = null;
    });
  return overviewPromise;
}

async function refreshOverview({ render = false, silent = false } = {}) {
  try {
    await loadOverviewData();
    if (render) {
      if (dialogIsOpen() || isEditableElement()) return;
      renderRoute();
    }
  } catch (error) {
    if (error.code === 'AUTH_REQUIRED' || silent) return;
    toast({ type: 'error', title: 'Actualisation impossible', message: error.message });
  }
}

async function backgroundRefresh({ render = false, deliveries = false } = {}) {
  if (document.hidden) return;
  try {
    await loadOverviewData();
    if (render && !dialogIsOpen() && !isEditableElement() && ['/', '/recherches', '/publiques'].includes(state.route)) {
      renderRoute();
    }
    if (deliveries && !dialogIsOpen() && state.route === '/notifications') {
      await loadDeliveries({ skeleton: false, silent: true });
    }
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      console.warn('[refresh]', error.message);
    }
  }
}

function defaultListingFilters(monitor = '') {
  return {
    monitor,
    search: '',
    sort: 'recent',
    minPrice: '',
    maxPrice: '',
    condition: [],
    brand: [],
    size: [],
    category: [],
    color: [],
  };
}

function listingQueryParams(page) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(state.listingLimit),
    sort: state.listingFilters.sort,
  });
  if (state.listingFilters.monitor) params.set('monitor', state.listingFilters.monitor);
  if (state.listingFilters.search) params.set('search', state.listingFilters.search);
  if (state.listingFilters.minPrice.trim()) params.set('minPrice', state.listingFilters.minPrice.trim());
  if (state.listingFilters.maxPrice.trim()) params.set('maxPrice', state.listingFilters.maxPrice.trim());
  for (const key of ['condition', 'brand', 'size', 'category', 'color']) {
    const values = Array.isArray(state.listingFilters[key])
      ? state.listingFilters[key]
      : state.listingFilters[key]
        ? [state.listingFilters[key]]
        : [];
    if (values.length) params.set(key, values.join(','));
  }
  return params;
}

function applyListingData(data) {
  if (data.facets) state.listingFacets = data.facets;
  state.listingItems = Array.isArray(data.items) ? data.items : [];
  state.listingPage = Number(data.page) || 1;
  state.listingTotal = Math.max(Number(data.total) || 0, state.listingItems.length);
  state.listingLoaded = true;
  state.listingLoading = false;
  state.listingSignature = listingsSignature(data);
  updateListingsUI();
}

async function loadListings({ reset = false, page = null, direction = '' } = {}) {
  if (state.route !== '/annonces') return;
  const requestId = ++state.listingRequest;
  if (reset) {
    state.listingPage = 1;
    state.listingItems = [];
    state.listingLoaded = false;
    state.listingSignature = '';
    resetLiveReveal();
  }
  const targetPage = page || (reset ? 1 : state.listingPage || 1);
  if (!direction) $('#listings-grid')?.classList.remove('is-paging');
  state.listingLoading = true;
  updateListingsUI();

  try {
    const data = await api(`/api/items?${listingQueryParams(targetPage).toString()}`);
    if (requestId !== state.listingRequest || state.route !== '/annonces') return;
    const useViewTransition = Boolean(direction) && typeof document.startViewTransition === 'function';
    let applied = false;
    const applyData = () => {
      if (applied) return;
      applied = true;
      if (useViewTransition) $('#listings-grid')?.classList.add('is-paging');
      applyListingData(data);
    };
    if (useViewTransition) {
      document.documentElement.dataset.listingsDirection = direction;
      try {
        const transition = document.startViewTransition(applyData);
        await transition.finished.catch(() => {});
      } catch {
        applyData();
      } finally {
        delete document.documentElement.dataset.listingsDirection;
      }
    } else {
      applyData();
    }
  } catch (error) {
    if (requestId !== state.listingRequest) return;
    state.listingLoading = false;
    updateListingsUI();
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Annonces indisponibles', message: error.message });
    }
  }
}

let listingsSyncPromise = null;

function listingCountText() {
  return `${formatNumber(Math.max(0, Number(state.listingTotal) || 0))} ${plural(state.listingTotal, 'annonce')}`;
}

function updateListingCountText() {
  const count = $('#listings-count');
  if (count) count.textContent = listingCountText();
}

const LIVE_FACET_FIELDS = [
  ['brands', 'brand'],
  ['sizes', 'size'],
  ['conditions', 'condition'],
  ['categories', 'category'],
  ['colors', 'color'],
];

function incrementLiveFacets(item) {
  if (!item) return;
  const facets = state.listingFacets || (state.listingFacets = {});
  for (const [facetKey, itemKey] of LIVE_FACET_FIELDS) {
    const value = String(item[itemKey] ?? '').trim();
    if (!value) continue;
    const list = Array.isArray(facets[facetKey]) ? facets[facetKey] : (facets[facetKey] = []);
    const existing = list.find(
      (entry) => String(entry?.value ?? '').toLowerCase() === value.toLowerCase(),
    );
    if (existing) existing.count = (Number(existing.count) || 0) + 1;
    else list.push({ value, count: 1 });
  }
}

function filterPriceValue(value) {
  const parsed = Number.parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function liveItemMatchesFilters(item) {
  const filters = state.listingFilters;
  if (!item || !filters) return false;
  if (filters.sort !== 'recent') return false;
  if ((state.listingPage || 1) !== 1) return false;
  if (filters.monitor && filters.monitor !== (item.monitor?.id || item.monitorId)) return false;

  const search = String(filters.search || '').trim().toLowerCase();
  if (search) {
    const haystack = [
      item.title,
      item.brand,
      item.size,
      item.condition,
      item.category,
      item.color,
      item.monitor?.name,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(search)) return false;
  }

  for (const key of ['condition', 'brand', 'size', 'category', 'color']) {
    const selected = Array.isArray(filters[key]) ? filters[key] : filters[key] ? [filters[key]] : [];
    if (!selected.length) continue;
    const value = String(item[key] || '').toLowerCase();
    if (!selected.some((entry) => String(entry || '').toLowerCase() === value)) return false;
  }

  const minPrice = filterPriceValue(filters.minPrice);
  const maxPrice = filterPriceValue(filters.maxPrice);
  if (minPrice !== null || maxPrice !== null) {
    const cents = Number(item.priceCents);
    if (!Number.isFinite(cents)) return false;
    const price = cents / 100;
    if (minPrice !== null && price < minPrice) return false;
    if (maxPrice !== null && price > maxPrice) return false;
  }
  return true;
}

function mergeListingUpdates(data) {
  if (!state.listingLoaded || !state.listingItems.length) {
    applyListingData(data);
    return;
  }
  const incoming = Array.isArray(data.items) ? data.items : [];
  if (data.facets) state.listingFacets = data.facets;
  state.listingSignature = listingsSignature(data);
  const total = Math.max(Number(data.total) || 0, state.listingItems.length);
  state.listingTotal = total;

  const knownIds = new Set(state.listingItems.map((item) => String(item.id ?? '')));
  const knownVinted = new Set(state.listingItems.map((item) => item.vintedId).filter(Boolean));
  const missing = incoming.filter(
    (item) =>
      item &&
      !knownIds.has(String(item.id ?? '')) &&
      !(item.vintedId && knownVinted.has(item.vintedId)),
  );
  const accepted = missing.filter(liveItemMatchesFilters);
  if (accepted.length) {
    state.listingItems = [...accepted, ...state.listingItems];
    state.listingTotal = Math.max(total, state.listingItems.length);
    enqueueLiveReveal(accepted);
  }
  updateListingsMetaUI();
}

async function syncListings() {
  if (state.route !== '/annonces' || !state.listingLoaded || state.listingLoading) return;
  if (document.hidden || dialogIsOpen() || isEditableElement()) return;
  if ((state.listingPage || 1) !== 1) return;
  if (listingsSyncPromise) return listingsSyncPromise;
  const requestId = state.listingRequest;
  const targetPage = state.listingPage || 1;
  listingsSyncPromise = api(`/api/items?${listingQueryParams(targetPage).toString()}`)
    .then((data) => {
      if (requestId !== state.listingRequest || state.route !== '/annonces') return;
      if (listingsSignature(data) === state.listingSignature) return;
      if (dialogIsOpen() || isEditableElement()) return;
      mergeListingUpdates(data);
    })
    .catch((error) => {
      if (error.code !== 'AUTH_REQUIRED') console.warn('[listings:sync]', error.message);
    })
    .finally(() => {
      listingsSyncPromise = null;
    });
  return listingsSyncPromise;
}

function toggleListingView() {
  state.listingView = state.listingView === 'feed' ? 'grid' : 'feed';
  writeListingView(state.listingView);
  resetLiveReveal();
  if (state.route !== '/annonces') return;
  renderRoute();
  updateChrome();
  if (!state.listingLoaded) void loadListings({ reset: true });
}

async function selectFeedCategory(value) {
  state.listingFilters.category = value ? [value] : [];
  await loadListings({ reset: true });
}

async function goToListingPage(page) {
  if (state.listingLoading || listingsTransitioning) return;
  const totalPages = Math.max(1, Math.ceil(state.listingTotal / state.listingLimit));
  const target = Math.min(totalPages, Math.max(1, page));
  if (target === state.listingPage && state.listingLoaded) return;
  const direction = target > state.listingPage ? 'next' : 'prev';
  listingsTransitioning = true;
  try {
    await loadListings({ page: target, direction });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } finally {
    listingsTransitioning = false;
  }
}

async function loadFavorites({ silent = false } = {}) {
  if (favoritesPromise) return favoritesPromise;
  state.favoritesLoading = true;
  if (state.route === '/favoris' && !state.favoritesLoaded) renderRoute();
  favoritesPromise = api('/api/favorites')
    .then((data) => {
      state.favorites = data.favorites || [];
      state.favoritesLoaded = true;
      state.favoriteCount = state.favorites.length;
    })
    .catch((error) => {
      state.favoritesLoaded = true;
      if (!silent && error.code !== 'AUTH_REQUIRED') {
        toast({ type: 'error', title: 'Favoris indisponibles', message: error.message });
      }
    })
    .finally(() => {
      state.favoritesLoading = false;
      favoritesPromise = null;
      if (state.route === '/favoris') {
        renderRoute();
        updateChrome();
      }
    });
  return favoritesPromise;
}

function updateFavoriteButtons(vintedId, favorite) {
  const label = favorite ? t('Retirer des favoris') : t('Ajouter aux favoris');
  $$('[data-action="toggle-favorite"]').forEach((button) => {
    if (button.dataset.vintedId !== vintedId) return;
    button.classList.toggle('is-active', favorite);
    button.setAttribute('aria-pressed', String(favorite));
    button.setAttribute('aria-label', label);
    button.title = label;
  });
}

function applyFavoriteState(vintedId, favorite, favoriteEntry = null) {
  const updateItem = (item) => (item.vintedId === vintedId ? { ...item, isFavorite: favorite } : item);
  state.listingItems = (state.listingItems || []).map(updateItem);
  if (state.overview?.items) state.overview.items = state.overview.items.map(updateItem);
  if (state.favoritesLoaded) {
    if (favorite) {
      const known = state.favorites.some((item) => item.vintedId === vintedId);
      if (known) {
        state.favorites = state.favorites.map(updateItem);
      } else if (favoriteEntry) {
        state.favorites = [favoriteEntry, ...state.favorites];
      }
    } else {
      state.favorites = state.favorites.filter((item) => item.vintedId !== vintedId);
    }
  }
  updateFavoriteButtons(vintedId, favorite);
  updateChrome();
  if (state.route === '/favoris') renderRoute();
}

async function toggleFavorite(button) {
  const vintedId = button.dataset.vintedId;
  const itemId = Number.parseInt(button.dataset.itemId, 10);
  if (!vintedId) return;
  const wasFavorite = button.classList.contains('is-active') || button.getAttribute('aria-pressed') === 'true';
  const title = button.closest('.listing-card')?.querySelector('.listing-title')?.textContent || '';
  button.disabled = true;
  try {
    let data;
    if (wasFavorite) {
      data = await api(`/api/favorites/${encodeURIComponent(vintedId)}`, { method: 'DELETE' });
    } else {
      if (!Number.isInteger(itemId)) {
        toast({ type: 'error', title: 'Favori impossible', message: 'Annonce introuvable.' });
        return;
      }
      data = await api('/api/favorites', { method: 'POST', body: { itemId } });
    }
    state.favoriteCount = Number(data.count) || 0;
    applyFavoriteState(vintedId, !wasFavorite, data.favorite || null);
    toast({
      type: 'success',
      title: wasFavorite ? 'Favori retiré' : 'Favori ajouté',
      message: title,
    });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Favori impossible', message: error.message });
    }
  } finally {
    button.disabled = false;
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)));
}

function applyAppMode() {
  const desktop = Boolean(window.znkDesktop?.isDesktop);
  document.body.classList.toggle('is-app', state.installed);
  document.body.classList.toggle('is-desktop', desktop);
  $$('[data-app-only]').forEach((element) => {
    element.hidden = !state.installed;
  });
  $$('[data-install-only]').forEach((element) => {
    element.hidden = state.installed;
  });
}

function setupDesktopTitlebar() {
  const titlebar = $('#desktop-titlebar');
  if (!titlebar || !window.znkDesktop?.isDesktop) return;

  const applyWindowState = (windowState) => {
    const maximized = Boolean(windowState?.maximized);
    titlebar.classList.toggle('is-maximized', maximized);
    const maximizeButton = titlebar.querySelector('[data-action="window-maximize"]');
    if (maximizeButton) {
      maximizeButton.setAttribute('aria-label', maximized ? 'Restaurer la fenêtre' : 'Agrandir la fenêtre');
      maximizeButton.title = maximized ? 'Restaurer' : 'Agrandir';
    }
  };

  window.znkDesktop.getWindowState?.().then(applyWindowState).catch(() => {});
  window.znkDesktop.onWindowState?.(applyWindowState);
}

function updateNotificationPermission() {
  if (typeof Notification !== 'undefined') state.pushPermission = Notification.permission;
}

async function loadPushConfig({ silent = false } = {}) {
  if (!state.installed) return null;
  state.pushLoading = true;
  try {
    const data = await api('/api/push/config');
    state.pushConfig = data;
    if (data.stored) {
      state.notificationPrefs = normalizeNotificationPrefs({
        ...DEFAULT_NOTIFICATION_PREFS,
        ...(data.preferences || {}),
      });
      writeLocalPrefs(state.notificationPrefs);
    } else if (JSON.stringify(state.notificationPrefs) !== JSON.stringify(DEFAULT_NOTIFICATION_PREFS)) {
      void persistPushPreferences();
    }
    updateNotificationPermission();
    return data;
  } catch (error) {
    if (!silent && error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Notifications indisponibles', message: error.message });
    }
    return null;
  } finally {
    state.pushLoading = false;
    if (state.route === '/application' && state.overview) renderRoute();
  }
}

function schedulePushPreferencesSave() {
  clearTimeout(state.pushPrefsTimer);
  state.pushPrefsTimer = setTimeout(() => {
    void persistPushPreferences();
  }, 700);
}

async function persistPushPreferences() {
  try {
    const data = await api('/api/push/preferences', {
      method: 'PUT',
      body: state.notificationPrefs,
    });
    if (data?.preferences) {
      state.notificationPrefs = normalizeNotificationPrefs(data.preferences);
      writeLocalPrefs(state.notificationPrefs);
    }
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') console.warn('[push:preferences]', error.message);
  }
}

function saveNotificationPreferences(patch, { render = false } = {}) {
  state.notificationPrefs = normalizeNotificationPrefs({ ...state.notificationPrefs, ...patch });
  writeLocalPrefs(state.notificationPrefs);
  schedulePushPreferencesSave();
  if (render && state.route === '/application') renderRoute();
}

document.addEventListener('znk:consent', (event) => {
  if (event.detail?.preferences) writeLocalPrefs(state.notificationPrefs);
});

function preferenceValue(element) {
  const key = element.dataset.pref;
  if (element.type === 'checkbox') return element.checked;
  if (key === 'volume') return Number(element.value) / 100;
  if (key === 'duration') return Number(element.value);
  if (key === 'minPrice' || key === 'maxPrice') return element.value.trim() === '' ? null : Number(element.value);
  return element.value;
}

function applyPreferenceElement(element, { rerender = false } = {}) {
  const key = element.dataset.pref;
  if (!key) return;
  const value = preferenceValue(element);
  const previous = state.notificationPrefs?.[key];
  saveNotificationPreferences({ [key]: value }, { render: rerender });
  if (key === 'volume') {
    const label = $('#pref-volume-value');
    if (label) label.textContent = `${Math.round((Number(value) || 0) * 100)} %`;
  }
  if (key === 'duration') {
    const label = $('#pref-duration-value');
    if (label) label.textContent = `${Number(value) || 8} s`;
  }
  if (key === 'soundStyle' && value !== previous) playNotificationSound(value, state.notificationPrefs.volume, state.notificationPrefs.customSoundUrl);
  if ((key === 'sound' || key === 'enabled') && value === true) {
    if (state.notificationPrefs.sound) playNotificationSound(state.notificationPrefs.soundStyle, state.notificationPrefs.volume, state.notificationPrefs.customSoundUrl);
  }
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    state.swRegistration = registration;
    if (!state.swMessageBound) {
      navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage);
      state.swMessageBound = true;
    }
    return registration;
  } catch (error) {
    console.warn('[pwa]', error.message);
    return null;
  }
}

function handleServiceWorkerMessage(event) {
  const data = event.data;
  if (!data?.type) return;
  if (data.type === 'push:received') {
    const prefs = state.notificationPrefs;
    const desktop = Boolean(window.znkDesktop?.isDesktop);
    const handled = desktop
      ? state.installed && Boolean(prefs?.enabled)
      : state.installed && prefs?.enabled && prefs.inApp && !data.payload?.test;
    if (handled) {
      const message = { type: 'push:ack', notificationId: data.notificationId };
      const controller = navigator.serviceWorker.controller;
      if (controller) controller.postMessage(message);
      else {
        navigator.serviceWorker.ready
          .then((registration) => registration.active?.postMessage(message))
          .catch(() => {});
      }
      if (desktop) {
        if (prefs.system && !state.sseOpen) {
          window.znkDesktop.notify(
            desktopNotificationOptions(prefs, {
              title: data.payload?.title || 'ZNK COP',
              body: data.payload?.body || '',
              url: data.payload?.url || '/annonces',
              imageUrl: data.payload?.image || '',
              monitorName: data.payload?.monitorName || '',
              test: false,
              system: true,
            }),
          );
        }
      } else if (!state.sseOpen) {
        showPushNotification(data.payload, prefs);
      }
      void backgroundRefresh({ render: true });
    }
    return;
  }
  if (data.type === 'push:clicked') {
    void backgroundRefresh({ render: true });
  }
}

async function enablePush(button = null) {
  if (!state.installed) {
    toast({
      type: 'error',
      title: 'Application requise',
      message: 'Les notifications sont disponibles uniquement dans l’application installée.',
    });
    return;
  }
  if (window.znkDesktop?.isDesktop) {
    saveNotificationPreferences({ enabled: true, system: true });
    if (window.znkDesktop.notify) {
      window.znkDesktop.notify(
        desktopNotificationOptions(state.notificationPrefs, {
          title: 'ZNK COP',
          body: t('Les notifications apparaissent par-dessus vos fenêtres, à la position configurée.'),
          url: '/notifications',
          test: true,
        }),
      );
    }
    toast({
      type: 'success',
      title: t('Alertes à l’écran activées'),
      message: t('Les notifications apparaissent par-dessus vos fenêtres, à la position configurée.'),
    });
    return;
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') {
    toast({
      type: 'error',
      title: 'Notifications non prises en charge',
      message: 'Utilisez Chrome, Edge ou Safari récent, de préférence avec l’application installée.',
    });
    return;
  }
  if (!window.isSecureContext) {
    toast({ type: 'error', title: 'Connexion sécurisée requise', message: 'Les notifications nécessitent HTTPS.' });
    return;
  }
  state.pushBusy = true;
  if (button) button.disabled = true;
  try {
    await registerServiceWorker();
    const registration = await navigator.serviceWorker.ready;
    const permission = await Notification.requestPermission();
    state.pushPermission = permission;
    if (permission !== 'granted') {
      toast({
        type: 'error',
        title: permission === 'denied' ? 'Notifications refusées' : 'Autorisation nécessaire',
        message:
          permission === 'denied'
            ? 'Réautorisez les notifications dans les réglages du navigateur pour cet appareil.'
            : 'Acceptez la demande du navigateur pour recevoir les alertes.',
      });
      if (state.route === '/application') renderRoute();
      return;
    }
    let config = state.pushConfig;
    if (!config?.publicKey) config = await loadPushConfig({ silent: true });
    if (!config?.publicKey) throw new Error('Les notifications push ne sont pas encore configurées sur ce serveur.');
    const key = urlBase64ToUint8Array(config.publicKey);
    let subscription = await registration.pushManager.getSubscription();
    if (subscription?.options?.applicationServerKey) {
      const currentKey = new Uint8Array(subscription.options.applicationServerKey);
      const sameKey = currentKey.length === key.length && currentKey.every((value, index) => value === key[index]);
      if (!sameKey) {
        await subscription.unsubscribe().catch(() => {});
        subscription = null;
      }
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
    }
    await api('/api/push/subscribe', {
      method: 'POST',
      body: { subscription: subscription.toJSON(), preferences: state.notificationPrefs },
    });
    await loadPushConfig({ silent: true });
    toast({
      type: 'success',
      title: 'Notifications activées',
      message: 'Cet appareil recevra les nouvelles annonces selon vos réglages.',
    });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Activation impossible', message: error.message });
    }
    if (state.route === '/application') renderRoute();
  } finally {
    state.pushBusy = false;
    if (button) button.disabled = false;
  }
}

async function disablePush({ all = false } = {}) {
  state.pushBusy = true;
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (all) {
      await api('/api/push/subscriptions', { method: 'DELETE' });
    } else if (subscription) {
      await api('/api/push/subscribe', {
        method: 'DELETE',
        body: { endpoint: subscription.endpoint },
      });
    }
    if (subscription) await subscription.unsubscribe().catch(() => {});
    await loadPushConfig({ silent: true });
    toast({
      type: 'success',
      title: all ? 'Appareils retirés' : 'Appareil désactivé',
      message: all ? 'Aucun appareil ne recevra plus les notifications système.' : 'Cet appareil ne recevra plus les notifications système.',
    });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Désactivation impossible', message: error.message });
    }
    if (state.route === '/application') renderRoute();
  } finally {
    state.pushBusy = false;
  }
}

async function testNotification(button = null) {
  if (button) button.disabled = true;
  try {
    if (window.znkDesktop?.isDesktop && window.znkDesktop.notify) {
      window.znkDesktop.notify(
        desktopNotificationOptions(state.notificationPrefs, {
          title: t('ZNK COP — test'),
          body: t('Surcouche ZNK COP : tout fonctionne.'),
          url: '/notifications',
          test: true,
        }),
      );
      toast({
        type: 'success',
        title: 'Aperçu affiché',
        message: t('Aperçu affiché dans la surcouche ZNK COP.'),
      });
      return;
    }
    showTestNotification(state.notificationPrefs);
    let pushed = null;
    if (state.pushConfig?.subscriptions && state.notificationPrefs.system) {
      try {
        pushed = await api('/api/push/test', { method: 'POST' });
      } catch (error) {
        if (error.status === 400) {
          toast({ type: 'error', title: 'Test push impossible', message: error.message });
        }
      }
    }
    toast({
      type: 'success',
      title: 'Aperçu affiché',
      message: pushed?.sent
        ? `${pushed.sent} ${t(pushed.sent > 1 ? 'notifications système envoyées' : 'notification système envoyée')}.`
        : t('Le son, la position et le contenu sont prévisualisés sur cet écran.'),
    });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Test push impossible', message: error.message });
    }
  } finally {
    if (button) button.disabled = false;
  }
}

function isWindowsDevice() {
  return /Windows/i.test(navigator.userAgent || '');
}

function openMyInstants() {
  const url = 'https://www.myinstants.com/';
  if (window.znkDesktop?.openExternal) {
    window.znkDesktop.openExternal(url);
    return;
  }
  const opened = window.open(url, '_blank', 'noopener');
  if (!opened) {
    toast({ type: 'error', title: t('Impossible d’ouvrir MyInstants.'), message: '' });
  }
}

async function useMyInstantsSound(button) {
  const input = $('#pref-custom-sound');
  const hint = $('#custom-sound-hint');
  const raw = String(input?.value || '').trim();
  if (!raw) {
    saveNotificationPreferences({ customSoundUrl: '' });
    if (input) input.value = '';
    if (hint) {
      hint.textContent = t('La sonorité choisie sera utilisée.');
      hint.classList.remove('is-error', 'is-ok');
    }
    toast({ type: 'success', title: t('Son personnalisé retiré'), message: t('La sonorité choisie sera utilisée.') });
    return;
  }
  const previous = button.innerHTML;
  button.disabled = true;
  button.classList.add('is-loading');
  if (hint) {
    hint.textContent = t('Récupération du son MyInstants…');
    hint.classList.remove('is-error', 'is-ok');
  }
  try {
    const data = await api(`/api/sounds/myinstants?url=${encodeURIComponent(raw)}`);
    if (!data?.url) throw new Error(t('Impossible de récupérer ce son.'));
    saveNotificationPreferences({ customSoundUrl: data.url });
    if (input) input.value = data.url;
    if (hint) {
      hint.textContent = data.title
        ? `${t('Son MyInstants activé')} · ${data.title}`
        : t('Le son sera joué à chaque alerte.');
      hint.classList.add('is-ok');
    }
    playNotificationSound(state.notificationPrefs.soundStyle, state.notificationPrefs.volume, data.url);
    toast({ type: 'success', title: t('Son MyInstants activé'), message: data.title || t('Le son sera joué à chaque alerte.') });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      if (hint) {
        hint.textContent = error.message || t('Impossible de récupérer ce son.');
        hint.classList.add('is-error');
      }
      toast({ type: 'error', title: t('Lien MyInstants invalide'), message: error.message });
    }
  } finally {
    button.innerHTML = previous;
    button.disabled = false;
    button.classList.remove('is-loading');
  }
}

async function installApp() {
  if (state.installed) {
    toast({
      title: 'Application déjà installée',
      message: 'Ouvrez ZNK COP depuis votre bureau ou la zone de notification Windows.',
    });
    return;
  }
  if (!isWindowsDevice()) {
    toast({
      title: 'Application Windows',
      message: 'ZNK COP s’installe sur PC Windows. Sur mobile, continuez avec le site ou ajoutez-le à votre écran d’accueil.',
    });
    return;
  }
  toast({
    type: 'success',
    title: 'Téléchargement de l’installateur',
    message: 'ZNK-COP-Setup.exe — ouvrez-le puis suivez l’installation.',
  });
  window.location.href = '/telecharger';
}

async function loadDeliveries({ skeleton = true, silent = false } = {}) {
  const requestId = ++deliveryRequest;
  state.deliveriesLoading = skeleton;
  if (skeleton && state.route === '/notifications') renderRoute();
  try {
    const data = await api('/api/deliveries?limit=40');
    if (requestId !== deliveryRequest) return;
    state.deliveries = data.deliveries || [];
    state.deliveriesLoading = false;
    if (state.route === '/notifications') renderRoute();
  } catch (error) {
    if (requestId !== deliveryRequest) return;
    state.deliveriesLoading = false;
    if (state.route === '/notifications') renderRoute();
    if (!silent && error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Journal indisponible', message: error.message });
    }
  }
}

function navigate(path, { replace = false } = {}) {
  let clean = path.replace(/\/+$/, '') || '/';
  if (APP_ONLY_ROUTES.has(clean) && !state.installed) {
    toast({
      title: 'Application requise',
      message: 'Les notifications et leurs réglages sont disponibles uniquement dans l’application installée.',
    });
    clean = '/';
  }
  if (
    !['/', '/annonces', '/favoris', '/recherches', '/publiques', '/notifications', '/application', '/admin'].includes(
      clean,
    )
  )
    return;
  if (clean === '/admin' && !state.auth.user?.isAdmin && !state.access?.isAdmin) {
    toast({ type: 'error', title: 'Accès refusé', message: 'Le panel admin est réservé à l’administrateur.' });
    return;
  }
  if (clean === state.route) {
    closeMobileMenu();
    if (clean === '/annonces') void loadListings({ reset: true });
    if (clean === '/favoris') void loadFavorites();
    if (clean === '/notifications') void loadDeliveries({ skeleton: true });
    if (clean === '/application') void loadPushConfig({ silent: true });
    if (clean === '/admin') void loadAdmin();
    return;
  }
  document.dispatchEvent(new CustomEvent('znk:route-start'));
  if (replace) history.replaceState({}, '', clean);
  else history.pushState({}, '', clean);
  state.route = clean;
  resetLiveReveal();
  closeMobileMenu();
  window.scrollTo({ top: 0, behavior: 'instant' });
  renderRoute();
  updateChrome();
  if (clean === '/annonces') void loadListings({ reset: true });
  if (clean === '/favoris') void loadFavorites();
  if (clean === '/notifications') void loadDeliveries({ skeleton: true });
  if (clean === '/application') void loadPushConfig({ silent: true });
  if (clean === '/admin') void loadAdmin();
  if (clean === '/' && Date.now() - state.lastOverviewFetch > 15_000) {
    void backgroundRefresh({ render: true });
  }
}

const imageRetryTimers = new WeakMap();

function clearImageRetry(image) {
  const timer = imageRetryTimers.get(image);
  if (!timer) return;
  clearTimeout(timer);
  imageRetryTimers.delete(image);
}

function markImageFailed(image) {
  image.dataset.failed = '1';
  const media = image.closest('.listing-media');
  if (media) {
    media.classList.remove('is-image-loaded');
    media.classList.add('is-image-failed');
    image.style.opacity = '0';
  } else {
    image.style.visibility = 'hidden';
  }
}

function markImageLoaded(image) {
  image.dataset.failed = '0';
  image.dataset.retryAttempt = '0';
  image.dataset.retrying = '0';
  image.style.opacity = '';
  image.style.visibility = '';
  const media = image.closest('.listing-media');
  if (media) {
    media.classList.remove('is-image-failed');
    media.classList.add('is-image-loaded');
  }
  clearImageRetry(image);
}

function retryImage(image, { immediate = false } = {}) {
  if (!(image instanceof HTMLImageElement) || !image.isConnected) return;
  const source = image.dataset.originalSrc || image.getAttribute('src') || '';
  if (!source) return;
  if (!image.dataset.originalSrc) image.dataset.originalSrc = source;
  const attempt = Number(image.dataset.retryAttempt || 0) + 1;
  if (attempt > IMAGE_RETRY_LIMIT) {
    markImageFailed(image);
    return;
  }
  image.dataset.retryAttempt = String(attempt);
  image.dataset.retrying = '0';
  markImageFailed(image);
  clearImageRetry(image);
  const timer = setTimeout(() => {
    imageRetryTimers.delete(image);
    if (!image.isConnected) return;
    const original = image.dataset.originalSrc;
    if (!original) return;
    image.dataset.retrying = '1';
    image.removeAttribute('src');
    const reloadTimer = setTimeout(() => {
      imageRetryTimers.delete(image);
      if (!image.isConnected) return;
      image.dataset.retrying = '0';
      image.src = original;
    }, 40);
    imageRetryTimers.set(image, reloadTimer);
  }, immediate ? 0 : retryDelay(attempt));
  imageRetryTimers.set(image, timer);
}

function retryFailedImages() {
  if (document.hidden) return;
  $$('img[data-failed="1"]')
    .slice(0, 24)
    .forEach((image, index) => {
      setTimeout(() => {
        if (!image.isConnected || image.dataset.failed !== '1') return;
        image.dataset.retryAttempt = '0';
        retryImage(image, { immediate: true });
      }, index * 120);
    });
}

function bindStaticEvents() {
  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('click', () => unlockNotificationAudio(), { capture: true, once: true });

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    state.installPrompt = event;
    if (state.route === '/application' && state.overview) renderRoute();
  });

  window.addEventListener('appinstalled', () => {
    state.installed = true;
    state.installPrompt = null;
    applyAppMode();
    if (state.route === '/application' && state.overview) renderRoute();
    toast({ type: 'success', title: 'Application installée', message: 'ZNK COP est prêt sur votre écran d’accueil.' });
  });

  document.addEventListener('znk:language', () => {
    applyAuthMode(state.auth);
    if (state.overview) {
      renderRoute();
      updateChrome();
      if (state.route === '/annonces') updateListingsUI();
    }
  });

  document.addEventListener(
    'load',
    (event) => {
      const image = event.target;
      if (image instanceof HTMLImageElement) markImageLoaded(image);
    },
    true,
  );

  document.addEventListener(
    'error',
    (event) => {
      const image = event.target;
      if (!(image instanceof HTMLImageElement) || image.dataset.retrying === '1') return;
      if (image.dataset.failed === '1' && Number(image.dataset.retryAttempt || 0) >= IMAGE_RETRY_LIMIT) return;
      retryImage(image);
    },
    true,
  );

  window.addEventListener('online', () => {
    retryFailedImages();
    if (state.route === '/annonces') void syncListings();
  });

  document.addEventListener('change', (event) => {
    if (event.target.matches('[data-pref]')) {
      const key = event.target.dataset.pref;
      applyPreferenceElement(event.target, { rerender: key === 'allMonitors' });
    }
    if (event.target.matches('[data-monitor-choice]')) {
      const selected = new Set(state.notificationPrefs.monitorIds || []);
      const id = event.target.dataset.monitorChoice;
      if (event.target.checked) selected.add(id);
      else selected.delete(id);
      saveNotificationPreferences({ monitorIds: [...selected] });
      const pill = event.target.closest('.settings-panel')?.querySelector('.panel-head .pill');
      if (pill) {
        pill.textContent = selected.size ? `${selected.size} ${t('choisies')}` : t('Toutes');
      }
    }
    if (event.target.id === 'import-monitors-file') {
      void importMonitorsFile(event.target);
    }
    if (event.target.id === 'import-monitor-links-file') {
      void importMonitorLinksFile(event.target);
    }
    if (event.target.id === 'listing-monitor-filter') {
      state.listingFilters.monitor = event.target.value;
      renderRoute();
      void loadListings({ reset: true });
    }
    if (event.target.id === 'listing-sort') {
      state.listingFilters.sort = event.target.value;
      void loadListings({ reset: true });
    }
    if (event.target.matches('[data-public-monitor]')) {
      void togglePublicMonitor(event.target);
    }
    if (event.target.matches('input[data-facet]')) {
      const group = event.target.dataset.facet;
      const values = Array.isArray(state.listingFilters[group])
        ? [...state.listingFilters[group]]
        : [];
      const value = event.target.value;
      if (event.target.checked) {
        if (!values.some((item) => item.toLowerCase() === value.toLowerCase())) values.push(value);
      } else {
        const index = values.findIndex((item) => item.toLowerCase() === value.toLowerCase());
        if (index >= 0) values.splice(index, 1);
      }
      state.listingFilters[group] = values;
      void loadListings({ reset: true });
    }
  });

  document.addEventListener('input', (event) => {
    if (
      event.target.matches('[data-pref]') &&
      ['range', 'text', 'number', 'time'].includes(event.target.type)
    ) {
      applyPreferenceElement(event.target);
    }
    if (event.target.id === 'listing-search') {
      state.listingFilters.search = event.target.value;
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(() => {
        if (state.route === '/annonces') void loadListings({ reset: true });
      }, 360);
    }
    if (event.target.id === 'listing-price-min' || event.target.id === 'listing-price-max') {
      const key = event.target.id === 'listing-price-min' ? 'minPrice' : 'maxPrice';
      state.listingFilters[key] = event.target.value;
      clearTimeout(state.priceTimer);
      state.priceTimer = setTimeout(() => {
        if (state.route === '/annonces') void loadListings({ reset: true });
      }, 420);
    }
    if (event.target.matches('[data-facet-search]')) {
      const menu = event.target.closest('.facet-menu');
      if (menu) facetSearch(menu, event.target.value);
    }
    if (event.target.id === 'monitor-name') {
      if (event.target.value !== state.autoName) state.autoName = '';
    }
    if (event.target.id === 'monitor-webhook') {
      state.clearWebhook = false;
      updateWebhookHint();
    }
    if (event.target.classList.contains('monitor-link-input') && event.target.id === 'monitor-url') {
      updateUrlFeedback();
    }
    if (event.target.id === 'vip-role-search') {
      state.adminVip.roleSearch = event.target.value;
      const query = event.target.value.trim().toLowerCase();
      const options = $$('.vip-role-option');
      let visible = 0;
      for (const option of options) {
        const matches = !query || String(option.dataset.roleName || '').toLowerCase().includes(query);
        option.hidden = !matches;
        if (matches) visible += 1;
      }
      const empty = $('#vip-role-empty');
      if (empty) empty.hidden = visible > 0;
    }
    if (event.target.id === 'admin-user-search') {
      state.adminSearch = event.target.value;
      clearTimeout(state.adminSearchTimer);
      state.adminSearchTimer = setTimeout(() => {
        void loadAdminUsers({ search: state.adminSearch });
      }, 280);
    }
    if (
      event.target.matches('[data-template-field]') ||
      event.target.id === 'template-show-image' ||
      event.target.id === 'template-show-button' ||
      event.target.id === 'template-show-site-button' ||
      event.target.id === 'template-color'
    ) {
      if (event.target.matches('[data-template-field]')) {
        state.templateFocus = event.target.dataset.templateField;
      }
      if (event.target.id === 'template-color') {
        const label = event.target.closest('.color-field')?.querySelector('span');
        if (label) label.textContent = event.target.value;
      }
      updateAdminTemplatePreview();
    }
  });

  document.addEventListener('focusin', (event) => {
    if (event.target.matches('[data-template-field]')) {
      state.templateFocus = event.target.dataset.templateField;
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && $('#sidebar')?.classList.contains('is-open')) {
      closeMobileMenu();
      return;
    }
    if (event.key === '/' && !isEditableElement() && !dialogIsOpen() && state.route === '/annonces') {
      event.preventDefault();
      $('#listing-search')?.focus();
    }
    if (event.key.toLowerCase() === 'n' && !isEditableElement() && !dialogIsOpen() && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      openMonitorDialog();
    }
  });

  document.addEventListener(
    'error',
    (event) => {
      const target = event.target;
      if (target instanceof HTMLImageElement && target.closest('.listing-media')) {
        target.style.display = 'none';
      }
      if (target instanceof HTMLImageElement && target.closest('.delivery-thumb')) {
        target.style.display = 'none';
      }
    },
    true,
  );

  window.addEventListener('popstate', () => {
    const info = routeInfo();
    state.route = info.path;
    renderRoute();
    updateChrome();
    if (state.route === '/annonces' && !state.listingLoaded) void loadListings({ reset: true });
    if (state.route === '/favoris' && !state.favoritesLoaded) void loadFavorites();
    if (state.route === '/notifications') void loadDeliveries({ skeleton: true });
    if (state.route === '/application') void loadPushConfig({ silent: true });
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && started) {
      updateNotificationPermission();
      retryFailedImages();
      void backgroundRefresh({ render: true, deliveries: state.route === '/notifications' });
      if (state.route === '/annonces') void syncListings();
    }
  });

  $('#discord-login')?.addEventListener('click', () => {
    window.location.href = '/api/auth/discord';
  });

  document.addEventListener('submit', (event) => {
    if (event.target.id === 'webhook-template-form') saveWebhookTemplate(event);
    if (event.target.id === 'rank-limits-form') saveRankLimits(event);
  });

  monitorForm?.addEventListener('submit', submitMonitor);
  $('#monitor-url')?.addEventListener('input', updateUrlFeedback);
  $('#interval-segmented')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-interval]');
    if (!button || button.disabled) return;
    state.selectedInterval = Number(button.dataset.interval);
    const input = $('#monitor-interval');
    if (input) input.value = String(state.selectedInterval);
    $$('#interval-segmented button').forEach((item) => {
      item.setAttribute('aria-checked', String(item === button));
    });
    updateIntervalHint();
  });

  const intervalInput = $('#monitor-interval');
  intervalInput?.addEventListener('input', () => {
    const parsed = Number.parseInt(intervalInput.value, 10);
    if (Number.isFinite(parsed)) {
      state.selectedInterval = parsed;
      $$('#interval-segmented button').forEach((item) => {
        item.setAttribute('aria-checked', String(Number(item.dataset.interval) === parsed));
      });
    }
    updateIntervalHint();
  });
  intervalInput?.addEventListener('blur', () => {
    const parsed = Number.parseInt(intervalInput.value, 10);
    if (!Number.isFinite(parsed)) {
      intervalInput.value = String(state.selectedInterval || 300);
    } else {
      const minimum = isAdminAccount() ? ADMIN_MIN_INTERVAL_SECONDS : MIN_INTERVAL_SECONDS;
      const clamped = Math.min(MAX_INTERVAL_SECONDS, Math.max(minimum, parsed));
      intervalInput.value = String(clamped);
      state.selectedInterval = clamped;
    }
    $$('#interval-segmented button').forEach((item) => {
      item.setAttribute('aria-checked', String(Number(item.dataset.interval) === state.selectedInterval));
    });
    updateIntervalHint();
  });

  $$('[data-close-dialog]').forEach((button) => {
    button.addEventListener('click', () => {
      const dialog = document.getElementById(button.dataset.closeDialog);
      dialog?.close();
    });
  });

  [monitorDialog, confirmDialog, guideDialog, state.accountDialog, $('#public-dialog'), $('#cookie-dialog')].forEach((dialog) => {
    if (!dialog) return;
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const outside =
        event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
      if (outside) dialog.close();
    });
  });

  monitorDialog?.addEventListener('close', () => {
    state.editingMonitor = null;
    state.publicMode = false;
    state.clearWebhook = false;
    setFormError('');
  });

  $('#confirm-action')?.addEventListener('click', async () => {
    const action = state.confirmAction;
    if (!action) return;
    const button = $('#confirm-action');
    setFormLoading(button, true, 'Traitement…');
    try {
      await action();
      confirmDialog.close();
    } catch (error) {
      toast({ type: 'error', title: 'Action impossible', message: error.message });
    } finally {
      setFormLoading(button, false);
      state.confirmAction = null;
    }
  });

  $('#mobile-menu-btn')?.addEventListener('click', () => openMobileMenu(true));
  $('#mobile-overlay')?.addEventListener('click', () => openMobileMenu(false));
  $('#sidebar-close')?.addEventListener('click', () => openMobileMenu(false));
}

async function handleDocumentClick(event) {
  const navLink = event.target.closest('[data-nav]');
  if (navLink && navLink instanceof HTMLAnchorElement) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(navLink.href, window.location.origin);
    if (url.origin === window.location.origin) {
      event.preventDefault();
      navigate(url.pathname);
      return;
    }
  }

  const closeButton = event.target.closest('[data-close-dialog]');
  if (closeButton) {
    document.getElementById(closeButton.dataset.closeDialog)?.close();
    return;
  }

  const choiceButton = event.target.closest('[data-pref-choice] button[data-value]');
  if (choiceButton) {
    event.preventDefault();
    const group = choiceButton.closest('[data-pref-choice]');
    const key = group?.dataset.prefChoice;
    if (key) {
      saveNotificationPreferences({ [key]: choiceButton.dataset.value });
      $$('button', group).forEach((button) => {
        button.setAttribute('aria-checked', String(button === choiceButton));
      });
    }
    return;
  }

  const actionButton = event.target.closest('[data-action]');
  if (!actionButton) return;
  event.preventDefault();
  if (actionButton.disabled) return;
  await handleAction(actionButton.dataset.action, actionButton);
}

async function handleAction(action, element) {
  const id = element.dataset.id;
  switch (action) {
    case 'add-monitor':
      if (guideDialog?.open) guideDialog.close();
      openMonitorDialog();
      break;
    case 'add-public-monitor':
      if (guideDialog?.open) guideDialog.close();
      openMonitorDialog(null, { publish: true });
      break;
    case 'open-public-monitor':
      openPublicMonitor(id);
      break;
    case 'open-public-listings':
      openPublicListings(id);
      break;
    case 'copy-public-monitor':
      await copyPublicMonitor(element);
      break;
    case 'export-monitors':
      await exportMonitors(null, element);
      break;
    case 'export-monitor':
      await exportMonitors(id, element);
      break;
    case 'import-monitors':
      $('#import-monitors-file')?.click();
      break;
    case 'open-guide':
      if (!guideDialog.open) guideDialog.showModal();
      break;
    case 'open-cookie-settings':
      openCookieDialog();
      break;
    case 'copy-text':
      await copyWithFeedback(element, element.dataset.copy || '', {
        title: t('Copié'),
        message: element.dataset.copy || '',
      });
      break;
    case 'vip-sync':
      await syncAdminVip(element);
      break;
    case 'vip-refresh-guilds':
      await refreshAdminVip(element);
      break;
    case 'vip-retry-intent':
      await retryVipMemberIntent(element);
      break;
    case 'vip-select-guild':
      await selectVipGuild(element.dataset.guildId, element);
      break;
    case 'vip-select-role':
      await selectVipRole(element.dataset.roleId, element);
      break;
    case 'vip-reload-roles':
      await loadAdminVipRoles(state.adminVip.selectedGuildId);
      break;
    case 'retry-app':
      window.location.reload();
      break;
    case 'window-minimize':
      window.znkDesktop?.minimizeWindow?.();
      break;
    case 'window-maximize':
      window.znkDesktop?.toggleMaximizeWindow?.();
      break;
    case 'window-close':
      window.znkDesktop?.closeWindow?.();
      break;
    case 'scan-all':
      await scanAll(element);
      break;
    case 'open-account':
      openAccountDialog();
      break;
    case 'open-admin':
      state.accountDialog?.close();
      navigate('/admin');
      break;
    case 'logout':
      openLogoutConfirm();
      break;
    case 'clear-webhook':
      clearWebhookField();
      break;
    case 'add-monitor-link':
      addMonitorLink();
      break;
    case 'remove-monitor-link':
      removeMonitorLink(element.closest('.link-input-row'));
      break;
    case 'export-monitor-links':
      exportMonitorLinks(element);
      break;
    case 'import-monitor-links':
      $('#import-monitor-links-file')?.click();
      break;
    case 'toggle-vip':
      await toggleVip(element);
      break;
    case 'insert-variable':
      insertTemplateVariable(element.dataset.variable);
      break;
    case 'insert-site-link':
      state.templateFocus = 'content';
      insertTemplateVariable('{site}');
      break;
    case 'set-feature-level':
      await setFeatureLevel(element);
      break;
    case 'reset-webhook-template':
      resetWebhookTemplate();
      break;
    case 'refresh-admin':
      await loadAdmin();
      toast({ type: 'success', title: 'Panel actualisé' });
      break;
    case 'persistence-retry':
      await retryPersistence();
      break;
    case 'admin-rescan-all':
      await rescanAllMonitors(element);
      break;
    case 'toggle-favorite':
      await toggleFavorite(element);
      break;
    case 'listings-prev':
      await goToListingPage(state.listingPage - 1);
      break;
    case 'listings-next':
      await goToListingPage(state.listingPage + 1);
      break;
    case 'listings-page': {
      const targetPage = Number.parseInt(element.dataset.page, 10);
      if (Number.isFinite(targetPage)) await goToListingPage(targetPage);
      break;
    }
    case 'toggle-listing-view':
      toggleListingView();
      break;
    case 'feed-category':
      await selectFeedCategory(element.dataset.category || '');
      break;
    case 'reload-listings':
      await loadListings({ reset: true });
      toast({ type: 'success', title: 'Flux actualisé' });
      break;
    case 'clear-facet': {
      const group = element.dataset.facet;
      if (group && Array.isArray(state.listingFilters[group])) {
        state.listingFilters[group] = [];
        element.closest('.facet-menu')?.removeAttribute('open');
        await loadListings({ reset: true });
      }
      break;
    }
    case 'clear-listing-filters':
      state.listingFilters = defaultListingFilters();
      renderRoute();
      await loadListings({ reset: true });
      break;
    case 'scan-monitor':
      await scanMonitor(id, element);
      break;
    case 'test-monitor':
      await testMonitor(id, element);
      break;
    case 'toggle-monitor':
      await toggleMonitor(id, element);
      break;
    case 'duplicate-monitor':
      await duplicateMonitor(element);
      break;
    case 'edit-monitor':
      openMonitorDialog(state.overview?.monitors?.find((monitor) => monitor.id === id));
      break;
    case 'delete-monitor':
      openDeleteConfirm(id);
      break;
    case 'retry-delivery':
      await retryDelivery(id, element);
      break;
    case 'copy-guide-url':
      await copyGuideUrl(element);
      break;
    case 'close-menu':
      openMobileMenu(false);
      break;
    case 'install-app':
      await installApp();
      break;
    case 'enable-push':
      await enablePush(element);
      break;
    case 'disable-push':
      await disablePush();
      break;
    case 'disable-all-push':
      await disablePush({ all: true });
      break;
    case 'test-notification':
      await testNotification(element);
      break;
    case 'test-sound':
      playNotificationSound(
        state.notificationPrefs.soundStyle,
        state.notificationPrefs.volume,
        state.notificationPrefs.customSoundUrl,
      );
      break;
    case 'open-myinstants':
      openMyInstants();
      break;
    case 'use-myinstants-sound':
      await useMyInstantsSound(element);
      break;
    default:
      break;
  }
}

function findMonitor(id) {
  return state.overview?.monitors?.find((monitor) => monitor.id === id) || null;
}

async function scanAll(button) {
  const previous = button.innerHTML;
  let succeeded = false;
  button.disabled = true;
  button.classList.add('is-loading');
  try {
    const data = await api('/api/scan-all', { method: 'POST' });
    succeeded = true;
    if (!data.launched) {
      toast({ title: 'Aucune recherche active', message: 'Ajoutez ou reprenez une recherche.' });
    } else {
      toast({
        type: 'success',
        title: 'Scan lancé',
        message: `${data.launched} recherche${data.launched > 1 ? 's' : ''} en cours d'analyse.`,
      });
    }
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') toast({ type: 'error', title: 'Scan impossible', message: error.message });
  } finally {
    button.innerHTML = previous;
    button.disabled = false;
    button.classList.remove('is-loading');
    if (succeeded) flashButtonState(button, 'success', { duration: 1300 });
    updateChrome();
  }
}

async function rescanAllMonitors(button) {
  setFormLoading(button, true, t('Relance…'));
  let succeeded = false;
  try {
    const data = await api('/api/admin/scan-all', { method: 'POST' });
    succeeded = true;
    toast({
      type: 'success',
      title: 'Recherches relancées',
      message: data.scheduled
        ? `${data.scheduled} recherche${data.scheduled > 1 ? 's' : ''} reprogrammée${data.scheduled > 1 ? 's' : ''}. Le scan démarre immédiatement.`
        : 'Aucune recherche active à relancer.',
    });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Relance impossible', message: error.message });
    }
  } finally {
    setFormLoading(button, false);
    if (succeeded) flashButtonState(button, 'success', { duration: 1400 });
  }
}

async function scanMonitor(id, button) {
  if (!id) return;
  setFormLoading(button, true, 'Scan…');
  try {
    await api(`/api/monitors/${encodeURIComponent(id)}/scan`, { method: 'POST' });
    toast({ type: 'success', title: 'Scan lancé', message: 'Les nouvelles annonces apparaîtront dès que possible.' });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await refreshOverview({ render: true });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') toast({ type: 'error', title: 'Scan impossible', message: error.message });
  } finally {
    setFormLoading(button, false);
  }
}

async function testMonitor(id, button) {
  if (!id) return;
  const monitor = findMonitor(id);
  setFormLoading(button, true, t('Envoi…'));
  let succeeded = false;
  try {
    await api(`/api/monitors/${encodeURIComponent(id)}/test`, { method: 'POST' });
    succeeded = true;
    toast({
      type: 'success',
      title: 'Message de test envoyé',
      message: monitor?.webhookConfigured ? 'Le webhook Discord répond correctement.' : 'Le salon Discord a reçu le message.',
    });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Test impossible', message: error.message });
    }
  } finally {
    setFormLoading(button, false);
    flashButtonState(button, succeeded ? 'success' : 'error', { duration: 1500 });
  }
}

async function toggleMonitor(id, button) {
  const monitor = findMonitor(id);
  if (!monitor) return;
  button.disabled = true;
  try {
    await api(`/api/monitors/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { enabled: !monitor.enabled },
    });
    toast({
      type: 'success',
      title: monitor.enabled ? 'Recherche en pause' : 'Recherche reprise',
      message: monitor.name,
    });
    await refreshOverview({ render: true });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') toast({ type: 'error', title: 'Action impossible', message: error.message });
  } finally {
    button.disabled = false;
  }
}

async function togglePublicMonitor(input) {
  const id = input.dataset.publicMonitor;
  if (!id) return;
  const isPublic = input.checked;
  input.disabled = true;
  try {
    const data = await api(`/api/monitors/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { isPublic },
    });
    const apply = (monitor) =>
      monitor && monitor.id === id ? { ...monitor, ...data.monitor } : monitor;
    if (state.overview?.monitors) state.overview.monitors = state.overview.monitors.map(apply);
    state.monitors = (state.monitors || []).map(apply);
    if (state.overview?.publicMonitors) {
      const others = state.overview.publicMonitors.filter((monitor) => monitor.id !== id);
      state.overview.publicMonitors = isPublic
        ? [
            {
              ...(state.overview.monitors.find((monitor) => monitor.id === id) || data.monitor),
              ownerName:
                state.auth.user?.globalName || state.auth.user?.username || 'Administrateur',
              copyId: null,
            },
            ...others,
          ]
        : others;
    }
    toast({
      type: 'success',
      title: isPublic ? 'Recherche rendue publique' : 'Recherche redevenue privée',
      message: data.monitor?.name || '',
    });
    renderRoute();
    updateChrome();
  } catch (error) {
    input.checked = !isPublic;
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Réglage impossible', message: error.message });
    }
  } finally {
    input.disabled = false;
  }
}

function openDeleteConfirm(id) {
  const monitor = findMonitor(id);
  if (!monitor) return;
  const button = $('#confirm-action');
  button.innerHTML = `<span>${esc(t('Supprimer définitivement'))}</span>`;
  button.className = 'btn btn-danger btn-hold';
  $('#confirm-title').textContent = t('Supprimer cette recherche ?');
  $('#confirm-copy').textContent = `« ${monitor.name} » et ses annonces seront retirées des recherches. Cette action est définitive.`;
  state.confirmAction = async () => {
    await api(`/api/monitors/${encodeURIComponent(id)}`, { method: 'DELETE' });
    toast({ type: 'success', title: t('Recherche supprimée'), message: monitor.name });
    await refreshOverview({ render: true });
  };
  confirmDialog.showModal();
}

function openLogoutConfirm() {
  const button = $('#confirm-action');
  button.innerHTML = `<span>${esc(t('Se déconnecter'))}</span>`;
  button.className = 'btn btn-danger btn-hold';
  $('#confirm-title').textContent = t('Fermer cette session ?');
  $('#confirm-copy').textContent = 'Vous devrez vous reconnecter avec Discord pour revenir sur ZNK COP.';
  state.confirmAction = async () => {
    await api('/api/auth/logout', { method: 'POST' });
    window.location.reload();
  };
  confirmDialog.showModal();
}

async function retryDelivery(id, button) {
  setFormLoading(button, true, 'Envoi…');
  try {
    await api(`/api/deliveries/${encodeURIComponent(id)}/retry`, { method: 'POST' });
    toast({ type: 'success', title: 'Notification remise en file' });
    await loadDeliveries({ skeleton: false, silent: true });
    await refreshOverview({ silent: true });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') toast({ type: 'error', title: 'Nouvel essai impossible', message: error.message });
  } finally {
    setFormLoading(button, false);
  }
}

async function copyGuideUrl(button = null) {
  const value = 'https://www.vinted.fr/catalog?search_text=nike&order=newest';
  await copyWithFeedback(button, value, {
    title: t('Exemple copié'),
    message: t('Remplacez « nike » par votre recherche.'),
  });
}

let mobileOverlayTimer = null;

function openMobileMenu(open) {
  const sidebar = $('#sidebar');
  const overlay = $('#mobile-overlay');
  const toggle = $('#mobile-menu-btn');
  if (!sidebar) return;
  clearTimeout(mobileOverlayTimer);
  sidebar.classList.toggle('is-open', open);
  sidebar.setAttribute('aria-hidden', String(!open && window.matchMedia?.('(max-width: 920px)').matches));
  toggle?.setAttribute('aria-expanded', String(open));
  if (overlay) {
    if (open) {
      overlay.hidden = false;
      requestAnimationFrame(() => overlay.classList.add('is-visible'));
    } else {
      overlay.classList.remove('is-visible');
      mobileOverlayTimer = setTimeout(() => {
        if (!sidebar.classList.contains('is-open')) overlay.hidden = true;
      }, 280);
    }
  }
  document.body.classList.toggle('menu-open', open);
  document.body.style.overflow = open ? 'hidden' : '';
}

function closeMobileMenu() {
  openMobileMenu(false);
}

function updateUrlFeedback() {
  const input = $('#monitor-url');
  const feedback = $('#url-feedback');
  if (!input || !feedback) return;
  const result = analyzeVintedUrl(input.value);
  feedback.classList.toggle('is-valid', Boolean(input.value.trim()) && result.valid);
  feedback.classList.toggle('is-invalid', Boolean(input.value.trim()) && !result.valid);
  feedback.querySelector('span:last-child').textContent = input.value.trim()
    ? result.message
    : 'Recherche, dressing ou marque Vinted';

  if (result.valid && result.suggestion) {
    const name = $('#monitor-name');
    if (!state.editingMonitor && name && (!name.value.trim() || name.value === state.autoName)) {
      name.value = result.suggestion;
      state.autoName = result.suggestion;
    }
  }
}

function updateWebhookHint() {
  const input = $('#monitor-webhook');
  const hint = $('#webhook-hint');
  if (!input || !hint) return;
  if (state.clearWebhook) {
    hint.textContent = 'Le webhook sera retiré à l’enregistrement. Les annonces resteront visibles dans le dashboard.';
    return;
  }
  if (state.editingMonitor?.webhookConfigured && !input.value) {
    hint.textContent = 'Un webhook est déjà configuré. Laissez vide pour le conserver, ou collez une nouvelle URL pour le remplacer.';
  } else {
    hint.textContent =
      'Paramètres du salon → Intégrations → Webhooks. Laissez vide pour consulter les annonces ici uniquement.';
  }
}

function clearWebhookField() {
  if (!state.editingMonitor?.webhookConfigured) return;
  const input = $('#monitor-webhook');
  if (!input) return;
  input.value = '';
  input.placeholder = 'Aucun webhook configuré';
  state.clearWebhook = true;
  const button = $('#clear-webhook-btn');
  if (button) button.hidden = true;
  updateWebhookHint();
}

function linkRow(value = '', index = 0) {
  const row = document.createElement('div');
  row.className = 'text-field text-field-lg link-input-row';
  row.innerHTML = `
    <span class="input-icon"><svg class="icon"><use href="#i-link"></use></svg></span>
    <input
      class="monitor-link-input"
      ${index === 0 ? 'id="monitor-url"' : ''}
      name="url${index || ''}"
      type="url"
      inputmode="url"
      autocomplete="off"
      spellcheck="false"
      placeholder="${index === 0 ? 'https://www.vinted.fr/catalog?search_text=...' : 'Un autre lien Vinted…'}"
    />
    <button type="button" class="icon-btn mini link-remove" data-action="remove-monitor-link" aria-label="Retirer ce lien" hidden>
      <svg class="icon"><use href="#i-x"></use></svg>
    </button>
  `;
  row.querySelector('input').value = value;
  return row;
}

function setMonitorLinks(values = ['']) {
  const container = $('#monitor-links');
  if (!container) return;
  const list = values.length ? values : [''];
  container.innerHTML = '';
  list.forEach((value, index) => container.appendChild(linkRow(value, index)));
  syncLinkControls();
}

function getMonitorLinkValues() {
  return $$('#monitor-links .monitor-link-input').map((input) => input.value.trim());
}

function maxMonitorLinksForForm() {
  const rankLimit = Number(state.access?.limits?.maxMonitorLinks);
  const allowed = Number.isFinite(rankLimit) && rankLimit > 0 ? rankLimit : 1;
  return state.access?.multipleLinks === false ? Math.min(1, allowed) : allowed;
}

function syncLinkControls() {
  const inputs = $$('#monitor-links .monitor-link-input');
  inputs.forEach((input) => {
    const remove = input.closest('.link-input-row')?.querySelector('.link-remove');
    if (remove) remove.hidden = inputs.length <= 1;
  });
  const add = $('#add-monitor-link');
  const multiLevel = state.access?.features?.multiple_links?.level;
  const multiAllowed = state.access?.multipleLinks !== false;
  const maxLinks = maxMonitorLinksForForm();
  const atLimit = inputs.length >= maxLinks;
  if (add) {
    add.disabled = atLimit;
    add.title = atLimit
      ? getLanguage() === 'en'
        ? `Your plan allows ${maxLinks} link${maxLinks > 1 ? 's' : ''} per search.`
        : `Votre niveau autorise ${maxLinks} lien${maxLinks > 1 ? 's' : ''} par recherche.`
      : 'Ajouter un autre lien Vinted';
  }
  const vip = $('#multi-link-vip');
  if (vip) {
    vip.hidden = multiAllowed;
    vip.textContent = multiLevel === 'admin' ? 'ADMIN' : 'VIP';
  }
  const hint = $('#multi-link-hint');
  if (hint) {
    if (!multiAllowed) {
      hint.textContent = t(
        multiLevel === 'admin'
          ? 'Les liens supplémentaires sont réservés au compte administrateur. Vous pouvez conserver les liens déjà configurés.'
          : 'Les liens supplémentaires sont réservés aux comptes VIP. Vous pouvez conserver les liens déjà configurés.',
      );
    } else {
      hint.textContent =
        getLanguage() === 'en'
          ? `Up to ${maxLinks} link${maxLinks > 1 ? 's' : ''} per search, depending on your plan.`
          : `Jusqu’à ${maxLinks} lien${maxLinks > 1 ? 's' : ''} par recherche selon votre niveau.`;
    }
  }
}

function addMonitorLink() {
  const inputs = $$('#monitor-links .monitor-link-input');
  const maxLinks = maxMonitorLinksForForm();
  if (inputs.length >= maxLinks) {
    toast({
      type: 'error',
      title: t('Limite de liens atteinte'),
      message:
        getLanguage() === 'en'
          ? `Your plan allows ${maxLinks} link${maxLinks > 1 ? 's' : ''} per search.`
          : `Votre niveau autorise ${maxLinks} lien${maxLinks > 1 ? 's' : ''} par recherche.`,
    });
    return;
  }
  setMonitorLinks([...inputs.map((input) => input.value), '']);
  const nextInputs = $$('#monitor-links .monitor-link-input');
  nextInputs[nextInputs.length - 1]?.focus();
}

function removeMonitorLink(row) {
  if (!row) return;
  const inputs = $$('#monitor-links .monitor-link-input');
  const index = inputs.findIndex((input) => row.contains(input));
  if (index < 0 || inputs.length <= 1) return;
  const values = inputs.map((input) => input.value);
  values.splice(index, 1);
  setMonitorLinks(values);
  updateUrlFeedback();
}

function monitorLinkFileName() {
  const date = new Date().toISOString().slice(0, 10);
  const name = state.editingMonitor?.name || $('#monitor-name')?.value?.trim() || 'recherche';
  const slug = String(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `znk-cop-liens-${slug || 'recherche'}-${date}.txt`;
}

function exportMonitorLinks(button) {
  const values = getMonitorLinkValues().filter(Boolean);
  if (!values.length) {
    toast({ type: 'info', title: t('Aucun lien à télécharger.') });
    return;
  }
  const content = linksToText(values);
  const filename = monitorLinkFileName();
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast({
    type: 'success',
    title: t('Liens téléchargés'),
    message: `${values.length} ${t(values.length === 1 ? 'lien' : 'liens')} · ${filename}`,
  });
  if (button) flashButtonState(button, 'success', { duration: 1200 });
}

async function importMonitorLinksFile(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (file.size > 256 * 1024) {
    toast({
      type: 'error',
      title: t('Import de liens impossible'),
      message: t('Fichier trop volumineux (256 Ko maximum).'),
    });
    return;
  }
  let text = '';
  try {
    text = await file.text();
  } catch {
    toast({ type: 'error', title: t('Import de liens impossible'), message: t('Lecture du fichier impossible.') });
    return;
  }
  const lines = parseLinksText(text);
  if (!lines.length) {
    toast({
      type: 'error',
      title: t('Import de liens impossible'),
      message: t('Aucun lien trouvé dans le fichier.'),
    });
    return;
  }
  const valid = [];
  const seen = new Set();
  let invalid = 0;
  for (const line of lines) {
    if (!analyzeVintedUrl(line).valid) {
      invalid += 1;
      continue;
    }
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push(line);
  }
  if (!valid.length) {
    toast({
      type: 'error',
      title: t('Import de liens impossible'),
      message: t('Aucun lien Vinted valide dans le fichier.'),
    });
    return;
  }
  const maxLinks = maxMonitorLinksForForm();
  const existingLinks = state.editingMonitor?.links?.length || 0;
  if (valid.length > maxLinks && !(state.editingMonitor && valid.length <= existingLinks)) {
    toast({
      type: 'error',
      title: t('Limite de liens atteinte'),
      message:
        getLanguage() === 'en'
          ? `Your plan allows ${maxLinks} link${maxLinks > 1 ? 's' : ''} per search.`
          : `Votre niveau autorise ${maxLinks} lien${maxLinks > 1 ? 's' : ''} par recherche.`,
    });
    return;
  }
  setMonitorLinks(valid);
  state.autoName = '';
  setFormError('');
  updateUrlFeedback();
  const parts = [`${valid.length} ${t(valid.length === 1 ? 'lien importé' : 'liens importés')}`];
  if (invalid) parts.push(`${invalid} ${t(invalid === 1 ? 'lien ignoré' : 'liens ignorés')}`);
  toast({ type: 'success', title: t('Liens importés'), message: parts.join(' · '), duration: 5500 });
  $$('#monitor-links .monitor-link-input')[0]?.focus();
}

function allowedIntervalFor(monitor = null) {
  if (monitor?.intervalSeconds) return monitor.intervalSeconds;
  const access = state.access?.intervals || {};
  return [5, 60, 120, 300, 900, 1800].find((value) => access[value] !== false) || 300;
}

function isAdminAccount() {
  return Boolean(state.auth.user?.isAdmin || state.access?.isAdmin);
}

function intervalInputValue() {
  const raw = $('#monitor-interval')?.value?.trim();
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function updateIntervalHint() {
  const hint = $('#interval-hint');
  if (!hint) return;
  const value = intervalInputValue();
  const admin = isAdminAccount();
  const minimum = admin ? ADMIN_MIN_INTERVAL_SECONDS : MIN_INTERVAL_SECONDS;
  const defaultHint = admin
    ? 'Tapez un délai entre 2 et 3600 secondes. Le scan à 2 secondes est disponible pour les administrateurs.'
    : 'Tapez un délai entre 5 et 3600 secondes. Vinted peut limiter les requêtes.';
  if (value === null) {
    hint.textContent = t(defaultHint);
    hint.classList.remove('is-error');
    return;
  }
  if (!admin && value >= ADMIN_MIN_INTERVAL_SECONDS && value < MIN_INTERVAL_SECONDS) {
    hint.textContent = t('Le scan à 2 secondes est réservé au compte administrateur.');
    hint.classList.add('is-error');
    return;
  }
  if (value < minimum || value > MAX_INTERVAL_SECONDS) {
    hint.textContent = t(
      admin
        ? 'Le délai doit être compris entre 2 et 3600 secondes.'
        : 'Le délai doit être compris entre 5 et 3600 secondes.',
    );
    hint.classList.add('is-error');
    return;
  }
  const key = intervalFeatureKey(value);
  const feature = key ? state.access?.features?.[key] : null;
  if (feature && feature.allowed === false) {
    hint.textContent = t(
      feature.level === 'admin'
        ? 'Ce délai est réservé au compte administrateur.'
        : 'Ce délai est réservé aux comptes VIP.',
    );
    hint.classList.add('is-error');
    return;
  }
  hint.textContent = t(defaultHint);
  hint.classList.remove('is-error');
}

function allowedAgeFor(monitor = null) {
  if (monitor) return Number(monitor.maxAgeHours ?? -1);
  const access = state.access?.ages || {};
  return Number([-1, 1, 6, 24, 72, 168, 720, 0].find((value) => access[value] !== false) ?? 0);
}

function openMonitorDialog(monitor = null, { publish = false } = {}) {
  const publicMode = Boolean(!monitor && publish);
  if (!monitor && !publicMode) {
    const maxMonitors = Number(state.access?.limits?.maxMonitors);
    const used = state.overview?.monitors?.length || 0;
    if (Number.isFinite(maxMonitors) && maxMonitors > 0 && used >= maxMonitors) {
      toast({
        type: 'error',
        title: t('Limite de recherches atteinte'),
        message:
          getLanguage() === 'en'
            ? `Your plan allows ${maxMonitors} search${maxMonitors > 1 ? 'es' : ''}.`
            : `Votre niveau autorise ${maxMonitors} recherche${maxMonitors > 1 ? 's' : ''}.`,
      });
      return;
    }
  }
  document.getElementById('public-dialog')?.close();
  state.editingMonitor = monitor || null;
  state.publicMode = publicMode;
  state.clearWebhook = false;
  state.webhookWasConfigured = Boolean(monitor?.webhookConfigured);
  state.sourceIsDiscord = Boolean(monitor?.discordConfigured);
  state.autoName = '';
  monitorForm.reset();
  setFormError('');
  monitorForm.querySelector('.modal-head h2').textContent = publicMode
    ? 'Nouvelle recherche publique'
    : monitor
      ? 'Modifier la recherche'
      : 'Ajouter une recherche';
  $('#monitor-dialog-eyebrow').textContent = publicMode
    ? 'Recherche publique'
    : monitor
      ? 'Réglages de la recherche'
      : 'Nouvelle recherche';
  $('#monitor-dialog-subtitle').textContent = publicMode
    ? 'Créez une recherche publiée directement dans la section Publiques.'
    : monitor
      ? 'Ajustez la fréquence, les notifications ou les filtres de cette recherche.'
      : "Collez un lien Vinted. ZNK COP s'occupe du reste.";
  $('#monitor-submit-label').textContent = publicMode
    ? 'Publier la recherche'
    : monitor
      ? 'Enregistrer les modifications'
      : 'Lancer la recherche';
  $('#monitor-id').value = monitor?.id || '';
  setMonitorLinks(monitor?.links?.length ? monitor.links.map((link) => link.url) : [monitor?.url || '']);
  $('#monitor-name').value = monitor?.name || '';
  $('#monitor-notify').checked = monitor ? monitor.notify : state.access?.discordAlerts !== false;
  $('#monitor-notify').disabled = state.access?.discordAlerts === false;
  $('#monitor-webhook').value = '';
  $('#monitor-webhook').placeholder = monitor?.webhookConfigured
    ? `Webhook configuré (${monitor.webhookHint || '••••'}) — laisser vide pour conserver`
    : 'https://discord.com/api/webhooks/...';
  $('#clear-webhook-btn').hidden = !monitor?.webhookConfigured;
  $('#discord-channel-banner').hidden = !monitor?.discordConfigured;
  state.selectedInterval = allowedIntervalFor(monitor);
  const intervalInput = $('#monitor-interval');
  if (intervalInput) {
    intervalInput.min = String(isAdminAccount() ? ADMIN_MIN_INTERVAL_SECONDS : MIN_INTERVAL_SECONDS);
    intervalInput.value = String(state.selectedInterval);
  }
  $$('#interval-segmented button').forEach((button) => {
    const seconds = Number(button.dataset.interval);
    const key = INTERVAL_FEATURE[seconds];
    const allowed = !key || state.access?.features?.[key]?.allowed !== false;
    button.setAttribute('aria-checked', String(seconds === state.selectedInterval));
    button.disabled = !allowed;
    button.classList.toggle('is-vip-locked', !allowed);
    button.title = allowed
      ? ''
      : t(
          state.access?.features?.[key]?.level === 'admin'
            ? 'Fonctionnalité réservée au compte administrateur'
            : 'Fonctionnalité réservée aux comptes VIP',
        );
  });
  updateIntervalHint();
  const maxAge = $('#monitor-max-age');
  if (maxAge) {
    const value = String(allowedAgeFor(monitor));
    maxAge.value = [...maxAge.options].some((option) => option.value === value) ? value : '0';
    [...maxAge.options].forEach((option) => {
      const key = AGE_FEATURE[option.value];
      option.disabled = Boolean(key) && state.access?.ages?.[option.value] === false;
    });
  }
  const publicBanner = $('#monitor-public-banner');
  if (publicBanner) publicBanner.hidden = !(publicMode || monitor?.isPublic);
  const filtersAllowed = state.access?.filters !== false;
  $$('#filters-details input').forEach((input) => {
    input.disabled = !filtersAllowed;
  });
  const filtersDetails = $('#filters-details');
  if (filtersDetails) {
    filtersDetails.classList.toggle('is-vip-locked', !filtersAllowed);
    filtersDetails.title = filtersAllowed ? '' : `Les filtres avancés — ${featureLockText('filters')}`;
  }
  syncLinkControls();

  const filters = monitor?.filters || {};
  $('#filter-include').value = (filters.include || []).join(', ');
  $('#filter-exclude').value = (filters.exclude || []).join(', ');
  $('#filter-min').value = filters.minPrice ?? '';
  $('#filter-max').value = filters.maxPrice ?? '';
  const excludedTypes = new Set(Array.isArray(filters.excludedTypes) ? filters.excludedTypes : []);
  $$('#filter-banned-types input').forEach((input) => {
    input.checked = excludedTypes.has(input.value);
  });
  $('#filters-details').open = Boolean(
    filters.include?.length ||
      filters.exclude?.length ||
      excludedTypes.size ||
      filters.minPrice !== null ||
      filters.maxPrice !== null,
  );
  updateWebhookHint();
  updateUrlFeedback();
  if (monitor) {
    $('#url-feedback').classList.add('is-valid');
    $('#url-feedback').querySelector('span:last-child').textContent = 'Lien Vinted reconnu';
    state.autoName = '';
  }

  monitorDialog.showModal();
  setTimeout(() => {
    ($('#monitor-url').value ? $('#monitor-name') : $('#monitor-url'))?.focus();
  }, 90);
}

function openPublicListings(id) {
  const monitor = (state.overview?.publicMonitors || []).find((item) => item.id === id);
  if (!monitor) return;
  $('#public-dialog')?.close();
  state.listingFilters = defaultListingFilters(id);
  state.listingItems = [];
  state.listingTotal = 0;
  state.listingLoaded = false;
  navigate('/annonces');
}

function openPublicMonitor(id) {
  const monitor = (state.overview?.publicMonitors || []).find((item) => item.id === id);
  const dialog = $('#public-dialog');
  if (!monitor || !dialog) return;

  const title = $('#public-dialog-title');
  const subtitle = $('#public-dialog-subtitle');
  const body = $('#public-detail');
  if (title) title.textContent = monitor.name;
  if (subtitle) {
    subtitle.textContent = `${t('Recherche publique')} · ${t('Publiée par')} ${monitor.ownerName || t('Administrateur')}`;
  }
  if (body) body.innerHTML = renderPublicDetail(monitor);

  const action = $('#public-detail-action');
  if (action) {
    action.disabled = false;
    action.dataset.id = monitor.id;
    if (monitor.canManage) {
      action.dataset.action = 'edit-monitor';
      action.innerHTML = `${ICON('edit')}<span>${esc(t('Modifier la recherche'))}</span>`;
    } else if (monitor.copyId) {
      action.dataset.action = 'edit-monitor';
      action.dataset.id = monitor.copyId;
      action.innerHTML = `${ICON('heart')}<span>${esc(t('Modifier'))}</span>`;
    } else {
      action.dataset.action = 'copy-public-monitor';
      action.innerHTML = `${ICON('plus')}<span>${esc(t('Ajouter à mes recherches'))}</span>`;
    }
  }

  if (!dialog.open) dialog.showModal();
}

async function copyPublicMonitor(button) {
  const id = button.dataset.id;
  if (!id) return;
  const dialog = $('#public-dialog');
  button.disabled = true;
  try {
    const data = await api(`/api/public/monitors/${encodeURIComponent(id)}/copy`, { method: 'POST' });
    dialog?.close();
    toast({
      type: 'success',
      title: data.created ? t('Recherche ajoutée à vos recherches') : t('Recherche déjà dans vos recherches'),
      message: data.created
        ? t('Personnalisez-la et ajoutez votre webhook Discord.')
        : data.monitor?.name || '',
    });
    await loadOverviewData();
    renderRoute();
    const copy = state.overview?.monitors?.find((monitor) => monitor.id === data.monitor?.id) || data.monitor;
    if (copy) openMonitorDialog(copy);
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: t('Ajout impossible'), message: error.message });
    }
  } finally {
    button.disabled = false;
  }
}

async function duplicateMonitor(button) {
  const id = button.dataset.id;
  const source = findMonitor(id);
  if (!source) return;
  const previous = button.innerHTML;
  button.disabled = true;
  button.classList.add('is-loading');
  try {
    const suffix = getLanguage() === 'en' ? 'copy' : 'copie';
    const data = await api(`/api/monitors/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
      body: { name: `${source.name} (${suffix})` },
    });
    toast({
      type: 'success',
      title: t('Recherche dupliquée'),
      message: t('La copie est privée et ses notifications sont désactivées. Personnalisez-la puis ajoutez votre webhook Discord.'),
    });
    await loadOverviewData();
    renderRoute();
    const copy = findMonitor(data.monitor?.id) || data.monitor;
    if (copy) openMonitorDialog(copy);
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: t('Duplication impossible'), message: error.message });
    }
  } finally {
    button.innerHTML = previous;
    button.disabled = false;
    button.classList.remove('is-loading');
  }
}

function exportFileName(name = '') {
  const date = new Date().toISOString().slice(0, 10);
  const slug = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug ? `znk-cop-${slug}-${date}.json` : `znk-cop-recherches-${date}.json`;
}

async function exportMonitors(id, button) {
  const monitor = id ? findMonitor(id) : null;
  const previous = button.innerHTML;
  button.disabled = true;
  button.classList.add('is-loading');
  try {
    const data = await api(id ? `/api/monitors/${encodeURIComponent(id)}/export` : '/api/monitors/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFileName(monitor?.name);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast({
      type: 'success',
      title: t(id ? 'Recherche exportée' : 'Recherches exportées'),
      message: link.download,
    });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: t('Export impossible'), message: error.message });
    }
  } finally {
    button.disabled = false;
    button.classList.remove('is-loading');
    button.innerHTML = previous;
  }
}

async function importMonitorsFile(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (file.size > 256 * 1024) {
    toast({ type: 'error', title: t('Import impossible'), message: t('Fichier trop volumineux (256 Ko maximum).') });
    return;
  }

  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    toast({ type: 'error', title: t('Import impossible'), message: t('Fichier JSON invalide.') });
    return;
  }

  try {
    const data = await api('/api/monitors/import', { method: 'POST', body: payload });
    const imported = data.imported || [];
    const skipped = data.skipped || [];
    const parts = [];
    if (imported.length) {
      parts.push(`${imported.length} ${t(imported.length === 1 ? 'recherche importée' : 'recherches importées')}`);
    }
    if (skipped.length) {
      parts.push(`${skipped.length} ${t(skipped.length === 1 ? 'recherche ignorée' : 'recherches ignorées')}`);
    }
    toast({
      type: imported.length ? 'success' : 'info',
      title: imported.length ? t('Recherches importées') : t('Aucune recherche importée'),
      message: parts.join(' · '),
      duration: 6000,
    });
    if (imported.length) await refreshOverview({ render: true });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: t('Import impossible'), message: error.message });
    }
  }
}

function parseList(value) {
  return String(value || '')
    .split(',')
    .map((term) => term.trim())
    .filter(Boolean)
    .slice(0, 12);
}

async function submitMonitor(event) {
  event.preventDefault();
  setFormError('');
  const submit = $('#monitor-submit');
  const editing = state.editingMonitor;
  const publicMode = Boolean(state.publicMode && !editing);
  const urls = [...new Set(getMonitorLinkValues().filter(Boolean))];
  const name = $('#monitor-name').value.trim();
  const webhook = $('#monitor-webhook').value.trim();
  const notify = $('#monitor-notify').checked;
  const include = parseList($('#filter-include').value);
  const exclude = parseList($('#filter-exclude').value);
  const excludedTypes = $$('#filter-banned-types input:checked').map((input) => input.value);
  const minRaw = $('#filter-min').value;
  const maxRaw = $('#filter-max').value;
  const minPrice = minRaw === '' ? null : Number(minRaw);
  const maxPrice = maxRaw === '' ? null : Number(maxRaw);

  if (!urls.length) {
    setFormError('Ajoutez au moins un lien Vinted.');
    $('#monitor-url')?.focus();
    return;
  }
  const maxLinks = maxMonitorLinksForForm();
  const existingLinks = editing?.links?.length || 0;
  if (urls.length > maxLinks && !(editing && urls.length <= existingLinks)) {
    setFormError(
      getLanguage() === 'en'
        ? `Your plan allows ${maxLinks} link${maxLinks > 1 ? 's' : ''} per search.`
        : `Votre niveau autorise ${maxLinks} lien${maxLinks > 1 ? 's' : ''} par recherche.`,
    );
    return;
  }
  const intervalSeconds = intervalInputValue();
  const adminAccount = isAdminAccount();
  const minimumInterval = adminAccount ? ADMIN_MIN_INTERVAL_SECONDS : MIN_INTERVAL_SECONDS;
  if (
    !adminAccount &&
    intervalSeconds !== null &&
    intervalSeconds >= ADMIN_MIN_INTERVAL_SECONDS &&
    intervalSeconds < MIN_INTERVAL_SECONDS
  ) {
    setFormError(t('Le scan à 2 secondes est réservé au compte administrateur.'));
    $('#monitor-interval')?.focus();
    return;
  }
  if (
    intervalSeconds === null ||
    intervalSeconds < minimumInterval ||
    intervalSeconds > MAX_INTERVAL_SECONDS
  ) {
    setFormError(
      t(
        adminAccount
          ? 'Le délai doit être compris entre 2 et 3600 secondes.'
          : 'Le délai doit être compris entre 5 et 3600 secondes.',
      ),
    );
    $('#monitor-interval')?.focus();
    return;
  }
  const intervalKey = intervalFeatureKey(intervalSeconds);
  const intervalLocked = Boolean(intervalKey) && state.access?.features?.[intervalKey]?.allowed === false;
  const intervalUnchanged = Boolean(editing) && Number(editing.intervalSeconds) === intervalSeconds;
  if (intervalLocked && !intervalUnchanged) {
    setFormError(
      t(
        state.access?.features?.[intervalKey]?.level === 'admin'
          ? 'Ce délai est réservé au compte administrateur.'
          : 'Ce délai est réservé aux comptes VIP.',
      ),
    );
    $('#monitor-interval')?.focus();
    return;
  }
  state.selectedInterval = intervalSeconds;
  let suggestion = 'Recherche Vinted';
  for (let index = 0; index < urls.length; index += 1) {
    const analysis = analyzeVintedUrl(urls[index]);
    if (!analysis.valid) {
      setFormError(urls.length > 1 ? `Lien ${index + 1} : ${analysis.message}` : analysis.message);
      $$('#monitor-links .monitor-link-input')[index]?.focus();
      return;
    }
    if (index === 0) suggestion = analysis.suggestion;
  }
  if (webhook && !/^https:\/\/(canary\.|ptb\.)?discord(app)?\.com\/api\/webhooks\/\d+\/[\w.-]+$/.test(webhook)) {
    setFormError('Le webhook Discord n’est pas valide. Vérifiez l’URL copiée.');
    $('#monitor-webhook')?.focus();
    return;
  }
  if (minPrice !== null && (!Number.isFinite(minPrice) || minPrice < 0)) {
    setFormError('Le prix minimum est invalide.');
    return;
  }
  if (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice < 0)) {
    setFormError('Le prix maximum est invalide.');
    return;
  }
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    setFormError('Le prix minimum doit être inférieur au prix maximum.');
    return;
  }

  const payload = {
    urls,
    name: name || suggestion,
    intervalSeconds: state.selectedInterval,
    maxAgeHours: Number($('#monitor-max-age')?.value) || 0,
    notify,
    filters: { include, exclude, excludedTypes, minPrice, maxPrice },
  };
  if (publicMode) payload.isPublic = true;
  if (webhook) payload.webhookUrl = webhook;
  if (editing && state.clearWebhook) payload.webhookUrl = '';

  setFormLoading(submit, true, editing ? 'Enregistrement…' : 'Création…');
  try {
    if (editing) {
      await api(`/api/monitors/${encodeURIComponent(editing.id)}`, { method: 'PATCH', body: payload });
      toast({ type: 'success', title: 'Recherche mise à jour', message: payload.name });
    } else {
      const data = await api('/api/monitors', { method: 'POST', body: payload });
      const countBefore = state.overview?.stats?.totalMonitors || 0;
      toast({
        type: 'success',
        title: publicMode ? t('Recherche publique publiée') : 'Recherche créée',
        message: publicMode
          ? t('Elle est maintenant visible dans la section Publiques.')
          : 'Analyse initiale lancée. Les prochaines annonces déclencheront vos notifications.',
      });
      if (!publicMode && countBefore === 0 && state.route !== '/publiques') navigate('/recherches');
      else updateChrome();
      void data;
    }
    monitorDialog.close();
    await loadOverviewData();
    if (publicMode && state.route !== '/publiques') navigate('/publiques');
    else renderRoute();
    if (state.route === '/notifications') void loadDeliveries({ skeleton: false, silent: true });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') setFormError(error.message);
  } finally {
    setFormLoading(submit, false);
  }
}

async function retryPersistence() {
  try {
    const data = await api('/api/admin/persistence/retry', { method: 'POST' });
    await loadAdmin();
    const status = data?.persistence;
    if (status?.ready && !status?.lastError) {
      toast({ type: 'success', title: 'Connexion Supabase rétablie' });
    } else {
      toast({
        type: 'error',
        title: 'Connexion Supabase impossible',
        message: status?.lastError || 'Vérifiez SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY.',
      });
    }
  } catch (error) {
    toast({
      type: 'error',
      title: 'Connexion Supabase impossible',
      message: error.message || '',
    });
  }
}

async function loadAdmin() {
  if (state.route !== '/admin') return;
  state.adminLoading = true;
  if (!state.admin) renderRoute();
  const vipPromise = loadAdminVipConfig({ silent: Boolean(state.adminVip.loaded) });
  try {
    const data = await api('/api/admin/overview');
    state.admin = data;
    state.adminLoading = false;
    await loadAdminUsers({ search: state.adminSearch, silent: true });
    if (state.route === '/admin') renderRoute();
  } catch (error) {
    state.adminLoading = false;
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Panel admin indisponible', message: error.message });
      if (state.route === '/admin') renderRoute();
    }
  }
  await vipPromise;
}

async function loadAdminVipConfig({ silent = false } = {}) {
  const vip = state.adminVip;
  if (!silent || !vip.loaded) {
    vip.loading = true;
    vip.error = '';
    if (state.route === '/admin') renderAdminVipPanel();
  }
  try {
    const data = await api('/api/admin/discord/guilds');
    const previousGuild = vip.selectedGuildId;
    vip.loading = false;
    vip.loaded = true;
    vip.configured = Boolean(data.configured);
    vip.ready = Boolean(data.ready);
    vip.bot = data.bot || null;
    vip.inviteUrl = data.inviteUrl || '';
    vip.guilds = Array.isArray(data.guilds) ? data.guilds : [];
    vip.error = data.error || '';
    vip.memberIntent = Boolean(data.memberIntent);
    vip.memberIntentBlocked = Boolean(data.memberIntentBlocked);
    vip.selectedGuildId = data.selectedGuildId || '';
    vip.roleId = data.roleId || '';
    if (state.admin?.vipSync) {
      state.admin.vipSync = {
        ...state.admin.vipSync,
        memberIntent: vip.memberIntent,
        memberIntentBlocked: vip.memberIntentBlocked,
      };
    }
    if (previousGuild !== vip.selectedGuildId) {
      vip.roles = [];
      vip.rolesError = '';
      vip.roleSearch = '';
    }
    if (state.route === '/admin') renderAdminVipPanel();
    if (vip.selectedGuildId) {
      await loadAdminVipRoles(vip.selectedGuildId, { silent: Boolean(vip.roles.length) });
    }
  } catch (error) {
    vip.loading = false;
    vip.loaded = true;
    vip.error = error.message || 'Liste des serveurs Discord indisponible.';
    if (state.route === '/admin') renderAdminVipPanel();
    if (!silent && error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: t('Serveurs Discord indisponibles'), message: error.message });
    }
  }
}

async function loadAdminVipRoles(guildId, { silent = false } = {}) {
  const vip = state.adminVip;
  if (!guildId) return;
  vip.rolesRequest = (vip.rolesRequest || 0) + 1;
  const requestId = vip.rolesRequest;
  const sameGuild = vip.rolesGuildId === guildId && vip.roles.length > 0;
  if (!silent || !sameGuild) {
    vip.rolesGuildId = guildId;
    vip.roles = [];
    vip.rolesError = '';
    vip.rolesLoading = true;
    if (state.route === '/admin') renderAdminVipPanel();
  } else {
    vip.rolesLoading = true;
  }
  try {
    const data = await api(`/api/admin/discord/guilds/${encodeURIComponent(guildId)}/roles`);
    if (vip.rolesRequest !== requestId || String(vip.selectedGuildId) !== String(guildId)) return;
    vip.roles = Array.isArray(data.roles) ? data.roles : [];
    vip.rolesLoading = false;
    vip.rolesError = '';
    vip.rolesGuildId = guildId;
    vip.roleId = data.selectedRoleId || '';
    if (state.route === '/admin') renderAdminVipPanel();
  } catch (error) {
    if (vip.rolesRequest !== requestId || String(vip.selectedGuildId) !== String(guildId)) return;
    vip.roles = [];
    vip.rolesLoading = false;
    vip.rolesError = error.message || 'Liste des rôles Discord indisponible.';
    if (state.route === '/admin') renderAdminVipPanel();
  }
}

async function refreshAdminVip() {
  await loadAdminVipConfig({ silent: false });
  const count = state.adminVip.guilds.length;
  if (state.route === '/admin' && !state.adminVip.error) {
    toast({
      type: 'success',
      title: t('Serveurs Discord actualisés'),
      message: count
        ? `${formatNumber(count)} ${t(count > 1 ? 'serveurs avec le bot' : 'serveur avec le bot')}`
        : t('Invitez le bot sur un serveur pour commencer.'),
    });
  }
}

async function retryVipMemberIntent(button) {
  if (!button || button.disabled) return;
  setFormLoading(button, true, t('Reconnexion…'));
  let succeeded = false;
  try {
    const data = await api('/api/admin/discord/member-intent/retry', { method: 'POST' });
    const vip = state.adminVip;
    vip.memberIntent = Boolean(data.active);
    vip.memberIntentBlocked = Boolean(data.blocked);
    vip.ready = Boolean(data.ready);
    if (state.admin?.vipSync) {
      state.admin.vipSync = {
        ...state.admin.vipSync,
        memberIntent: vip.memberIntent,
        memberIntentBlocked: vip.memberIntentBlocked,
      };
    }
    setFormLoading(button, false);
    succeeded = true;
    if (state.route === '/admin') renderAdminVipPanel();
    if (data.active) {
      toast({
        type: 'success',
        title: t('Mise à jour instantanée activée'),
        message: t('Le VIP est accordé ou retiré dès que le rôle Discord change.'),
      });
      await loadAdminVipConfig({ silent: true });
    } else {
      toast({
        type: 'error',
        title: t('Mise à jour instantanée indisponible'),
        message: t('Activez « Server Members Intent » dans le portail développeur Discord, puis réessayez.'),
      });
    }
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: t('Reconnexion impossible'), message: error.message });
    }
  } finally {
    if (!succeeded) setFormLoading(button, false);
  }
}

async function selectVipGuild(guildId) {
  const vip = state.adminVip;
  if (!guildId || vip.savingGuild || vip.savingRole) return;
  const guild = (vip.guilds || []).find((entry) => String(entry.id) === String(guildId));
  const changed = String(vip.selectedGuildId) !== String(guildId);
  vip.savingGuild = true;
  vip.error = '';
  if (state.route === '/admin') renderAdminVipPanel();
  try {
    const data = await api('/api/admin/vip-config', { method: 'PUT', body: { guildId } });
    if (state.admin) state.admin.vipSync = data.vipSync || state.admin.vipSync;
    if (data.config) {
      vip.selectedGuildId = data.config.guildId || '';
      vip.roleId = data.config.roleId || '';
    }
    vip.savingGuild = false;
    if (changed) {
      vip.roles = [];
      vip.rolesError = '';
      vip.roleSearch = '';
      vip.rolesGuildId = '';
    }
    if (state.route === '/admin') renderAdminVipPanel();
    if (state.route === '/admin') {
      toast({
        type: 'success',
        title: t('Serveur enregistré'),
        message: `${guild?.name || data.config?.guildId || guildId}${
          data.config?.roleId ? '' : ` · ${t('Cliquez maintenant sur le rôle VIP ci-dessous.')}`
        }`,
      });
    }
    await loadAdminVipRoles(guildId);
  } catch (error) {
    vip.savingGuild = false;
    if (state.route === '/admin') renderAdminVipPanel();
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: t('Enregistrement impossible'), message: error.message });
    }
  }
}

async function selectVipRole(roleId) {
  const vip = state.adminVip;
  if (!roleId || vip.savingRole || vip.savingGuild) return;
  if (!vip.selectedGuildId) {
    toast({ type: 'error', title: t('Choisissez d’abord un serveur'), message: t('Cliquez sur le serveur à surveiller avant de choisir le rôle VIP.') });
    return;
  }
  const role = (vip.roles || []).find((entry) => String(entry.id) === String(roleId));
  const alreadySelected = String(vip.roleId) === String(roleId);
  vip.savingRole = true;
  if (state.route === '/admin') renderAdminVipPanel();
  try {
    const data = await api('/api/admin/vip-config', {
      method: 'PUT',
      body: { guildId: vip.selectedGuildId, roleId },
    });
    if (state.admin) state.admin.vipSync = data.vipSync || state.admin.vipSync;
    if (data.config) {
      vip.selectedGuildId = data.config.guildId || vip.selectedGuildId;
      vip.roleId = data.config.roleId || '';
    }
    vip.savingRole = false;
    if (state.route === '/admin') renderAdminVipPanel();
    toast({
      type: 'success',
      title: t('Rôle VIP enregistré'),
      message: `${role?.name ? `@${role.name}` : roleId} · ${
        data.syncScheduled
          ? t('Les comptes sont resynchronisés automatiquement.')
          : t('Le rôle VIP est prêt.')
      }`,
    });
    if (alreadySelected) return;
    window.setTimeout(() => {
      if (state.route === '/admin' && state.admin) {
        void loadAdminUsers({ silent: true });
        void refreshAdminStats();
      }
    }, 2200);
  } catch (error) {
    vip.savingRole = false;
    if (state.route === '/admin') renderAdminVipPanel();
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: t('Enregistrement impossible'), message: error.message });
    }
  }
}

async function refreshAdminStats() {
  if (state.route !== '/admin') return;
  try {
    const data = await api('/api/admin/overview');
    state.admin = data;
    if (state.route === '/admin' && !dialogIsOpen() && !isEditableElement()) renderRoute();
  } catch {}
}

async function loadAdminUsers({ search = state.adminSearch, silent = false } = {}) {
  state.adminUsersLoading = true;
  if (!silent && state.route === '/admin') renderAdminUsers();
  try {
    const params = new URLSearchParams({ search: search || '', limit: '200' });
    const data = await api(`/api/admin/users?${params.toString()}`);
    state.adminUsers = data.users || [];
    state.adminUsersTotal = data.total || state.adminUsers.length;
    state.adminUsersLoading = false;
    if (state.route === '/admin') renderAdminUsers();
    const total = $('#admin-users-total');
    if (total) {
      total.textContent = `${state.adminUsersTotal} compte${state.adminUsersTotal > 1 ? 's' : ''} enregistré${state.adminUsersTotal > 1 ? 's' : ''}`;
    }
  } catch (error) {
    state.adminUsersLoading = false;
    if (state.route === '/admin') renderAdminUsers();
    if (!silent && error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Comptes indisponibles', message: error.message });
    }
  }
}

async function setFeatureLevel(button) {
  const key = button.dataset.featureKey;
  const level = button.dataset.level;
  if (!key || !['free', 'vip', 'admin'].includes(level)) return;
  const group = button.closest('.feature-access');
  const buttons = group ? $$('.feature-access-btn', group) : [button];
  buttons.forEach((item) => {
    item.disabled = true;
  });
  try {
    const data = await api('/api/admin/features', {
      method: 'PATCH',
      body: { key, level },
    });
    state.admin.features = data.features;
    buttons.forEach((item) => {
      const active = item.dataset.level === level;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    const vipCount = state.admin.features.filter((feature) => feature.level === 'vip').length;
    const adminCount = state.admin.features.filter((feature) => feature.level === 'admin').length;
    const subtitle = $('.admin-side .panel-subtitle');
    if (subtitle) subtitle.textContent = `${adminCount} admin · ${vipCount} VIP`;
    const title =
      level === 'admin'
        ? 'Fonctionnalité réservée au compte admin'
        : level === 'vip'
          ? 'Fonctionnalité passée en VIP'
          : 'Fonctionnalité ouverte à tous';
    toast({
      type: 'success',
      title,
      message: state.admin.features.find((feature) => feature.key === key)?.label || key,
    });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Réglage impossible', message: error.message });
    }
  } finally {
    buttons.forEach((item) => {
      item.disabled = false;
    });
  }
}

async function saveRankLimits(event) {
  event.preventDefault();
  const form = event.target;
  const button = $('#rank-limits-save');
  const limits = {};
  const maxMonitors = Number(state.admin?.rankLimitsBounds?.maxMonitors) || 10000;
  const maxLinks = Number(state.admin?.rankLimitsBounds?.maxLinks) || 100;
  for (const rank of ['free', 'vip', 'admin']) {
    const monitors = Number(form.querySelector(`[data-rank="${rank}"][data-field="monitors"]`)?.value);
    const links = Number(form.querySelector(`[data-rank="${rank}"][data-field="links"]`)?.value);
    if (
      !Number.isInteger(monitors) ||
      monitors < 1 ||
      monitors > maxMonitors ||
      !Number.isInteger(links) ||
      links < 1 ||
      links > maxLinks
    ) {
      toast({
        type: 'error',
        title: t('Quotas invalides'),
        message: t('Chaque quota doit être un nombre entier positif dans les limites affichées.'),
      });
      return;
    }
    limits[rank] = { monitors, links };
  }
  setFormLoading(button, true, 'Enregistrement…');
  try {
    const data = await api('/api/admin/limits', { method: 'PATCH', body: { limits } });
    state.admin.rankLimits = data.rankLimits;
    if (data.features) state.admin.features = data.features;
    await loadOverviewData();
    renderRoute();
    toast({
      type: 'success',
      title: t('Quotas enregistrés'),
      message: t('Les nouveaux quotas sont appliqués immédiatement.'),
    });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: t('Quotas invalides'), message: error.message });
    }
  } finally {
    setFormLoading(button, false);
  }
}

function applyVipFields(target, user) {
  if (!target || !user) return target;
  const source = user.vipSource || null;
  const isVip = Boolean(user.isVip);
  return {
    ...target,
    isVip,
    vipSource: source,
    vipManual: user.vipManual ?? (source === 'manual' || source === 'manual+discord'),
    vipDiscord: user.vipDiscord ?? (source === 'discord' || source === 'manual+discord'),
    vipSince: user.vipSince ?? target.vipSince ?? null,
  };
}

async function toggleVip(button) {
  const id = button.dataset.id;
  if (!id) return;
  const manualVip = button.dataset.vip === 'true';
  const index = state.adminUsers.findIndex((user) => user.id === id);
  const previous = index >= 0 ? state.adminUsers[index] : null;
  setFormLoading(button, true, manualVip ? t('Retrait…') : t('Activation…'));
  let succeeded = false;
  try {
    const data = await api(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { isVip: !manualVip },
    });
    const updatedUser = applyVipFields(previous || {}, data.user);
    if (index >= 0) state.adminUsers[index] = updatedUser;
    if (state.admin?.stats) {
      const beforeVip = Boolean(previous?.isVip);
      const afterVip = Boolean(updatedUser.isVip);
      if (beforeVip !== afterVip) {
        state.admin.stats.vipUsers = Math.max(
          0,
          (state.admin.stats.vipUsers || 0) + (afterVip ? 1 : -1),
        );
      }
    }
    if (state.auth.user?.id === id) state.auth.user = applyVipFields(state.auth.user, updatedUser);
    succeeded = true;
    renderAdminUsers();
    const manual = Boolean(updatedUser.vipManual);
    const stillVip = Boolean(updatedUser.isVip);
    toast({
      type: 'success',
      title: manual ? t('VIP manuel activé') : stillVip ? t('VIP manuel retiré') : t('Statut VIP retiré'),
      message: updatedUser.globalName || updatedUser.username,
    });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Action impossible', message: error.message });
    }
  } finally {
    setFormLoading(button, false);
    if (!succeeded) flashButtonState(button, 'error', { duration: 1300 });
  }
}

function vipSyncSummary(data) {
  const parts = [];
  if (getLanguage() === 'en') {
    parts.push(`${formatNumber(data.checked || 0)} account${data.checked === 1 ? '' : 's'} checked`);
    parts.push(`${formatNumber(data.updated || 0)} updated`);
    if (data.errors) parts.push(`${formatNumber(data.errors)} error${data.errors > 1 ? 's' : ''}`);
  } else {
    parts.push(`${formatNumber(data.checked || 0)} compte${data.checked > 1 ? 's' : ''} vérifié${data.checked > 1 ? 's' : ''}`);
    parts.push(`${formatNumber(data.updated || 0)} mis à jour`);
    if (data.errors) parts.push(`${formatNumber(data.errors)} erreur${data.errors > 1 ? 's' : ''}`);
  }
  return parts.join(' · ');
}

async function syncAdminVip(button) {
  if (!button || button.disabled) return;
  setFormLoading(button, true, t('Synchronisation…'));
  try {
    const data = await api('/api/admin/vip-sync', { method: 'POST' });
    setFormLoading(button, false);
    flashButtonState(button, 'success', { label: t('Synchronisé'), duration: 1500 });
    toast({
      type: 'success',
      title: t('Synchronisation VIP terminée'),
      message: vipSyncSummary(data),
    });
    if (state.admin?.stats && Number.isFinite(Number(data.vip))) {
      state.admin.stats.vipUsers = Number(data.vip);
    }
    await loadAdminUsers({ silent: true });
    window.setTimeout(() => {
      if (state.route === '/admin') void loadAdmin();
    }, 1100);
  } catch (error) {
    setFormLoading(button, false);
    flashButtonState(button, 'error', { label: t('Échec'), duration: 1500 });
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: t('Synchronisation impossible'), message: error.message });
    }
  }
}

async function handleVipUpdated(payload) {
  if (!payload?.userId) return;
  const current = state.auth.user;
  if (current?.id && String(current.id) === String(payload.userId)) {
    const wasVip = Boolean(current.isVip);
    state.auth.user = applyVipFields(current, payload);
    updateChrome();
    if (wasVip !== Boolean(payload.isVip)) {
      toast({
        type: payload.isVip ? 'success' : 'info',
        title: payload.isVip ? t('Statut VIP activé') : t('Statut VIP retiré'),
        message: payload.isVip
          ? t('Votre rôle Discord vous donne accès aux fonctions VIP.')
          : t('Les limites standard s’appliquent à nouveau.'),
      });
    }
    try {
      await loadOverviewData();
      if (state.route !== '/admin' || !dialogIsOpen()) renderRoute();
      updateChrome();
    } catch (error) {
      if (error.code !== 'AUTH_REQUIRED') console.warn('[vip:updated]', error.message);
    }
  }
  if (state.auth.user?.isAdmin) {
    const index = state.adminUsers.findIndex((user) => user.id === payload.userId);
    if (index >= 0) {
      const previous = state.adminUsers[index];
      const updated = applyVipFields(previous, payload);
      state.adminUsers[index] = updated;
      if (state.route === '/admin') {
        renderAdminUsers();
        if (state.admin?.stats && Boolean(previous.isVip) !== Boolean(updated.isVip)) {
          state.admin.stats.vipUsers = Math.max(
            0,
            (state.admin.stats.vipUsers || 0) + (updated.isVip ? 1 : -1),
          );
        }
      }
    }
    if (state.route === '/admin') scheduleBackgroundSync();
  }
}

function openAccountDialog() {
  const dialog = state.accountDialog;
  if (!dialog) return;
  const user = state.auth.user;
  const rawName = user?.globalName || user?.username;
  const name = rawName && rawName !== 'Administrateur' ? rawName : t('Administrateur');
  const avatar = $('#account-avatar');
  if (avatar) {
    avatar.innerHTML = user?.avatarUrl
      ? `<img src="${esc(user.avatarUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
      : esc((name || 'Z').slice(0, 1).toUpperCase());
  }
  const title = $('#account-title');
  if (title) title.textContent = name;
  const accountName = $('#account-name');
  if (accountName) accountName.textContent = name;
  const subtitle = $('#account-subtitle');
  if (subtitle) {
    subtitle.textContent =
      user?.mode === 'open'
        ? 'Accès libre. Configurez Discord OAuth pour activer les comptes et le VIP.'
        : 'Votre accès Discord à ZNK COP.';
  }
  const handle = $('#account-handle');
  if (handle) handle.textContent = user?.id ? `@${user.username} · ${user.id}` : 'Session administrateur locale';
  const badges = $('#account-badges');
  if (badges) {
    const values = [];
    const vipSource = user?.vipSource || null;
    if (user?.isAdmin) values.push(`<span class="admin-badge">${ICON('shield')} ADMIN</span>`);
    if (user?.isVip) values.push(`<span class="vip-badge">${ICON('crown')} VIP</span>`);
    if (vipSource === 'discord' || vipSource === 'manual+discord') {
      values.push(`<span class="pill pill-cyan vip-source-badge">${ICON('discord')} ${esc(t('Rôle Discord'))}</span>`);
    }
    if (vipSource === 'manual' || vipSource === 'manual+discord') {
      values.push(`<span class="pill vip-source-badge">${ICON('key')} ${esc(t('Attribution manuelle'))}</span>`);
    }
    if (!values.length) values.push('<span class="pill">COMPTE STANDARD</span>');
    badges.innerHTML = values.join('');
  }
  const meta = $('#account-meta');
  if (meta) {
    meta.innerHTML = user?.id
      ? `<span>Compte créé ${esc(relativeTime(user.createdAt))}</span><span>Dernière connexion ${esc(relativeTime(user.lastLoginAt))}</span>`
      : '<span>Accès administrateur sans compte Discord.</span>';
  }
  const adminButton = $('#account-admin-btn');
  if (adminButton) adminButton.hidden = !(user?.isAdmin || state.access?.isAdmin);
  if (!dialog.open) dialog.showModal();
}

function updateAdminTemplatePreview() {
  const preview = $('#template-preview');
  if (!preview) return;
  preview.innerHTML = renderTemplatePreview(serializeTemplateForm());
}

function insertTemplateVariable(variable) {
  if (!variable) return;
  const fieldMap = {
    content: 'content',
    author: 'author',
    title: 'title',
    description: 'description',
    footer: 'footer',
    button: 'button',
  };
  const field = fieldMap[state.templateFocus] || 'description';
  const input = $(`[data-template-field="${field}"]`);
  if (!input) return;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.value = `${input.value.slice(0, start)}${variable}${input.value.slice(end)}`;
  input.focus();
  input.selectionStart = start + variable.length;
  input.selectionEnd = start + variable.length;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function resetWebhookTemplate() {
  const template = state.admin?.defaultWebhookTemplate;
  if (!template) return;
  for (const field of ['content', 'author', 'title', 'description', 'footer', 'button', 'siteButton']) {
    const input = $(`[data-template-field="${field}"]`);
    if (input) input.value = template[field] || '';
  }
  const color = $('#template-color');
  if (color) color.value = template.color || '#ff994f';
  const colorLabel = color?.closest('.color-field')?.querySelector('span');
  if (colorLabel) colorLabel.textContent = color?.value || '#ff994f';
  const showImage = $('#template-show-image');
  if (showImage) showImage.checked = template.showImage !== false;
  const showButton = $('#template-show-button');
  if (showButton) showButton.checked = template.showButton !== false;
  const showSiteButton = $('#template-show-site-button');
  if (showSiteButton) showSiteButton.checked = template.showSiteButton !== false;
  const error = $('#template-error');
  if (error) {
    error.textContent = '';
    error.classList.remove('is-visible');
  }
  updateAdminTemplatePreview();
  toast({ title: 'Modèle réinitialisé', message: 'Enregistrez pour appliquer le message par défaut.' });
}

async function saveWebhookTemplate(event) {
  event.preventDefault();
  const button = $('#template-submit');
  const errorBox = $('#template-error');
  if (errorBox) {
    errorBox.textContent = '';
    errorBox.classList.remove('is-visible');
  }
  setFormLoading(button, true, 'Enregistrement…');
  try {
    const data = await api('/api/admin/webhook-template', {
      method: 'PUT',
      body: serializeTemplateForm(),
    });
    if (state.admin) state.admin.webhookTemplate = data.template;
    toast({ type: 'success', title: 'Message des webhooks enregistré', message: 'Les prochaines notifications utiliseront ce modèle.' });
  } catch (error) {
    if (errorBox) {
      errorBox.textContent = error.message;
      errorBox.classList.add('is-visible');
    }
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Enregistrement impossible', message: error.message });
    }
  } finally {
    setFormLoading(button, false);
  }
}

function connectStream() {
  if (!('EventSource' in window) || state.eventSource) return;
  const source = new EventSource('/api/events');
  state.eventSource = source;

  const setConnection = (open) => {
    state.sseOpen = open;
    const pill = $('#connection-pill');
    const label = $('#connection-label');
    if (!pill || !label) return;
    pill.classList.toggle('is-reconnecting', !open);
    label.textContent = open ? 'En direct' : 'Reconnexion';
  };

  source.addEventListener('open', () => setConnection(true));
  source.addEventListener('hello', () => {
    setConnection(true);
    if (state.route === '/annonces') void syncListings();
    retryFailedImages();
  });
  source.addEventListener('error', () => setConnection(false));
  source.addEventListener('item:new', (event) => {
    try {
      const payload = JSON.parse(event.data);
      onLiveItem(payload.payload);
    } catch (error) {
      console.warn('[stream:item]', error);
    }
  });
  source.addEventListener('vip:updated', (event) => {
    try {
      const payload = JSON.parse(event.data).payload;
      void handleVipUpdated(payload);
    } catch (error) {
      console.warn('[stream:vip]', error);
    }
  });
  source.addEventListener('monitor:updated', (event) => {
    try {
      const payload = JSON.parse(event.data).payload;
      applyMonitorUpdate(payload);
      scheduleBackgroundSync();
    } catch (error) {
      console.warn('[stream:monitor]', error);
    }
  });
  source.addEventListener('monitor:created', scheduleBackgroundSync);
  source.addEventListener('monitor:deleted', scheduleBackgroundSync);
  source.addEventListener('monitor:scan-start', (event) => {
    try {
      const monitor = findMonitor(JSON.parse(event.data).payload.id);
      if (monitor) monitor.status = 'scanning';
      const card = document.querySelector(`[data-monitor-card="${CSS.escape(JSON.parse(event.data).payload.id)}"]`);
      if (card) {
        const pill = card.querySelector('.status-pill');
        if (pill) {
          pill.className = 'pill status-pill pill-accent is-scanning';
          pill.innerHTML = '<span class="status-pill-dot"></span>Scan en cours';
        }
        const countdown = card.querySelector('[data-countdown]');
        if (countdown) {
          countdown.setAttribute('data-status', 'scanning');
          countdown.textContent = nextScanLabel(countdown.getAttribute('data-countdown'), 'scanning');
        }
      }
    } catch {}
  });
  source.addEventListener('monitor:error', scheduleBackgroundSync);
  source.addEventListener('scan:complete', scheduleBackgroundSync);
}

function applyMonitorUpdate(monitor) {
  if (!monitor?.id || !state.overview) return;
  const list = state.overview.monitors || [];
  const index = list.findIndex((item) => item.id === monitor.id);
  if (index >= 0) list[index] = { ...list[index], ...monitor };
  else list.push(monitor);
  state.monitors = list;
  updateChrome();
}

const liveRevealQueue = [];
let liveRevealTimer = null;
const LIVE_REVEAL_DELAY_MS = 550;

function createLiveListingCard(item) {
  const template = document.createElement('template');
  template.innerHTML = itemCard(item, { arriving: true, priority: true }).trim();
  return template.content.firstElementChild;
}

function insertLiveCard(item) {
  const grid = $('#listings-grid');
  if (!grid) return;
  const id = String(item.id ?? '');
  if (id && grid.querySelector(`.listing-card[data-item-id="${CSS.escape(id)}"]`)) return;
  const card = createLiveListingCard(item);
  if (!card) return;
  const itemTime = Date.parse(item.discoveredAt || '') || Date.now();
  let insertAfter = null;
  for (let node = grid.firstElementChild; node; node = node.nextElementSibling) {
    if (!node.classList?.contains('listing-card')) break;
    const known = state.listingItems.find((entry) => String(entry.id ?? '') === node.dataset.itemId);
    const knownTime = Date.parse(known?.discoveredAt || '') || 0;
    if (knownTime < itemTime) break;
    insertAfter = node;
  }
  if (insertAfter) insertAfter.after(card);
  else grid.prepend(card);
}

function revealNextLiveCard() {
  if (liveRevealTimer) return;
  while (liveRevealQueue.length) {
    const item = liveRevealQueue.shift();
    if (!item) continue;
    if (state.route !== '/annonces') {
      liveRevealQueue.length = 0;
      return;
    }
    insertLiveCard(item);
    liveRevealTimer = setTimeout(() => {
      liveRevealTimer = null;
      revealNextLiveCard();
    }, LIVE_REVEAL_DELAY_MS);
    return;
  }
}

function enqueueLiveReveal(items) {
  const list = Array.isArray(items) ? items : [items];
  for (const item of list) {
    if (!item) continue;
    const id = String(item.id ?? '');
    if (id && liveRevealQueue.some((queued) => String(queued.id ?? '') === id)) continue;
    liveRevealQueue.push(item);
  }
  if (state.route === '/annonces' && state.listingLoaded) revealNextLiveCard();
}

function resetLiveReveal() {
  liveRevealQueue.length = 0;
  if (liveRevealTimer) clearTimeout(liveRevealTimer);
  liveRevealTimer = null;
}

function insertLiveListing(item) {
  if (!state.listingLoaded || state.listingLoading) return;
  if (!liveItemMatchesFilters(item)) return;
  const duplicate = state.listingItems.some(
    (existing) => existing.id === item.id || (existing.vintedId && existing.vintedId === item.vintedId),
  );
  if (duplicate) return;
  state.listingItems = [item, ...state.listingItems];
  state.listingTotal += 1;
  incrementLiveFacets(item);
  enqueueLiveReveal(item);
  updateListingsMetaUI();
}

function onLiveItem(item) {
  if (!item) return;
  if (state.favoritesLoaded && state.favorites.some((favorite) => favorite.vintedId === item.vintedId)) {
    item.isFavorite = true;
  }
  const overview = state.overview;
  if (overview?.stats) {
    overview.stats.totalItems = (overview.stats.totalItems || 0) + 1;
    overview.stats.todayItems = (overview.stats.todayItems || 0) + 1;
  }
  if (overview?.items) {
    overview.items = [item, ...overview.items.filter((existing) => existing.id !== item.id)].slice(0, 9);
  }
  if (state.route === '/annonces') {
    insertLiveListing(item);
  }
  state.liveItemBuffer.push(item);
  clearTimeout(state.liveToastTimer);
  state.liveToastTimer = setTimeout(() => {
    const prefs = state.notificationPrefs;
    const items = [...state.liveItemBuffer];
    state.liveItemBuffer = [];
    if (!items.length || !prefs?.enabled) return;
    const matching = items.filter((entry) => notificationMatchesItem(prefs, entry));
    if (!matching.length) return;
    if (state.installed && prefs.inApp && !window.znkDesktop?.isDesktop) {
      matching.slice(0, 4).forEach((entry) => showListingNotification(entry, prefs));
    }
    const showDesktop = Boolean(window.znkDesktop?.isDesktop) && prefs.system && !inQuietHours(prefs);
    if (showDesktop) {
      matching.forEach((entry) => notifyDesktop(entry, prefs));
    }
  }, 900);
  updateChrome();
  scheduleBackgroundSync();
}

function desktopNotificationOptions(prefs, payload = {}) {
  return {
    ...payload,
    position: prefs.position,
    duration: prefs.duration,
    requireInteraction: Boolean(prefs.requireInteraction),
    sound: Boolean(prefs.sound),
    soundStyle: prefs.soundStyle,
    customSoundUrl: prefs.sound ? prefs.customSoundUrl : '',
    volume: prefs.volume,
    language: getLanguage() === 'en' ? 'en' : 'fr',
  };
}

function notifyDesktop(item, prefs) {
  if (!window.znkDesktop?.notify) return;
  const copy = buildNotificationCopy(prefs, item);
  const details = prefs.showBrand
    ? [item.brand, item.size, item.condition].filter(Boolean).join(' · ')
    : '';
  window.znkDesktop.notify(
    desktopNotificationOptions(prefs, {
      title: copy.title,
      body: copy.body,
      url: prefs.clickOpensVinted && item.url ? item.url : '/annonces',
      itemTitle: item.title || '',
      imageUrl: prefs.showImage ? item.imageUrl || '' : '',
      price: prefs.showPrice ? formatPrice(item.priceCents, item.currency) : '',
      details,
      monitorName: prefs.showMonitor ? item.monitor?.name || '' : '',
      time: prefs.showTime ? relativeTime(item.discoveredAt || new Date().toISOString()) : '',
      test: false,
    }),
  );
}

function scheduleBackgroundSync() {
  clearTimeout(state.syncTimer);
  state.syncTimer = setTimeout(() => {
    void (async () => {
      try {
        await loadOverviewData();
        if (dialogIsOpen() || isEditableElement()) return;
        if (state.route === '/' || state.route === '/recherches') renderRoute();
        if (state.route === '/notifications') await loadDeliveries({ skeleton: false, silent: true });
      } catch (error) {
        if (error.code !== 'AUTH_REQUIRED') console.warn('[sync]', error.message);
      }
    })();
  }, 850);
}

function bootApp() {
  initI18n();
  initUiEffects();
  init().catch((error) => {
    console.error(error);
    hideBoot();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}
