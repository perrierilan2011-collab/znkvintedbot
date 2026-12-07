import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.TZ ||= 'Europe/Paris';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function integer(value, fallback, min, max) {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function baseUrl(value) {
  if (!value) return 'https://znkvintedbot-production.up.railway.app';
  try {
    const url = new URL(value);
    url.pathname = url.pathname.replace(/\/+$/, '');
    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return 'https://znkvintedbot-production.up.railway.app';
  }
}

const dataDir = path.resolve(rootDir, process.env.DATA_DIR || 'data');
const publicUrl = baseUrl(
  process.env.PUBLIC_URL ||
    (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : ''),
);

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
  defaultIntervalSeconds: integer(process.env.DEFAULT_INTERVAL_SECONDS, 5, 5, 3600),
  discordToken: process.env.DISCORD_TOKEN || '',
  discordClientId: process.env.DISCORD_CLIENT_ID || '',
  discordClientSecret: process.env.DISCORD_CLIENT_SECRET || '',
  discordGuildId: process.env.DISCORD_GUILD_ID || '',
  discordRedirectUri:
    process.env.DISCORD_REDIRECT_URI || `${publicUrl}/api/auth/discord/callback`,
  adminDiscord: process.env.ADMIN_DISCORD || process.env.ADMIN_DISCORD_ID || '',
  supabaseUrl: (process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  supabaseStateTable: process.env.SUPABASE_STATE_TABLE || 'znk_state',
  maxMonitorLinks: integer(process.env.MAX_MONITOR_LINKS, 10, 1, 30),
  vintedCookie: process.env.VINTED_COOKIE || '',
  userAgent:
    process.env.VINTED_USER_AGENT ||
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  version: '1.2.0',
};

export const ALLOWED_INTERVALS = [5, 60, 120, 300, 900, 1800];
