import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { FEATURES, normalizeFeatureLevel, normalizeRankLimits } from './features.js';
import { DEFAULT_WEBHOOK_TEMPLATE } from './webhook-template.js';
import { filtersFromDb } from './lib/filters.js';
import { inferItemColor, inferItemTypeFromListing } from './lib/item-taxonomy.js';

let database;
let databasePath;
let revision = 0;
const SNAPSHOT_TABLES = [
  'users',
  'monitors',
  'monitor_links',
  'items',
  'favorites',
  'push_subscriptions',
  'push_preferences',
  'deliveries',
  'activity',
  'feature_flags',
  'settings',
];

export function initDatabase(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  databasePath = path.join(dataDir, 'znk-cop.sqlite');
  database = new DatabaseSync(databasePath);
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      global_name TEXT,
      discriminator TEXT,
      avatar TEXT,
      is_admin INTEGER NOT NULL DEFAULT 0,
      is_vip INTEGER NOT NULL DEFAULT 0,
      vip_since TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login_at TEXT,
      oauth_access_token TEXT,
      oauth_refresh_token TEXT,
      oauth_token_expires_at TEXT,
      oauth_scopes TEXT
    );

    CREATE TABLE IF NOT EXISTS monitors (
      id TEXT PRIMARY KEY,
      owner_id TEXT,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      normalized_url TEXT NOT NULL,
      domain TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      interval_seconds INTEGER NOT NULL DEFAULT 120,
      webhook_url TEXT,
      discord_channel_id TEXT,
      notify INTEGER NOT NULL DEFAULT 1,
      max_age_hours INTEGER NOT NULL DEFAULT 0,
      filters_json TEXT NOT NULL DEFAULT '{}',
      is_public INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'dashboard',
      initial_sync_done INTEGER NOT NULL DEFAULT 0,
      copied_from_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_checked_at TEXT,
      last_success_at TEXT,
      last_error TEXT,
      last_duration_ms INTEGER,
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      next_check_at TEXT NOT NULL,
      last_item_at TEXT
    );

    CREATE TABLE IF NOT EXISTS monitor_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      normalized_url TEXT NOT NULL,
      domain TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_monitor_links_monitor_url ON monitor_links(monitor_id, normalized_url);
    CREATE INDEX IF NOT EXISTS idx_monitor_links_monitor ON monitor_links(monitor_id, id);

    CREATE TABLE IF NOT EXISTS feature_flags (
      key TEXT PRIMARY KEY,
      vip_only INTEGER NOT NULL DEFAULT 0,
      admin_only INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
      vinted_id TEXT NOT NULL,
      title TEXT NOT NULL,
      brand TEXT,
      size TEXT,
      condition TEXT,
      category TEXT,
      color TEXT,
      price_cents INTEGER,
      total_price_cents INTEGER,
      currency TEXT NOT NULL DEFAULT 'EUR',
      image_url TEXT,
      url TEXT NOT NULL,
      domain TEXT NOT NULL,
      favourite_count INTEGER,
      discovered_at TEXT NOT NULL,
      posted_age_minutes INTEGER,
      posted_at TEXT,
      is_baseline INTEGER NOT NULL DEFAULT 0,
      notification_status TEXT NOT NULL DEFAULT 'none',
      UNIQUE(monitor_id, vinted_id)
    );
    CREATE INDEX IF NOT EXISTS idx_items_discovered ON items(discovered_at DESC);
    CREATE INDEX IF NOT EXISTS idx_items_monitor ON items(monitor_id, discovered_at DESC);

    CREATE TABLE IF NOT EXISTS favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      vinted_id TEXT NOT NULL,
      item_id INTEGER,
      title TEXT NOT NULL,
      brand TEXT,
      size TEXT,
      condition TEXT,
      price_cents INTEGER,
      total_price_cents INTEGER,
      currency TEXT NOT NULL DEFAULT 'EUR',
      image_url TEXT,
      url TEXT NOT NULL,
      domain TEXT NOT NULL,
      favourite_count INTEGER,
      monitor_name TEXT,
      discovered_at TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, vinted_id)
    );
    CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_success_at TEXT,
      last_error TEXT,
      UNIQUE(user_id, endpoint)
    );
    CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id, id);

    CREATE TABLE IF NOT EXISTS push_preferences (
      user_id TEXT PRIMARY KEY,
      preferences TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
      item_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
      destination_type TEXT NOT NULL,
      destination TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL,
      next_attempt_at TEXT NOT NULL,
      sent_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_deliveries_queue ON deliveries(status, next_attempt_at);

    CREATE TABLE IF NOT EXISTS activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      monitor_id TEXT,
      monitor_name TEXT,
      owner_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity(created_at DESC);
  `);

  ensureColumn(database, 'monitors', 'max_age_hours', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(database, 'monitors', 'owner_id', 'TEXT');
  ensureColumn(database, 'monitors', 'is_public', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(database, 'monitors', 'copied_from_id', 'TEXT');
  ensureColumn(database, 'items', 'posted_age_minutes', 'INTEGER');
  ensureColumn(database, 'items', 'posted_at', 'TEXT');
  ensureColumn(database, 'items', 'category', 'TEXT');
  ensureColumn(database, 'items', 'color', 'TEXT');
  ensureColumn(database, 'activity', 'owner_id', 'TEXT');
  ensureColumn(database, 'feature_flags', 'admin_only', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(database, 'users', 'oauth_access_token', 'TEXT');
  ensureColumn(database, 'users', 'oauth_refresh_token', 'TEXT');
  ensureColumn(database, 'users', 'oauth_token_expires_at', 'TEXT');
  ensureColumn(database, 'users', 'oauth_scopes', 'TEXT');
  ensureColumn(database, 'users', 'vip_manual', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(database, 'users', 'vip_discord', 'INTEGER NOT NULL DEFAULT 0');
  // Les comptes VIP créés avant le suivi des sources étaient tous attribués manuellement.
  database
    .prepare('UPDATE users SET vip_manual = 1 WHERE is_vip = 1 AND vip_manual = 0 AND vip_discord = 0')
    .run();
  migrateMonitorOwnerUniqueness(database);
  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
    CREATE INDEX IF NOT EXISTS idx_items_color ON items(color);
    CREATE INDEX IF NOT EXISTS idx_monitors_public ON monitors(is_public);
    CREATE INDEX IF NOT EXISTS idx_monitors_owner ON monitors(owner_id);
  `);
  backfillItemTaxonomy(database);

  database
    .prepare(
      `INSERT OR IGNORE INTO monitor_links (monitor_id, url, normalized_url, domain, created_at)
       SELECT id, url, normalized_url, domain, created_at FROM monitors`,
    )
    .run();
  seedDefaults(database);
  alignMultipleLinksFlag(database);
  database.prepare("UPDATE deliveries SET status = 'queued' WHERE status = 'sending'").run();
  revision = 0;
  return database;
}

function seedDefaults(conn = database) {
  if (!conn) return;
  const now = nowIso();
  const insertFeature = conn.prepare(
    'INSERT OR IGNORE INTO feature_flags (key, vip_only, admin_only, updated_at) VALUES (?, ?, 0, ?)',
  );
  for (const feature of FEATURES) {
    insertFeature.run(feature.key, feature.defaultVipOnly ? 1 : 0, now);
  }
  conn
    .prepare('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)')
    .run('webhook_template', JSON.stringify(DEFAULT_WEBHOOK_TEMPLATE), now);
  const storedTemplate = conn
    .prepare("SELECT value FROM settings WHERE key = 'webhook_template'")
    .get();
  if (storedTemplate) {
    try {
      const parsed = JSON.parse(storedTemplate.value);
      if (parsed && typeof parsed === 'object') {
        const merged = { ...DEFAULT_WEBHOOK_TEMPLATE, ...parsed };
        if (JSON.stringify(merged) !== storedTemplate.value) {
          conn
            .prepare("UPDATE settings SET value = ?, updated_at = ? WHERE key = 'webhook_template'")
            .run(JSON.stringify(merged), now);
        }
      }
    } catch {}
  }
}

