import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import compression from 'compression';
import helmet from 'helmet';
import { config } from './config.js';
import { closeDatabase, db, initDatabase } from './db.js';
import { createDiscordService } from './discord.js';
import {
  engine,
  toPublicActivity,
  toPublicDelivery,
  toPublicItem,
  toPublicMonitor,
  ValidationError,
} from './engine.js';
import {
  actorFromSessionToken,
  actorFromUser,
  authRequired as authRequiredMode,
  buildAuthorizeUrl,
  createOAuthState,
  createSessionToken,
  ensureDiscordUser,
  exchangeDiscordCode,
  fetchDiscordProfile,
  guildJoinConfigured,
  joinConfiguredGuild,
  oauthConfigured,
  publicUser,
  SESSION_TTL_MS,
  storeDiscordOAuth,
  verifyOAuthState,
  vipSourceFor,
} from './auth.js';
import {
  buildAccess,
  FEATURES,
  FEATURE_LEVELS,
  featureMeta,
  MAX_RANK_LINKS,
  MAX_RANK_MONITORS,
} from './features.js';
import { filtersToPublic, parsePriceToCents } from './lib/filters.js';
import { startOfToday } from './lib/util.js';
import { notifications } from './notification.js';
import { push } from './push.js';
import { resolveMyInstantsSound, SoundError } from './myinstants.js';
import { clearScrapeCache } from './lib/vinted.js';
import { persistence } from './persistence.js';
import { vipSync } from './vip.js';
import {
  DEFAULT_WEBHOOK_TEMPLATE,
  WEBHOOK_VARIABLES,
  sanitizeWebhookTemplateLinks,
  validateWebhookTemplate,
} from './webhook-template.js';

initDatabase(config.dataDir);
await persistence.restore();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const authRequired = authRequiredMode();
const COOKIE_NAME = 'znk_session';
const OAUTH_STATE_COOKIE = 'znk_oauth_state';

const discordService = createDiscordService();
notifications.setDiscordService(discordService);
vipSync.setGuildIdResolver(() => autoJoinGuildId());
vipSync.setChangeHandler((user) => {
  if (!user) return;
  engine.emit('vip:updated', {
    userId: user.id,
    username: user.username,
    isVip: Boolean(user.is_vip),
    vipSource: vipSourceFor(user),
  });
});

engine.events.on('item:new', (item) => {
  void push.notifyNewItem(item);
});

function autoJoinGuildId() {
  return config.discordGuildId || discordService.getGuildId();
}

function vipSyncSnapshot() {
  const intent = discordService.getMemberIntentStatus();
  return {
    ...vipSync.describe(),
    memberIntent: Boolean(intent.active),
    memberIntentBlocked: Boolean(intent.blocked),
  };
}

const loginAttempts = new Map();
const mutationWindows = new Map();
const activeSseClients = new Set();

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const pair of header.split(';')) {
    const index = pair.indexOf('=');
    if (index < 0) continue;
    const key = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(value);
      } catch {
        cookies[key] = value;
      }
    }
  }
  return cookies;
}

function actorForRequest(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  return actorFromSessionToken(token);
}

function requireAuth(req, res, next) {
  req.actor = req.actor || actorForRequest(req);
  if (!req.actor) {
    return res.status(401).json({ error: 'Authentification requise.', code: 'AUTH_REQUIRED' });
  }
  next();
}

function requireAdmin(req, res, next) {
  req.actor = req.actor || actorForRequest(req);
  if (!req.actor) {
    return res.status(401).json({ error: 'Authentification requise.', code: 'AUTH_REQUIRED' });
  }
  if (!req.actor.isAdmin) {
    return res.status(403).json({ error: 'Accès réservé à l’administrateur.' });
  }
  next();
}

function scopeOwnerId(actor) {
  return actor?.id && !actor?.isAdmin ? actor.id : null;
}

function sessionCookieOptions(maxAge = SESSION_TTL_MS) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
    maxAge,
  };
}

function setSessionCookie(res, token) {
  res.cookie(COOKIE_NAME, token, sessionCookieOptions());
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
  });
}

function isClientError(error) {
  const status = Number(error?.status);
  return Number.isInteger(status) && status >= 400 && status < 500;
}

function requireDashboardHeader(req, res, next) {
  if (req.get('x-znk-client') !== 'dashboard') {
    return res.status(403).json({ error: 'Requête refusée.' });
  }
  next();
}

function rateLimitStore(store, key, limit, windowMs) {
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || now > entry.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1 };
  }
  entry.count += 1;
  return { allowed: entry.count <= limit, remaining: Math.max(0, limit - entry.count) };
}

function authRateLimit(req, res, next) {
  const key = req.ip || 'unknown';
  const result = rateLimitStore(loginAttempts, key, 12, 15 * 60 * 1000);
  if (!result.allowed) {
    return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans quelques minutes.' });
  }
  next();
}

