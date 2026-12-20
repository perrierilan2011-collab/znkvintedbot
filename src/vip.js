import { config } from './config.js';
import { db } from './db.js';

const DISCORD_API = 'https://discord.com/api/v10';
const ROLE_CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_THROTTLE_MS = 60 * 1000;
const ERROR_THROTTLE_MS = 15 * 1000;
const REQUEST_TIMEOUT_MS = 6000;
const SYNC_SPACING_MS = 160;
const VIP_CONFIG_SETTING = 'discord_vip_config';
const SNOWFLAKE_RE = /^\d{15,24}$/;
// View Channels + Send Messages + Embed Links + Read Message History
const BOT_INVITE_PERMISSIONS = '84992';

let guildIdResolver = () => config.discordGuildId || null;
let changeHandler = null;
let roleCache = { guildId: null, fetchedAt: 0, roles: [] };
const inflight = new Map();
const lastResults = new Map();
let timer = null;
let initialTimer = null;
let activeRun = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeSnowflake(value) {
  if (value === null || value === undefined || value === '') return null;
  const normalized = String(value).trim();
  if (!SNOWFLAKE_RE.test(normalized)) {
    const error = new Error('Identifiant Discord invalide.');
    error.code = 'INVALID_CONFIG';
    throw error;
  }
  return normalized;
}

function readStoredConfig() {
  try {
    const raw = db.getSetting(VIP_CONFIG_SETTING, null);
    if (!raw || typeof raw !== 'object') return {};
    return {
      guildId: SNOWFLAKE_RE.test(String(raw.guildId || '')) ? String(raw.guildId) : null,
      roleId: SNOWFLAKE_RE.test(String(raw.roleId || '')) ? String(raw.roleId) : null,
      updatedAt: raw.updatedAt || null,
    };
  } catch {
    return {};
  }
}

function activeVipRoles() {
  const stored = readStoredConfig();
  if (stored.roleId) return [stored.roleId];
  // Dès que l'administrateur a choisi un serveur dans le panneau, la
  // configuration du panneau prime sur les variables d'environnement.
  if (stored.guildId) return [];
  return config.discordVipRoles;
}

export function getStoredVipConfig() {
  const stored = readStoredConfig();
  return {
    guildId: stored.guildId || null,
    roleId: stored.roleId || null,
    updatedAt: stored.updatedAt || null,
  };
}

export function setStoredVipConfig({ guildId, roleId } = {}) {
  const current = readStoredConfig();
  const nextGuildId = guildId === undefined ? current.guildId || null : normalizeSnowflake(guildId);
  let nextRoleId = roleId === undefined ? current.roleId || null : normalizeSnowflake(roleId);
  if (
    guildId !== undefined &&
    nextGuildId !== (current.guildId || null) &&
    roleId === undefined
  ) {
    // Changer de serveur remet le rôle à zéro : il faut le choisir à nouveau.
    nextRoleId = null;
  }
  const value = {
    guildId: nextGuildId,
    roleId: nextRoleId,
    updatedAt: new Date().toISOString(),
  };
  db.setSetting(VIP_CONFIG_SETTING, value);
  invalidateCaches();
  return value;
}

export function clearStoredVipConfig() {
  try {
    db.setSetting(VIP_CONFIG_SETTING, { guildId: null, roleId: null, updatedAt: new Date().toISOString() });
  } catch {}
  invalidateCaches();
}

function invalidateCaches() {
  roleCache = { guildId: null, fetchedAt: 0, roles: [] };
  lastResults.clear();
}

export function botInviteUrl(clientId = config.discordClientId) {
  const id = String(clientId || '').trim();
  if (!id) return null;
  return `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(id)}&permissions=${BOT_INVITE_PERMISSIONS}&scope=bot%20applications.commands`;
}

export function roleColorHex(color) {
  const numeric = Number(color) || 0;
  if (!numeric) return null;
  return `#${numeric.toString(16).padStart(6, '0')}`;
}

export function avatarUrl(user) {
  if (!user?.id || !user?.avatar) return null;
  const ext = String(user.avatar).startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
}

