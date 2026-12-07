import {
  $,
  $$,
  ICON,
  api,
  app,
  authScreen,
  boot,
  confirmDialog,
  dialogIsOpen,
  esc,
  formatPrice,
  guideDialog,
  hideBoot,
  isEditableElement,
  main,
  monitorDialog,
  monitorForm,
  routeInfo,
  showLogin,
  state,
  toast,
} from './js/core.js';
import { renderNewItemsBanner, renderRoute, updateChrome, updateListingsUI } from './js/views.js';

let started = false;
let overviewPromise = null;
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
    return { valid: false, message: "Cette page Vinted ne peut pas être surveillée." };
  }

  let suggestion = 'Surveillance Vinted';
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

function setLoginError(message = '') {
  const error = $('#login-error');
  if (!error) return;
  error.textContent = message;
  error.classList.toggle('is-visible', Boolean(message));
}

function setLoginLoading(loading) {
  const button = $('#login-button');
  if (!button) return;
  button.classList.toggle('is-loading', loading);
  button.disabled = loading;
}

function startTimers() {
  if (state.countdownTimer) clearInterval(state.countdownTimer);
  if (state.relativeTimer) clearInterval(state.relativeTimer);
  if (state.pollTimer) clearInterval(state.pollTimer);

  state.relativeTimer = setInterval(() => {
    $$('[data-relative]').forEach((element) => {
      const text = element.textContent;
      if (text && element.dataset.relative) element.textContent = relative(element.dataset.relative);
    });
  }, 30_000);

  state.countdownTimer = setInterval(() => {
    $$('[data-countdown]').forEach((element) => {
      const iso = element.getAttribute('data-countdown');
      const status = element.getAttribute('data-status') || '';
      element.textContent = nextScanText(iso, status);
    });
  }, 1000);

  state.pollTimer = setInterval(() => {
    if (document.hidden) return;
    void backgroundRefresh({ render: true, deliveries: state.route === '/alertes' });
  }, 45_000);
}

function relative(iso) {
  if (!iso) return '—';
  const delta = Math.max(0, Date.now() - new Date(iso).getTime());
  if (delta < 45_000) return "à l'instant";
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'hier' : `il y a ${days} j`;
}

function nextScanText(iso, status) {
  if (status === 'paused') return 'En pause';
  if (status === 'scanning') return 'En cours';
  if (!iso) return '—';
  const delta = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(delta) || delta <= 0) return 'Imminent';
  const seconds = Math.ceil(delta / 1000);
  if (seconds < 60) return `Dans ${seconds} s`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `Dans ${minutes} min`;
  return `Dans ${Math.ceil(minutes / 60)} h`;
}

