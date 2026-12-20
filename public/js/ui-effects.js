import { $, $$, getLanguage, t, toast } from './core.js';
import { hasConsent, normalizeConsent, readConsent, writeConsent } from './consent.js';

const THEME_KEY = 'znk-theme';
const LANGUAGE_KEY = 'znk-language';
const HOLD_DURATION_MS = 720;
const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const finePointerQuery = window.matchMedia?.('(hover: hover) and (pointer: fine)');

function prefersReducedMotion() {
  return Boolean(reducedMotionQuery?.matches);
}

function normalizeTheme(value) {
  return value === 'light' ? 'light' : 'dark';
}

export function currentTheme() {
  return normalizeTheme(document.documentElement.getAttribute('data-theme'));
}

function syncThemeControls(theme) {
  const dark = theme !== 'light';
  const label = dark ? 'Activer le thème clair' : 'Activer le thème sombre';
  $$('[data-theme-toggle]').forEach((button) => {
    button.setAttribute('aria-pressed', String(!dark));
    button.setAttribute('aria-label', label);
    button.title = label;
    button.dataset.theme = theme;
  });
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#060d19' : '#f2eee5');
}

export function applyTheme(theme, { persist = false } = {}) {
  const next = normalizeTheme(theme);
  document.documentElement.setAttribute('data-theme', next);
  document.documentElement.style.colorScheme = next;
  if (persist && hasConsent('preferences')) {
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
  }
  syncThemeControls(next);
  document.dispatchEvent(new CustomEvent('znk:theme', { detail: { theme: next } }));
  return next;
}

function toggleTheme() {
  const next = currentTheme() === 'light' ? 'dark' : 'light';
  applyTheme(next, { persist: true });
}

function persistablePreferences() {
  if (!hasConsent('preferences')) return;
  try {
    localStorage.setItem(THEME_KEY, currentTheme());
    localStorage.setItem(LANGUAGE_KEY, getLanguage());
  } catch {}
}

function emitConsent(consent) {
  document.dispatchEvent(new CustomEvent('znk:consent', { detail: consent }));
  if (consent.preferences) persistablePreferences();
}

function showCookieBanner() {
  const banner = $('#cookie-banner');
  if (!banner || readConsent()) return;
  banner.hidden = false;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => banner.classList.add('is-visible'));
  });
}

function hideCookieBanner() {
  const banner = $('#cookie-banner');
  if (!banner || banner.hidden) return;
  banner.classList.remove('is-visible');
  window.setTimeout(() => {
    banner.hidden = true;
  }, prefersReducedMotion() ? 0 : 320);
}

function fillCookieDialog() {
  const consent = readConsent() || { preferences: true, comfort: true };
  const prefs = $('#cookie-pref-preferences');
  const comfort = $('#cookie-pref-comfort');
  if (prefs) prefs.checked = consent.preferences !== false;
  if (comfort) comfort.checked = consent.comfort !== false;
  const updated = $('#cookie-updated-at');
  if (updated) {
    updated.textContent = consent.updatedAt
      ? `${t('Dernière mise à jour')} ${new Date(consent.updatedAt).toLocaleDateString(getLanguage() === 'en' ? 'en-GB' : 'fr-FR')}`
      : t('Aucun choix enregistré pour le moment.');
  }
}

export function openCookieDialog() {
  const dialog = $('#cookie-dialog');
  if (!dialog) return;
  fillCookieDialog();
  if (!dialog.open) dialog.showModal();
}

function saveCookieConsent(patch, { quiet = false } = {}) {
  const consent = writeConsent(patch);
  hideCookieBanner();
  emitConsent(consent);
  if (!quiet) {
    toast({
      type: 'success',
      title: t('Préférences enregistrées'),
      message: consent.preferences || consent.comfort
        ? t('Vos choix sont appliqués sur cet appareil.')
        : t('Seul le stockage strictement nécessaire est conservé.'),
    });
  }
  return consent;
}

function bindCookieConsent() {
  document.addEventListener('click', (event) => {
    const action = event.target.closest('[data-cookie-action]')?.dataset.cookieAction;
    if (!action) return;
    event.preventDefault();
    if (action === 'customize') {
      openCookieDialog();
      return;
    }
    if (action === 'accept') {
      saveCookieConsent({ preferences: true, comfort: true });
      $('#cookie-dialog')?.close();
      return;
    }
    if (action === 'refuse') {
      saveCookieConsent({ preferences: false, comfort: false });
      $('#cookie-dialog')?.close();
      return;
    }
    if (action === 'save') {
      const preferences = $('#cookie-pref-preferences')?.checked !== false;
      const comfort = $('#cookie-pref-comfort')?.checked !== false;
      saveCookieConsent({ preferences, comfort });
      $('#cookie-dialog')?.close();
    }
  });

  document.addEventListener('znk:consent', (event) => {
    const consent = normalizeConsent(event.detail);
    if (consent.preferences) {
      applyTheme(currentTheme());
    }
  });

  window.setTimeout(showCookieBanner, 1100);
}