function mutationRateLimit(req, res, next) {
  const key = req.ip || 'unknown';
  const result = rateLimitStore(mutationWindows, key, 40, 60 * 1000);
  if (!result.allowed) {
    return res.status(429).json({ error: 'Trop d’actions en peu de temps. Patientez une minute.' });
  }
  next();
}

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: [
          "'self'",
          'data:',
          'https://*.vinted.net',
          'https://*.vinted.com',
          'https://cdn.discordapp.com',
          'https://media.discordapp.net',
        ],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }),
);
app.use(
  compression({
    threshold: 1024,
    filter: (req, res) => req.path !== '/api/events' && compression.filter(req, res),
  }),
);
app.use(express.json({ limit: '256kb' }));

app.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', (req, res) => {
  let databaseOk = false;
  try {
    db.getStats(startOfToday().toISOString());
    databaseOk = true;
  } catch {
    databaseOk = false;
  }
  res.status(databaseOk ? 200 : 503).json({
    ok: databaseOk,
    version: config.version,
    database: databaseOk,
    persistence: persistence.configured ? (persistence.ready ? 'ready' : 'error') : 'local',
    discord: discordService.isReady() ? 'connected' : config.discordToken ? 'configured' : 'disabled',
    instantVip: discordService.hasMemberIntent(),
    desktopDownload: config.desktopDownloadUrl,
    uptime: Math.round(process.uptime()),
    time: new Date().toISOString(),
  });
});

app.get(['/telecharger', '/download/windows'], (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.redirect(302, config.desktopDownloadUrl);
});

app.get('/api/auth/status', (req, res) => {
  const actor = actorForRequest(req);
  res.json({
    required: true,
    authenticated: Boolean(actor),
    oauth: oauthConfigured(),
    discordOnly: true,
    autoJoin: guildJoinConfigured(autoJoinGuildId()),
    user: actor,
    product: 'ZNK COP',
    version: config.version,
  });
});

app.get('/api/auth/discord', authRateLimit, (req, res) => {
  if (!oauthConfigured()) {
    return res.status(503).type('text').send('La connexion Discord n’est pas configurée.');
  }
  const state = createOAuthState();
  res.cookie(OAUTH_STATE_COOKIE, state, sessionCookieOptions(10 * 60 * 1000));
  res.redirect(buildAuthorizeUrl(state));
});

app.get('/api/auth/discord/callback', authRateLimit, async (req, res) => {
  const stateCookie = parseCookies(req.headers.cookie)[OAUTH_STATE_COOKIE];
  res.clearCookie(OAUTH_STATE_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
  });
  if (!oauthConfigured()) return res.redirect('/?auth=discord_unconfigured');
  if (req.query.error) return res.redirect('/?auth=discord_denied');
  if (!req.query.code || !req.query.state || req.query.state !== stateCookie || !verifyOAuthState(req.query.state)) {
    return res.redirect('/?auth=discord_state');
  }
  try {
    const token = await exchangeDiscordCode(req.query.code);
    const profile = await fetchDiscordProfile(token.access_token);
    const user = ensureDiscordUser(profile);
    try {
      storeDiscordOAuth(user.id, token);
    } catch (error) {
      console.error('[oauth] jetons non enregistrés :', error.message);
    }
    setSessionCookie(res, createSessionToken({ mode: 'discord', userId: user.id }));
    loginAttempts.delete(req.ip || 'unknown');
    try {
      const guildId = autoJoinGuildId();
      const outcome = await joinConfiguredGuild(user.id, token.access_token, guildId);
      if (outcome === 'added') {
        console.log(`[oauth] ${user.username} ajouté au serveur ${guildId}.`);
      } else if (!['already', 'skipped'].includes(outcome)) {
        console.warn(`[oauth] Ajout au serveur impossible pour ${user.username} : ${outcome}.`);
      }
    } catch (error) {
      console.warn(`[oauth] Ajout au serveur impossible pour ${user.username} : ${error.message}`);
    }
    try {
      // Applique immédiatement le statut VIP si le rôle Discord est déjà présent.
      const vipResult = await vipSync.syncUser(user.id, { force: true });
      if (vipResult.status === 'error') {
        console.warn(`[vip] Vérification du rôle impossible pour ${user.username} : ${vipResult.error}`);
      }
    } catch (error) {
      console.warn(`[vip] Vérification du rôle impossible pour ${user.username} : ${error.message}`);
    }
    return res.redirect('/');
  } catch (error) {
    console.error('[oauth]', error.message);
    return res.redirect('/?auth=discord_error');
  }
});

app.post('/api/auth/logout', requireDashboardHeader, (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path.startsWith('/auth/')) return next();
  return requireAuth(req, res, next);
});

app.use('/api', (req, res, next) => {
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) {
    return mutationRateLimit(req, res, () => requireDashboardHeader(req, res, next));
  }
  next();
});

function monitorResponse(monitor, actor = null) {
  return {
    ...toPublicMonitor(monitor, engine),
    canManage: !actor?.id || actor.isAdmin || monitor.owner_id === actor.id,
  };
}

function canAccessMonitor(actor, monitor) {
  if (!monitor) return false;
  if (!actor?.id || actor.isAdmin) return true;
  return monitor.owner_id === actor.id || Boolean(monitor.is_public);
}

