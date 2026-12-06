import 'dotenv/config';
import crypto from 'node:crypto';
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
import { filtersToPublic } from './lib/filters.js';
import { startOfToday } from './lib/util.js';
import { notifications } from './notification.js';
import { clearScrapeCache } from './lib/vinted.js';

initDatabase(config.dataDir);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const sessionSecret =
  config.sessionSecret ||
  crypto
    .createHash('sha256')
    .update(`znk-cop::${config.dashboardPassword || 'open'}::${config.publicUrl}`)
    .digest('hex');
const authRequired = Boolean(config.dashboardPassword);
const COOKIE_NAME = 'znk_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const discordService = createDiscordService();
notifications.setDiscordService(discordService);

const loginAttempts = new Map();
const mutationWindows = new Map();
const activeSseClients = new Set();

function sign(value) {
  return crypto.createHmac('sha256', sessionSecret).update(value).digest('base64url');
}

function createSessionToken() {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `v1.${exp}.${crypto.randomBytes(12).toString('base64url')}`;
  return `${payload}.${sign(payload)}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return false;
  const payload = parts.slice(0, 3).join('.');
  const expected = check(parts[3], sign(payload));
  if (!expected) return false;
  const exp = Number(parts[1]);
  return Number.isFinite(exp) && exp > Date.now();
}

function check(left, right) {
  try {
    const a = Buffer.from(String(left));
    const b = Buffer.from(String(right));
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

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

function isAuthenticated(req) {
  if (!authRequired) return true;
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  return verifySessionToken(token);
}

function requireAuth(req, res, next) {
  if (!isAuthenticated(req)) {
    return res.status(401).json({ error: 'Authentification requise.', code: 'AUTH_REQUIRED' });
  }
  next();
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
        imgSrc: ["'self'", 'data:', 'https://*.vinted.net', 'https://*.vinted.com'],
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
app.use(express.json({ limit: '96kb' }));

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
    discord: discordService.isReady() ? 'connected' : config.discordToken ? 'configured' : 'disabled',
    uptime: Math.round(process.uptime()),
    time: new Date().toISOString(),
  });
});

app.get('/api/auth/status', (req, res) => {
  res.json({
    required: authRequired,
    authenticated: isAuthenticated(req),
    product: 'ZNK COP',
    version: config.version,
  });
});

app.post('/api/auth/login', requireDashboardHeader, authRateLimit, async (req, res) => {
  if (!authRequired) return res.json({ ok: true });
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const expected = config.dashboardPassword;
  const passwordHash = crypto.createHash('sha256').update(password).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  if (!crypto.timingSafeEqual(passwordHash, expectedHash)) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    return res.status(401).json({ error: 'Mot de passe incorrect.' });
  }
  loginAttempts.delete(req.ip || 'unknown');
  res.cookie(COOKIE_NAME, createSessionToken(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
  res.json({ ok: true });
});

app.post('/api/auth/logout', requireDashboardHeader, (req, res) => {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
  });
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

function monitorResponse(monitor) {
  return toPublicMonitor(monitor, engine);
}

app.get('/api/overview', (req, res) => {
  const today = startOfToday().toISOString();
  const stats = db.getStats(today);
  const monitors = db.listMonitorsWithCounts(today).map(monitorResponse);
  const items = db.getLatestItems(9).map(toPublicItem);
  const activity = db.getActivity(9).map(toPublicActivity);
  const days = db.getItemsByDay(7);
  const errors = monitors.filter((monitor) => monitor.status === 'error').length;
  res.json({
    stats: {
      ...stats,
      errorMonitors: errors,
      discordReady: discordService.isReady(),
      discordConfigured: Boolean(config.discordToken),
      authRequired,
    },
    monitors,
    items,
    activity,
    days,
    serverTime: new Date().toISOString(),
  });
});

app.get('/api/monitors', (req, res) => {
  const today = startOfToday().toISOString();
  res.json({ monitors: db.listMonitorsWithCounts(today).map(monitorResponse) });
});

app.post('/api/monitors', (req, res) => {
  try {
    const monitor = engine.createMonitor(req.body || {}, { source: 'dashboard' });
    res.status(201).json({ monitor: monitorResponse(db.getMonitor(monitor.id)) });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.patch('/api/monitors/:id', (req, res) => {
  try {
    engine.updateMonitor(req.params.id, req.body || {});
    res.json({ monitor: monitorResponse(db.getMonitor(req.params.id)) });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.delete('/api/monitors/:id', (req, res) => {
  try {
    const monitor = engine.deleteMonitor(req.params.id);
    res.json({ ok: true, monitor: { id: monitor.id, name: monitor.name } });
  } catch (error) {
    sendApiError(res, error);
  }
});

app.post('/api/monitors/:id/scan', (req, res) => {
  const monitor = db.getMonitor(req.params.id);
  if (!monitor) return res.status(404).json({ error: 'Surveillance introuvable.' });
  if (engine.isScanning(monitor.id)) {
    return res.status(202).json({ ok: true, alreadyScanning: true });
  }
  engine.trigger(monitor.id);
  res.status(202).json({ ok: true });
});

app.post('/api/scan-all', (req, res) => {
  const monitors = db.listMonitors().filter((monitor) => monitor.enabled);
  let launched = 0;
  for (const monitor of monitors) {
    if (!engine.isScanning(monitor.id)) {
      engine.trigger(monitor.id);
      launched += 1;
    }
  }
  res.status(202).json({ ok: true, launched });
});

app.post('/api/monitors/:id/test', async (req, res) => {
  try {
    const result = await engine.testNotification(req.params.id);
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
  const { rows, total } = db.getItems({ monitorId, search, page, limit, sort });
  res.json({
    items: rows.map(toPublicItem),
    page,
    limit,
    total,
    hasMore: page * limit < total,
  });
});

app.get('/api/items/:id', (req, res) => {
  const item = db.getItem(Number.parseInt(req.params.id, 10));
  if (!item) return res.status(404).json({ error: 'Annonce introuvable.' });
  res.json({ item: toPublicItem(item) });
});

app.get('/api/activity', (req, res) => {
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 30));
  res.json({ activity: db.getActivity(limit).map(toPublicActivity) });
});

app.get('/api/deliveries', (req, res) => {
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 40));
  res.json({ deliveries: db.getDeliveries(limit).map(toPublicDelivery) });
});

app.post('/api/deliveries/:id/retry', (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const changed = db.retryDelivery(id);
  if (!changed) return res.status(404).json({ error: 'Alerte introuvable ou déjà en cours.' });
  res.json({ ok: true });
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
    if (!client.alive) return;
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
  if (error instanceof ValidationError) {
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
    maxAge: config.isProduction ? '1h' : 0,
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  }),
);

app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api/') && req.accepts('html')) {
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
  console.log(`[znk-cop] Authentification : ${authRequired ? 'activée' : 'ouverte (DASHBOARD_PASSWORD non défini)'}`);
  if (config.discordToken) {
    void discordService.start();
  } else {
    console.log('[discord] Bot désactivé (DISCORD_TOKEN non défini). Les webhooks restent disponibles.');
  }
  engine.start();
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[znk-cop] Arrêt (${signal})…`);
  engine.stop();
  for (const client of activeSseClients) {
    try {
      client.res.end();
    } catch {}
  }
  await discordService.stop().catch(() => {});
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