function bindScrollEffects() {
  const bar = $('#scroll-progress');
  const top = $('#back-to-top');
  let scheduled = false;

  const update = () => {
    scheduled = false;
    const doc = document.documentElement;
    const max = Math.max(1, doc.scrollHeight - window.innerHeight);
    const progress = Math.min(1, Math.max(0, window.scrollY / max));
    if (bar) bar.style.transform = `scaleX(${progress.toFixed(4)})`;
    if (top) {
      top.classList.toggle('is-visible', window.scrollY > 520);
      top.style.setProperty('--back-top-progress', progress.toFixed(4));
    }
  };

  const requestUpdate = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(update);
  };

  window.addEventListener('scroll', requestUpdate, { passive: true });
  window.addEventListener('resize', requestUpdate, { passive: true });
  document.addEventListener('znk:route-rendered', requestUpdate);
  update();

  top?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  });
}

async function writeClipboard(value) {
  const text = String(value ?? '');
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.left = '-9999px';
  document.body.appendChild(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  area.remove();
  if (!copied) throw new Error('Copie impossible');
  return true;
}

export async function copyWithFeedback(
  button,
  value,
  { title = t('Copié'), message = '', announce = true } = {},
) {
  const text = String(value ?? '').trim();
  if (!text) return false;
  try {
    await writeClipboard(text);
    if (button) {
      button.classList.add('is-copied');
      const use = button.querySelector('svg.icon use');
      const label = button.querySelector('[data-copy-label]');
      if (use) {
        if (!button.dataset.copyHref) button.dataset.copyHref = use.getAttribute('href') || '';
        use.setAttribute('href', '#i-check');
      }
      if (label) {
        if (!button.dataset.copyLabel) button.dataset.copyLabel = label.textContent || '';
        label.textContent = t('Copié');
      }
      clearTimeout(button.__copyTimer);
      button.__copyTimer = window.setTimeout(() => {
        if (!button.isConnected) return;
        button.classList.remove('is-copied');
        if (use && button.dataset.copyHref) use.setAttribute('href', button.dataset.copyHref);
        if (label && button.dataset.copyLabel) label.textContent = button.dataset.copyLabel;
      }, 1900);
    }
    if (announce) {
      toast({ type: 'success', title, message: message || text });
    }
    return true;
  } catch {
    toast({ type: 'error', title: t('Copie impossible'), message: t('Copiez le texte manuellement.') });
    return false;
  }
}

export function flashButtonState(button, state = 'success', { label = '', duration = 1200 } = {}) {
  if (!button) return;
  const span = button.querySelector('span:not(.hold-hint)');
  const previousLabel = span?.textContent || '';
  button.classList.remove('is-success', 'is-error');
  button.classList.add(state === 'error' ? 'is-error' : 'is-success');
  if (label && span) span.textContent = label;
  clearTimeout(button.__morphTimer);
  button.__morphTimer = window.setTimeout(() => {
    if (!button.isConnected) return;
    button.classList.remove('is-success', 'is-error');
    if (label && span && span.isConnected) span.textContent = previousLabel;
  }, duration);
}

function bindLiquidHearts() {
  document.addEventListener(
    'click',
    (event) => {
      const button = event.target.closest('[data-action="toggle-favorite"]');
      if (!button || prefersReducedMotion()) return;
      button.classList.remove('is-liquid');
      void button.offsetWidth;
      button.classList.add('is-liquid');
    },
    true,
  );
  document.addEventListener('animationend', (event) => {
    if (event.target.matches?.('.listing-save.is-liquid')) event.target.classList.remove('is-liquid');
    if (event.target.matches?.('.switch-track.is-squash')) event.target.classList.remove('is-squash');
  });
}

function bindSwitchFeedback() {
  document.addEventListener('change', (event) => {
    const input = event.target.closest?.('.switch input[type="checkbox"]');
    if (!input || prefersReducedMotion()) return;
    const track = input.closest('.switch')?.querySelector('.switch-track');
    if (!track) return;
    track.classList.remove('is-squash');
    void track.offsetWidth;
    track.classList.add('is-squash');
  });
}

function updateSegmented(seg) {
  if (!seg) return;
  let indicator = seg.querySelector(':scope > .segmented-indicator');
  if (!indicator) {
    indicator = document.createElement('span');
    indicator.className = 'segmented-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    seg.prepend(indicator);
    seg.dataset.segReady = '1';
  }
  const active = seg.querySelector('button[aria-checked="true"], button.is-active');
  if (!active || active.offsetWidth < 1) {
    indicator.style.opacity = '0';
    return;
  }
  indicator.style.opacity = '1';
  indicator.style.width = `${active.offsetWidth}px`;
  indicator.style.transform = `translate3d(${active.offsetLeft}px, 0, 0)`;
}

export function refreshSegmented(root = document) {
  if (root instanceof Element && root.matches('.segmented')) {
    updateSegmented(root);
    return;
  }
  $$('.segmented', root).forEach(updateSegmented);
}

let segmentedFrame = 0;
function scheduleSegmentedRefresh() {
  if (segmentedFrame) return;
  segmentedFrame = requestAnimationFrame(() => {
    segmentedFrame = 0;
    refreshSegmented(document);
  });
}

function bindSegmentedControls() {
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'attributes') {
        if (mutation.attributeName === 'aria-checked') {
          scheduleSegmentedRefresh();
          return;
        }
      } else if (mutation.type === 'childList') {
        const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
        if (nodes.some((node) => node.nodeType === 1 && (node.matches?.('.segmented, .pref-position') || node.querySelector?.('.segmented')))) {
          scheduleSegmentedRefresh();
          return;
        }
        if (mutation.target instanceof Element && mutation.target.closest?.('.segmented')) {
          scheduleSegmentedRefresh();
          return;
        }
      }
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-checked'],
  });
  document.addEventListener('click', (event) => {
    if (event.target.closest('.segmented button')) window.setTimeout(scheduleSegmentedRefresh, 20);
  });
  window.addEventListener('resize', scheduleSegmentedRefresh, { passive: true });
  if (document.fonts?.ready) document.fonts.ready.then(scheduleSegmentedRefresh).catch(() => {});
  scheduleSegmentedRefresh();
}

