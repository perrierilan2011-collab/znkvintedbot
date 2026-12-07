import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { filtersFromDb } from './lib/filters.js';

let database;
let databasePath;

export function initDatabase(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  databasePath = path.join(dataDir, 'znk-cop.sqlite');
  database = new DatabaseSync(databasePath);
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS monitors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      normalized_url TEXT NOT NULL UNIQUE,
      domain TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      interval_seconds INTEGER NOT NULL DEFAULT 120,
      webhook_url TEXT,
      discord_channel_id TEXT,
      notify INTEGER NOT NULL DEFAULT 1,
      max_age_hours INTEGER NOT NULL DEFAULT 0,
      filters_json TEXT NOT NULL DEFAULT '{}',
      source TEXT NOT NULL DEFAULT 'dashboard',
      initial_sync_done INTEGER NOT NULL DEFAULT 0,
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

    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
      vinted_id TEXT NOT NULL,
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
      discovered_at TEXT NOT NULL,
      posted_age_minutes INTEGER,
      posted_at TEXT,
      is_baseline INTEGER NOT NULL DEFAULT 0,
      notification_status TEXT NOT NULL DEFAULT 'none',
      UNIQUE(monitor_id, vinted_id)
    );
    CREATE INDEX IF NOT EXISTS idx_items_discovered ON items(discovered_at DESC);
    CREATE INDEX IF NOT EXISTS idx_items_monitor ON items(monitor_id, discovered_at DESC);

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
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity(created_at DESC);
  `);

  ensureColumn(database, 'monitors', 'max_age_hours', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(database, 'items', 'posted_age_minutes', 'INTEGER');
  ensureColumn(database, 'items', 'posted_at', 'TEXT');

  database.prepare("UPDATE deliveries SET status = 'queued' WHERE status = 'sending'").run();
  return database;
}

function ensureColumn(conn, table, column, definition) {
  const columns = conn.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((entry) => entry.name === column)) {
    conn.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function getDb() {
  if (!database) throw new Error('La base de données n’est pas initialisée.');
  return database;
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

  createMonitor({
    id,
    name,
    url,
    normalizedUrl,
    domain,
    intervalSeconds,
    webhookUrl = null,
    discordChannelId = null,
    notify = true,
    maxAgeHours = 0,
    filters = {},
    source = 'dashboard',
  }) {
    const now = nowIso();
    getDb()
      .prepare(
        `INSERT INTO monitors (
          id, name, url, normalized_url, domain, enabled, interval_seconds, webhook_url,
          discord_channel_id, notify, max_age_hours, filters_json, source, initial_sync_done, created_at,
          updated_at, next_check_at
        ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      )
      .run(
        id,
        name,
        url,
        normalizedUrl,
        domain,
        intervalSeconds,
        webhookUrl,
        discordChannelId,
        notify ? 1 : 0,
        maxAgeHours,
        JSON.stringify(filters),
        source,
        now,
        now,
        now,
      );
    return this.getMonitor(id);
  },

  getMonitor(id) {
    return getDb().prepare('SELECT * FROM monitors WHERE id = ?').get(id) || null;
  },

  findMonitorByUrl(normalizedUrl) {
    return getDb().prepare('SELECT * FROM monitors WHERE normalized_url = ?').get(normalizedUrl) || null;
  },

  listMonitors() {
    return getDb().prepare('SELECT * FROM monitors ORDER BY created_at ASC').all();
  },

  listMonitorsWithCounts(startOfTodayIso) {
    return getDb()
      .prepare(
        `SELECT m.*,
          (SELECT COUNT(*) FROM items i WHERE i.monitor_id = m.id) AS item_count,
          (SELECT COUNT(*) FROM items i WHERE i.monitor_id = m.id AND i.discovered_at >= ? AND i.is_baseline = 0) AS today_count
        FROM monitors m
        ORDER BY m.created_at ASC`,
      )
      .all(startOfTodayIso);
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
    return this.getMonitor(id);
  },

  deleteMonitor(id) {
    return getDb().prepare('DELETE FROM monitors WHERE id = ?').run(id).changes > 0;
  },

  getKnownItemIds(monitorId) {
    const rows = getDb().prepare('SELECT vinted_id FROM items WHERE monitor_id = ?').all(monitorId);
    return new Set(rows.map((row) => row.vinted_id));
  },

  insertItems(monitor, items, { baseline = false, notify = false } = {}) {
    const conn = getDb();
    const insertItem = conn.prepare(
      `INSERT OR IGNORE INTO items (
        monitor_id, vinted_id, title, brand, size, condition, price_cents, total_price_cents,
        currency, image_url, url, domain, favourite_count, discovered_at, posted_age_minutes,
        posted_at, is_baseline, notification_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    }

    return inserted;
  },

  setItemNotificationStatus(itemId, status) {
    getDb().prepare('UPDATE items SET notification_status = ? WHERE id = ?').run(status, itemId);
  },

  getDeliveryJobs(limit = 5) {
    return getDb()
      .prepare(
        `SELECT
          d.id AS delivery_id, d.destination_type, d.destination, d.attempts AS delivery_attempts,
          i.id AS item_id, i.vinted_id, i.title, i.brand, i.size, i.condition,
          i.price_cents, i.total_price_cents, i.currency, i.image_url, i.url,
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
    getDb().prepare("UPDATE deliveries SET status = 'sending' WHERE id = ? AND status = 'queued'").run(deliveryId);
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
  },

  retryDelivery(deliveryId) {
    return getDb()
      .prepare("UPDATE deliveries SET status = 'queued', attempts = 0, next_attempt_at = ?, last_error = NULL WHERE id = ? AND status = 'failed'")
      .run(nowIso(), deliveryId).changes > 0;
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

  getItems({ monitorId = null, search = '', page = 1, limit = 24, sort = 'recent' } = {}) {
    const conditions = [];
    const params = [];
    if (monitorId) {
      conditions.push('i.monitor_id = ?');
      params.push(monitorId);
    }
    if (search.trim()) {
      conditions.push('(i.title LIKE ? OR i.brand LIKE ? OR i.size LIKE ?)');
      const term = `%${search.trim()}%`;
      params.push(term, term, term);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const order =
      sort === 'price_asc'
        ? 'i.price_cents IS NULL ASC, i.price_cents ASC, i.discovered_at DESC'
        : sort === 'price_desc'
          ? 'i.price_cents IS NULL ASC, i.price_cents DESC, i.discovered_at DESC'
          : 'i.discovered_at DESC, i.id DESC';
    const offset = (page - 1) * limit;

    const rows = getDb()
      .prepare(
        `SELECT i.*, m.name AS monitor_name, m.domain AS monitor_domain
         FROM items i
         JOIN monitors m ON m.id = i.monitor_id
         ${where}
         ORDER BY ${order}
         LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset);
    const total = getDb()
      .prepare(`SELECT COUNT(*) AS count FROM items i ${where}`)
      .get(...params).count;
    return { rows, total };
  },

  getLatestItems(limit = 8) {
    return getDb()
      .prepare(
        `SELECT i.*, m.name AS monitor_name, m.domain AS monitor_domain
         FROM items i JOIN monitors m ON m.id = i.monitor_id
         ORDER BY i.discovered_at DESC, i.id DESC LIMIT ?`,
      )
      .all(limit);
  },

  getItem(id) {
    return (
      getDb()
        .prepare(
          `SELECT i.*, m.name AS monitor_name, m.domain AS monitor_domain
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

  addActivity(type, message, monitor = null) {
    const result = getDb()
      .prepare('INSERT INTO activity (type, message, monitor_id, monitor_name, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(type, message, monitor?.id || null, monitor?.name || null, nowIso());
    getDb().prepare('DELETE FROM activity WHERE id NOT IN (SELECT id FROM activity ORDER BY id DESC LIMIT 300)').run();
    return Number(result.lastInsertRowid);
  },

  getActivity(limit = 12) {
    return getDb().prepare('SELECT * FROM activity ORDER BY id DESC LIMIT ?').all(limit);
  },

  getDeliveries(limit = 60) {
    return getDb()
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

  getStats(startOfTodayIso) {
    const conn = getDb();
    const totalItems = conn.prepare('SELECT COUNT(*) AS count FROM items').get().count;
    const todayItems = conn
      .prepare('SELECT COUNT(*) AS count FROM items WHERE discovered_at >= ? AND is_baseline = 0')
      .get(startOfTodayIso).count;
    const sentToday = conn
      .prepare("SELECT COUNT(*) AS count FROM deliveries WHERE status = 'sent' AND sent_at >= ?")
      .get(startOfTodayIso).count;
    const sentTotal = conn.prepare("SELECT COUNT(*) AS count FROM deliveries WHERE status = 'sent'").get().count;
    const pendingDeliveries = conn
      .prepare("SELECT COUNT(*) AS count FROM deliveries WHERE status IN ('queued', 'sending')")
      .get().count;
    const failedDeliveries = conn
      .prepare("SELECT COUNT(*) AS count FROM deliveries WHERE status = 'failed'")
      .get().count;
    const activeMonitors = conn.prepare('SELECT COUNT(*) AS count FROM monitors WHERE enabled = 1').get().count;
    const totalMonitors = conn.prepare('SELECT COUNT(*) AS count FROM monitors').get().count;
    const lastSuccess = conn
      .prepare('SELECT MAX(last_success_at) AS value FROM monitors')
      .get().value;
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

  getItemsByDay(days = 7) {
    const conn = getDb();
    const formatter = new Intl.DateTimeFormat('fr-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
    const result = [];
    for (let offset = days - 1; offset >= 0; offset -= 1) {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - offset);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      const count = conn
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
    } catch (error) {
      conn.exec('ROLLBACK');
      throw error;
    }
  },
};