function canManageMonitor(actor, monitor) {
  if (!monitor) return false;
  if (!actor?.id || actor.isAdmin) return true;
  return monitor.owner_id === actor.id;
}

function accessPayload(actor) {
  return buildAccess(actor, db.getFeatureFlags(), db.getRankLimits());
}

function publicMonitorResponse(monitor, actor = null) {
  return {
    ...monitorResponse(monitor, actor),
    ownerName: monitor.owner_name || 'Administrateur',
    copyId: monitor.copy_id || null,
  };
}

function favoriteIdsFor(actor) {
  return new Set(actor?.id ? db.getFavoriteVintedIds(actor.id) : []);
}

function publicItemResponse(row, favoriteIds = null) {
  return {
    ...toPublicItem(row),
    isFavorite: Boolean(favoriteIds?.has(row.vinted_id)),
  };
}

function toPublicFavorite(row) {
  return {
    id: row.item_id || `fav-${row.id}`,
    favoriteId: row.id,
    vintedId: row.vinted_id,
    title: row.title,
    brand: row.brand,
    size: row.size,
    condition: row.condition,
    priceCents: row.price_cents,
    totalPriceCents: row.total_price_cents,
    currency: row.currency,
    imageUrl: row.image_url,
    url: row.url,
    domain: row.domain,
    favouriteCount: row.favourite_count,
    discoveredAt: row.discovered_at || row.created_at,
    postedAt: null,
    postedAgeMinutes: null,
    isBaseline: false,
    notificationStatus: 'none',
    isNew: false,
    isFavorite: true,
    favoritedAt: row.created_at,
    monitor: {
      id: null,
      name: row.monitor_name || '',
      domain: row.domain,
      isPublic: false,
    },
  };
}

function featureWithLevel(feature, flags) {
  const level = FEATURE_LEVELS.includes(flags[feature.key]) ? flags[feature.key] : 'free';
  return {
    ...feature,
    level,
    vipOnly: level === 'vip',
    adminOnly: level === 'admin',
  };
}

function eventMonitorId(event) {
  if (event?.type === 'item:new') return event.payload?.monitor?.id || event.payload?.monitorId || null;
  if (event?.type === 'scan:complete') return event.payload?.monitorId || null;
  return event?.payload?.id || null;
}

function canReceiveEvent(actor, event) {
  if (!actor) return false;
  if (!actor.id || actor.isAdmin) return true;
  if (event?.type === 'vip:updated') {
    return String(event.payload?.userId || '') === String(actor.id);
  }
  const monitorId = eventMonitorId(event);
  if (!monitorId) return false;
  const monitor = db.getMonitor(monitorId);
  return Boolean(monitor && (monitor.owner_id === actor.id || monitor.is_public));
}

app.get('/api/overview', (req, res) => {
  const today = startOfToday().toISOString();
  const ownerId = scopeOwnerId(req.actor);
  const stats = db.getStats(today, ownerId);
  const monitors = db.listMonitorsWithCounts(today, ownerId).map((monitor) => monitorResponse(monitor, req.actor));
  const publicMonitors = db
    .listPublicMonitorsWithCounts(today, req.actor?.id || null)
    .map((monitor) => publicMonitorResponse(monitor, req.actor));
  const favoriteIds = favoriteIdsFor(req.actor);
  const items = db.getLatestItems(9, ownerId).map((row) => publicItemResponse(row, favoriteIds));
  const activity = db.getActivity(9, ownerId).map(toPublicActivity);
  const days = db.getItemsByDay(7, ownerId);
  const errors = monitors.filter((monitor) => monitor.status === 'error').length;
  res.json({
    stats: {
      ...stats,
      errorMonitors: errors,
      discordReady: discordService.isReady(),
      discordConfigured: Boolean(config.discordToken),
      authRequired,
    },
    access: accessPayload(req.actor),
    monitors,
    publicMonitors,
    items,
    favoritesCount: db.countFavorites(req.actor.id),
    activity,
    days,
    serverTime: new Date().toISOString(),
  });
});

app.get('/api/monitors', (req, res) => {
  const today = startOfToday().toISOString();
  res.json({
    monitors: db
      .listMonitorsWithCounts(today, scopeOwnerId(req.actor))
      .map((monitor) => monitorResponse(monitor, req.actor)),
  });
});

function sendSearchExport(res, payload) {
  const date = new Date().toISOString().slice(0, 10);
  const count = payload.searches?.length || 0;
  res.attachment(`znk-cop-${count === 1 ? 'recherche' : 'recherches'}-${date}.json`);
  res.type('application/json');
  res.send(JSON.stringify(payload, null, 2));
}

app.get('/api/monitors/export', (req, res) => {
  try {
    sendSearchExport(res, engine.exportMonitors({ actor: req.actor }));
  } catch (error) {
    sendApiError(res, error);
  }
});

app.get('/api/monitors/:id/export', (req, res) => {
  try {
    sendSearchExport(res, engine.exportMonitor(req.params.id, { actor: req.actor }));
  } catch (error) {
    sendApiError(res, error);
  }
});

