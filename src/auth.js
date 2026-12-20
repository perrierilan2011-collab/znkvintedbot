import crypto from 'node:crypto';
import { config } from './config.js';
import { db } from './db.js';
import { decryptToken, encryptToken } from './token-crypto.js';

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const OAUTH_SCOPES = ['identify', 'guilds.join'];
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const DISCORD_API = 'https://discord.com/api';
const TOKEN_REFRESH_MARGIN_MS = 60 * 1000;
const refreshingTokens = new Map();

const sessionSecret =
  config.sessionSecret ||
  crypto
    .createHash('sha256')
    .update(
      `znk-cop::${config.discordClientSecret || config.dashboardPassword || crypto.randomBytes(32).toString('hex')}::${config.publicUrl}`,
    )
    .digest('hex');

function sign(value) {
  return crypto.createHmac('sha256', sessionSecret).update(value).digest('base64url');
}

function safeEqual(left, right) {
  try {
    const a = Buffer.from(String(left));
    const b = Buffer.from(String(right));
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function createToken(prefix, payload) {
  const body = `${prefix}.${payload}`;
  return `${body}.${sign(body)}`;
}

function readToken(prefix, token) {
  if (!token || typeof token !== 'string') return null;
  const lastDot = token.lastIndexOf('.');
  if (lastDot < 0) return null;
  const body = token.slice(0, lastDot);
  const signature = token.slice(lastDot + 1);
  const marker = `${prefix}.`;
  if (!body.startsWith(marker)) return null;
  if (!safeEqual(signature, sign(body))) return null;
  return body.slice(marker.length);
}

export function oauthConfigured() {
  return Boolean(config.discordClientId && config.discordClientSecret);
}

export function authRequired() {
  // ZNK COP is Discord-only: never fall back to open access or a password.
  return true;
}

export function guildJoinConfigured(guildId = config.discordGuildId) {
  return Boolean(guildId && config.discordToken);
}

export function adminIdentities() {
  const raw = String(config.adminDiscord || '')
    .split(',')
    .map((entry) => entry.trim().replace(/^@/, '').toLowerCase())
    .filter(Boolean);
  return {
    raw,
    ids: new Set(raw.filter((entry) => /^\d{15,24}$/.test(entry))),
    handles: new Set(raw.filter((entry) => !/^\d{15,24}$/.test(entry))),
  };
}

export function isAdminIdentity(profile) {
  const identities = adminIdentities();
  if (!identities.raw.length) return false;
  if (profile?.id && identities.ids.has(String(profile.id))) return true;
  const candidates = [
    profile?.username,
    profile?.global_name,
    profile?.globalName,
    profile?.discriminator ? `${profile?.username}#${profile.discriminator}` : '',
  ]
    .filter(Boolean)
    .map((value) => String(value).trim().replace(/^@/, '').toLowerCase());
  return candidates.some((value) => identities.handles.has(value));
}

export function avatarUrl(user) {
  if (!user?.id) return null;
  if (user.avatar) {
    return `https://cdn.discordapp.com/avatars/${encodeURIComponent(user.id)}/${encodeURIComponent(user.avatar)}.png?size=128`;
  }
  try {
    const index = user.discriminator && user.discriminator !== '0'
      ? Number(user.discriminator) % 5
      : Number((BigInt(user.id) >> 22n) % 6n);
    return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
  } catch {
    return null;
  }
}

export function vipSourceFor(user) {
  if (!user || !Number(user.is_vip)) return null;
  const manual = Boolean(Number(user.vip_manual));
  const discord = Boolean(Number(user.vip_discord));
  if (manual && discord) return 'manual+discord';
  if (discord) return 'discord';
  if (manual) return 'manual';
  // Comptes VIP historiques sans source enregistrée : attribution manuelle.
  return 'manual';
}

export function publicUser(user) {
  if (!user) return null;
  const vipSource = vipSourceFor(user);
  return {
    id: user.id,
    username: user.username,
    globalName: user.global_name || null,
    discriminator: user.discriminator || null,
    avatarUrl: avatarUrl(user),
    isAdmin: Boolean(user.is_admin),
    isVip: Boolean(user.is_vip),
    vipSource,
    vipManual: vipSource === 'manual' || vipSource === 'manual+discord',
    vipDiscord: Boolean(Number(user.vip_discord)),
    vipSince: user.vip_since || null,
    monitorCount: Number(user.monitor_count ?? 0),
    createdAt: user.created_at,
    lastLoginAt: user.last_login_at,
  };
}

export function actorFromUser(user, mode = 'discord') {
  if (!user) return null;
  const vipSource = vipSourceFor(user);
  return {
    id: user.id,
    username: user.username,
    globalName: user.global_name || null,
    avatarUrl: avatarUrl(user),
    isAdmin: Boolean(user.is_admin),
    isVip: Boolean(user.is_vip),
    vipSource,
    mode,
  };
}

export function ensureDiscordUser(profile) {
  const id = String(profile?.id || '');
  if (!/^\d{15,24}$/.test(id)) throw new Error('Profil Discord invalide.');
  const user = db.upsertUser({
    id,
    username: profile.username || profile.global_name || profile.globalName || id,
    globalName: profile.global_name || profile.globalName || null,
    discriminator: profile.discriminator || null,
    avatar: profile.avatar || null,
    isAdmin: isAdminIdentity(profile),
  });
  if (user.is_admin) db.claimUnownedMonitors(user.id);
  return user;
}

export function createSessionToken({ userId = null, mode = 'discord' } = {}) {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `${exp}.${mode}.${userId ? encodeURIComponent(userId) : '-'}.${crypto.randomBytes(12).toString('base64url')}`;
  return createToken('v2', payload);
}

export function readSessionToken(token) {
  const payload = readToken('v2', token);
  if (!payload) return null;
  const parts = payload.split('.');
  if (parts.length !== 4) return null;
  const exp = Number(parts[0]);
  if (!Number.isFinite(exp) || exp <= Date.now()) return null;
  return {
    mode: parts[1],
    userId: parts[2] === '-' ? null : decodeURIComponent(parts[2]),
    expiresAt: exp,
  };
}

function adminFlagForUser(user) {
  return isAdminIdentity({
    id: user.id,
    username: user.username,
    global_name: user.global_name,
    discriminator: user.discriminator,
  });
}

export function actorFromSessionToken(token) {
  const session = readSessionToken(token);
  if (!session) return null;
  // Only Discord sessions are accepted. Legacy password sessions are rejected.
  if (session.mode !== 'discord') return null;
  const user = db.getUser(session.userId);
  if (!user) return null;
  return actorFromUser({ ...user, is_admin: adminFlagForUser(user) ? 1 : 0 }, 'discord');
}

export function createOAuthState() {
  const payload = `${Date.now() + OAUTH_STATE_TTL_MS}.${crypto.randomBytes(16).toString('base64url')}`;
  return createToken('v1', payload);
}

export function verifyOAuthState(token) {
  const payload = readToken('v1', token);
  if (!payload) return false;
  const parts = payload.split('.');
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  return Number.isFinite(exp) && exp > Date.now();
}

export function buildAuthorizeUrl(state) {
  const url = new URL('https://discord.com/oauth2/authorize');
  url.searchParams.set('client_id', config.discordClientId);
  url.searchParams.set('redirect_uri', config.discordRedirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', OAUTH_SCOPES.join(' '));
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', 'consent');
  return url.toString();
}

async function discordFetch(url, options) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(15000),
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const error = new Error(
      data?.error_description || data?.message || `Discord a refusé la connexion (${response.status}).`,
    );
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function exchangeDiscordCode(code) {
  if (!oauthConfigured()) throw new Error('La connexion Discord n’est pas configurée.');
  const body = new URLSearchParams({
    client_id: config.discordClientId,
    client_secret: config.discordClientSecret,
    grant_type: 'authorization_code',
    code: String(code || ''),
    redirect_uri: config.discordRedirectUri,
  });
  const token = await discordFetch(`${DISCORD_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!token?.access_token) throw new Error('Discord n’a pas renvoyé de jeton d’accès.');
  return token;
}

export async function fetchDiscordProfile(accessToken) {
  return discordFetch(`${DISCORD_API}/users/@me`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Add a user to a guild with the `guilds.join` OAuth scope.
 * Returns: added | already | invalid | forbidden | missing | rate_limited | error
 */
export async function addGuildMember(guildId, userId, accessToken) {
  if (!guildId || !userId || !accessToken || !config.discordToken) return 'missing';
  for (let attempt = 0; attempt < 5; attempt += 1) {
    let response;
    try {
      response = await fetch(`${DISCORD_API}/v10/guilds/${guildId}/members/${userId}`, {
        method: 'PUT',
        headers: {
          authorization: `Bot ${config.discordToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ access_token: accessToken }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      return 'error';
    }
    if (response.status === 201) return 'added';
    if (response.status === 204) return 'already';
    if (response.status === 429) {
      const payload = await response.json().catch(() => null);
      const retryAfter =
        Number(payload?.retry_after) || Number(response.headers.get('retry-after')) || 1;
      await delay(Math.min(15000, Math.ceil(retryAfter * 1000) + 250));
      continue;
    }
    if (response.status === 400 || response.status === 401) return 'invalid';
    if (response.status === 403) return 'forbidden';
    if (response.status === 404) return 'missing';
    return 'error';
  }
  return 'rate_limited';
}

/**
 * Automatically add a freshly signed-in account to the configured Discord guild.
 * The bot must be in the guild with the "Create Invite" permission.
 */
export async function joinConfiguredGuild(userId, accessToken, guildId = config.discordGuildId) {
  if (!guildJoinConfigured(guildId)) return 'skipped';
  return addGuildMember(guildId, userId, accessToken);
}

function normalizedScopes(value) {
  return [...new Set(String(value || '').split(/\s+/).filter(Boolean))];
}

export function storeDiscordOAuth(userId, token) {
  if (!userId || !token?.access_token) return false;
  const current = db.getUserOAuth(userId);
  const scopes =
    token.scope === undefined || token.scope === null
      ? current?.oauth_scopes || ''
      : normalizedScopes(token.scope).join(' ');
  const expiresIn = Number(token.expires_in);
  const expiresAt =
    Number.isFinite(expiresIn) && expiresIn > 0
      ? new Date(Date.now() + expiresIn * 1000).toISOString()
      : current?.oauth_token_expires_at || null;
  return db.setUserOAuth(userId, {
    accessToken: encryptToken(token.access_token),
    refreshToken: token.refresh_token
      ? encryptToken(token.refresh_token)
      : current?.oauth_refresh_token || null,
    expiresAt,
    scopes,
  });
}

async function refreshDiscordOAuth(refreshToken) {
  const body = new URLSearchParams({
    client_id: config.discordClientId,
    client_secret: config.discordClientSecret,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });
  return discordFetch(`${DISCORD_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
}

export async function getDiscordAccessToken(userId) {
  const oauth = db.getUserOAuth(userId);
  if (!oauth) return null;
  if (!normalizedScopes(oauth.oauth_scopes).includes('guilds.join')) return null;

  const expiresAt = oauth.oauth_token_expires_at
    ? Date.parse(oauth.oauth_token_expires_at)
    : 0;
  if (
    oauth.oauth_access_token &&
    (!Number.isFinite(expiresAt) || expiresAt === 0 || expiresAt > Date.now() + TOKEN_REFRESH_MARGIN_MS)
  ) {
    const accessToken = decryptToken(oauth.oauth_access_token);
    if (accessToken) return accessToken;
  }

  const refreshToken = decryptToken(oauth.oauth_refresh_token);
  if (!refreshToken) {
    if (oauth.oauth_access_token || oauth.oauth_refresh_token) db.clearUserOAuth(userId);
    return null;
  }

  if (refreshingTokens.has(userId)) return refreshingTokens.get(userId);
  const pending = (async () => {
    try {
      const token = await refreshDiscordOAuth(refreshToken);
      if (!token?.access_token) throw new Error('Discord n’a pas renvoyé de jeton.');
      storeDiscordOAuth(userId, token);
      return token.access_token;
    } catch (error) {
      console.warn(`[oauth] Rafraîchissement impossible pour ${userId} : ${error.message}`);
      if ([400, 401].includes(Number(error.status))) db.clearUserOAuth(userId);
      return null;
    } finally {
      refreshingTokens.delete(userId);
    }
  })();
  refreshingTokens.set(userId, pending);
  return pending;
}