async function init() {
  bindStaticEvents();
  try {
    const auth = await api('/api/auth/status', { authAware: false });
    state.auth = { ...state.auth, ...auth };
    hideBoot();
    if (auth.required && !auth.authenticated) {
      showLogin();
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
          <h3>Impossible de charger le radar.</h3>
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
    await loadOverviewData();
  } catch (error) {
    if (error.code === 'AUTH_REQUIRED') return;
    renderFatal(error);
    return;
  }

  const info = routeInfo();
  if (window.location.pathname !== info.path) history.replaceState({}, '', info.path);
  state.route = info.path;
  renderRoute();
  updateChrome();
  hideBoot();

  if (state.route === '/annonces') await loadListings({ reset: true });
  if (state.route === '/alertes') await loadDeliveries({ skeleton: true });

  connectStream();
  startTimers();
}

function renderFatal(error) {
  if (!main) return;
  main.innerHTML = `
    <div class="empty-state">
      <div class="empty-icon">${ICON('alert')}</div>
      <h3>Le radar n'a pas pu démarrer.</h3>
      <p>${esc(error.message || 'Erreur inconnue.')}</p>
      <button class="btn btn-primary" type="button" data-action="retry-app">Réessayer</button>
    </div>
  `;
}

async function loadOverviewData() {
  if (overviewPromise) return overviewPromise;
  overviewPromise = api('/api/overview')
    .then((data) => {
      state.overview = data;
      state.monitors = data.monitors || [];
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
    if (render && !dialogIsOpen() && !isEditableElement() && ['/', '/surveillances'].includes(state.route)) {
      renderRoute();
    }
    if (deliveries && !dialogIsOpen() && state.route === '/alertes') {
      await loadDeliveries({ skeleton: false, silent: true });
    }
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') {
      console.warn('[refresh]', error.message);
    }
  }
}

async function loadListings({ reset = false, page = null } = {}) {
  if (state.route !== '/annonces') return;
  const requestId = ++state.listingRequest;
  if (reset) {
    state.listingPage = 1;
    state.listingItems = [];
    state.listingLoaded = false;
    state.newListings = 0;
  }
  const targetPage = page || (reset ? 1 : state.listingPage + 1);
  state.listingLoading = true;
  updateListingsUI();

  const params = new URLSearchParams({
    page: String(targetPage),
    limit: String(state.listingLimit),
    sort: state.listingFilters.sort,
  });
  if (state.listingFilters.monitor) params.set('monitor', state.listingFilters.monitor);
  if (state.listingFilters.search) params.set('search', state.listingFilters.search);

  try {
    const data = await api(`/api/items?${params.toString()}`);
    if (requestId !== state.listingRequest || state.route !== '/annonces') return;
    if (targetPage === 1) {
      state.listingItems = data.items;
    } else {
      const known = new Set(state.listingItems.map((item) => item.id));
      state.listingItems = [...state.listingItems, ...data.items.filter((item) => !known.has(item.id))];
    }
    state.listingPage = data.page;
    state.listingTotal = Math.max(data.total, state.listingItems.length);
    state.listingHasMore = data.hasMore;
    state.listingLoaded = true;
    state.listingLoading = false;
    updateListingsUI();
  } catch (error) {
    if (requestId !== state.listingRequest) return;
    state.listingLoading = false;
    updateListingsUI();
    if (error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Annonces indisponibles', message: error.message });
    }
  }
}

async function loadDeliveries({ skeleton = true, silent = false } = {}) {
  const requestId = ++deliveryRequest;
  state.deliveriesLoading = skeleton;
  if (skeleton && state.route === '/alertes') renderRoute();
  try {
    const data = await api('/api/deliveries?limit=40');
    if (requestId !== deliveryRequest) return;
    state.deliveries = data.deliveries || [];
    state.deliveriesLoading = false;
    if (state.route === '/alertes') renderRoute();
  } catch (error) {
    if (requestId !== deliveryRequest) return;
    state.deliveriesLoading = false;
    if (state.route === '/alertes') renderRoute();
    if (!silent && error.code !== 'AUTH_REQUIRED') {
      toast({ type: 'error', title: 'Journal indisponible', message: error.message });
    }
  }
}

function navigate(path, { replace = false } = {}) {
  const clean = path.replace(/\/+$/, '') || '/';
  if (!['/', '/annonces', '/surveillances', '/alertes'].includes(clean)) return;
  if (clean === state.route) {
    closeMobileMenu();
    if (clean === '/annonces') void loadListings({ reset: true });
    if (clean === '/alertes') void loadDeliveries({ skeleton: true });
    return;
  }
  if (replace) history.replaceState({}, '', clean);
  else history.pushState({}, '', clean);
  state.route = clean;
  closeMobileMenu();
  window.scrollTo({ top: 0, behavior: 'instant' });
  renderRoute();
  updateChrome();
  if (clean === '/annonces') void loadListings({ reset: true });
  if (clean === '/alertes') void loadDeliveries({ skeleton: true });
  if (clean === '/' && Date.now() - state.lastOverviewFetch > 15_000) {
    void backgroundRefresh({ render: true });
  }
}

function bindStaticEvents() {
  document.addEventListener('click', handleDocumentClick);

  document.addEventListener('change', (event) => {
    if (event.target.id === 'listing-monitor-filter') {
      state.listingFilters.monitor = event.target.value;
      void loadListings({ reset: true });
    }
    if (event.target.id === 'listing-sort') {
      state.listingFilters.sort = event.target.value;
      void loadListings({ reset: true });
    }
  });

  document.addEventListener('input', (event) => {
    if (event.target.id === 'listing-search') {
      state.listingFilters.search = event.target.value;
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(() => {
        if (state.route === '/annonces') void loadListings({ reset: true });
      }, 360);
    }
    if (event.target.id === 'monitor-name') {
      if (event.target.value !== state.autoName) state.autoName = '';
    }
    if (event.target.id === 'monitor-webhook') {
      state.clearWebhook = false;
      updateWebhookHint();
    }
  });

  document.addEventListener('keydown', (event) => {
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
    if (state.route === '/alertes') void loadDeliveries({ skeleton: true });
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && started) {
      void backgroundRefresh({ render: true, deliveries: state.route === '/alertes' });
    }
  });

  const loginForm = $('#login-form');
  loginForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: { password: $('#login-password').value },
        authAware: false,
      });
      state.auth.authenticated = true;
      started = false;
      state.listingLoaded = false;
      state.listingItems = [];
      state.deliveries = [];
      await startApp();
    } catch (error) {
      setLoginError(error.message);
      $('#login-password')?.select();
    } finally {
      setLoginLoading(false);
    }
  });

  $('#password-toggle')?.addEventListener('click', () => {
    const input = $('#login-password');
    const iconUse = $('#password-toggle use');
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    if (iconUse) iconUse.setAttribute('href', showing ? '#i-eye' : '#i-eye-off');
    $('#password-toggle').setAttribute('aria-label', showing ? 'Afficher le mot de passe' : 'Masquer le mot de passe');
  });

  monitorForm?.addEventListener('submit', submitMonitor);
  $('#monitor-url')?.addEventListener('input', updateUrlFeedback);
  $('#interval-segmented')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-interval]');
    if (!button) return;
    state.selectedInterval = Number(button.dataset.interval);
    $$('#interval-segmented button').forEach((item) => {
      item.setAttribute('aria-checked', String(item === button));
    });
  });

  $$('[data-close-dialog]').forEach((button) => {
    button.addEventListener('click', () => {
      const dialog = document.getElementById(button.dataset.closeDialog);
      dialog?.close();
    });
  });

  [monitorDialog, confirmDialog, guideDialog].forEach((dialog) => {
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
    case 'open-guide':
      if (!guideDialog.open) guideDialog.showModal();
      break;
    case 'retry-app':
      window.location.reload();
      break;
    case 'scan-all':
      await scanAll(element);
      break;
    case 'open-account':
      if (!state.auth.required) {
        toast({ title: 'Accès libre', message: 'Ajoutez DASHBOARD_PASSWORD dans les variables pour protéger le dashboard.' });
      } else {
        openLogoutConfirm();
      }
      break;
    case 'logout':
      openLogoutConfirm();
      break;
    case 'clear-webhook':
      clearWebhookField();
      break;
    case 'load-more':
      await loadListings();
      break;
    case 'reload-listings':
      await loadListings({ reset: true });
      toast({ type: 'success', title: 'Flux actualisé' });
      break;
    case 'show-new-listings':
      state.newListings = 0;
      await loadListings({ reset: true });
      $('.filter-bar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      break;
    case 'clear-listing-filters':
      state.listingFilters = { monitor: '', search: '', sort: 'recent' };
      state.newListings = 0;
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
      await copyGuideUrl();
      break;
    case 'close-menu':
      openMobileMenu(false);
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
  button.disabled = true;
  button.classList.add('is-loading');
  try {
    const data = await api('/api/scan-all', { method: 'POST' });
    if (!data.launched) {
      toast({ title: 'Aucune source active', message: 'Ajoutez ou reprenez une surveillance.' });
    } else {
      toast({
        type: 'success',
        title: 'Scan lancé',
        message: `${data.launched} surveillance${data.launched > 1 ? 's' : ''} en cours d'analyse.`,
      });
    }
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') toast({ type: 'error', title: 'Scan impossible', message: error.message });
  } finally {
    button.innerHTML = previous;
    button.disabled = false;
    button.classList.remove('is-loading');
    updateChrome();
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
  setFormLoading(button, true, 'Envoi…');
  try {
    await api(`/api/monitors/${encodeURIComponent(id)}/test`, { method: 'POST' });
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
      title: monitor.enabled ? 'Surveillance en pause' : 'Surveillance reprise',
      message: monitor.name,
    });
    await refreshOverview({ render: true });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') toast({ type: 'error', title: 'Action impossible', message: error.message });
  } finally {
    button.disabled = false;
  }
}

function openDeleteConfirm(id) {
  const monitor = findMonitor(id);
  if (!monitor) return;
  const button = $('#confirm-action');
  button.textContent = 'Supprimer définitivement';
  button.className = 'btn btn-danger';
  $('#confirm-title').textContent = 'Supprimer cette surveillance ?';
  $('#confirm-copy').textContent = `« ${monitor.name} » et ses annonces seront retirées du radar. Cette action est définitive.`;
  state.confirmAction = async () => {
    await api(`/api/monitors/${encodeURIComponent(id)}`, { method: 'DELETE' });
    toast({ type: 'success', title: 'Surveillance supprimée', message: monitor.name });
    await refreshOverview({ render: true });
  };
  confirmDialog.showModal();
}

function openLogoutConfirm() {
  const button = $('#confirm-action');
  button.textContent = 'Se déconnecter';
  button.className = 'btn btn-danger';
  $('#confirm-title').textContent = 'Fermer cette session ?';
  $('#confirm-copy').textContent = 'Vous devrez ressaisir votre mot de passe pour retrouver le radar.';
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
    toast({ type: 'success', title: 'Alerte remise en file' });
    await loadDeliveries({ skeleton: false, silent: true });
    await refreshOverview({ silent: true });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') toast({ type: 'error', title: 'Nouvel essai impossible', message: error.message });
  } finally {
    setFormLoading(button, false);
  }
}