const holdStates = new WeakMap();

function clearHold(button) {
  const state = holdStates.get(button);
  if (!state) return;
  cancelAnimationFrame(state.frame);
  holdStates.delete(button);
  delete button.dataset.holding;
  button.classList.remove('is-holding');
  button.style.setProperty('--hold', '0');
}

function cancelHold(button) {
  clearHold(button);
}

function completeHold(button) {
  if (!button || button.disabled || !holdStates.has(button)) return;
  clearHold(button);
  button.dataset.holdArmed = '1';
  button.click();
  window.setTimeout(() => {
    delete button.dataset.holdArmed;
  }, 120);
}

function startHold(button, pointerId = null) {
  if (!button || button.disabled || holdStates.has(button) || button.dataset.holdArmed === '1') return;
  button.focus({ preventScroll: true });
  if (pointerId !== null) {
    try {
      button.setPointerCapture?.(pointerId);
    } catch {}
  }
  button.dataset.holding = '1';
  button.classList.add('is-holding');
  const start = performance.now();
  const state = { frame: 0 };
  const tick = (now) => {
    if (!holdStates.has(button)) return;
    const progress = Math.min(1, (now - start) / HOLD_DURATION_MS);
    button.style.setProperty('--hold', progress.toFixed(3));
    if (progress >= 1) {
      completeHold(button);
      return;
    }
    state.frame = requestAnimationFrame(tick);
  };
  holdStates.set(button, state);
  state.frame = requestAnimationFrame(tick);
}

function bindHoldToConfirm() {
  document.addEventListener(
    'click',
    (event) => {
      const button = event.target.closest?.('[data-hold-confirm]');
      if (!button) return;
      if (button.dataset.holdArmed === '1') return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );

  document.addEventListener(
    'pointerdown',
    (event) => {
      const button = event.target.closest?.('[data-hold-confirm]');
      if (!button || (event.pointerType === 'mouse' && event.button !== 0)) return;
      event.preventDefault();
      startHold(button, event.pointerId);
    },
    { capture: true, passive: false },
  );

  const release = (event) => {
    const button = event.target.closest?.('[data-hold-confirm]');
    if (button) cancelHold(button);
  };
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  document.addEventListener('pointerleave', release, true);

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      const button = event.target.closest?.('[data-hold-confirm]');
      if (!button) return;
      event.preventDefault();
      if (!event.repeat) startHold(button);
    },
    true,
  );
  document.addEventListener(
    'keyup',
    (event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      const button = event.target.closest?.('[data-hold-confirm]');
      if (!button) return;
      event.preventDefault();
      cancelHold(button);
    },
    true,
  );
  document.addEventListener(
    'blur',
    (event) => {
      const button = event.target.closest?.('[data-hold-confirm]');
      if (button) cancelHold(button);
    },
    true,
  );
}

