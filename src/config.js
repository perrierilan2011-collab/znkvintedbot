import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.TZ ||= 'Europe/Paris';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function integer(value, fallback, min, max) {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

const PRODUCTION_URL = 'https://znkvintedcop.up.railway.app';

function envList(value) {
  return String(value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function normalizeBaseUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    url.pathname = url.pathname.replace(/\/+$/, '');
    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

function normalizeHeaderSecret(value) {
  return String(value || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim()
    .replace(/^Bearer\s+/i, '')
    .replace(/^["']|["']$/g, '')
    .trim();
}

function normalizeSupabaseUrl(value) {
  let raw = String(value || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
  if (!raw) return '';
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    url.pathname = url.pathname
      .replace(/\/rest\/v1(?:\/.*)?$/i, '')
      .replace(/\/+$/, '');
    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

function isLocalHostname(hostname) {
  const host = String(hostname || '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.localhost')
  );
}

function isLocalUrl(value) {
  try {
    return isLocalHostname(new URL(value).hostname);
  } catch {
    return false;
  }
}

const railwayDomain = String(process.env.RAILWAY_PUBLIC_DOMAIN || '').trim();
const railwayPublicUrl = normalizeBaseUrl(
  railwayDomain
    ? /^https?:\/\//i.test(railwayDomain)
      ? railwayDomain
      : `https://${railwayDomain}`
    : '',
);
const configuredPublicUrl = normalizeBaseUrl(process.env.PUBLIC_URL);
// Un PUBLIC_URL localhost copié depuis .env.example ne doit jamais fuiter
// dans les liens Discord d'un déploiement public.
const deployedPublicUrl =
  railwayPublicUrl || (process.env.RAILWAY_ENVIRONMENT ? PRODUCTION_URL : '');
const publicUrl =
  configuredPublicUrl && !(isLocalUrl(configuredPublicUrl) && deployedPublicUrl)
    ? configuredPublicUrl
    : deployedPublicUrl || configuredPublicUrl || PRODUCTION_URL;

const dataDir = path.resolve(rootDir, process.env.DATA_DIR || 'data');

export const MIN_SCAN_INTERVAL_SECONDS = 2;
export const MAX_SCAN_INTERVAL_SECONDS = 3600;
export const SCAN_INTERVAL_PRESETS = Object.freeze([5, 60, 120, 300, 900, 1800]);
export const ALLOWED_INTERVALS = SCAN_INTERVAL_PRESETS;

const maxMonitorLinks = integer(process.env.MAX_MONITOR_LINKS, 10, 1, 100);
const freeMaxMonitors = integer(process.env.FREE_MAX_MONITORS, 5, 1, 10000);
const vipMaxMonitors = integer(process.env.VIP_MAX_MONITORS, 50, 1, 10000);
const adminMaxMonitors = integer(process.env.ADMIN_MAX_MONITORS, 1000, 1, 10000);
const freeMaxMonitorLinks = integer(process.env.FREE_MAX_MONITOR_LINKS, 1, 1, 100);
const vipMaxMonitorLinks = integer(process.env.VIP_MAX_MONITOR_LINKS, maxMonitorLinks, 1, 100);
const adminMaxMonitorLinks = integer(process.env.ADMIN_MAX_MONITOR_LINKS, 100, 1, 100);

export const config = {
  rootDir,
  dataDir,
  port: integer(process.env.PORT, 3000, 1, 65535),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  publicUrl,
  dashboardPassword: process.env.DASHBOARD_PASSWORD || '',
  sessionSecret: process.env.SESSION_SECRET || '',
  scanConcurrency: integer(process.env.SCAN_CONCURRENCY, 2, 1, 5),
  defaultIntervalSeconds: integer(
    process.env.DEFAULT_INTERVAL_SECONDS,
    5,
    MIN_SCAN_INTERVAL_SECONDS,
    MAX_SCAN_INTERVAL_SECONDS,
  ),
  minScanIntervalSeconds: MIN_SCAN_INTERVAL_SECONDS,
  maxScanIntervalSeconds: MAX_SCAN_INTERVAL_SECONDS,
  scanIntervalPresets: SCAN_INTERVAL_PRESETS,
  discordToken: process.env.DISCORD_TOKEN || '',
  discordClientId: process.env.DISCORD_CLIENT_ID || '',
  discordClientSecret: process.env.DISCORD_CLIENT_SECRET || '',
  discordGuildId: process.env.DISCORD_GUILD_ID || '',
  discordVipRoles: envList(process.env.DISCORD_VIP_ROLE_ID || process.env.DISCORD_VIP_ROLES),
  discordVipSyncSeconds: integer(process.env.DISCORD_VIP_SYNC_SECONDS, 60, 30, 3600),
  // L'intent GuildMembers est demandé automatiquement pour une mise à jour
  // VIP instantanée ; le bot bascule en vérification périodique si Discord le
  // refuse. Seules les valeurs « off », « disabled » ou « none » le coupent.
  discordMemberIntent: !/^(off|disabled|none)$/i.test(
    String(process.env.DISCORD_MEMBER_INTENT || '').trim(),
  ),
  discordRedirectUri:
    process.env.DISCORD_REDIRECT_URI || `${publicUrl}/api/auth/discord/callback`,
  adminDiscord: process.env.ADMIN_DISCORD || process.env.ADMIN_DISCORD_ID || '',
  supabaseUrl: normalizeSupabaseUrl(
    process.env.SUPABASE_URL || process.env.SUPABASE_PROJECT_URL || '',
  ),
  supabaseServiceKey: normalizeHeaderSecret(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_KEY ||
      '',
  ),
  supabaseStateTable: (process.env.SUPABASE_STATE_TABLE || 'znk_state').trim() || 'znk_state',
  desktopDownloadUrl:
    process.env.DESKTOP_DOWNLOAD_URL ||
    'https://github.com/perrierilan2011-collab/znkvintedbot/releases/latest/download/ZNK-COP-Setup.exe',
  maxMonitorLinks,
  rankLimits: {
    free: { monitors: freeMaxMonitors, links: freeMaxMonitorLinks },
    vip: { monitors: vipMaxMonitors, links: vipMaxMonitorLinks },
    admin: { monitors: adminMaxMonitors, links: adminMaxMonitorLinks },
  },
  vintedCookie: process.env.VINTED_COOKIE || '',
  userAgent:
    process.env.VINTED_USER_AGENT ||
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Electron/33.0.0 Safari/537.36',
  version: '1.25.1',
};