async function copyGuideUrl() {
  const value = 'https://www.vinted.fr/catalog?search_text=nike&order=newest';
  try {
    await navigator.clipboard.writeText(value);
    toast({ type: 'success', title: 'Exemple copié', message: 'Remplacez « nike » par votre recherche.' });
  } catch {
    toast({ type: 'error', title: 'Copie impossible', message: 'Copiez l’URL manuellement.' });
  }
}

function openMobileMenu(open) {
  const sidebar = $('#sidebar');
  const overlay = $('#mobile-overlay');
  if (!sidebar) return;
  sidebar.classList.toggle('is-open', open);
  if (overlay) overlay.hidden = !open;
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

function openMonitorDialog(monitor = null) {
  state.editingMonitor = monitor || null;
  state.clearWebhook = false;
  state.webhookWasConfigured = Boolean(monitor?.webhookConfigured);
  state.sourceIsDiscord = Boolean(monitor?.discordConfigured);
  state.autoName = '';
  monitorForm.reset();
  setFormError('');
  monitorForm.querySelector('.modal-head h2').textContent = monitor ? 'Modifier la surveillance' : 'Ajouter une surveillance';
  $('#monitor-dialog-eyebrow').textContent = monitor ? 'Réglages de la source' : 'Nouvelle source';
  $('#monitor-dialog-subtitle').textContent = monitor
    ? 'Ajustez la fréquence, les alertes ou les filtres de cette surveillance.'
    : "Collez un lien Vinted. Le radar s'occupe du reste.";
  $('#monitor-submit-label').textContent = monitor ? 'Enregistrer les modifications' : 'Lancer la surveillance';
  $('#monitor-id').value = monitor?.id || '';
  $('#monitor-url').value = monitor?.url || '';
  $('#monitor-name').value = monitor?.name || '';
  $('#monitor-notify').checked = monitor ? monitor.notify : true;
  $('#monitor-webhook').value = '';
  $('#monitor-webhook').placeholder = monitor?.webhookConfigured
    ? `Webhook configuré (${monitor.webhookHint || '••••'}) — laisser vide pour conserver`
    : 'https://discord.com/api/webhooks/...';
  $('#clear-webhook-btn').hidden = !monitor?.webhookConfigured;
  $('#discord-channel-banner').hidden = !monitor?.discordConfigured;
  state.selectedInterval = monitor?.intervalSeconds || 120;
  $$('#interval-segmented button').forEach((button) => {
    button.setAttribute('aria-checked', String(Number(button.dataset.interval) === state.selectedInterval));
  });
  const maxAge = $('#monitor-max-age');
  if (maxAge) {
    const value = String(monitor?.maxAgeHours || 0);
    maxAge.value = [...maxAge.options].some((option) => option.value === value) ? value : '0';
  }

  const filters = monitor?.filters || {};
  $('#filter-include').value = (filters.include || []).join(', ');
  $('#filter-exclude').value = (filters.exclude || []).join(', ');
  $('#filter-min').value = filters.minPrice ?? '';
  $('#filter-max').value = filters.maxPrice ?? '';
  $('#filters-details').open = Boolean(
    filters.include?.length || filters.exclude?.length || filters.minPrice !== null || filters.maxPrice !== null,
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
  const url = $('#monitor-url').value.trim();
  const name = $('#monitor-name').value.trim();
  const webhook = $('#monitor-webhook').value.trim();
  const notify = $('#monitor-notify').checked;
  const include = parseList($('#filter-include').value);
  const exclude = parseList($('#filter-exclude').value);
  const minRaw = $('#filter-min').value;
  const maxRaw = $('#filter-max').value;
  const minPrice = minRaw === '' ? null : Number(minRaw);
  const maxPrice = maxRaw === '' ? null : Number(maxRaw);

  const analysis = analyzeVintedUrl(url);
  if (!analysis.valid) {
    setFormError(analysis.message);
    $('#monitor-url')?.focus();
    return;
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
    url,
    name: name || analysis.suggestion,
    intervalSeconds: state.selectedInterval,
    maxAgeHours: Number($('#monitor-max-age')?.value) || 0,
    notify,
    filters: { include, exclude, minPrice, maxPrice },
  };
  if (webhook) payload.webhookUrl = webhook;
  if (editing && state.clearWebhook) payload.webhookUrl = '';

  setFormLoading(submit, true, editing ? 'Enregistrement…' : 'Création…');
  try {
    if (editing) {
      await api(`/api/monitors/${encodeURIComponent(editing.id)}`, { method: 'PATCH', body: payload });
      toast({ type: 'success', title: 'Surveillance mise à jour', message: payload.name });
    } else {
      const data = await api('/api/monitors', { method: 'POST', body: payload });
      const countBefore = state.overview?.stats?.totalMonitors || 0;
      toast({
        type: 'success',
        title: 'Surveillance créée',
        message: 'Analyse initiale lancée. Les prochaines annonces déclencheront vos alertes.',
      });
      if (countBefore === 0) navigate('/surveillances');
      else updateChrome();
      void data;
    }
    monitorDialog.close();
    await loadOverviewData();
    if (state.route !== '/annonces') renderRoute();
    else {
      renderRoute();
    }
    if (state.route === '/alertes') void loadDeliveries({ skeleton: false, silent: true });
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') setFormError(error.message);
  } finally {
    setFormLoading(submit, false);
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
  source.addEventListener('hello', () => setConnection(true));
  source.addEventListener('error', () => setConnection(false));
  source.addEventListener('item:new', (event) => {
    try {
      const payload = JSON.parse(event.data);
      onLiveItem(payload.payload);
    } catch (error) {
      console.warn('[stream:item]', error);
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

function insertLiveListing(item) {
  if (!state.listingLoaded || state.listingLoading) return;
  if (state.listingFilters.sort !== 'recent' || state.listingFilters.search) return;
  if (state.listingFilters.monitor && state.listingFilters.monitor !== item.monitor?.id) return;
  const duplicate = state.listingItems.some(
    (existing) => existing.id === item.id || (existing.vintedId && existing.vintedId === item.vintedId),
  );
  if (duplicate) return;
  state.listingItems = [item, ...state.listingItems];
  state.listingTotal += 1;
  if (!state.liveRenderTimer) {
    state.liveRenderTimer = setTimeout(() => {
      state.liveRenderTimer = null;
      updateListingsUI();
    }, 120);
  }
}

function onLiveItem(item) {
  if (!item) return;
  const overview = state.overview;
  if (overview?.stats) {
    overview.stats.totalItems = (overview.stats.totalItems || 0) + 1;
    overview.stats.todayItems = (overview.stats.todayItems || 0) + 1;
  }
  if (overview?.items) {
    overview.items = [item, ...overview.items.filter((existing) => existing.id !== item.id)].slice(0, 9);
  }
  if (state.route === '/annonces') {
    state.newListings += 1;
    insertLiveListing(item);
    renderNewItemsBanner();
  }
  state.liveItemBuffer.push(item);
  clearTimeout(state.liveToastTimer);
  state.liveToastTimer = setTimeout(() => {
    const items = [...state.liveItemBuffer];
    state.liveItemBuffer = [];
    if (!items.length) return;
    if (items.length === 1) {
      toast({
        type: 'live',
        title: 'Nouvelle annonce captée',
        message: `${items[0].title} — ${formatPrice(items[0].priceCents, items[0].currency)}`,
      });
    } else {
      toast({
        type: 'live',
        title: `${items.length} nouvelles annonces captées`,
        message: 'Elles viennent d’arriver dans votre radar.',
      });
    }
  }, 900);
  updateChrome();
  scheduleBackgroundSync();
}

function scheduleBackgroundSync() {
  clearTimeout(state.syncTimer);
  state.syncTimer = setTimeout(() => {
    void (async () => {
      try {
        await loadOverviewData();
        if (dialogIsOpen() || isEditableElement()) return;
        if (state.route === '/' || state.route === '/surveillances') renderRoute();
        if (state.route === '/alertes') await loadDeliveries({ skeleton: false, silent: true });
      } catch (error) {
        if (error.code !== 'AUTH_REQUIRED') console.warn('[sync]', error.message);
      }
    })();
  }, 850);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    init().catch((error) => {
      console.error(error);
      hideBoot();
    });
  });
} else {
  init().catch((error) => {
    console.error(error);
    hideBoot();
  });
}