function bindMagneticButtons() {
  const selector = '.btn-primary, .btn-discord, [data-magnetic]';
  document.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || prefersReducedMotion() || !finePointerQuery?.matches) return;
    const button = event.target.closest?.(selector);
    if (!button) return;
    const rect = button.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const y = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    button.style.setProperty('--mag-x', `${(x * 3.5).toFixed(2)}px`);
    button.style.setProperty('--mag-y', `${(y * 2.6).toFixed(2)}px`);
  });
  const reset = (event) => {
    const button = event.target.closest?.(selector);
    if (!button) return;
    if (event.relatedTarget instanceof Node && button.contains(event.relatedTarget)) return;
    button.style.setProperty('--mag-x', '0px');
    button.style.setProperty('--mag-y', '0px');
  };
  document.addEventListener('pointerout', reset, true);
}

function createTiltController() {
  const states = new WeakMap();
  const selector = '.listing-card, .public-search-card';
  const maxDegrees = 2.8;

  const clamp = (value) => Math.max(-maxDegrees, Math.min(maxDegrees, value));

  const animate = (card) => {
    const state = states.get(card);
    if (!state || state.frame) return;
    const step = () => {
      if (!card.isConnected) {
        states.delete(card);
        return;
      }
      const current = states.get(card);
      if (!current) return;
      current.x += (current.targetX - current.x) * 0.16;
      current.y += (current.targetY - current.y) * 0.16;
      current.targetX *= 0.88;
      current.targetY *= 0.88;
      card.style.setProperty('--tilt-x', `${current.x.toFixed(2)}deg`);
      card.style.setProperty('--tilt-y', `${current.y.toFixed(2)}deg`);
      const settled =
        Math.abs(current.x) < 0.025 &&
        Math.abs(current.y) < 0.025 &&
        Math.abs(current.targetX) < 0.025 &&
        Math.abs(current.targetY) < 0.025;
      if (settled) {
        current.frame = 0;
        current.x = 0;
        current.y = 0;
        current.targetX = 0;
        current.targetY = 0;
        card.style.removeProperty('--tilt-x');
        card.style.removeProperty('--tilt-y');
        return;
      }
      current.frame = requestAnimationFrame(step);
    };
    state.frame = requestAnimationFrame(step);
  };

  document.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || prefersReducedMotion() || !finePointerQuery?.matches) return;
    const card = event.target.closest?.(selector);
    if (!card) return;
    const now = performance.now();
    let state = states.get(card);
    if (!state) {
      state = {
        lastX: event.clientX,
        lastY: event.clientY,
        lastT: now,
        x: 0,
        y: 0,
        targetX: 0,
        targetY: 0,
        frame: 0,
      };
      states.set(card, state);
      return;
    }
    const dt = Math.max(10, now - state.lastT);
    const dx = (event.clientX - state.lastX) / dt;
    const dy = (event.clientY - state.lastY) / dt;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.lastT = now;
    state.targetY = clamp(dx * 6.5);
    state.targetX = clamp(-dy * 6.5);
    animate(card);
  });

  const settle = (event) => {
    const card = event.target.closest?.(selector);
    if (!card) return;
    if (event.relatedTarget instanceof Node && card.contains(event.relatedTarget)) return;
    const state = states.get(card);
    if (!state) return;
    state.targetX = 0;
    state.targetY = 0;
    animate(card);
  };
  document.addEventListener('pointerout', settle, true);
}

export function scrollToRouteHash({ smooth = true } = {}) {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return;
  let id = raw;
  try {
    id = decodeURIComponent(raw);
  } catch {}
  const target = document.getElementById(id);
  if (!target) return;
  requestAnimationFrame(() => {
    target.scrollIntoView({ behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto', block: 'start' });
  });
}

function bindAnchorLinks() {
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a.anchor-link');
    if (!link) return;
    const href = link.getAttribute('href') || '';
    if (!href.startsWith('#')) return;
    const target = document.getElementById(href.slice(1));
    if (!target) return;
    event.preventDefault();
    if (window.location.hash !== href) history.replaceState({}, '', `${window.location.pathname}${window.location.search}${href}`);
    target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    target.classList.remove('is-anchor-flash');
    void target.offsetWidth;
    target.classList.add('is-anchor-flash');
    window.setTimeout(() => target.classList.remove('is-anchor-flash'), 1600);
  });
}

export function initUiEffects() {
  syncThemeControls(currentTheme());
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-theme-toggle]')) {
      event.preventDefault();
      toggleTheme();
    }
  });
  bindCookieConsent();
  bindScrollEffects();
  bindLiquidHearts();
  bindSwitchFeedback();
  bindSegmentedControls();
  bindHoldToConfirm();
  bindMagneticButtons();
  createTiltController();
  bindAnchorLinks();
  const progress = $('#route-progress');
  document.addEventListener('znk:route-start', () => {
    progress?.classList.add('is-active');
  });
  document.addEventListener('znk:route-rendered', (event) => {
    progress?.classList.remove('is-active');
    scheduleSegmentedRefresh();
    if (event.detail?.changed !== false) scrollToRouteHash();
  });
  document.addEventListener('znk:language', () => syncThemeControls(currentTheme()));
}
