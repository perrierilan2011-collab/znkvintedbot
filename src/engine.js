import { EventEmitter } from 'node:events';
import { config, ALLOWED_INTERVALS } from './config.js';
import { db, nowIso } from './db.js';
import { filtersFromDb, filtersToPublic, itemMatchesFilters, normalizeFilters } from './lib/filters.js';
import { isDiscordChannelId, isDiscordWebhook, redactWebhook, uid } from './lib/util.js';
import { normalizeVintedUrl, scrapeVintedItemAge, scrapeVintedPage } from './lib/vinted.js';
import { notifications } from './notification.js';

const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
const MAX_AGE_LIMIT_HOURS = 720;
const ONLY_NEW_WINDOW_MINUTES = 20;
const ONLY_NEW_MAX_CANDIDATES = 20;

export class ValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function normalizeName(value, fallback) {
  const clean = String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return clean || fallback;
}

function nextScanTime(intervalSeconds, { jitter = true } = {}) {
  const jitterWindow = Math.min(12_000, Math.max(0, intervalSeconds * 1000 * 0.2));
  const jitterMs = jitter ? Math.floor(Math.random() * jitterWindow) : 0;
  return new Date(Date.now() + intervalSeconds * 1000 + jitterMs).toISOString();
}

function normalizeInterval(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  if (!ALLOWED_INTERVALS.includes(parsed)) {
    throw new ValidationError('Choisissez une fréquence de scan valide.');
  }
  return parsed;
}

function normalizeMaxAgeHours(value, fallback = 0) {
  if (value === undefined) return fallback;
  if (value === null || value === '') return 0;
  if (value === -1 || value === '-1') return -1;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new ValidationError("L'âge maximum doit être un nombre d'heures positif.");
  }
  if (parsed > MAX_AGE_LIMIT_HOURS) {
    throw new ValidationError(`L'âge maximum ne peut pas dépasser ${MAX_AGE_LIMIT_HOURS} heures.`);
  }
  return parsed;
}

function ageLimitLabel(hours) {
  const value = Number(hours) || 0;
  if (value === -1) return 'seulement les nouvelles';
  if (value <= 0) return 'toutes les annonces';
  if (value % 24 === 0) {
    const days = value / 24;
    return days === 1 ? '24 h' : `${days} jours`;
  }
  return `${value} h`;
}

async function mapLimit(items, limit, worker) {
  let index = 0;
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    while (index < items.length) {
      const item = items[index];
      index += 1;
      await worker(item);
    }
  });
  await Promise.all(workers);
}

function retryDelayFor(monitor, failures, error) {
  if (error?.retryAfter) {
    return Math.min(1800, Math.max(60, Number(error.retryAfter) + 5));
  }
  const base = Math.max(60, monitor.interval_seconds || 120);
  return Math.min(1800, base * Math.max(1, 2 ** Math.min(failures, 4)));
}

export function toPublicMonitor(monitor, engine = null) {
  const scanning = Boolean(engine?.isScanning(monitor.id));
  let status = 'active';
  if (!monitor.enabled) status = 'paused';
  else if (scanning) status = 'scanning';
  else if (monitor.last_error) status = 'error';
  else if (!monitor.initial_sync_done) status = 'setup';

  return {
    id: monitor.id,
    name: monitor.name,
    url: monitor.url,
    domain: monitor.domain,
    enabled: Boolean(monitor.enabled),
    intervalSeconds: monitor.interval_seconds,
    notify: Boolean(monitor.notify),
    maxAgeHours: Number(monitor.max_age_hours) || 0,
    webhookConfigured: Boolean(monitor.webhook_url),
    webhookHint: monitor.webhook_url ? redactWebhook(monitor.webhook_url) : null,
    discordConfigured: Boolean(monitor.discord_channel_id),
    discordChannelId: monitor.discord_channel_id || null,
    filters: filtersToPublic(filtersFromDb(monitor.filters_json)),
    source: monitor.source,
    initialSyncDone: Boolean(monitor.initial_sync_done),
    createdAt: monitor.created_at,
    updatedAt: monitor.updated_at,
    lastCheckedAt: monitor.last_checked_at,
    lastSuccessAt: monitor.last_success_at,
    lastError: monitor.last_error,
    lastDurationMs: monitor.last_duration_ms,
    consecutiveFailures: monitor.consecutive_failures || 0,
    nextCheckAt: monitor.next_check_at,
    lastItemAt: monitor.last_item_at,
    itemCount: Number(monitor.item_count ?? 0),
    todayCount: Number(monitor.today_count ?? 0),
    status,
  };
}