app.post('/api/monitors/import', (req, res) => {
  try {
    const result = engine.importMonitors(req.body, { actor: req.actor });
    res.status(result.imported.length ? 201 : 200).json({
      total: result.total,
      imported: result.imported.map((monitor) => monitorResponse(db.getMonitor(monitor.id), req.actor)),
      skipped: result.skipped,
    });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.post('/api/monitors/:id/duplicate', (req, res) => {
  try {
    const monitor = engine.duplicateMonitor(req.params.id, {
      actor: req.actor,
      name: typeof req.body?.name === 'string' ? req.body.name : '',
    });
    res.status(201).json({ monitor: monitorResponse(db.getMonitor(monitor.id), req.actor) });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.get('/api/public/monitors', (req, res) => {
  const today = startOfToday().toISOString();
  res.json({
    monitors: db
      .listPublicMonitorsWithCounts(today, req.actor?.id || null)
      .map((monitor) => publicMonitorResponse(monitor, req.actor)),
  });
});

app.post('/api/public/monitors/:id/copy', (req, res) => {
  try {
    const result = engine.copyPublicMonitor(req.params.id, { actor: req.actor });
    res.status(result.created ? 201 : 200).json({
      created: result.created,
      monitor: monitorResponse(db.getMonitor(result.monitor.id), req.actor),
    });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.post('/api/monitors', (req, res) => {
  try {
    const monitor = engine.createMonitor(req.body || {}, { source: 'dashboard', actor: req.actor });
    res.status(201).json({ monitor: monitorResponse(db.getMonitor(monitor.id), req.actor) });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.patch('/api/monitors/:id', (req, res) => {
  try {
    engine.updateMonitor(req.params.id, req.body || {}, { actor: req.actor });
    res.json({ monitor: monitorResponse(db.getMonitor(req.params.id), req.actor) });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.delete('/api/monitors/:id', (req, res) => {
  try {
    const monitor = engine.deleteMonitor(req.params.id, { actor: req.actor });
    res.json({ ok: true, monitor: { id: monitor.id, name: monitor.name } });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.post('/api/monitors/:id/scan', (req, res) => {
  const monitor = db.getMonitor(req.params.id);
  if (!monitor || !canManageMonitor(req.actor, monitor)) {
    return res.status(404).json({ error: 'Recherche introuvable.' });
  }
  if (!accessPayload(req.actor).manualScan) {
    return res.status(403).json({ error: 'Le scan manuel est réservé aux comptes VIP.' });
  }
  if (engine.isScanning(monitor.id)) {
    return res.status(202).json({ ok: true, alreadyScanning: true });
  }
  engine.trigger(monitor.id, { actor: req.actor });
  res.status(202).json({ ok: true });
});

app.post('/api/scan-all', (req, res) => {
  if (!accessPayload(req.actor).manualScan) {
    return res.status(403).json({ error: 'Le scan manuel est réservé aux comptes VIP.' });
  }
  const ownerId = scopeOwnerId(req.actor);
  const monitors = db
    .listMonitors()
    .filter((monitor) => monitor.enabled && (!ownerId || monitor.owner_id === ownerId));
  let launched = 0;
  for (const monitor of monitors) {
    if (!engine.isScanning(monitor.id)) {
      engine.trigger(monitor.id, { actor: req.actor });
      launched += 1;
    }
  }
  res.status(202).json({ ok: true, launched });
});

app.post('/api/monitors/:id/test', async (req, res) => {
  try {
    const monitor = db.getMonitor(req.params.id);
    if (!monitor || !canManageMonitor(req.actor, monitor)) {
      return res.status(404).json({ error: 'Recherche introuvable.' });
    }
    const result = await engine.testNotification(req.params.id, { actor: req.actor });
    res.json({ ok: true, destination: result.type });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.get('/api/items', (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(48, Math.max(8, Number.parseInt(req.query.limit, 10) || 24));
  const sort = ['recent', 'price_asc', 'price_desc'].includes(req.query.sort) ? req.query.sort : 'recent';
  const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 80) : '';
  const monitorId = typeof req.query.monitor === 'string' ? req.query.monitor : null;
  const textParam = (value, max = 80) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  const condition = textParam(req.query.condition, 500);
  const brand = textParam(req.query.brand, 500);
  const size = textParam(req.query.size, 500);
  const category = textParam(req.query.category, 500);
  const color = textParam(req.query.color, 500);
  let minPriceCents = parsePriceToCents(req.query.minPrice);
  let maxPriceCents = parsePriceToCents(req.query.maxPrice);
  if (minPriceCents !== null && maxPriceCents !== null && minPriceCents > maxPriceCents) {
    [minPriceCents, maxPriceCents] = [maxPriceCents, minPriceCents];
  }
  const ownerId = scopeOwnerId(req.actor);
  const { rows, total } = db.getItems({
    monitorId,
    search,
    page,
    limit,
    sort,
    ownerId,
    minPriceCents,
    maxPriceCents,
    condition,
    brand,
    size,
    category,
    color,
  });
  const favoriteIds = favoriteIdsFor(req.actor);
  res.json({
    items: rows.map((row) => publicItemResponse(row, favoriteIds)),
    facets: db.getItemFacets(ownerId, monitorId),
    page,
    limit,
    total,
    hasMore: page * limit < total,
  });
});

app.get('/api/items/:id', (req, res) => {
  const item = db.getItem(Number.parseInt(req.params.id, 10));
  if (!item) return res.status(404).json({ error: 'Annonce introuvable.' });
  if (
    req.actor?.id &&
    !req.actor.isAdmin &&
    item.monitor_owner_id !== req.actor.id &&
    !item.monitor_is_public
  ) {
    return res.status(404).json({ error: 'Annonce introuvable.' });
  }
  res.json({ item: publicItemResponse(item, favoriteIdsFor(req.actor)) });
});

app.get('/api/favorites', (req, res) => {
  res.json({
    favorites: db.listFavorites(req.actor.id).map(toPublicFavorite),
  });
});

app.post('/api/favorites', (req, res) => {
  try {
    const itemId = Number.parseInt(req.body?.itemId, 10);
    const item = Number.isInteger(itemId) ? db.getItem(itemId) : null;
    if (!item) return res.status(404).json({ error: 'Annonce introuvable.' });
    if (!req.actor.isAdmin && item.monitor_owner_id !== req.actor.id && !item.monitor_is_public) {
      return res.status(404).json({ error: 'Annonce introuvable.' });
    }
    const favorite = db.addFavorite(req.actor.id, item);
    if (!favorite) return res.status(400).json({ error: 'Annonce invalide.' });
    res.status(201).json({
      favorite: toPublicFavorite(favorite),
      count: db.countFavorites(req.actor.id),
    });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.delete('/api/favorites/:vintedId', (req, res) => {
  try {
    const vintedId = String(req.params.vintedId || '').trim().slice(0, 100);
    if (!vintedId) return res.status(400).json({ error: 'Annonce invalide.' });
    db.removeFavorite(req.actor.id, vintedId);
    res.json({ ok: true, favorited: false, count: db.countFavorites(req.actor.id) });
  } catch (error) {
    sendApiError(res, error);
  }
});

function validPushSubscription(input) {
  const endpoint = typeof input?.endpoint === 'string' ? input.endpoint.trim() : '';
  const p256dh = typeof input?.keys?.p256dh === 'string' ? input.keys.p256dh.trim() : '';
  const auth = typeof input?.keys?.auth === 'string' ? input.keys.auth.trim() : '';
  if (!endpoint || endpoint.length > 2048 || !/^https:\/\//i.test(endpoint)) {
    return { error: 'Abonnement push invalide.' };
  }
  if (!p256dh || p256dh.length > 512 || !auth || auth.length > 512) {
    return { error: 'Clés de notification invalides.' };
  }
  return { subscription: { endpoint, keys: { p256dh, auth } } };
}

app.get('/api/push/config', (req, res) => {
  res.json({
    ...push.status(req.actor.id),
    devices: push.list(req.actor.id),
    monitors: db
      .listMonitors()
      .filter((monitor) => monitor.owner_id === req.actor.id)
      .map((monitor) => ({ id: monitor.id, name: monitor.name, enabled: Boolean(monitor.enabled) })),
  });
});

app.get('/api/push/preferences', (req, res) => {
  res.json({ preferences: push.preferences(req.actor.id) });
});

app.get('/api/sounds/myinstants', async (req, res) => {
  try {
    const result = await resolveMyInstantsSound(req.query.url);
    res.json(result);
  } catch (error) {
    if (error instanceof SoundError) {
      return res.status(error.status).json({ error: error.message });
    }
    sendApiError(res, error);
  }
});

app.put('/api/push/preferences', (req, res) => {
  try {
    const preferences = push.savePreferences(req.actor.id, req.body || {});
    res.json({ preferences });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.post('/api/push/subscribe', (req, res) => {
  try {
    const { subscription, error } = validPushSubscription(req.body?.subscription || req.body);
    if (error) return res.status(400).json({ error });
    const saved = push.subscribe(req.actor.id, subscription, req.get('user-agent') || '');
    if (!saved) return res.status(400).json({ error: 'Abonnement push invalide.' });
    if (req.body?.preferences && typeof req.body.preferences === 'object') {
      push.savePreferences(req.actor.id, req.body.preferences);
    }
    res.status(201).json({
      subscription: { endpoint: saved.endpoint },
      subscriptions: db.countPushSubscriptions(req.actor.id),
      preferences: push.preferences(req.actor.id),
    });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.delete('/api/push/subscribe', (req, res) => {
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
  if (!endpoint) return res.status(400).json({ error: 'Abonnement push invalide.' });
  push.unsubscribe(req.actor.id, endpoint);
  res.json({ ok: true, subscriptions: db.countPushSubscriptions(req.actor.id) });
});

app.delete('/api/push/subscriptions', (req, res) => {
  const removed = push.unsubscribeAll(req.actor.id);
  res.json({ ok: true, removed, subscriptions: 0 });
});

app.post('/api/push/test', async (req, res) => {
  try {
    const result = await push.test(req.actor.id);
    if (!result.subscriptions) {
      return res.status(400).json({
        error: 'Activez d’abord les notifications sur cet appareil.',
        subscriptions: 0,
      });
    }
    res.json({ ok: result.sent > 0, ...result });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.get('/api/activity', (req, res) => {
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 30));
  res.json({ activity: db.getActivity(limit, scopeOwnerId(req.actor)).map(toPublicActivity) });
});

app.get('/api/deliveries', (req, res) => {
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 40));
  res.json({ deliveries: db.getDeliveries(limit, scopeOwnerId(req.actor)).map(toPublicDelivery) });
});

app.post('/api/deliveries/:id/retry', (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const delivery = db.getDeliveries(500, scopeOwnerId(req.actor)).find((row) => row.id === id);
  if (!delivery) return res.status(404).json({ error: 'Notification introuvable.' });
  const changed = db.retryDelivery(id);
  if (!changed) return res.status(404).json({ error: 'Notification introuvable ou déjà en cours.' });
  res.json({ ok: true });
});

app.get('/api/admin/overview', requireAdmin, async (req, res) => {
  try {
    const today = startOfToday().toISOString();
    const flags = db.getFeatureFlags();
    const guild = discordService.getGuildStats ? await discordService.getGuildStats() : null;
    const memory = process.memoryUsage();
    res.json({
      stats: {
        ...db.getAdminStats(today),
        uptime: Math.round(process.uptime()),
        memoryBytes: memory.rss,
        heapBytes: memory.heapUsed,
        node: process.version,
        platform: process.platform,
      },
      discord: {
        configured: Boolean(config.discordToken),
        ready: discordService.isReady(),
        guild,
        inviteUrl: vipSync.botInviteUrl(
          config.discordClientId || discordService.getBotUserId?.() || null,
        ),
        memberIntent: discordService.hasMemberIntent(),
        memberIntentBlocked: discordService.getMemberIntentStatus().blocked,
      },
      persistence: persistence.status(),
      features: FEATURES.map((feature) => featureWithLevel(feature, flags)),
      rankLimits: db.getRankLimits(),
      rankLimitsBounds: { maxMonitors: MAX_RANK_MONITORS, maxLinks: MAX_RANK_LINKS },
      webhookTemplate: sanitizeWebhookTemplateLinks(db.getWebhookTemplate()),
      variables: WEBHOOK_VARIABLES,
      defaultWebhookTemplate: DEFAULT_WEBHOOK_TEMPLATE,
      siteUrl: config.publicUrl,
      vipSync: vipSyncSnapshot(),
      days: db.getItemsByDay(7),
      serverTime: new Date().toISOString(),
    });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.post('/api/admin/persistence/retry', requireAdmin, async (req, res) => {
  try {
    const result = await persistence.retry();
    res.json({ result, persistence: persistence.status() });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.post('/api/admin/scan-all', requireAdmin, (req, res) => {
  try {
    const scheduled = engine.rescheduleAllMonitors();
    res.status(202).json({ ok: true, scheduled });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.get('/api/admin/users', requireAdmin, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 80) : '';
  const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
  res.json({
    users: db.listUsers({ search, limit }).map(publicUser),
    total: db.countUsers(),
  });
});

app.patch('/api/admin/users/:id', requireAdmin, (req, res) => {
  const user = db.getUser(req.params.id);
  if (!user) return res.status(404).json({ error: 'Compte introuvable.' });
  if (typeof req.body?.isVip !== 'boolean') {
    return res.status(400).json({ error: 'Le statut VIP est invalide.' });
  }
  const updated = db.setUserVip(user.id, req.body.isVip);
  if (!updated) return res.status(404).json({ error: 'Compte introuvable.' });
  db.addActivity(
    'admin_vip',
    `${req.body.isVip ? 'VIP activé' : 'VIP retiré'} pour ${updated.username}`,
    null,
    updated.id,
  );
  res.json({ user: publicUser(updated) });
});

app.get('/api/admin/discord/guilds', requireAdmin, async (req, res) => {
  try {
    const [identity, result] = await Promise.all([
      vipSync.fetchBotIdentity(),
      vipSync.fetchBotGuilds(),
    ]);
    const describe = vipSync.describe();
    const memberIntent = discordService.getMemberIntentStatus();
    res.json({
      configured: Boolean(config.discordToken),
      ready: discordService.isReady(),
      bot: identity
        ? {
            id: identity.id,
            username: identity.username || 'Bot',
            globalName: identity.global_name || null,
            avatarUrl: vipSync.avatarUrl(identity),
          }
        : null,
      inviteUrl: vipSync.botInviteUrl(config.discordClientId || identity?.id || null),
      guilds: result.guilds || [],
      error: result.error || null,
      selectedGuildId: vipSync.getConfig().guildId || config.discordGuildId || null,
      roleId: describe.roleId,
      memberIntent: Boolean(memberIntent.active),
      memberIntentBlocked: Boolean(memberIntent.blocked),
    });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.post('/api/admin/discord/member-intent/retry', requireAdmin, async (req, res) => {
  try {
    const result = await discordService.upgradeMemberIntent();
    res.json({
      requested: Boolean(result.requested),
      active: Boolean(result.active),
      blocked: Boolean(result.blocked),
      retried: Boolean(result.retried),
      ready: discordService.isReady(),
    });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.get('/api/admin/discord/guilds/:guildId/roles', requireAdmin, async (req, res) => {
  try {
    const roles = await vipSync.fetchGuildRoles(req.params.guildId);
    res.json({
      guildId: String(req.params.guildId),
      roles,
      selectedRoleId: vipSync.describe().roleId,
    });
  } catch (error) {
    const status = Number(error.status);
    res
      .status(status && status >= 400 && status < 500 ? status : 502)
      .json({ error: error.message || 'Liste des rôles indisponible.' });
  }
});

app.put('/api/admin/vip-config', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const guildId = body.guildId === undefined ? undefined : body.guildId === null ? null : String(body.guildId).trim();
    const roleId = body.roleId === undefined ? undefined : body.roleId === null ? null : String(body.roleId).trim();
    if (guildId !== undefined && guildId !== null && !/^\d{15,24}$/.test(guildId)) {
      return res.status(400).json({ error: 'Serveur Discord invalide.' });
    }
    if (roleId !== undefined && roleId !== null && !/^\d{15,24}$/.test(roleId)) {
      return res.status(400).json({ error: 'Rôle Discord invalide.' });
    }
    const saved = vipSync.setConfig({ guildId, roleId });
    const info = vipSync.describe();
    if (info.configured && info.active) {
      vipSync.start();
      // Resynchronise immédiatement tous les comptes avec la nouvelle sélection.
      void vipSync.syncAllUsers().catch((error) => {
        console.warn(`[vip] Synchronisation après changement de rôle impossible : ${error.message}`);
      });
    }
    db.addActivity(
      'admin_vip_config',
      saved.roleId
        ? `Rôle VIP Discord configuré (serveur ${saved.guildId})`
        : `Serveur VIP Discord sélectionné (${saved.guildId || 'aucun'})`,
      null,
      req.actor.id,
    );
    res.json({
      config: saved,
      vipSync: vipSyncSnapshot(),
      syncScheduled: Boolean(info.configured && info.active),
    });
  } catch (error) {
    if (error.code === 'INVALID_CONFIG') {
      return res.status(400).json({ error: error.message });
    }
    sendApiError(res, error);
  }
});

app.post('/api/admin/vip-sync', requireAdmin, async (req, res) => {
  try {
    const result = await vipSync.syncAllUsers();
    if (!result.configured) {
      return res.status(400).json({
        error: 'Synchronisation VIP indisponible : choisissez un serveur et un rôle VIP dans le panneau admin et configurez DISCORD_TOKEN.',
      });
    }
    if (result.updated > 0) {
      db.addActivity(
        'admin_vip_sync',
        `${result.updated} compte${result.updated > 1 ? 's' : ''} VIP mis à jour via les rôles Discord`,
        null,
        req.actor.id,
      );
    }
    res.json(result);
  } catch (error) {
    sendApiError(res, error);
  }
});

app.patch('/api/admin/features', requireAdmin, (req, res) => {
  const key = typeof req.body?.key === 'string' ? req.body.key : '';
  if (!featureMeta(key)) return res.status(400).json({ error: 'Fonctionnalité inconnue.' });
  let level = req.body?.level;
  if (level === undefined && typeof req.body?.vipOnly === 'boolean') {
    level = req.body.vipOnly ? 'vip' : 'free';
  }
  if (!FEATURE_LEVELS.includes(level)) {
    return res.status(400).json({ error: 'Niveau d’accès invalide.' });
  }
  db.setFeatureLevel(key, level);
  const flags = db.getFeatureFlags();
  res.json({
    features: FEATURES.map((feature) => featureWithLevel(feature, flags)),
  });
});

app.patch('/api/admin/limits', requireAdmin, (req, res) => {
  const input =
    req.body?.limits && typeof req.body.limits === 'object' ? req.body.limits : req.body || {};
  const limits = {};
  for (const rank of ['free', 'vip', 'admin']) {
    const entry = input[rank] && typeof input[rank] === 'object' ? input[rank] : {};
    const monitors = Number(entry.monitors);
    const links = Number(entry.links);
    if (!Number.isInteger(monitors) || monitors < 1 || monitors > MAX_RANK_MONITORS) {
      return res.status(400).json({ error: 'Le nombre de recherches autorisées est invalide.' });
    }
    if (!Number.isInteger(links) || links < 1 || links > MAX_RANK_LINKS) {
      return res.status(400).json({ error: 'Le nombre d’URLs par recherche est invalide.' });
    }
    limits[rank] = { monitors, links };
  }
  const saved = db.setRankLimits(limits);
  const flags = db.getFeatureFlags();
  db.addActivity('admin_limits', 'Quotas par grade mis à jour', null, req.actor.id);
  res.json({
    rankLimits: saved,
    features: FEATURES.map((feature) => featureWithLevel(feature, flags)),
  });
});

app.get('/api/admin/webhook-template', requireAdmin, (req, res) => {
  res.json({
    template: sanitizeWebhookTemplateLinks(db.getWebhookTemplate()),
    variables: WEBHOOK_VARIABLES,
    defaultTemplate: DEFAULT_WEBHOOK_TEMPLATE,
  });
});

app.put('/api/admin/webhook-template', requireAdmin, (req, res) => {
  try {
    const template = sanitizeWebhookTemplateLinks(validateWebhookTemplate(req.body || {}));
    db.setWebhookTemplate(template);
    res.json({ template });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.get('/api/events', (req, res) => {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const client = { res, alive: true };
  activeSseClients.add(client);
  res.write(`event: hello\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`);

  const heartbeat = setInterval(() => {
    if (client.alive) res.write(': ping\n\n');
  }, 20000);
  heartbeat.unref?.();

  const onEvent = (event) => {
    if (!client.alive || !canReceiveEvent(req.actor, event)) return;
    res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  };
  engine.events.on('event', onEvent);

  req.on('close', () => {
    client.alive = false;
    clearInterval(heartbeat);
    engine.events.off('event', onEvent);
    activeSseClients.delete(client);
    res.end();
  });
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Endpoint introuvable.' });
});

function sendApiError(res, error) {
  if (error instanceof ValidationError || isClientError(error)) {
    return res.status(error.status).json({ error: error.message });
  }
  console.error('[api]', error);
  const message =
    error?.name === 'TimeoutError'
      ? 'Discord ne répond pas pour le moment. Réessayez dans quelques secondes.'
      : error?.message || 'Une erreur inattendue est survenue.';
  res.status(500).json({ error: message });
}

const publicDir = path.join(config.rootDir, 'public');
const indexFile = path.join(publicDir, 'index.html');

app.use(
  express.static(publicDir, {
    index: false,
    etag: true,
    maxAge: 0,
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html') || /\.(js|css)$/.test(filePath)) {
        res.setHeader('Cache-Control', 'no-cache');
      }
      if (filePath.includes(`${path.sep}fonts${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  }),
);

app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api/') && !path.extname(req.path) && req.accepts('html')) {
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(indexFile);
  }
  next();
});

app.use((req, res) => {
  res.status(404).type('text').send('Introuvable');
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = Number(error?.status || error?.statusCode) || 500;
  if (req.path.startsWith('/api/')) {
    if (status === 400 || error?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Requête invalide.' });
    }
    if (status === 413) {
      return res.status(413).json({ error: 'La requête est trop volumineuse.' });
    }
    console.error('[server]', error);
    return res.status(500).json({ error: 'Une erreur inattendue est survenue.' });
  }
  if (status === 400) return res.status(400).type('text').send('Requête invalide');
  console.error('[server]', error);
  res.status(500).type('text').send('Erreur serveur');
});

const server = http.createServer(app);
server.requestTimeout = 45_000;
server.headersTimeout = 50_000;

server.listen(config.port, '0.0.0.0', () => {
  console.log(`[znk-cop] Dashboard disponible sur http://localhost:${config.port}`);
  console.log(`[znk-cop] Stockage : ${db.path}`);
  console.log(
    `[znk-cop] Authentification : ${
      oauthConfigured() ? 'Discord uniquement' : 'Discord uniquement (OAuth non configuré)'
    }`,
  );
  if (config.discordGuildId) {
    console.log(`[znk-cop] Ajout automatique au serveur Discord ${config.discordGuildId}.`);
  } else if (config.discordToken) {
    console.log('[znk-cop] Ajout automatique : DISCORD_GUILD_ID absent, le premier serveur du bot sera utilisé.');
  }
  if (persistence.configured) {
    console.log(`[znk-cop] Persistance Supabase : ${persistence.ready ? 'prête' : 'indisponible'}`);
  }
  if (config.discordToken) {
    void discordService.start();
  } else {
    console.log('[discord] Bot désactivé (DISCORD_TOKEN non défini). Les webhooks restent disponibles.');
  }
  if (vipSync.vipRoleConfigured()) {
    const info = vipSync.describe();
    if (info.active) {
      console.log(
        `[vip] Rôle(s) VIP Discord : ${info.roles.join(', ')} — synchronisation toutes les ${info.syncSeconds}s.`,
      );
      vipSync.start();
    } else {
      console.log('[vip] DISCORD_VIP_ROLE_ID défini mais DISCORD_TOKEN manquant : synchronisation inactive.');
    }
  }
  engine.start();
  persistence.start();
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[znk-cop] Arrêt (${signal})…`);
  vipSync.stop();
  engine.stop();
  for (const client of activeSseClients) {
    try {
      client.res.end();
    } catch {}
  }
  await discordService.stop().catch(() => {});
  await persistence.stop().catch(() => {});
  clearScrapeCache();
  server.close(() => {
    closeDatabase();
    process.exit(0);
  });
  setTimeout(() => {
    closeDatabase();
    process.exit(1);
  }, 8000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (error) => {
  console.error('[unhandledRejection]', error);
});
