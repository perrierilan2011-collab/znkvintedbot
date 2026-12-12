import { ICON, esc, formatPrice, getLanguage, relativeTime, t } from './core.js';
import { buildNotificationCopy } from './notification-prefs.js';

const POSITION_CLASSES = {
  'top-right': 'is-top-right',
  'top-left': 'is-top-left',
  'bottom-right': 'is-bottom-right',
  'bottom-left': 'is-bottom-left',
};

let layer = null;
let audioContext = null;
let customAudio = null;

export function unlockNotificationAudio() {
  if (!audioContext) {
    const Constructor = window.AudioContext || window.webkitAudioContext;
    if (!Constructor) return;
    audioContext = new Constructor();
  }
  if (audioContext.state === 'suspended') void audioContext.resume();
}

function tone(context, { frequency, start, duration, type = 'sine', volume = 0.5, glide = 0 }) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (glide) oscillator.frequency.exponentialRampToValueAtTime(Math.max(60, frequency + glide), start + duration);
  const peak = Math.max(0.0001, volume);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

function playCustomSound(url, volume) {
  try {
    if (!customAudio) customAudio = new Audio();
    if (customAudio.src !== url) {
      customAudio.src = url;
      customAudio.preload = 'auto';
    }
    customAudio.volume = Math.min(1, Math.max(0, Number(volume) || 0.7));
    customAudio.currentTime = 0;
    const attempt = customAudio.play();
    if (attempt?.catch) {
      attempt.catch(() => {
        customAudio = null;
      });
    }
    return true;
  } catch {
    customAudio = null;
    return false;
  }
}

export function playNotificationSound(style = 'chime', volume = 0.7, customUrl = '') {
  if (!style || style === 'none') return;
  if (customUrl && playCustomSound(customUrl, volume)) return;
  unlockNotificationAudio();
  if (!audioContext) return;
  const level = Math.min(1, Math.max(0, Number(volume) || 0.7)) * 0.32;
  const now = audioContext.currentTime + 0.02;
  if (style === 'ping') {
    tone(audioContext, { frequency: 1046.5, start: now, duration: 0.22, type: 'triangle', volume: level });
  } else if (style === 'pop') {
    tone(audioContext, { frequency: 620, start: now, duration: 0.11, type: 'sine', volume: level, glide: -320 });
  } else if (style === 'arcade') {
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
      tone(audioContext, {
        frequency,
        start: now + index * 0.07,
        duration: 0.13,
        type: 'square',
        volume: level * 0.55,
      });
    });
  } else if (style === 'triple') {
    [659.25, 880, 659.25].forEach((frequency, index) => {
      tone(audioContext, {
        frequency,
        start: now + index * 0.12,
        duration: 0.16,
        type: 'sine',
        volume: level,
      });
    });
  } else {
    [880, 1174.66, 1567.98].forEach((frequency, index) => {
      tone(audioContext, {
        frequency,
        start: now + index * 0.09,
        duration: 0.3,
        type: 'sine',
        volume: level * 0.8,
      });
    });
  }
}

function ensureLayer(position = 'top-right') {
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'notification-layer';
    layer.id = 'notification-layer';
    layer.setAttribute('aria-live', 'polite');
    layer.setAttribute('aria-atomic', 'false');
    document.body.appendChild(layer);
  }
  layer.className = 'notification-layer';
  layer.classList.add(POSITION_CLASSES[position] || POSITION_CLASSES['top-right']);
  return layer;
}

function notificationContent(item, prefs) {
  const copy = buildNotificationCopy(prefs, item);
  const language = getLanguage() === 'en' ? 'en' : 'fr';
  const details = [prefs.showBrand ? item.brand : '', prefs.showBrand ? item.size : '', prefs.showBrand ? item.condition : '']
    .filter(Boolean)
    .join(' · ');
  const price = prefs.showPrice ? formatPrice(item.priceCents, item.currency) : '';
  const monitor = prefs.showMonitor ? item.monitor?.name || t('Recherche') : '';
  const time = prefs.showTime ? relativeTime(item.discoveredAt || new Date().toISOString()) : '';
  return { copy, language, details, price, monitor, time };
}

function dismiss(element) {
  if (!element.isConnected) return;
  element.classList.add('is-leaving');
  setTimeout(() => element.remove(), 220);
}