export function toPublicItem(row) {
  return {
    id: row.id,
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
    discoveredAt: row.discovered_at,
    postedAt: row.posted_at || null,
    postedAgeMinutes: Number.isFinite(row.posted_age_minutes) ? row.posted_age_minutes : null,
    isBaseline: Boolean(row.is_baseline),
    notificationStatus: row.notification_status,
    isNew: !row.is_baseline && Date.now() - new Date(row.discovered_at).getTime() < TWENTY_FOUR_HOURS,
    monitor: {
      id: row.monitor_id,
      name: row.monitor_name || row.monitor?.name || 'Surveillance',
      domain: row.monitor_domain || row.domain,
    },
  };
}

export function toPublicActivity(row) {
  return {
    id: row.id,
    type: row.type,
    message: row.message,
    monitorId: row.monitor_id,
    monitorName: row.monitor_name,
    createdAt: row.created_at,
  };
}

export function toPublicDelivery(row) {
  return {
    id: row.id,
    monitorId: row.monitor_id,
    monitorName: row.monitor_name,
    itemId: row.item_id,
    itemTitle: row.item_title,
    itemImage: row.item_image,
    priceCents: row.price_cents,
    currency: row.currency,
    destinationType: row.destination_type,
    status: row.status,
    attempts: row.attempts,
    lastError: row.last_error,
    createdAt: row.created_at,
    sentAt: row.sent_at,
  };
}

export class MonitorEngine {
  constructor() {
    this.events = new EventEmitter();
    this.events.setMaxListeners(80);
    this.running = new Map();
    this.timer = null;
    this.cleanupTimer = null;
    this.stopped = false;
  }

  start() {
    if (this.timer) return;
    this.stopped = false;
    notifications.start();
    this.timer = setInterval(() => {
      this.tick().catch((error) => console.error('[monitor]', error));
    }, 1000);
    this.timer.unref?.();
    try {
      db.cleanup();
    } catch (error) {
      console.error('[cleanup]', error);
    }
    this.cleanupTimer = setInterval(() => {
      try {
        db.cleanup();
      } catch (error) {
        console.error('[cleanup]', error);
      }
    }, 24 * 60 * 60 * 1000);
    this.cleanupTimer.unref?.();
    void this.tick();
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    this.timer = null;
    this.cleanupTimer = null;
    notifications.stop();
  }

  isScanning(id) {
    return this.running.has(id);
  }

  async tick() {
    if (this.stopped) return;
    const capacity = Math.max(0, config.scanConcurrency - this.running.size);
    if (capacity <= 0) return;
    const monitors = db.getDueMonitors(nowIso(), capacity);
    for (const monitor of monitors) {
      if (this.running.has(monitor.id)) continue;
      this.scan(monitor.id, { source: 'scheduler' }).catch((error) => {
        console.error(`[monitor:${monitor.id}]`, error);
      });
    }
  }

