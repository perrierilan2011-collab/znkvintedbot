import crypto from 'node:crypto';

export function uid() {
  return crypto.randomUUID();
}

export function formatMoney(cents, currency = 'EUR') {
  if (cents === null || cents === undefined) return 'Prix non indiqué';
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: currency || 'EUR',
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} €`;
  }
}

export function truncate(value, length = 900) {
  const string = String(value || '');
  return string.length > length ? `${string.slice(0, length - 1)}…` : string;
}

export function cleanSingleLine(value, length = 240) {
  return truncate(String(value || '').replace(/\s+/g, ' ').trim(), length);
}

export function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

export function startOfYesterday() {
  const date = startOfToday();
  date.setDate(date.getDate() - 1);
  return date;
}

export function isDiscordWebhook(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:') return false;
    if (!['discord.com', 'discordapp.com', 'canary.discord.com', 'ptb.discord.com'].includes(url.hostname)) {
      return false;
    }
    return /^\/api\/webhooks\/\d{10,24}\/[\w.-]{20,}$/.test(url.pathname);
  } catch {
    return false;
  }
}

export function redactWebhook(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const parts = url.pathname.split('/').filter(Boolean);
    const token = parts[parts.length - 1] || '';
    return `••••••••${token.slice(-4)}`;
  } catch {
    return '••••••••';
  }
}

export function isDiscordChannelId(value) {
  return typeof value === 'string' && /^\d{17,24}$/.test(value);
}

export function isSafeVintedImage(value) {
  if (typeof value !== 'string' || !value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /(^|\.)vinted\.net$/i.test(url.hostname);
  } catch {
    return false;
  }
}

export function formatRelativeShort(iso) {
  if (!iso) return '—';
  const delta = Date.now() - new Date(iso).getTime();
  if (delta < 60_000) return "à l'instant";
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  return `il y a ${days} j`;
}
