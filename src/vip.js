import { config } from './config.js';
import { db } from './db.js';

const DISCORD_API = 'https://discord.com/api/v10';
const ROLE_CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_THROTTLE_MS = 60 * 1000;
const ERROR_THROTTLE_MS = 15 * 1000;
const REQUEST_TIMEOUT_MS = 6000;
const SYNC_SPACING_MS = 160;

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
  try {
    return guildIdResolver() || config.discordGuildId || null;
  } catch {
    return config.discordGuildId || null;
  }
}

export function parseVipRoles(entries = config.discordVipRoles) {
  const ids = new Set();
  const names = new Set();
  const list = Array.isArray(entries) ? entries : [entries];
  for (const raw of list) {
    const value = String(raw || '')
      .trim()
      .replace(/^@/, '');
    if (!value) continue;
    if (/^\d{15,24}$/.test(value)) ids.add(value);
    else names.add(value.toLowerCase());
  }
  return { ids, names };
}

export function vipRoleConfigured(entries = config.discordVipRoles) {
  const parsed = parseVipRoles(entries);
  return parsed.ids.size > 0 || parsed.names.size > 0;
}

export function vipSyncActive() {
  return Boolean(vipRoleConfigured() && config.discordToken);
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
  const parsed = parseVipRoles();
  return {
    configured: vipRoleConfigured(),
    active: vipSyncActive(),
    roles: [...parsed.ids, ...parsed.names],
    roleIds: [...parsed.ids],
    roleNames: [...parsed.names],
    guildId: resolveGuildId(),
    syncSeconds: config.discordVipSyncSeconds,
  };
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
  start,
  stop,
  resetForTests,
};