  createMonitor(input = {}, { source = 'dashboard' } = {}) {
    let normalized;
    try {
      normalized = normalizeVintedUrl(input.url);
    } catch (error) {
      throw new ValidationError(error.message);
    }

    if (db.findMonitorByUrl(normalized.url)) {
      throw new ValidationError('Cette URL est déjà surveillée.', 409);
    }

    const intervalSeconds = normalizeInterval(input.intervalSeconds, config.defaultIntervalSeconds);
    const maxAgeHours = normalizeMaxAgeHours(input.maxAgeHours, -1);
    const webhookUrl = input.webhookUrl ? String(input.webhookUrl).trim() : null;
    if (webhookUrl && !isDiscordWebhook(webhookUrl)) {
      throw new ValidationError('Le webhook doit être une URL de webhook Discord valide.');
    }

    let discordChannelId = input.discordChannelId ? String(input.discordChannelId).trim() : null;
    if (discordChannelId && !isDiscordChannelId(discordChannelId)) {
      throw new ValidationError('Le salon Discord est invalide.');
    }
    if (source === 'discord' && !webhookUrl && !discordChannelId) {
      discordChannelId = input.channelId || null;
    }

    const name = normalizeName(input.name, normalized.suggestedName);
    const filters = normalizeFilters(input.filters || {});
    const monitor = db.createMonitor({
      id: uid(),
      name,
      url: normalized.url,
      normalizedUrl: normalized.url,
      domain: normalized.domain,
      intervalSeconds,
      webhookUrl,
      discordChannelId,
      notify: input.notify !== false,
      maxAgeHours,
      filters,
      source,
    });

    db.addActivity('monitor_created', `Surveillance « ${monitor.name} » créée`, monitor);
    this.emit('monitor:created', toPublicMonitor(monitor, this));
    this.trigger(monitor.id);
    return monitor;
  }

  updateMonitor(id, input = {}) {
    const monitor = db.getMonitor(id);
    if (!monitor) throw new ValidationError('Surveillance introuvable.', 404);

    const patch = {};
    if (input.name !== undefined) patch.name = normalizeName(input.name, monitor.name);
    if (input.intervalSeconds !== undefined) {
      patch.intervalSeconds = normalizeInterval(input.intervalSeconds, monitor.interval_seconds);
    }
    if (input.notify !== undefined) patch.notify = Boolean(input.notify);
    if (input.enabled !== undefined) patch.enabled = Boolean(input.enabled);
    if (input.maxAgeHours !== undefined) {
      patch.maxAgeHours = normalizeMaxAgeHours(input.maxAgeHours, Number(monitor.max_age_hours) || 0);
    }
    if (input.filters !== undefined) {
      patch.filtersJson = JSON.stringify(normalizeFilters(input.filters));
    }

    if (input.webhookUrl !== undefined) {
      const webhookUrl = input.webhookUrl === null ? '' : String(input.webhookUrl).trim();
      if (webhookUrl && !isDiscordWebhook(webhookUrl)) {
        throw new ValidationError('Le webhook doit être une URL de webhook Discord valide.');
      }
      patch.webhookUrl = webhookUrl || null;
    }

    if (input.discordChannelId !== undefined) {
      const channelId = input.discordChannelId === null ? '' : String(input.discordChannelId).trim();
      if (channelId && !isDiscordChannelId(channelId)) {
        throw new ValidationError('Le salon Discord est invalide.');
      }
      patch.discordChannelId = channelId || null;
    }

    let urlChanged = false;
    if (input.url !== undefined) {
      const normalized = normalizeVintedUrl(input.url);
      const duplicate = db.findMonitorByUrl(normalized.url);
      if (duplicate && duplicate.id !== id) throw new ValidationError('Cette URL est déjà surveillée.', 409);
      if (normalized.url !== monitor.normalized_url) {
        urlChanged = true;
        patch.url = normalized.url;
        patch.normalizedUrl = normalized.url;
        patch.domain = normalized.domain;
        patch.initialSyncDone = false;
        patch.lastError = null;
        patch.consecutiveFailures = 0;
      }
    }

    if (patch.intervalSeconds !== undefined) {
      patch.nextCheckAt = nextScanTime(patch.intervalSeconds, { jitter: false });
    }
    if (patch.enabled === true && !monitor.enabled) {
      patch.nextCheckAt = nowIso();
      patch.lastError = null;
      patch.consecutiveFailures = 0;
    }

    const updated = db.updateMonitor(id, patch);
    db.addActivity('monitor_updated', `Surveillance « ${updated.name} » mise à jour`, updated);
    this.emit('monitor:updated', toPublicMonitor(updated, this));
    if (patch.enabled === true && !monitor.enabled) this.trigger(id);
    if (urlChanged) this.trigger(id);
    return updated;
  }