function alignMultipleLinksFlag(conn = database) {
  if (!conn) return;
  const stored = conn.prepare("SELECT value FROM settings WHERE key = 'rank_limits'").get();
  let parsed = null;
  try {
    parsed = stored ? JSON.parse(stored.value) : null;
  } catch {}
  const limits = normalizeRankLimits(parsed);
  const multiRank = ['free', 'vip', 'admin'].find((rank) => limits[rank].links > 1);
  if (!multiRank) return;
  const flag = conn
    .prepare("SELECT vip_only, admin_only FROM feature_flags WHERE key = 'multiple_links'")
    .get();
  if (!flag) return;
  const current = flag.admin_only ? 'admin' : flag.vip_only ? 'vip' : 'free';
  if (current === multiRank) return;
  conn
    .prepare('UPDATE feature_flags SET vip_only = ?, admin_only = ?, updated_at = ? WHERE key = ?')
    .run(multiRank === 'free' ? 0 : 1, multiRank === 'admin' ? 1 : 0, nowIso(), 'multiple_links');
}

function touch() {
  revision += 1;
}

function ensureColumn(conn, table, column, definition) {
  const columns = conn.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((entry) => entry.name === column)) {
    conn.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function migrateMonitorOwnerUniqueness(conn) {
  const definition =
    conn.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'monitors'").get()?.sql || '';
  if (/normalized_url\s+TEXT\s+NOT NULL\s+UNIQUE/i.test(definition)) {
    conn.exec('PRAGMA foreign_keys = OFF');
    try {
      conn.exec('BEGIN IMMEDIATE');
      conn.exec(`
        CREATE TABLE monitors_migrated (
          id TEXT PRIMARY KEY,
          owner_id TEXT,
          name TEXT NOT NULL,
          url TEXT NOT NULL,
          normalized_url TEXT NOT NULL,
          domain TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          interval_seconds INTEGER NOT NULL DEFAULT 120,
          webhook_url TEXT,
          discord_channel_id TEXT,
          notify INTEGER NOT NULL DEFAULT 1,
          max_age_hours INTEGER NOT NULL DEFAULT 0,
          filters_json TEXT NOT NULL DEFAULT '{}',
          is_public INTEGER NOT NULL DEFAULT 0,
          source TEXT NOT NULL DEFAULT 'dashboard',
          initial_sync_done INTEGER NOT NULL DEFAULT 0,
          copied_from_id TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          last_checked_at TEXT,
          last_success_at TEXT,
          last_error TEXT,
          last_duration_ms INTEGER,
          consecutive_failures INTEGER NOT NULL DEFAULT 0,
          next_check_at TEXT NOT NULL,
          last_item_at TEXT
        );
        INSERT INTO monitors_migrated (
          id, owner_id, name, url, normalized_url, domain, enabled, interval_seconds, webhook_url,
          discord_channel_id, notify, max_age_hours, filters_json, is_public, source, initial_sync_done,
          copied_from_id, created_at, updated_at, last_checked_at, last_success_at, last_error,
          last_duration_ms, consecutive_failures, next_check_at, last_item_at
        )
        SELECT
          id, owner_id, name, url, normalized_url, domain, enabled, interval_seconds, webhook_url,
          discord_channel_id, notify, max_age_hours, filters_json, is_public, source, initial_sync_done,
          copied_from_id, created_at, updated_at, last_checked_at, last_success_at, last_error,
          last_duration_ms, consecutive_failures, next_check_at, last_item_at
        FROM monitors;
        DROP TABLE monitors;
        ALTER TABLE monitors_migrated RENAME TO monitors;
      `);
      conn.exec('COMMIT');
    } catch (error) {
      try {
        conn.exec('ROLLBACK');
      } catch {}
      throw error;
    } finally {
      conn.exec('PRAGMA foreign_keys = ON');
    }
  }
  conn.exec(`
    DROP INDEX IF EXISTS idx_monitor_links_normalized;
    DELETE FROM monitor_links
    WHERE id NOT IN (
      SELECT MIN(id) FROM monitor_links GROUP BY monitor_id, normalized_url
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_monitor_links_monitor_url
      ON monitor_links(monitor_id, normalized_url);
  `);
}

function backfillItemTaxonomy(conn) {
  const rows = conn
    .prepare(
      `SELECT id, monitor_id, title, brand, size, condition, category, color
       FROM items`,
    )
    .all();
  if (!rows.length) return 0;

  const excludedByMonitor = new Map();
  for (const monitor of conn.prepare('SELECT id, filters_json FROM monitors').all()) {
    const filters = filtersFromDb(monitor.filters_json);
    if (filters.excludedTypes.length) {
      excludedByMonitor.set(monitor.id, new Set(filters.excludedTypes));
    }
  }

  const update = conn.prepare('UPDATE items SET category = ?, color = ? WHERE id = ?');
  const remove = conn.prepare('DELETE FROM items WHERE id = ?');
  let changed = 0;
  conn.exec('BEGIN IMMEDIATE');
  try {
    for (const row of rows) {
      const inferred = inferItemTypeFromListing(row);
      const category = inferred || row.category || null;
      const color = row.color || inferItemColor(row.title) || null;
      if (category !== row.category || color !== row.color) {
        update.run(category, color, row.id);
        changed += 1;
      }
      const excluded = excludedByMonitor.get(row.monitor_id);
      if (excluded && category && excluded.has(String(category).toLowerCase())) {
        remove.run(row.id);
        changed += 1;
      }
    }
    conn.exec('COMMIT');
  } catch (error) {
    try {
      conn.exec('ROLLBACK');
    } catch {}
    throw error;
  }
  if (changed) touch();
  return changed;
}

function getDb() {
  if (!database) throw new Error('La base de données n’est pas initialisée.');
  return database;
}

function normalizeFilterValues(value) {
  const raw = Array.isArray(value) ? value : String(value || '').split(',');
  const seen = new Set();
  const values = [];
  for (const entry of raw) {
    const clean = String(entry || '').trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    values.push(clean);
    if (values.length >= 24) break;
  }
  return values;
}

function attachLinks(monitor) {
  if (!monitor) return null;
  const links = getDb()
    .prepare('SELECT url, normalized_url, domain, created_at FROM monitor_links WHERE monitor_id = ? ORDER BY id ASC')
    .all(monitor.id)
    .map((link) => ({
      url: link.url,
      normalizedUrl: link.normalized_url,
      domain: link.domain,
      createdAt: link.created_at,
    }));
  monitor.links = links.length
    ? links
    : [
        {
          url: monitor.url,
          normalizedUrl: monitor.normalized_url,
          domain: monitor.domain,
          createdAt: monitor.created_at,
        },
      ];
  return monitor;
}

function attachLinksToRows(rows) {
  if (!rows.length) return rows;
  const ids = rows.map((row) => row.id);
  const placeholders = ids.map(() => '?').join(', ');
  const links = getDb()
    .prepare(
      `SELECT monitor_id, url, normalized_url, domain, created_at
       FROM monitor_links WHERE monitor_id IN (${placeholders}) ORDER BY id ASC`,
    )
    .all(...ids);
  const byMonitor = new Map();
  for (const link of links) {
    if (!byMonitor.has(link.monitor_id)) byMonitor.set(link.monitor_id, []);
    byMonitor.get(link.monitor_id).push({
      url: link.url,
      normalizedUrl: link.normalized_url,
      domain: link.domain,
      createdAt: link.created_at,
    });
  }
  for (const row of rows) {
    const monitorLinks = byMonitor.get(row.id);
    row.links = monitorLinks?.length
      ? monitorLinks
      : [
          {
            url: row.url,
            normalizedUrl: row.normalized_url,
            domain: row.domain,
            createdAt: row.created_at,
          },
        ];
  }
  return rows;
}

export function closeDatabase() {
  if (database) {
    database.close();
    database = undefined;
  }
}

export function nowIso() {
  return new Date().toISOString();
}

export const db = {
  get path() {
    return databasePath;
  },

  get revision() {
    return revision;
  },

  countMonitors() {
    return getDb().prepare('SELECT COUNT(*) AS count FROM monitors').get().count;
  },

  hasLocalState() {
    const conn = getDb();
    const monitors = conn.prepare('SELECT COUNT(*) AS count FROM monitors').get().count;
    const users = conn.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    const items = conn.prepare('SELECT COUNT(*) AS count FROM items').get().count;
    const deliveries = conn.prepare('SELECT COUNT(*) AS count FROM deliveries').get().count;
    const activity = conn.prepare('SELECT COUNT(*) AS count FROM activity').get().count;
    const customSettings = conn
      .prepare("SELECT COUNT(*) AS count FROM settings WHERE key <> 'webhook_template' OR value <> ?")
      .get(JSON.stringify(DEFAULT_WEBHOOK_TEMPLATE)).count;
    const features = conn.prepare('SELECT key, vip_only, admin_only FROM feature_flags').all();
    const customFeatures = features.some((row) => {
      const meta = FEATURES.find((feature) => feature.key === row.key);
      if (!meta) return false;
      const level = row.admin_only ? 'admin' : row.vip_only ? 'vip' : 'free';
      return level !== (meta.defaultVipOnly ? 'vip' : 'free');
    });
    return (
      monitors > 0 ||
      users > 0 ||
      items > 0 ||
      deliveries > 0 ||
      activity > 0 ||
      customSettings > 0 ||
      customFeatures
    );
  },

  upsertUser({ id, username, globalName = null, discriminator = null, avatar = null, isAdmin = false }) {
    const now = nowIso();
    getDb()
      .prepare(
        `INSERT INTO users (
          id, username, global_name, discriminator, avatar, is_admin, is_vip,
          vip_since, created_at, updated_at, last_login_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          username = excluded.username,
          global_name = excluded.global_name,
          discriminator = excluded.discriminator,
          avatar = excluded.avatar,
          is_admin = excluded.is_admin,
          updated_at = excluded.updated_at,
          last_login_at = excluded.last_login_at`,
      )
      .run(
        id,
        String(username || id).slice(0, 80),
        globalName ? String(globalName).slice(0, 80) : null,
        discriminator ? String(discriminator).slice(0, 8) : null,
        avatar ? String(avatar).slice(0, 120) : null,
        isAdmin ? 1 : 0,
        now,
        now,
        now,
      );
    touch();
    return this.getUser(id);
  },

  setUserOAuth(id, { accessToken = null, refreshToken = null, expiresAt = null, scopes = '' } = {}) {
    const changed =
      getDb()
        .prepare(
          `UPDATE users SET
            oauth_access_token = ?,
            oauth_refresh_token = ?,
            oauth_token_expires_at = ?,
            oauth_scopes = ?,
            updated_at = ?
           WHERE id = ?`,
        )
        .run(accessToken, refreshToken, expiresAt, scopes, nowIso(), id).changes > 0;
    if (changed) touch();
    return changed;
  },

  getUserOAuth(id) {
    return (
      getDb()
        .prepare(
          `SELECT oauth_access_token, oauth_refresh_token, oauth_token_expires_at, oauth_scopes
           FROM users WHERE id = ?`,
        )
        .get(id) || null
    );
  },

  clearUserOAuth(id) {
    return this.setUserOAuth(id, {});
  },

  listGuildJoinUsers(limit = 500) {
    const safeLimit = Math.min(2000, Math.max(1, Number(limit) || 500));
    return getDb()
      .prepare(
        `SELECT id, username, global_name FROM users
         WHERE instr(coalesce(oauth_scopes, ''), 'guilds.join') > 0
           AND (oauth_access_token IS NOT NULL OR oauth_refresh_token IS NOT NULL)
         ORDER BY updated_at DESC LIMIT ?`,
      )
      .all(safeLimit);
  },

  countGuildJoinUsers() {
    return getDb()
      .prepare(
        `SELECT COUNT(*) AS count FROM users
         WHERE instr(coalesce(oauth_scopes, ''), 'guilds.join') > 0
           AND (oauth_access_token IS NOT NULL OR oauth_refresh_token IS NOT NULL)`,
      )
      .get().count;
  },

  getUser(id) {
    return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) || null;
  },

  listUsers({ search = '', limit = 100 } = {}) {
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 100));
    const term = String(search || '').trim();
    const pattern = `%${term.toLowerCase()}%`;
    const rows = term
      ? getDb()
          .prepare(
            `SELECT u.*,
              (SELECT COUNT(*) FROM monitors m WHERE m.owner_id = u.id) AS monitor_count
             FROM users u
             WHERE lower(u.username) LIKE ? OR lower(coalesce(u.global_name, '')) LIKE ? OR u.id LIKE ?
             ORDER BY u.is_vip DESC, u.created_at ASC LIMIT ?`,
          )
          .all(pattern, pattern, pattern, safeLimit)
      : getDb()
          .prepare(
            `SELECT u.*,
              (SELECT COUNT(*) FROM monitors m WHERE m.owner_id = u.id) AS monitor_count
             FROM users u ORDER BY u.is_vip DESC, u.created_at ASC LIMIT ?`,
          )
          .all(safeLimit);
    return rows;
  },

  countUsers() {
    return getDb().prepare('SELECT COUNT(*) AS count FROM users').get().count;
  },

  countVipUsers() {
    return getDb().prepare('SELECT COUNT(*) AS count FROM users WHERE is_vip = 1').get().count;
  },

  setUserVip(id, vip) {
    const existing = this.getUser(id);
    if (!existing) return null;
    const manual = vip ? 1 : 0;
    const isVip = manual || Number(existing.vip_discord) ? 1 : 0;
    const now = nowIso();
    const vipSince = isVip ? (Number(existing.is_vip) && existing.vip_since ? existing.vip_since : now) : null;
    const result = getDb()
      .prepare(
        'UPDATE users SET is_vip = ?, vip_manual = ?, vip_since = ?, updated_at = ? WHERE id = ?',
      )
      .run(isVip, manual, vipSince, now, id);
    if (result.changes) touch();
    return result.changes > 0 ? this.getUser(id) : null;
  },

  setUserDiscordVip(id, hasRole) {
    const existing = this.getUser(id);
    if (!existing) return { user: null, changed: false };
    const discord = hasRole ? 1 : 0;
    const isVip = Number(existing.vip_manual) || discord ? 1 : 0;
    if (Number(existing.vip_discord) === discord && Number(existing.is_vip) === isVip) {
      return { user: existing, changed: false };
    }
    const now = nowIso();
    const vipSince = isVip ? (Number(existing.is_vip) && existing.vip_since ? existing.vip_since : now) : null;
    getDb()
      .prepare(
        'UPDATE users SET is_vip = ?, vip_discord = ?, vip_since = ?, updated_at = ? WHERE id = ?',
      )
      .run(isVip, discord, vipSince, now, id);
    touch();
    return { user: this.getUser(id), changed: true };
  },

  listUsersForVipSync(limit = 1000) {
    const safeLimit = Math.min(5000, Math.max(1, Number(limit) || 1000));
    return getDb()
      .prepare(
        `SELECT id, username, is_vip, vip_manual, vip_discord
         FROM users ORDER BY updated_at DESC LIMIT ?`,
      )
      .all(safeLimit);
  },

  claimUnownedMonitors(userId) {
    const result = getDb()
      .prepare('UPDATE monitors SET owner_id = ?, updated_at = ? WHERE owner_id IS NULL')
      .run(userId, nowIso());
    if (result.changes) touch();
    return result.changes;
  },

  getFeatureFlags() {
    const rows = getDb().prepare('SELECT key, vip_only, admin_only FROM feature_flags').all();
    const flags = {};
    for (const feature of FEATURES) flags[feature.key] = feature.defaultVipOnly ? 'vip' : 'free';
    for (const row of rows) {
      flags[row.key] = row.admin_only ? 'admin' : row.vip_only ? 'vip' : 'free';
    }
    return flags;
  },

  setFeatureLevel(key, level) {
    const normalized = normalizeFeatureLevel(level);
    const result = getDb()
      .prepare('UPDATE feature_flags SET vip_only = ?, admin_only = ?, updated_at = ? WHERE key = ?')
      .run(normalized === 'free' ? 0 : 1, normalized === 'admin' ? 1 : 0, nowIso(), key);
    if (result.changes) touch();
    return result.changes > 0;
  },

  setFeatureVipOnly(key, vipOnly) {
    return db.setFeatureLevel(key, vipOnly ? 'vip' : 'free');
  },

  getSetting(key, fallback = null) {
    const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key);
    if (!row) return fallback;
    try {
      return JSON.parse(row.value);
    } catch {
      return fallback;
    }
  },

  setSetting(key, value) {
    getDb()
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(key, JSON.stringify(value), nowIso());
    touch();
    return value;
  },

  getRankLimits() {
    return normalizeRankLimits(this.getSetting('rank_limits', null));
  },

  setRankLimits(limits) {
    const normalized = normalizeRankLimits(limits);
    this.setSetting('rank_limits', normalized);
    const multiRank = ['free', 'vip', 'admin'].find((rank) => normalized[rank].links > 1);
    if (multiRank) this.setFeatureLevel('multiple_links', multiRank);
    return normalized;
  },

  getWebhookTemplate() {
    return {
      ...DEFAULT_WEBHOOK_TEMPLATE,
      ...(this.getSetting('webhook_template', {}) || {}),
    };
  },

  setWebhookTemplate(template) {
    return this.setSetting('webhook_template', template);
  },

  createMonitor({
    id,
    ownerId = null,
    name,
    url,
    normalizedUrl,
    domain,
    links = [],
    intervalSeconds,
    webhookUrl = null,
    discordChannelId = null,
    notify = true,
    maxAgeHours = 0,
    filters = {},
    isPublic = false,
    source = 'dashboard',
    copiedFromId = null,
  }) {
    const now = nowIso();
    const conn = getDb();
    const primary = links[0] || { url, normalizedUrl, domain };
    conn.exec('BEGIN IMMEDIATE');
    try {
      conn
        .prepare(
          `INSERT INTO monitors (
            id, owner_id, name, url, normalized_url, domain, enabled, interval_seconds, webhook_url,
            discord_channel_id, notify, max_age_hours, filters_json, is_public, source, initial_sync_done,
            copied_from_id, created_at, updated_at, next_check_at
          ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
        )
        .run(
          id,
          ownerId,
          name,
          primary.url,
          primary.normalizedUrl,
          primary.domain,
          intervalSeconds,
          webhookUrl,
          discordChannelId,
          notify ? 1 : 0,
          maxAgeHours,
          JSON.stringify(filters),
          isPublic ? 1 : 0,
          source,
          copiedFromId,
          now,
          now,
          now,
        );
      const insertLink = conn.prepare(
        'INSERT INTO monitor_links (monitor_id, url, normalized_url, domain, created_at) VALUES (?, ?, ?, ?, ?)',
      );
      for (const link of links.length ? links : [primary]) {
        insertLink.run(id, link.url, link.normalizedUrl, link.domain, now);
      }
      conn.exec('COMMIT');
    } catch (error) {
      conn.exec('ROLLBACK');
      throw error;
    }
    touch();
    return this.getMonitor(id);
  },

  getMonitor(id) {
    const monitor = getDb().prepare('SELECT * FROM monitors WHERE id = ?').get(id) || null;
    return attachLinks(monitor);
  },

  findMonitorByUrl(normalizedUrl, ownerId = undefined) {
    let sql = `
      SELECT DISTINCT m.* FROM monitors m
      LEFT JOIN monitor_links l ON l.monitor_id = m.id
      WHERE (m.normalized_url = ? OR l.normalized_url = ?)`;
    const params = [normalizedUrl, normalizedUrl];
    if (ownerId !== undefined) {
      if (ownerId === null) {
        sql += ' AND m.owner_id IS NULL';
      } else {
        sql += ' AND m.owner_id = ?';
        params.push(ownerId);
      }
    }
    sql += ' LIMIT 1';
    const monitor = getDb().prepare(sql).get(...params) || null;
    return attachLinks(monitor);
  },

  findCopyMonitor(ownerId, sourceId) {
    if (!ownerId || !sourceId) return null;
    const monitor =
      getDb()
        .prepare('SELECT * FROM monitors WHERE owner_id = ? AND copied_from_id = ? LIMIT 1')
        .get(ownerId, sourceId) || null;
    return attachLinks(monitor);
  },

  listPublicMonitorsWithCounts(startOfTodayIso, viewerId = null) {
    const copyColumn = viewerId
      ? `(SELECT c.id FROM monitors c WHERE c.owner_id = ? AND c.copied_from_id = m.id LIMIT 1) AS copy_id`
      : 'NULL AS copy_id';
    const params = viewerId ? [startOfTodayIso, viewerId] : [startOfTodayIso];
    const rows = getDb()
      .prepare(
        `SELECT m.*,
          (SELECT COUNT(*) FROM items i WHERE i.monitor_id = m.id) AS item_count,
          (SELECT COUNT(*) FROM items i WHERE i.monitor_id = m.id AND i.discovered_at >= ? AND i.is_baseline = 0) AS today_count,
          COALESCE(NULLIF(u.global_name, ''), u.username) AS owner_name,
          ${copyColumn}
        FROM monitors m
        LEFT JOIN users u ON u.id = m.owner_id
        WHERE m.is_public = 1
        ORDER BY m.created_at DESC`,
      )
      .all(...params);
    return attachLinksToRows(rows);
  },

  listMonitors() {
    return attachLinksToRows(getDb().prepare('SELECT * FROM monitors ORDER BY created_at ASC').all());
  },

  countMonitorsForOwner(ownerId) {
    if (!ownerId) return 0;
    return getDb()
      .prepare('SELECT COUNT(*) AS count FROM monitors WHERE owner_id = ?')
      .get(ownerId).count;
  },

  listMonitorsWithCounts(startOfTodayIso, ownerId = null) {
    const rows = ownerId
      ? getDb()
          .prepare(
            `SELECT m.*,
              (SELECT COUNT(*) FROM items i WHERE i.monitor_id = m.id) AS item_count,
              (SELECT COUNT(*) FROM items i WHERE i.monitor_id = m.id AND i.discovered_at >= ? AND i.is_baseline = 0) AS today_count
            FROM monitors m
            WHERE m.owner_id = ?
            ORDER BY m.created_at ASC`,
          )
          .all(startOfTodayIso, ownerId)
      : getDb()
          .prepare(
            `SELECT m.*,
              (SELECT COUNT(*) FROM items i WHERE i.monitor_id = m.id) AS item_count,
              (SELECT COUNT(*) FROM items i WHERE i.monitor_id = m.id AND i.discovered_at >= ? AND i.is_baseline = 0) AS today_count
            FROM monitors m
            ORDER BY m.created_at ASC`,
          )
          .all(startOfTodayIso);
    return attachLinksToRows(rows);
  },

  getDueMonitors(now = nowIso(), limit = 5) {
    return getDb()
      .prepare(
        `SELECT * FROM monitors
         WHERE enabled = 1 AND next_check_at <= ?
         ORDER BY next_check_at ASC
         LIMIT ?`,
      )
      .all(now, limit);
  },

  rescheduleEnabledMonitors(now = nowIso()) {
    const result = getDb()
      .prepare('UPDATE monitors SET next_check_at = ?, updated_at = ? WHERE enabled = 1')
      .run(now, now);
    touch();
    return Number(result.changes) || 0;
  },

  updateMonitor(id, patch) {
    const allowed = {
      name: 'name',
      url: 'url',
      normalizedUrl: 'normalized_url',
      domain: 'domain',
      enabled: 'enabled',
      intervalSeconds: 'interval_seconds',
      webhookUrl: 'webhook_url',
      discordChannelId: 'discord_channel_id',
      notify: 'notify',
      maxAgeHours: 'max_age_hours',
      filtersJson: 'filters_json',
      isPublic: 'is_public',
      copiedFromId: 'copied_from_id',
      initialSyncDone: 'initial_sync_done',
      lastCheckedAt: 'last_checked_at',
      lastSuccessAt: 'last_success_at',
      lastError: 'last_error',
      lastDurationMs: 'last_duration_ms',
      consecutiveFailures: 'consecutive_failures',
      nextCheckAt: 'next_check_at',
      lastItemAt: 'last_item_at',
    };
    const keys = Object.keys(patch).filter((key) => allowed[key]);
    if (!keys.length) return this.getMonitor(id);
    const sets = keys.map((key) => `${allowed[key]} = ?`);
    const values = keys.map((key) => {
      const value = patch[key];
      if (typeof value === 'boolean') return value ? 1 : 0;
      return value ?? null;
    });
    sets.push('updated_at = ?');
    values.push(nowIso(), id);
    getDb().prepare(`UPDATE monitors SET ${sets.join(', ')} WHERE id = ?`).run(...values);
    touch();
    return this.getMonitor(id);
  },

  replaceMonitorLinks(monitorId, links) {
    if (!Array.isArray(links) || !links.length) return this.getMonitor(monitorId);
    const conn = getDb();
    const primary = links[0];
    const now = nowIso();
    conn.exec('BEGIN IMMEDIATE');
    try {
      conn.prepare('DELETE FROM monitor_links WHERE monitor_id = ?').run(monitorId);
      const insertLink = conn.prepare(
        'INSERT INTO monitor_links (monitor_id, url, normalized_url, domain, created_at) VALUES (?, ?, ?, ?, ?)',
      );
      for (const link of links) {
        insertLink.run(monitorId, link.url, link.normalizedUrl, link.domain, now);
      }
      conn
        .prepare(
          'UPDATE monitors SET url = ?, normalized_url = ?, domain = ?, updated_at = ? WHERE id = ?',
        )
        .run(primary.url, primary.normalizedUrl, primary.domain, now, monitorId);
      conn.exec('COMMIT');
    } catch (error) {
      conn.exec('ROLLBACK');
      throw error;
    }
    touch();
    return this.getMonitor(monitorId);
  },

  deleteMonitor(id) {
    const changed = getDb().prepare('DELETE FROM monitors WHERE id = ?').run(id).changes > 0;
    if (changed) touch();
    return changed;
  },

  getKnownItemIds(monitorId) {
    const rows = getDb().prepare('SELECT vinted_id FROM items WHERE monitor_id = ?').all(monitorId);
    return new Set(rows.map((row) => row.vinted_id));
  },

  pruneItemsByTypes(monitorId, types = []) {
    const values = normalizeFilterValues(types);
    if (!monitorId || !values.length) return 0;
    const excluded = new Set(values);
    const rows = getDb()
      .prepare('SELECT id, title, brand, size, condition, category FROM items WHERE monitor_id = ?')
      .all(monitorId);
    if (!rows.length) return 0;
    const remove = getDb().prepare('DELETE FROM items WHERE id = ?');
    let removed = 0;
    for (const row of rows) {
      const type = inferItemTypeFromListing(row) || row.category || null;
      if (type && excluded.has(String(type).trim().toLowerCase())) {
        remove.run(row.id);
        removed += 1;
      }
    }
    if (removed > 0) touch();
    return removed;
  },

  insertItems(monitor, items, { baseline = false, notify = false } = {}) {
    const conn = getDb();
    const insertItem = conn.prepare(
      `INSERT OR IGNORE INTO items (
        monitor_id, vinted_id, title, brand, size, condition, category, color, price_cents,
        total_price_cents, currency, image_url, url, domain, favourite_count, discovered_at,
        posted_age_minutes, posted_at, is_baseline, notification_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertDelivery = conn.prepare(
      `INSERT INTO deliveries (
        monitor_id, item_id, destination_type, destination, status, attempts, created_at, next_attempt_at
      ) VALUES (?, ?, ?, ?, 'queued', 0, ?, ?)`,
    );

    const destinationType = monitor.webhook_url ? 'webhook' : monitor.discord_channel_id ? 'discord' : null;
    const destination = monitor.webhook_url || monitor.discord_channel_id || null;
    const shouldNotify = !baseline && Boolean(notify && monitor.notify && destinationType && destination);
    const maxAgeMinutes = Math.max(0, Number(monitor.max_age_hours) || 0) * 60;
    const now = nowIso();
    const inserted = [];

    conn.exec('BEGIN IMMEDIATE');
    try {
      for (const item of items) {
        const ageMaxMinutes = Number.isFinite(item.ageMaxMinutes)
          ? item.ageMaxMinutes
          : Number.isFinite(item.postedAgeMinutes)
            ? item.postedAgeMinutes
            : null;
        const withinAge = maxAgeMinutes === 0 || ageMaxMinutes === null || ageMaxMinutes <= maxAgeMinutes;
        const notifyThisItem = shouldNotify && withinAge;
        const notificationStatus = baseline ? 'baseline' : notifyThisItem ? 'queued' : !withinAge ? 'skipped_age' : 'none';
        const result = insertItem.run(
          monitor.id,
          item.vintedId,
          item.title,
          item.brand,
          item.size,
          item.condition,
          item.category || inferItemTypeFromListing(item),
          item.color || inferItemColor(item.title),
          item.priceCents,
          item.totalPriceCents,
          item.currency || 'EUR',
          item.imageUrl,
          item.url,
          item.domain || monitor.domain,
          item.favouriteCount,
          now,
          Number.isFinite(item.postedAgeMinutes) ? Math.round(item.postedAgeMinutes) : null,
          item.postedAt || null,
          baseline ? 1 : 0,
          notificationStatus,
        );
        if (result.changes > 0) {
          const itemId = Number(result.lastInsertRowid);
          inserted.push({
            id: itemId,
            ...item,
            monitorId: monitor.id,
            discoveredAt: now,
            notificationStatus,
          });
          if (notifyThisItem) {
            insertDelivery.run(monitor.id, itemId, destinationType, destination, now, now);
          }
        }
      }
      conn.exec('COMMIT');
    } catch (error) {
      conn.exec('ROLLBACK');
      throw error;
    }

    if (inserted.length) {
      conn
        .prepare('UPDATE monitors SET last_item_at = ?, updated_at = ? WHERE id = ?')
        .run(now, now, monitor.id);
      touch();
    }

    return inserted;
  },

  setItemNotificationStatus(itemId, status) {
    const changed = getDb()
      .prepare('UPDATE items SET notification_status = ? WHERE id = ?')
      .run(status, itemId).changes;
    if (changed) touch();
  },

  getDeliveryJobs(limit = 5) {
    return getDb()
      .prepare(
        `SELECT
          d.id AS delivery_id, d.destination_type, d.destination, d.attempts AS delivery_attempts,
          i.id AS item_id, i.vinted_id, i.title, i.brand, i.size, i.condition,
          i.price_cents, i.total_price_cents, i.currency, i.image_url, i.url, i.domain,
          m.id AS monitor_id, m.name AS monitor_name
        FROM deliveries d
        JOIN items i ON i.id = d.item_id
        JOIN monitors m ON m.id = d.monitor_id
        WHERE d.status = 'queued' AND d.next_attempt_at <= ?
        ORDER BY d.id ASC
        LIMIT ?`,
      )
      .all(nowIso(), limit);
  },

  markDeliverySending(deliveryId) {
    const changed = getDb()
      .prepare("UPDATE deliveries SET status = 'sending' WHERE id = ? AND status = 'queued'")
      .run(deliveryId).changes;
    if (changed) touch();
    return changed > 0;
  },

  markDeliverySent(deliveryId, itemId) {
    const conn = getDb();
    const now = nowIso();
    conn.exec('BEGIN IMMEDIATE');
    try {
      conn
        .prepare("UPDATE deliveries SET status = 'sent', sent_at = ?, last_error = NULL WHERE id = ?")
        .run(now, deliveryId);
      conn.prepare("UPDATE items SET notification_status = 'sent' WHERE id = ?").run(itemId);
      conn.exec('COMMIT');
      touch();
    } catch (error) {
      conn.exec('ROLLBACK');
      throw error;
    }
  },

  markDeliveryFailed(deliveryId, itemId, errorMessage, { retry = false, delayMs = 0 } = {}) {
    const conn = getDb();
    const existing = conn.prepare('SELECT attempts FROM deliveries WHERE id = ?').get(deliveryId);
    const attempts = (existing?.attempts || 0) + 1;
    const at = new Date(Date.now() + Math.max(0, delayMs)).toISOString();
    if (retry) {
      conn
        .prepare("UPDATE deliveries SET status = 'queued', attempts = ?, last_error = ?, next_attempt_at = ? WHERE id = ?")
        .run(attempts, String(errorMessage).slice(0, 600), at, deliveryId);
    } else {
      conn.exec('BEGIN IMMEDIATE');
      try {
        conn
          .prepare(
            "UPDATE deliveries SET status = 'failed', attempts = ?, last_error = ?, sent_at = NULL WHERE id = ?",
          )
          .run(attempts, String(errorMessage).slice(0, 600), deliveryId);
        conn.prepare("UPDATE items SET notification_status = 'failed' WHERE id = ?").run(itemId);
        conn.exec('COMMIT');
      } catch (error) {
        conn.exec('ROLLBACK');
        throw error;
      }
    }
    touch();
  },

  retryDelivery(deliveryId) {
    const changed = getDb()
      .prepare("UPDATE deliveries SET status = 'queued', attempts = 0, next_attempt_at = ?, last_error = NULL WHERE id = ? AND status = 'failed'")
      .run(nowIso(), deliveryId).changes > 0;
    if (changed) touch();
    return changed;
  },

  markMonitorSuccess(id, { durationMs, nextCheckAt }) {
    return this.updateMonitor(id, {
      lastCheckedAt: nowIso(),
      lastSuccessAt: nowIso(),
      lastError: null,
      lastDurationMs: durationMs,
      consecutiveFailures: 0,
      nextCheckAt,
      initialSyncDone: 1,
    });
  },

  markMonitorFailure(id, { message, nextCheckAt, checkedAt = nowIso() }) {
    const monitor = this.getMonitor(id);
    const failures = (monitor?.consecutive_failures || 0) + 1;
    return this.updateMonitor(id, {
      lastCheckedAt: checkedAt,
      lastError: String(message).slice(0, 500),
      consecutiveFailures: failures,
      nextCheckAt,
    });
  },

  getItems({
    monitorId = null,
    search = '',
    page = 1,
    limit = 24,
    sort = 'recent',
    ownerId = null,
    minPriceCents = null,
    maxPriceCents = null,
    condition = '',
    brand = '',
    size = '',
    category = '',
    color = '',
  } = {}) {
    const conditions = [];
    const params = [];
    if (ownerId) {
      conditions.push(monitorId ? '(m.owner_id = ? OR m.is_public = 1)' : 'm.owner_id = ?');
      params.push(ownerId);
    }
    if (monitorId) {
      conditions.push('i.monitor_id = ?');
      params.push(monitorId);
    }
    if (search.trim()) {
      conditions.push('(i.title LIKE ? OR i.brand LIKE ? OR i.size LIKE ? OR i.category LIKE ? OR i.color LIKE ?)');
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term, term);
    }
    if (Number.isInteger(minPriceCents) && minPriceCents >= 0) {
      conditions.push('i.price_cents >= ?');
      params.push(minPriceCents);
    }
    if (Number.isInteger(maxPriceCents) && maxPriceCents >= 0) {
      conditions.push('i.price_cents <= ?');
      params.push(maxPriceCents);
    }
    for (const [column, value] of [
      ['i.condition', condition],
      ['i.brand', brand],
      ['i.size', size],
      ['i.category', category],
      ['i.color', color],
    ]) {
      const values = normalizeFilterValues(value);
      if (!values.length) continue;
      conditions.push(
        `LOWER(TRIM(${column})) IN (${values.map(() => '?').join(', ')})`,
      );
      params.push(...values);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const order =
      sort === 'price_asc'
        ? 'i.price_cents IS NULL ASC, i.price_cents ASC, i.discovered_at DESC, i.id DESC'
        : sort === 'price_desc'
          ? 'i.price_cents IS NULL ASC, i.price_cents DESC, i.discovered_at DESC, i.id DESC'
          : 'i.discovered_at DESC, i.id DESC';
    const offset = (page - 1) * limit;

    const rows = getDb()
      .prepare(
        `SELECT i.*, m.name AS monitor_name, m.domain AS monitor_domain, m.is_public AS monitor_is_public
         FROM items i
         JOIN monitors m ON m.id = i.monitor_id
         ${where}
         ORDER BY ${order}
         LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset);
    const total = getDb()
      .prepare(`SELECT COUNT(*) AS count FROM items i JOIN monitors m ON m.id = i.monitor_id ${where}`)
      .get(...params).count;
    return { rows, total };
  },

  getItemFacets(ownerId = null, monitorId = null) {
    const conditions = [];
    const params = [];
    if (ownerId) {
      conditions.push(monitorId ? '(m.owner_id = ? OR m.is_public = 1)' : 'm.owner_id = ?');
      params.push(ownerId);
    }
    if (monitorId) {
      conditions.push('i.monitor_id = ?');
      params.push(monitorId);
    }
    const scope = conditions.length ? `${conditions.join(' AND ')} AND ` : '';
    const query = (column) =>
      getDb()
        .prepare(
          `SELECT MIN(TRIM(${column})) AS value, COUNT(*) AS count
           FROM items i
           JOIN monitors m ON m.id = i.monitor_id
           WHERE ${scope}${column} IS NOT NULL AND TRIM(${column}) <> ''
           GROUP BY LOWER(TRIM(${column}))
           ORDER BY count DESC, value COLLATE NOCASE ASC
           LIMIT 80`,
        )
        .all(...params)
        .map((row) => ({ value: row.value, count: Number(row.count) || 0 }));
    return {
      brands: query('i.brand'),
      sizes: query('i.size'),
      conditions: query('i.condition'),
      categories: query('i.category'),
      colors: query('i.color'),
    };
  },

  getLatestItems(limit = 8, ownerId = null) {
    return ownerId
      ? getDb()
          .prepare(
            `SELECT i.*, m.name AS monitor_name, m.domain AS monitor_domain, m.is_public AS monitor_is_public
             FROM items i JOIN monitors m ON m.id = i.monitor_id
             WHERE m.owner_id = ?
             ORDER BY i.discovered_at DESC, i.id DESC LIMIT ?`,
          )
          .all(ownerId, limit)
      : getDb()
          .prepare(
            `SELECT i.*, m.name AS monitor_name, m.domain AS monitor_domain, m.is_public AS monitor_is_public
             FROM items i JOIN monitors m ON m.id = i.monitor_id
             ORDER BY i.discovered_at DESC, i.id DESC LIMIT ?`,
          )
          .all(limit);
  },

  getItem(id) {
    return (
      getDb()
        .prepare(
          `SELECT i.*, m.name AS monitor_name, m.domain AS monitor_domain, m.owner_id AS monitor_owner_id,
             m.is_public AS monitor_is_public
           FROM items i JOIN monitors m ON m.id = i.monitor_id WHERE i.id = ?`,
        )
        .get(id) || null
    );
  },

  getRecentItemsForMonitor(monitorId, limit = 6) {
    return getDb()
      .prepare('SELECT * FROM items WHERE monitor_id = ? ORDER BY discovered_at DESC LIMIT ?')
      .all(monitorId, limit);
  },

  listFavorites(userId) {
    if (!userId) return [];
    return getDb()
      .prepare('SELECT * FROM favorites WHERE user_id = ? ORDER BY created_at DESC, id DESC')
      .all(userId);
  },

  countFavorites(userId) {
    if (!userId) return 0;
    return getDb()
      .prepare('SELECT COUNT(*) AS count FROM favorites WHERE user_id = ?')
      .get(userId).count;
  },

  getFavorite(userId, vintedId) {
    if (!userId || !vintedId) return null;
    return (
      getDb()
        .prepare('SELECT * FROM favorites WHERE user_id = ? AND vinted_id = ?')
        .get(userId, String(vintedId)) || null
    );
  },

  getFavoriteVintedIds(userId) {
    if (!userId) return [];
    return getDb()
      .prepare('SELECT vinted_id FROM favorites WHERE user_id = ?')
      .all(userId)
      .map((row) => row.vinted_id);
  },

  addFavorite(userId, item) {
    if (!userId || !item) return null;
    const vintedId = item.vinted_id ?? item.vintedId;
    if (!vintedId) return null;
    getDb()
      .prepare(
        `INSERT INTO favorites (
          user_id, vinted_id, item_id, title, brand, size, condition, price_cents,
          total_price_cents, currency, image_url, url, domain, favourite_count, monitor_name,
          discovered_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, vinted_id) DO UPDATE SET
          item_id = excluded.item_id,
          title = excluded.title,
          brand = excluded.brand,
          size = excluded.size,
          condition = excluded.condition,
          price_cents = excluded.price_cents,
          total_price_cents = excluded.total_price_cents,
          currency = excluded.currency,
          image_url = excluded.image_url,
          url = excluded.url,
          domain = excluded.domain,
          favourite_count = excluded.favourite_count,
          monitor_name = excluded.monitor_name,
          discovered_at = excluded.discovered_at`,
      )
      .run(
        userId,
        String(vintedId),
        item.id ?? null,
        item.title || 'Annonce Vinted',
        item.brand ?? null,
        item.size ?? null,
        item.condition ?? null,
        item.price_cents ?? null,
        item.total_price_cents ?? null,
        item.currency || 'EUR',
        item.image_url ?? null,
        item.url || '',
        item.domain || '',
        item.favourite_count ?? null,
        item.monitor_name ?? item.monitor?.name ?? null,
        item.discovered_at ?? null,
        nowIso(),
      );
    touch();
    return this.getFavorite(userId, vintedId);
  },

  removeFavorite(userId, vintedId) {
    if (!userId || !vintedId) return false;
    const changed =
      getDb()
        .prepare('DELETE FROM favorites WHERE user_id = ? AND vinted_id = ?')
        .run(userId, String(vintedId)).changes > 0;
    if (changed) touch();
    return changed;
  },

  toggleFavorite(userId, item) {
    const vintedId = item?.vinted_id ?? item?.vintedId;
    if (!userId || !vintedId) return { favorited: false, favorite: null };
    if (this.getFavorite(userId, vintedId)) {
      this.removeFavorite(userId, vintedId);
      return { favorited: false, favorite: null };
    }
    const favorite = this.addFavorite(userId, item);
    return { favorited: Boolean(favorite), favorite };
  },

  listPushSubscriptions(userId) {
    if (!userId) return [];
    return getDb()
      .prepare('SELECT * FROM push_subscriptions WHERE user_id = ? ORDER BY id ASC')
      .all(userId);
  },

  countPushSubscriptions(userId) {
    if (!userId) return 0;
    return getDb()
      .prepare('SELECT COUNT(*) AS count FROM push_subscriptions WHERE user_id = ?')
      .get(userId).count;
  },

  getPushSubscription(userId, endpoint) {
    if (!userId || !endpoint) return null;
    return (
      getDb()
        .prepare('SELECT * FROM push_subscriptions WHERE user_id = ? AND endpoint = ?')
        .get(userId, String(endpoint)) || null
    );
  },

  upsertPushSubscription(userId, subscription) {
    if (!userId || !subscription?.endpoint) return null;
    const endpoint = String(subscription.endpoint).slice(0, 2048);
    const p256dh = String(subscription.keys?.p256dh || subscription.p256dh || '').slice(0, 512);
    const auth = String(subscription.keys?.auth || subscription.auth || '').slice(0, 512);
    if (!p256dh || !auth) return null;
    const now = nowIso();
    getDb()
      .prepare(
        `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, endpoint) DO UPDATE SET
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           user_agent = excluded.user_agent,
           updated_at = excluded.updated_at,
           last_error = NULL`,
      )
      .run(userId, endpoint, p256dh, auth, String(subscription.userAgent || '').slice(0, 400) || null, now, now);
    touch();
    return this.getPushSubscription(userId, endpoint);
  },

  deletePushSubscription(userId, endpoint) {
    if (!userId || !endpoint) return false;
    const changed =
      getDb()
        .prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?')
        .run(userId, String(endpoint)).changes > 0;
    if (changed) touch();
    return changed;
  },

  deleteAllPushSubscriptions(userId) {
    if (!userId) return 0;
    const changed = getDb().prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(userId).changes;
    if (changed) touch();
    return Number(changed);
  },

  markPushSubscriptionSent(id) {
    if (!id) return false;
    const changed =
      getDb()
        .prepare(
          'UPDATE push_subscriptions SET last_success_at = ?, last_error = NULL, updated_at = ? WHERE id = ?',
        )
        .run(nowIso(), nowIso(), id).changes > 0;
    if (changed) touch();
    return changed;
  },

  markPushSubscriptionError(id, message) {
    if (!id) return false;
    const changed =
      getDb()
        .prepare('UPDATE push_subscriptions SET last_error = ?, updated_at = ? WHERE id = ?')
        .run(String(message || '').slice(0, 500), nowIso(), id).changes > 0;
    if (changed) touch();
    return changed;
  },

  getPushPreferences(userId) {
    if (!userId) return null;
    const row = getDb().prepare('SELECT preferences FROM push_preferences WHERE user_id = ?').get(userId);
    if (!row) return null;
    try {
      return JSON.parse(row.preferences);
    } catch {
      return null;
    }
  },

  setPushPreferences(userId, preferences) {
    if (!userId) return null;
    getDb()
      .prepare(
        `INSERT INTO push_preferences (user_id, preferences, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET preferences = excluded.preferences, updated_at = excluded.updated_at`,
      )
      .run(userId, JSON.stringify(preferences || {}), nowIso());
    touch();
    return this.getPushPreferences(userId);
  },

  addActivity(type, message, monitor = null, ownerId = null) {
    const result = getDb()
      .prepare(
        'INSERT INTO activity (type, message, monitor_id, monitor_name, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(type, message, monitor?.id || null, monitor?.name || null, monitor?.owner_id || ownerId || null, nowIso());
    getDb().prepare('DELETE FROM activity WHERE id NOT IN (SELECT id FROM activity ORDER BY id DESC LIMIT 300)').run();
    touch();
    return Number(result.lastInsertRowid);
  },

  getActivity(limit = 12, ownerId = null) {
    return ownerId
      ? getDb()
          .prepare(
            `SELECT a.* FROM activity a
             LEFT JOIN monitors m ON m.id = a.monitor_id
             WHERE a.owner_id = ?
             ORDER BY a.id DESC LIMIT ?`,
          )
          .all(ownerId, limit)
      : getDb().prepare('SELECT * FROM activity ORDER BY id DESC LIMIT ?').all(limit);
  },

  getDeliveries(limit = 60, ownerId = null) {
    return ownerId
      ? getDb()
          .prepare(
            `SELECT d.*, i.title AS item_title, i.image_url AS item_image, i.price_cents,
              i.currency, m.name AS monitor_name
             FROM deliveries d
             LEFT JOIN items i ON i.id = d.item_id
             LEFT JOIN monitors m ON m.id = d.monitor_id
             WHERE m.owner_id = ?
             ORDER BY d.id DESC LIMIT ?`,
          )
          .all(ownerId, limit)
      : getDb()
          .prepare(
            `SELECT d.*, i.title AS item_title, i.image_url AS item_image, i.price_cents,
              i.currency, m.name AS monitor_name
             FROM deliveries d
             LEFT JOIN items i ON i.id = d.item_id
             LEFT JOIN monitors m ON m.id = d.monitor_id
             ORDER BY d.id DESC LIMIT ?`,
          )
          .all(limit);
  },

  getStats(startOfTodayIso, ownerId = null) {
    const conn = getDb();
    const itemJoin = ownerId ? 'JOIN monitors m ON m.id = i.monitor_id' : '';
    const itemWhere = ownerId ? 'WHERE m.owner_id = ?' : '';
    const deliveryJoin = ownerId ? 'JOIN monitors m ON m.id = d.monitor_id' : '';
    const deliveryWhere = ownerId ? 'WHERE m.owner_id = ?' : '';
    const monitorWhere = ownerId ? 'WHERE owner_id = ?' : '';
    const totalItems = conn
      .prepare(`SELECT COUNT(*) AS count FROM items i ${itemJoin} ${itemWhere}`)
      .get(...(ownerId ? [ownerId] : [])).count;
    const todayItems = conn
      .prepare(
        `SELECT COUNT(*) AS count FROM items i ${itemJoin} ${ownerId ? `${itemWhere} AND` : 'WHERE'} i.discovered_at >= ? AND i.is_baseline = 0`,
      )
      .get(...(ownerId ? [ownerId, startOfTodayIso] : [startOfTodayIso])).count;
    const sentToday = conn
      .prepare(
        `SELECT COUNT(*) AS count FROM deliveries d ${deliveryJoin} ${ownerId ? `${deliveryWhere} AND` : 'WHERE'} d.status = 'sent' AND d.sent_at >= ?`,
      )
      .get(...(ownerId ? [ownerId, startOfTodayIso] : [startOfTodayIso])).count;
    const sentTotal = conn
      .prepare(
        `SELECT COUNT(*) AS count FROM deliveries d ${deliveryJoin} ${ownerId ? `${deliveryWhere} AND` : 'WHERE'} d.status = 'sent'`,
      )
      .get(...(ownerId ? [ownerId] : [])).count;
    const pendingDeliveries = conn
      .prepare(
        `SELECT COUNT(*) AS count FROM deliveries d ${deliveryJoin} ${ownerId ? `${deliveryWhere} AND` : 'WHERE'} d.status IN ('queued', 'sending')`,
      )
      .get(...(ownerId ? [ownerId] : [])).count;
    const failedDeliveries = conn
      .prepare(
        `SELECT COUNT(*) AS count FROM deliveries d ${deliveryJoin} ${ownerId ? `${deliveryWhere} AND` : 'WHERE'} d.status = 'failed'`,
      )
      .get(...(ownerId ? [ownerId] : [])).count;
    const activeMonitors = conn
      .prepare(
        `SELECT COUNT(*) AS count FROM monitors ${ownerId ? `${monitorWhere} AND` : 'WHERE'} enabled = 1`,
      )
      .get(...(ownerId ? [ownerId] : [])).count;
    const totalMonitors = conn
      .prepare(`SELECT COUNT(*) AS count FROM monitors ${monitorWhere}`)
      .get(...(ownerId ? [ownerId] : [])).count;
    const lastSuccess = conn
      .prepare(`SELECT MAX(last_success_at) AS value FROM monitors ${monitorWhere}`)
      .get(...(ownerId ? [ownerId] : [])).value;
    return {
      totalItems,
      todayItems,
      sentToday,
      sentTotal,
      pendingDeliveries,
      failedDeliveries,
      activeMonitors,
      totalMonitors,
      lastSuccess,
    };
  },

  getAdminStats(startOfTodayIso) {
    const conn = getDb();
    return {
      ...this.getStats(startOfTodayIso),
      users: this.countUsers(),
      vipUsers: this.countVipUsers(),
      admins: conn.prepare('SELECT COUNT(*) AS count FROM users WHERE is_admin = 1').get().count,
      errorMonitors: conn
        .prepare("SELECT COUNT(*) AS count FROM monitors WHERE last_error IS NOT NULL AND last_error <> ''")
        .get().count,
      links: conn.prepare('SELECT COUNT(*) AS count FROM monitor_links').get().count,
      databaseBytes: (() => {
        try {
          return fs.statSync(databasePath).size;
        } catch {
          return 0;
        }
      })(),
    };
  },

  getItemsByDay(days = 7, ownerId = null) {
    const conn = getDb();
    const formatter = new Intl.DateTimeFormat('fr-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
    const result = [];
    for (let offset = days - 1; offset >= 0; offset -= 1) {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - offset);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      const count = ownerId
        ? conn
            .prepare(
              `SELECT COUNT(*) AS count FROM items i JOIN monitors m ON m.id = i.monitor_id
               WHERE m.owner_id = ? AND i.discovered_at >= ? AND i.discovered_at < ?`,
            )
            .get(ownerId, start.toISOString(), end.toISOString()).count
        : conn
            .prepare('SELECT COUNT(*) AS count FROM items WHERE discovered_at >= ? AND discovered_at < ?')
            .get(start.toISOString(), end.toISOString()).count;
      result.push({ date: formatter.format(start), count });
    }
    return result;
  },

  cleanup() {
    const conn = getDb();
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    conn.exec('BEGIN IMMEDIATE');
    try {
      conn
        .prepare(
          `DELETE FROM items WHERE discovered_at < ? AND id NOT IN (
            SELECT id FROM items WHERE discovered_at >= ? ORDER BY discovered_at DESC
          )`,
        )
        .run(cutoff, cutoff);
      conn.prepare('DELETE FROM deliveries WHERE created_at < ?').run(cutoff);
      conn.prepare('DELETE FROM activity WHERE created_at < ?').run(cutoff);
      conn.exec('COMMIT');
      touch();
    } catch (error) {
      conn.exec('ROLLBACK');
      throw error;
    }
  },

  exportState() {
    const conn = getDb();
    const tables = {};
    for (const table of SNAPSHOT_TABLES) {
      tables[table] = conn.prepare(`SELECT * FROM ${table}`).all();
    }
    return {
      format: 'znk-cop-state',
      version: 1,
      exportedAt: nowIso(),
      tables,
    };
  },

  importState(state) {
    if (!state || state.format !== 'znk-cop-state' || !state.tables) {
      throw new Error('Sauvegarde Supabase invalide.');
    }
    const conn = getDb();
    conn.exec('PRAGMA foreign_keys = OFF');
    try {
      conn.exec('BEGIN IMMEDIATE');
      for (const table of [...SNAPSHOT_TABLES].reverse()) {
        conn.prepare(`DELETE FROM ${table}`).run();
      }
      for (const table of SNAPSHOT_TABLES) {
        const rows = Array.isArray(state.tables[table]) ? state.tables[table] : [];
        if (!rows.length) continue;
        const validColumns = new Set(conn.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name));
        for (const row of rows) {
          const columns = Object.keys(row).filter((column) => validColumns.has(column));
          if (!columns.length) continue;
          const statement = conn.prepare(
            `INSERT OR REPLACE INTO ${table} (${columns.map((column) => `"${column}"`).join(', ')})
             VALUES (${columns.map(() => '?').join(', ')})`,
          );
          statement.run(...columns.map((column) => row[column]));
        }
      }
      conn.exec('COMMIT');
    } catch (error) {
      try {
        conn.exec('ROLLBACK');
      } catch {}
      throw error;
    } finally {
      conn.exec('PRAGMA foreign_keys = ON');
    }
    // Les anciennes sauvegardes ne connaissent pas encore les sources VIP :
    // un compte VIP restauré sans source est considéré comme attribué à la main.
    conn
      .prepare('UPDATE users SET vip_manual = 1 WHERE is_vip = 1 AND vip_manual = 0 AND vip_discord = 0')
      .run();
    seedDefaults(conn);
    backfillItemTaxonomy(conn);
    revision = 0;
    return true;
  },
};