export function guildIconUrl(guild) {
  if (!guild?.id || !guild?.icon) return null;
  const ext = String(guild.icon).startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${ext}?size=128`;
}

export function setGuildIdResolver(resolver) {
  if (typeof resolver === 'function') guildIdResolver = resolver;
}

export function setChangeHandler(handler) {
  changeHandler = typeof handler === 'function' ? handler : null;
}

function notifyChange(user, hasRole) {
  if (!user || !changeHandler) return;
  try {
    changeHandler(user, hasRole);
  } catch (error) {
    console.warn(`[vip] Notification de changement impossible : ${error.message}`);
  }
}

export function resolveGuildId() {
  const stored = readStoredConfig();
  if (stored.guildId) return stored.guildId;
  try {
    return guildIdResolver() || config.discordGuildId || null;
  } catch {
    return config.discordGuildId || null;
  }
}

export function parseVipRoles(entries = activeVipRoles()) {
  const ids = new Set();
  const names = new Set();
  const list = Array.isArray(entries) ? entries : [entries];
  for (const raw of list) {
    const value = String(raw || '')
      .trim()
      .replace(/^@/, '');
    if (!value) continue;
    if (SNOWFLAKE_RE.test(value)) ids.add(value);
    else names.add(value.toLowerCase());
  }
  return { ids, names };
}

export function vipRoleConfigured(entries = activeVipRoles()) {
  const parsed = parseVipRoles(entries);
  return parsed.ids.size > 0 || parsed.names.size > 0;
}

export function vipSyncActive() {
  return Boolean(vipRoleConfigured() && config.discordToken && resolveGuildId());
}

export function memberHasVipRole(roles = [], expected = { ids: new Set(), names: new Set() }) {
  const ids = expected?.ids instanceof Set ? expected.ids : new Set();
  const names = expected?.names instanceof Set ? expected.names : new Set();
  return (Array.isArray(roles) ? roles : []).some((role) => {
    const value = String(role ?? '');
    return ids.has(value) || names.has(value.toLowerCase());
  });
}

async function discordGet(path, { fetchImpl = fetch, allowNotFound = false } = {}) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let response;
    try {
      response = await fetchImpl(`${DISCORD_API}${path}`, {
        headers: { authorization: `Bot ${config.discordToken}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      const wrapped = new Error(`Discord injoignable (${error.message}).`);
      wrapped.code = 'network';
      throw wrapped;
    }
    if (response.status === 429) {
      const payload = await response.json().catch(() => null);
      const retryAfter =
        Number(payload?.retry_after) || Number(response.headers.get('retry-after')) || 1;
      await sleep(Math.min(5000, Math.ceil(retryAfter * 1000) + 150));
      continue;
    }
    if (response.status === 404 && allowNotFound) return null;
    if (!response.ok) {
      const error = new Error(`Discord a répondu ${response.status}.`);
      error.status = response.status;
      throw error;
    }
    return response.json().catch(() => null);
  }
  const error = new Error('Discord limite les requêtes.');
  error.status = 429;
  throw error;
}

async function resolveExpectedRoleIds(guildId, { fetchImpl = fetch, force = false } = {}) {
  const parsed = parseVipRoles();
  const resolved = new Set(parsed.ids);
  if (!parsed.names.size) return { ids: resolved, ok: resolved.size > 0 };
  const now = Date.now();
  if (
    force ||
    roleCache.guildId !== guildId ||
    !roleCache.roles.length ||
    now - roleCache.fetchedAt > ROLE_CACHE_TTL_MS
  ) {
    try {
      const roles = await discordGet(`/guilds/${guildId}/roles`, { fetchImpl });
      if (!Array.isArray(roles)) throw new Error('Liste des rôles Discord indisponible.');
      roleCache = { guildId, fetchedAt: now, roles };
    } catch (error) {
      // Les identifiants explicites restent utilisables même si la liste des
      // rôles (nécessaire uniquement pour les noms) est indisponible.
      if (resolved.size > 0) return { ids: resolved, ok: true };
      throw error;
    }
  }
  for (const role of roleCache.roles) {
    const name = String(role?.name || '').trim().toLowerCase();
    if (name && parsed.names.has(name)) resolved.add(String(role.id));
  }
  return { ids: resolved, ok: resolved.size > 0 };
}

export function applyDiscordVip(userId, hasRole) {
  const result = db.setUserDiscordVip(String(userId), Boolean(hasRole));
  if (!result.user) return { status: 'unknown-user', changed: false, hasRole: Boolean(hasRole), user: null };
  if (result.changed) {
    console.log(
      `[vip] ${result.user.username} : ${hasRole ? 'VIP activé' : 'VIP retiré'} via le rôle Discord.`,
    );
    notifyChange(result.user, Boolean(hasRole));
  }
  return {
    status: result.changed ? 'updated' : 'unchanged',
    changed: result.changed,
    hasRole: Boolean(hasRole),
    user: result.user,
  };
}