  deleteMonitor(id) {
    const monitor = db.getMonitor(id);
    if (!monitor) throw new ValidationError('Surveillance introuvable.', 404);
    db.deleteMonitor(id);
    db.addActivity('monitor_deleted', `Surveillance « ${monitor.name} » supprimée`, monitor);
    this.emit('monitor:deleted', { id });
    return monitor;
  }

  trigger(id) {
    const monitor = db.getMonitor(id);
    if (!monitor) return;
    if (this.running.has(id)) return;
    this.scan(id, { source: 'manual' }).catch((error) => {
      console.error(`[monitor:${id}]`, error);
    });
  }

  emit(type, payload) {
    this.events.emit('event', { type, payload, at: nowIso() });
    this.events.emit(type, payload);
  }

  recordScanFailure(id, error, checkedAt) {
    const current = db.getMonitor(id);
    if (!current) return null;
    const failures = (current.consecutive_failures || 0) + 1;
    const delaySeconds = retryDelayFor(current, failures, error);
    const next = new Date(Date.now() + delaySeconds * 1000).toISOString();
    db.markMonitorFailure(id, { message: error.message, nextCheckAt: next, checkedAt });
    if (!current.last_error || failures === 1) {
      db.addActivity('scan_error', `Erreur de scan pour « ${current.name} » : ${error.message}`, current);
    }
    this.emit('monitor:error', { id, error: error.message });
    return null;
  }