export function showListingNotification(item, prefs, { onActivate = null } = {}) {
  if (!item || !prefs?.enabled || prefs.inApp === false) return null;
  const stack = ensureLayer(prefs.position);
  const content = notificationContent(item, prefs);
  const element = document.createElement('article');
  element.className = 'app-notification';
  element.dataset.vintedId = item.vintedId || '';
  const image = prefs.showImage && item.imageUrl
    ? `<img src="${esc(item.imageUrl)}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer" />`
    : `<span class="app-notification-fallback">${ICON('tag')}</span>`;
  element.innerHTML = `
    <button class="app-notification-close" type="button" aria-label="${esc(t('Fermer'))}">${ICON('x')}</button>
    <div class="app-notification-media">${image}</div>
    <div class="app-notification-body">
      <div class="app-notification-eyebrow">
        <span class="live-dot"></span>
        <span>${esc(content.copy.title)}</span>
        ${content.time ? `<span class="app-notification-time">${esc(content.time)}</span>` : ''}
      </div>
      <strong class="app-notification-title" data-i18n-skip>${esc(item.title || t('Annonce Vinted'))}</strong>
      <div class="app-notification-meta">
        ${content.price ? `<span class="app-notification-price">${esc(content.price)}</span>` : ''}
        ${content.details ? `<span data-i18n-skip>${esc(content.details)}</span>` : ''}
        ${content.monitor ? `<span class="app-notification-monitor">${ICON('radar')}<span data-i18n-skip>${esc(content.monitor)}</span></span>` : ''}
      </div>
      <div class="app-notification-foot">
        <span>${esc(content.language === 'en' ? 'Click to open the listing' : 'Cliquez pour ouvrir l’annonce')}</span>
        <span class="app-notification-open">${ICON('arrow-up-right')}</span>
      </div>
    </div>
  `;
  element.querySelector('.app-notification-close').addEventListener('click', (event) => {
    event.stopPropagation();
    dismiss(element);
  });
  element.addEventListener('click', () => {
    dismiss(element);
    if (onActivate) {
      onActivate(item, prefs);
    } else if (prefs.clickOpensVinted && item.url) {
      window.open(item.url, '_blank', 'noopener');
    } else {
      window.location.assign('/annonces');
    }
  });
  stack.appendChild(element);
  while (stack.children.length > 4) stack.firstElementChild.remove();
  const duration = Math.max(3, Math.min(30, Number(prefs.duration) || 8)) * 1000;
  let timer = setTimeout(() => dismiss(element), duration);
  element.addEventListener('mouseenter', () => clearTimeout(timer));
  element.addEventListener('mouseleave', () => {
    timer = setTimeout(() => dismiss(element), 2600);
  });
  if (prefs.sound) playNotificationSound(prefs.soundStyle, prefs.volume, prefs.customSoundUrl);
  return element;
}

export function showPushNotification(payload, prefs) {
  const item = {
    vintedId: payload.vintedId,
    title: payload.title,
    url: payload.vintedUrl || payload.url,
    imageUrl: payload.image,
    priceCents: null,
    monitor: { name: payload.monitorName },
  };
  const stack = ensureLayer(prefs?.position || 'top-right');
  const element = document.createElement('article');
  element.className = 'app-notification is-system';
  element.innerHTML = `
    <button class="app-notification-close" type="button" aria-label="${esc(t('Fermer'))}">${ICON('x')}</button>
    <div class="app-notification-media"><span class="app-notification-fallback">${ICON('bell')}</span></div>
    <div class="app-notification-body">
      <div class="app-notification-eyebrow">
        <span class="live-dot"></span>
        <span data-i18n-skip>${esc(payload.title || 'ZNK COP')}</span>
      </div>
      <strong class="app-notification-title" data-i18n-skip>${esc(payload.body || '')}</strong>
      ${payload.monitorName ? `<div class="app-notification-meta"><span class="app-notification-monitor">${ICON('radar')}<span data-i18n-skip>${esc(payload.monitorName)}</span></span></div>` : ''}
    </div>
  `;
  element.querySelector('.app-notification-close').addEventListener('click', (event) => {
    event.stopPropagation();
    dismiss(element);
  });
  element.addEventListener('click', () => {
    dismiss(element);
    const target = payload.vintedUrl || payload.url;
    if (target) window.open(target, '_blank', 'noopener');
  });
  stack.appendChild(element);
  while (stack.children.length > 4) stack.firstElementChild.remove();
  const duration = Math.max(3, Math.min(30, Number(prefs?.duration) || 8)) * 1000;
  setTimeout(() => dismiss(element), duration);
  if (prefs?.sound) playNotificationSound(prefs.soundStyle, prefs.volume, prefs.customSoundUrl);
  return element;
}

export function showTestNotification(prefs) {
  if (prefs?.sound) playNotificationSound(prefs.soundStyle, prefs.volume, prefs.customSoundUrl);
  const stack = ensureLayer(prefs?.position || 'top-right');
  const element = document.createElement('article');
  element.className = 'app-notification is-test';
  element.innerHTML = `
    <button class="app-notification-close" type="button" aria-label="${esc(t('Fermer'))}">${ICON('x')}</button>
    <div class="app-notification-media"><span class="app-notification-fallback">${ICON('sparkles')}</span></div>
    <div class="app-notification-body">
      <div class="app-notification-eyebrow"><span class="live-dot"></span><span>${esc(t('Aperçu des notifications'))}</span></div>
      <strong class="app-notification-title">${esc(t('Tout est prêt.'))}</strong>
      <div class="app-notification-meta"><span>${esc(t('Vos nouvelles annonces apparaîtront exactement comme ceci.'))}</span></div>
    </div>
  `;
  element.querySelector('.app-notification-close').addEventListener('click', (event) => {
    event.stopPropagation();
    dismiss(element);
  });
  element.addEventListener('click', () => dismiss(element));
  stack.appendChild(element);
  while (stack.children.length > 4) stack.firstElementChild.remove();
  const duration = Math.max(3, Math.min(30, Number(prefs?.duration) || 8)) * 1000;
  setTimeout(() => dismiss(element), duration);
  return element;
}

export function dismissAllNotifications() {
  if (!layer) return;
  [...layer.children].forEach((element) => element.remove());
}