export async function syncUser(
  userId,
  { fetchImpl = fetch, guildId = resolveGuildId(), force = false } = {},
) {
  if (!userId) return { status: 'invalid', changed: false };
  if (!vipSyncActive()) return { status: 'not-configured', changed: false };
  if (!guildId) return { status: 'not-configured', changed: false };
  const key = `${guildId}:${userId}`;
  if (inflight.has(key)) return inflight.get(key);

  const task = (async () => {
    try {
      const expected = await resolveExpectedRoleIds(guildId, { fetchImpl, force });
      if (!expected.ok) {
        return { status: 'role-missing', changed: false };
      }
      const member = await discordGet(
        `/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(userId)}`,
        { fetchImpl, allowNotFound: true },
      );
      const hasRole = Boolean(member && memberHasVipRole(member.roles || [], { ids: expected.ids }));
      return applyDiscordVip(String(userId), hasRole);
    } catch (error) {
      return { status: 'error', changed: false, error: error.message };
    }
  })();

  inflight.set(key, task);
  try {
    return await task;
  } finally {
    inflight.delete(key);
  }
}

export async function syncUserThrottled(
  userId,
  { maxAgeMs = DEFAULT_THROTTLE_MS, force = false, fetchImpl = fetch } = {},
) {
  if (!userId || !vipSyncActive()) return null;
  const cached = lastResults.get(String(userId));
  if (!force && cached && Date.now() - cached.at < maxAgeMs) return cached.result;
  const result = await syncUser(userId, { force, fetchImpl });
  const ttl = result.status === 'error' ? Math.min(maxAgeMs, ERROR_THROTTLE_MS) : maxAgeMs;
  lastResults.set(String(userId), { at: Date.now() - Math.max(0, maxAgeMs - ttl), result });
  return result;
}

export function applyMemberRoles(member) {
  if (!vipRoleConfigured() || !member) return { status: 'not-configured', changed: false };
  const userId = member.user?.id || member.id || member.userId;
  if (!userId) return { status: 'invalid', changed: false };
  const expected = parseVipRoles();
  // Les noms de rôles ne peuvent pas être comparés aux identifiants reçus par la passerelle.
  if (!expected.ids.size) return { status: 'skipped', changed: false };
  const roles = Array.isArray(member.roles)
    ? member.roles
    : member.roles?.cache
      ? [...member.roles.cache.keys()]
      : [];
  const hasRole = memberHasVipRole(roles, { ids: expected.ids });
  return applyDiscordVip(String(userId), hasRole);
}

export async function syncAllUsers({
  fetchImpl = fetch,
  spacingMs = SYNC_SPACING_MS,
  limit = 1000,
  guildId = resolveGuildId(),
} = {}) {
  if (!vipSyncActive() || !guildId) {
    return { status: 'not-configured', configured: false, checked: 0, updated: 0, vip: 0, errors: 0 };
  }
  if (activeRun) return activeRun;
  activeRun = (async () => {
    const users = db.listUsersForVipSync(limit);
    let checked = 0;
    let updated = 0;
    let errors = 0;
    for (const user of users) {
      const result = await syncUser(user.id, { fetchImpl, guildId, force: true });
      checked += 1;
      if (result.changed) updated += 1;
      if (result.status === 'error') errors += 1;
      if (spacingMs > 0 && checked < users.length) await sleep(spacingMs);
    }
    return {
      status: 'done',
      configured: true,
      checked,
      updated,
      vip: db.countVipUsers(),
      errors,
    };
  })();
  try {
    return await activeRun;
  } finally {
    activeRun = null;
  }
}

export function describeVipSync() {
  const stored = readStoredConfig();
  const parsed = parseVipRoles();
  return {
    configured: vipRoleConfigured(),
    active: vipSyncActive(),
    roles: [...parsed.ids, ...parsed.names],
    roleIds: [...parsed.ids],
    roleNames: [...parsed.names],
    guildId: resolveGuildId(),
    storedGuildId: stored.guildId || null,
    envGuildId: config.discordGuildId || null,
    roleId: stored.roleId || null,
    guildSource: stored.guildId ? 'admin' : 'env',
    roleSource: stored.roleId ? 'admin' : stored.guildId ? 'none' : 'env',
    hasToken: Boolean(config.discordToken),
    memberIntent: Boolean(config.discordMemberIntent),
    updatedAt: stored.updatedAt || null,
    syncSeconds: config.discordVipSyncSeconds,
  };
}