  async scan(id, { source = 'scheduler' } = {}) {
    if (this.running.has(id) || this.stopped) return null;
    let monitor = db.getMonitor(id);
    if (!monitor) return null;
    if (source === 'scheduler' && !monitor.enabled) return null;

    const promise = (async () => {
      const startedAt = Date.now();
      const checkedAt = nowIso();
      this.emit('monitor:scan-start', { id });
      let scrape;
      try {
        scrape = await scrapeVintedPage(monitor.url, { useCache: source === 'manual' });
      } catch (error) {
        this.recordScanFailure(id, error, checkedAt);
        return null;
      }

      monitor = db.getMonitor(id);
      if (!monitor) return null;

      try {
        const filters = filtersFromDb(monitor.filters_json);
        let matchingItems = scrape.items
          .filter((item) => !item.promoted)
          .filter((item) => itemMatchesFilters(item, filters))
          .map((item) => ({ ...item, domain: monitor.domain }));

        const baseline = !monitor.initial_sync_done;
        const wasEnabled = Boolean(monitor.enabled);
        const maxAgeHours = Number(monitor.max_age_hours) || 0;
        const onlyNew = maxAgeHours === -1;
        const canNotify =
          wasEnabled && Boolean(monitor.notify) && Boolean(monitor.webhook_url || monitor.discord_channel_id);

        let candidates = matchingItems;
        if (!baseline) {
          const known = db.getKnownItemIds(id);
          const watermarkIndex = matchingItems.findIndex((item) => known.has(item.vintedId));
          if (watermarkIndex >= 0) {
            candidates = matchingItems.slice(0, watermarkIndex);
          } else {
            const maxCandidates = onlyNew ? ONLY_NEW_MAX_CANDIDATES : matchingItems.length;
            candidates = matchingItems
              .filter((item) => !known.has(item.vintedId))
              .slice(0, maxCandidates);
          }
        }

        if (!baseline && onlyNew) {
          candidates = candidates.filter(
            (item) => !Number.isFinite(item.postedAgeMinutes) || item.postedAgeMinutes <= ONLY_NEW_WINDOW_MINUTES,
          );
        }

        if (!baseline && maxAgeHours > 0 && canNotify) {
          const ageCandidates = candidates.filter((item) => !Number.isFinite(item.ageMaxMinutes));
          await mapLimit(ageCandidates, 3, async (item) => {
            try {
              const age = await scrapeVintedItemAge(item.url);
              if (!age) return;
              item.postedAgeMinutes = age.ageMinutes;
              item.ageMaxMinutes = age.ageMaxMinutes;
              item.postedAt = age.uploadedAt;
            } catch (error) {
              console.warn(`[age:${id}] ${item.vintedId} : ${error.message}`);
            }
          });
        }

        const inserted = db.insertItems(monitor, baseline ? matchingItems : candidates, {
          baseline,
          notify: wasEnabled,
        });
        const ageSkipped = inserted.filter((item) => item.notificationStatus === 'skipped_age').length;

        db.markMonitorSuccess(id, {
          durationMs: Date.now() - startedAt,
          nextCheckAt: nextScanTime(monitor.interval_seconds),
        });

        const fresh = db.getMonitor(id);
        if (!fresh) return null;

        if (baseline) {
          db.addActivity(
            'baseline',
            matchingItems.length
              ? `Indexation initiale de « ${fresh.name} » — ${matchingItems.length} annonce${matchingItems.length > 1 ? 's' : ''}`
              : `Surveillance « ${fresh.name} » prête, aucune annonce pour le moment`,
            fresh,
          );
        } else if (inserted.length) {
          db.addActivity(
            'items_found',
            `${inserted.length} nouvelle${inserted.length > 1 ? 's' : ''} annonce${inserted.length > 1 ? 's' : ''} sur « ${fresh.name} »`,
            fresh,
          );
          if (ageSkipped) {
            db.addActivity(
              'items_aged',
              `${ageSkipped} annonce${ageSkipped > 1 ? 's' : ''} plus ancienne${ageSkipped > 1 ? 's' : ''} que ${ageLimitLabel(maxAgeHours)} ignorée${ageSkipped > 1 ? 's' : ''} sur « ${fresh.name} »`,
              fresh,
            );
          }
          for (const item of inserted) {
            this.emit('item:new', toPublicItem({ ...item, monitor_name: fresh.name, monitor_domain: fresh.domain }));
          }
        }

        this.emit('scan:complete', {
          monitorId: id,
          found: inserted.length,
          ignoredByAge: ageSkipped,
          totalVisible: scrape.items.length,
          baseline,
        });
        return { inserted: inserted.length, items: matchingItems.length, baseline, ignoredByAge: ageSkipped };
      } catch (error) {
        if (!db.getMonitor(id)) return null;
        this.recordScanFailure(id, error, checkedAt);
        return null;
      }
    })();

    this.running.set(id, promise);
    try {
      return await promise;
    } finally {
      this.running.delete(id);
      const current = db.getMonitor(id);
      if (current) this.emit('monitor:updated', toPublicMonitor(current, this));
    }
  }

  async testNotification(id) {
    const monitor = db.getMonitor(id);
    if (!monitor) throw new ValidationError('Surveillance introuvable.', 404);
    if (monitor.webhook_url) {
      await notifications.testWebhook(monitor.webhook_url, monitor.name);
      return { type: 'webhook' };
    }
    if (monitor.discord_channel_id) {
      await notifications.testChannel(monitor.discord_channel_id, monitor.name);
      return { type: 'discord' };
    }
    throw new ValidationError('Ajoutez un webhook Discord à cette surveillance pour tester les alertes.');
  }
}

export const engine = new MonitorEngine();