export async function fetchBotIdentity({ fetchImpl = fetch } = {}) {
  if (!config.discordToken) return null;
  try {
    return await discordGet('/users/@me', { fetchImpl });
  } catch {
    return null;
  }
}

export async function fetchBotGuilds({ fetchImpl = fetch } = {}) {
  if (!config.discordToken) return { configured: false, guilds: [], error: null };
  try {
    const guilds = await discordGet('/users/@me/guilds?with_counts=true', { fetchImpl });
    const list = (Array.isArray(guilds) ? guilds : []).map((guild) => ({
      id: String(guild.id),
      name: String(guild.name || `Serveur ${guild.id}`),
      iconUrl: guildIconUrl(guild),
      memberCount: Number(guild.approximate_member_count) || null,
    }));
    list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return { configured: true, guilds: list, error: null };
  } catch (error) {
    return { configured: true, guilds: [], error: error.message };
  }
}

export async function fetchGuildRoles(guildId, { fetchImpl = fetch } = {}) {
  if (!config.discordToken) {
    const error = new Error('DISCORD_TOKEN manquant : le bot Discord n’est pas configuré.');
    error.status = 400;
    throw error;
  }
  const id = normalizeSnowflake(guildId);
  if (!id) {
    const error = new Error('Serveur Discord invalide.');
    error.status = 400;
    throw error;
  }
  const roles = await discordGet(`/guilds/${id}/roles`, { fetchImpl });
  if (!Array.isArray(roles)) {
    const error = new Error('Liste des rôles Discord indisponible.');
    error.status = 502;
    throw error;
  }
  return roles
    .filter((role) => String(role?.id || '') !== id)
    .map((role) => ({
      id: String(role.id),
      name: String(role.name || role.id),
      color: Number(role.color) || 0,
      colorHex: roleColorHex(role.color),
      position: Number(role.position) || 0,
      managed: Boolean(role.managed),
      hoist: Boolean(role.hoist),
    }))
    .sort((a, b) => b.position - a.position || a.name.localeCompare(b.name, 'fr'));
}

export function start({ syncNow = false } = {}) {
  if (!vipSyncActive()) return false;
  if (!timer) {
    timer = setInterval(() => {
      void syncAllUsers().catch((error) => {
        console.warn(`[vip] Synchronisation impossible : ${error.message}`);
      });
    }, config.discordVipSyncSeconds * 1000);
    timer.unref?.();
  }
  if (syncNow) {
    if (initialTimer) clearTimeout(initialTimer);
    initialTimer = setTimeout(() => {
      initialTimer = null;
      void syncAllUsers().catch((error) => {
        console.warn(`[vip] Synchronisation initiale impossible : ${error.message}`);
      });
    }, 1500);
    initialTimer.unref?.();
  } else if (!initialTimer) {
    initialTimer = setTimeout(() => {
      initialTimer = null;
      void syncAllUsers().catch((error) => {
        console.warn(`[vip] Synchronisation initiale impossible : ${error.message}`);
      });
    }, 6000);
    initialTimer.unref?.();
  }
  return true;
}

export function stop() {
  if (timer) clearInterval(timer);
  if (initialTimer) clearTimeout(initialTimer);
  timer = null;
  initialTimer = null;
}

export function resetForTests() {
  stop();
  inflight.clear();
  lastResults.clear();
  roleCache = { guildId: null, fetchedAt: 0, roles: [] };
  activeRun = null;
  changeHandler = null;
  guildIdResolver = () => config.discordGuildId || null;
}

export const vipSync = {
  parseVipRoles,
  vipRoleConfigured,
  vipSyncActive,
  memberHasVipRole,
  resolveGuildId,
  setGuildIdResolver,
  setChangeHandler,
  syncUser,
  syncUserThrottled,
  applyDiscordVip,
  applyMemberRoles,
  syncAllUsers,
  describe: describeVipSync,
  getConfig: getStoredVipConfig,
  setConfig: setStoredVipConfig,
  clearConfig: clearStoredVipConfig,
  fetchBotIdentity,
  fetchBotGuilds,
  fetchGuildRoles,
  botInviteUrl,
  avatarUrl,
  guildIconUrl,
  roleColorHex,
  start,
  stop,
  resetForTests,
};
