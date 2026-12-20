import { EventEmitter } from 'node:events';
import { config, SCAN_INTERVAL_PRESETS } from './config.js';
import { db, nowIso } from './db.js';
import {
  accessLimits,
  effectiveLinkLimit,
  featureAllowed,
  featureForAge,
  featureForInterval,
  featureLockMessage,
  MAX_RANK_LINKS,
} from './features.js';
import { filtersFromDb, filtersToPublic, itemMatchesFilters, normalizeFilters } from './lib/filters.js';
import { isDiscordChannelId, isDiscordWebhook, redactWebhook, uid } from './lib/util.js';
import { normalizeVintedUrl, scrapeVintedItemAge, scrapeVintedPage } from './lib/vinted.js';
import { notifications } from './notification.js';

const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
const MAX_AGE_LIMIT_HOURS = 720;
const ONLY_NEW_WINDOW_MINUTES = 20;
const ONLY_NEW_MAX_CANDIDATES = 20;
const EXPORT_TYPE = 'znk-cop-searches';
const EXPORT_VERSION = 1;
const MAX_IMPORT_SEARCHES = 100;

export class ValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function ensureFeature(actor, key, flags) {
  if (!key) return;
  if (featureAllowed(actor, key, flags)) return;
  throw new ValidationError(featureLockMessage(key, flags[key]), 403);
}

function canManageMonitor(actor, monitor) {
  if (!actor || !actor.id || actor.isAdmin) return true;
  return monitor?.owner_id === actor.id;
}

function assertCanManage(actor, monitor) {
  if (!monitor) throw new ValidationError('Recherche introuvable.', 404);
  if (!canManageMonitor(actor, monitor)) {
    throw new ValidationError('Cette recherche appartient à un autre compte.', 403);
  }
}

function hasFilters(filters) {
  return Boolean(
    filters?.include?.length ||
      filters?.exclude?.length ||
      filters?.excludedTypes?.length ||
      filters?.minPrice != null ||
      filters?.maxPrice != null ||
      filters?.minPriceCents != null ||
      filters?.maxPriceCents != null,
  );
}

function importSignature(urls, filters) {
  return `${[...urls].sort().join('|')}::${JSON.stringify(filters || {})}`;
}

function linkLimitForActor(actor, flags, rankLimits = config.rankLimits) {
  return actor?.id ? effectiveLinkLimit(actor, flags, rankLimits) : config.maxMonitorLinks;
}

function normalizeLinks(input) {
  const raw = Array.isArray(input.links)
    ? input.links
    : Array.isArray(input.urls)
      ? input.urls
      : input.url
        ? [input.url]
        : [];
  const normalized = [];
  const seen = new Set();
  for (const entry of raw) {
    const value = typeof entry === 'string' ? entry : entry?.url;
    if (!String(value || '').trim()) continue;
    let link;
    try {
      link = normalizeVintedUrl(value);
    } catch (error) {
      throw new ValidationError(error.message);
    }
    if (seen.has(link.url)) continue;
    seen.add(link.url);
    normalized.push({ url: link.url, normalizedUrl: link.url, domain: link.domain, kind: link.kind, suggestedName: link.suggestedName });
  }
  if (!normalized.length) throw new ValidationError('Ajoutez au moins un lien Vinted.');
  if (normalized.length > MAX_RANK_LINKS) {
    throw new ValidationError(`Une recherche ne peut pas dépasser ${MAX_RANK_LINKS} liens.`);
  }
  return normalized;
}

function normalizeName(value, fallback) {
  const clean = String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return clean || fallback;
}

function monitorToTransfer(monitor) {
  const links = monitor.links?.length ? monitor.links : [{ url: monitor.url }];
  return {
    name: monitor.name,
    urls: links.map((link) => link.url).filter(Boolean),
    intervalSeconds: Number(monitor.interval_seconds) || config.defaultIntervalSeconds,
    maxAgeHours: Number(monitor.max_age_hours) || 0,
    filters: filtersToPublic(filtersFromDb(monitor.filters_json)),
  };
}

function buildTransfer(monitors) {
  return {
    app: 'ZNK COP',
    type: EXPORT_TYPE,
    version: EXPORT_VERSION,
    exportedAt: nowIso(),
    searches: monitors.map(monitorToTransfer),
  };
}

function readImportSearches(payload) {
  if (payload && !Array.isArray(payload)) {
    if (payload.type && payload.type !== EXPORT_TYPE) {
      throw new ValidationError('Ce fichier ne vient pas de ZNK COP.');
    }
    if (Number(payload.version) > EXPORT_VERSION) {
      throw new ValidationError('Cette version de fichier n’est pas prise en charge.');
    }
  }
  const searches = Array.isArray(payload) ? payload : payload?.searches;
  if (!Array.isArray(searches)) throw new ValidationError('Fichier d’import invalide.');
  if (!searches.length) throw new ValidationError('Aucune recherche à importer.');
  if (searches.length > MAX_IMPORT_SEARCHES) {
    throw new ValidationError(`Un fichier ne peut pas dépasser ${MAX_IMPORT_SEARCHES} recherches.`);
  }
  return searches;
}

function nextScanTime(intervalSeconds, { jitter = true } = {}) {
  const jitterWindow = Math.min(12_000, Math.max(0, intervalSeconds * 1000 * 0.2));
  const jitterMs = jitter ? Math.floor(Math.random() * jitterWindow) : 0;
  return new Date(Date.now() + intervalSeconds * 1000 + jitterMs).toISOString();
}

function normalizeInterval(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  if (parsed < config.minScanIntervalSeconds || parsed > config.maxScanIntervalSeconds) {
    throw new ValidationError(
      `Le délai doit être compris entre ${config.minScanIntervalSeconds} et ${config.maxScanIntervalSeconds} secondes.`,
    );
  }
  return parsed;
}

const STANDARD_MIN_SCAN_INTERVAL_SECONDS = 5;

function ensureIntervalAllowed(actor, intervalSeconds) {
  if (intervalSeconds < STANDARD_MIN_SCAN_INTERVAL_SECONDS && !actor?.isAdmin) {
    throw new ValidationError(
      'Le scan à moins de 5 secondes est réservé au compte administrateur.',
      403,
    );
  }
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
      const current = index;
      const item = items[current];
      index += 1;
      await worker(item, current);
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

  const links = (monitor.links?.length ? monitor.links : [{ url: monitor.url, domain: monitor.domain }]).map(
    (link) => ({
      url: link.url,
      domain: link.domain,
    }),
  );
  return {
    id: monitor.id,
    name: monitor.name,
    url: monitor.url,
    domain: monitor.domain,
    links,
    linkCount: links.length,
    enabled: Boolean(monitor.enabled),
    intervalSeconds: monitor.interval_seconds,
    notify: Boolean(monitor.notify),
    maxAgeHours: Number(monitor.max_age_hours) || 0,
    isPublic: Boolean(monitor.is_public),
    copiedFromId: monitor.copied_from_id || null,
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
  const vintedId = row.vinted_id ?? row.vintedId ?? null;
  const priceCents = row.price_cents ?? row.priceCents ?? null;
  const totalPriceCents = row.total_price_cents ?? row.totalPriceCents ?? null;
  const imageUrl = row.image_url ?? row.imageUrl ?? null;
  const favouriteCount = row.favourite_count ?? row.favouriteCount ?? null;
  const discoveredAt = row.discovered_at ?? row.discoveredAt ?? null;
  const postedAt = row.posted_at ?? row.postedAt ?? null;
  const postedAgeMinutes = row.posted_age_minutes ?? row.postedAgeMinutes;
  const isBaseline = Boolean(row.is_baseline ?? row.isBaseline);
  const notificationStatus = row.notification_status ?? row.notificationStatus ?? 'none';
  const domain = row.domain ?? row.monitor_domain ?? row.monitor?.domain ?? null;
  return {
    id: row.id,
    vintedId,
    title: row.title,
    brand: row.brand,
    size: row.size,
    condition: row.condition,
    category: row.category || null,
    color: row.color || null,
    priceCents,
    totalPriceCents,
    currency: row.currency || 'EUR',
    imageUrl,
    url: row.url,
    domain,
    favouriteCount,
    discoveredAt,
    postedAt,
    postedAgeMinutes: Number.isFinite(postedAgeMinutes) ? postedAgeMinutes : null,
    isBaseline,
    notificationStatus,
    isNew: !isBaseline && Boolean(discoveredAt) && Date.now() - new Date(discoveredAt).getTime() < TWENTY_FOUR_HOURS,
    monitor: {
      id: row.monitor_id ?? row.monitorId ?? null,
      name: row.monitor_name || row.monitor?.name || 'Recherche',
      domain: row.monitor_domain || row.monitor?.domain || domain,
      isPublic: Boolean(row.monitor_is_public ?? row.monitor?.isPublic),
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

  createMonitor(
    input = {},
    { source = 'dashboard', actor = null, copiedFromId = null, trigger = true } = {},
  ) {
    const flags = db.getFeatureFlags();
    const rankLimits = db.getRankLimits();
    const links = normalizeLinks(input);
    const primary = links[0];
    const ownerId = actor?.id || null;

    if (actor?.id) {
      const limits = accessLimits(actor, rankLimits);
      const used = db.countMonitorsForOwner(ownerId);
      if (used >= limits.maxMonitors) {
        throw new ValidationError(
          `Limite de ${limits.maxMonitors} recherche${limits.maxMonitors > 1 ? 's' : ''} atteinte pour votre niveau.`,
          403,
        );
      }
      const maxLinks = effectiveLinkLimit(actor, flags, rankLimits);
      if (links.length > maxLinks) {
        throw new ValidationError(
          `Votre niveau autorise ${maxLinks} lien${maxLinks > 1 ? 's' : ''} par recherche.`,
          403,
        );
      }
    }

    const minimumInterval = actor?.isAdmin
      ? config.minScanIntervalSeconds
      : Math.max(STANDARD_MIN_SCAN_INTERVAL_SECONDS, config.minScanIntervalSeconds);
    const preferredInterval = input.intervalSeconds ?? Math.max(config.defaultIntervalSeconds, minimumInterval);
    const intervalSeconds = normalizeInterval(preferredInterval, config.defaultIntervalSeconds);
    ensureIntervalAllowed(actor, intervalSeconds);
    if (input.intervalSeconds !== undefined) {
      ensureFeature(actor, featureForInterval(intervalSeconds), flags);
    } else if (!featureAllowed(actor, featureForInterval(intervalSeconds), flags)) {
      const fallback = SCAN_INTERVAL_PRESETS.find((seconds) =>
        featureAllowed(actor, featureForInterval(seconds), flags),
      );
      if (!fallback) throw new ValidationError('Aucune fréquence de scan n’est disponible pour ce compte.', 403);
      return this.createMonitor(
        { ...input, intervalSeconds: fallback },
        { source, actor, copiedFromId, trigger },
      );
    }

    let maxAgeHours = normalizeMaxAgeHours(input.maxAgeHours, -1);
    if (input.maxAgeHours !== undefined) {
      ensureFeature(actor, featureForAge(maxAgeHours), flags);
    } else if (!featureAllowed(actor, featureForAge(maxAgeHours), flags)) {
      maxAgeHours = 0;
    }

    const notify = input.notify !== false;
    if (notify) ensureFeature(actor, 'discord_alerts', flags);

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

    const name = normalizeName(input.name, primary.suggestedName);
    const filters = normalizeFilters(input.filters || {});
    if (hasFilters(filters)) ensureFeature(actor, 'filters', flags);
    const isPublic = Boolean(actor?.isAdmin && input.isPublic === true);

    const monitor = db.createMonitor({
      id: uid(),
      ownerId: actor?.id || null,
      name,
      url: primary.url,
      normalizedUrl: primary.normalizedUrl,
      domain: primary.domain,
      links,
      intervalSeconds,
      webhookUrl,
      discordChannelId,
      notify,
      maxAgeHours,
      filters,
      isPublic,
      source,
      copiedFromId,
    });

    db.addActivity('monitor_created', `Recherche « ${monitor.name} » créée`, monitor);
    this.emit('monitor:created', toPublicMonitor(monitor, this));
    if (trigger) this.trigger(monitor.id, { actor });
    return monitor;
  }

  copyPublicMonitor(sourceId, { actor = null } = {}) {
    const source = db.getMonitor(sourceId);
    if (!source || !source.is_public) {
      throw new ValidationError('Recherche publique introuvable.', 404);
    }
    if (!actor?.id) {
      throw new ValidationError('Connectez-vous pour ajouter cette recherche.', 401);
    }

    const existing = db.findCopyMonitor(actor.id, source.id);
    if (existing) return { monitor: existing, created: false };

    const flags = db.getFeatureFlags();
    const rankLimits = db.getRankLimits();
    const sourceLinks = source.links?.length ? source.links : [{ url: source.url }];
    let urls = sourceLinks.map((link) => link.url);
    const maxLinks = effectiveLinkLimit(actor, flags, rankLimits);
    if (urls.length > maxLinks) {
      urls = urls.slice(0, maxLinks);
    }

    const sourceFilters = filtersFromDb(source.filters_json);
    const input = {
      name: source.name,
      urls,
      notify: false,
      filters:
        !hasFilters(sourceFilters) || featureAllowed(actor, 'filters', flags)
          ? filtersToPublic(sourceFilters)
          : {},
    };
    if (
      (Number(source.interval_seconds) >= STANDARD_MIN_SCAN_INTERVAL_SECONDS || actor?.isAdmin) &&
      featureAllowed(actor, featureForInterval(source.interval_seconds), flags)
    ) {
      input.intervalSeconds = source.interval_seconds;
    }
    if (featureAllowed(actor, featureForAge(source.max_age_hours), flags)) {
      input.maxAgeHours = Number(source.max_age_hours) || 0;
    }

    const monitor = this.createMonitor(input, {
      source: 'dashboard',
      actor,
      copiedFromId: source.id,
    });
    db.addActivity('monitor_created', `Recherche « ${monitor.name} » ajoutée depuis les publiques`, monitor);
    return { monitor, created: true };
  }

  duplicateMonitor(id, { actor = null, name = '' } = {}) {
    if (!actor?.id) {
      throw new ValidationError('Connectez-vous pour dupliquer cette recherche.', 401);
    }
    const source = db.getMonitor(id);
    assertCanManage(actor, source);

    const flags = db.getFeatureFlags();
    const rankLimits = db.getRankLimits();
    const sourceLinks = source.links?.length ? source.links : [{ url: source.url }];
    let urls = sourceLinks.map((link) => link.url);
    const maxLinks = effectiveLinkLimit(actor, flags, rankLimits);
    if (urls.length > maxLinks) {
      urls = urls.slice(0, maxLinks);
    }

    const sourceFilters = filtersFromDb(source.filters_json);
    const input = {
      name: normalizeName(name, `${source.name} (copie)`),
      urls,
      notify: false,
      filters:
        !hasFilters(sourceFilters) || featureAllowed(actor, 'filters', flags)
          ? filtersToPublic(sourceFilters)
          : {},
    };
    if (
      (Number(source.interval_seconds) >= STANDARD_MIN_SCAN_INTERVAL_SECONDS || actor?.isAdmin) &&
      featureAllowed(actor, featureForInterval(source.interval_seconds), flags)
    ) {
      input.intervalSeconds = source.interval_seconds;
    }
    if (featureAllowed(actor, featureForAge(source.max_age_hours), flags)) {
      input.maxAgeHours = Number(source.max_age_hours) || 0;
    }

    const monitor = this.createMonitor(input, {
      source: 'dashboard',
      actor,
      trigger: false,
    });
    db.addActivity('monitor_created', `Recherche « ${monitor.name} » dupliquée`, monitor);
    return monitor;
  }

  exportMonitors({ actor = null } = {}) {
    if (!actor?.id) {
      throw new ValidationError('Connectez-vous pour exporter vos recherches.', 401);
    }
    const monitors = db.listMonitors().filter((monitor) => monitor.owner_id === actor.id);
    if (!monitors.length) throw new ValidationError('Aucune recherche à exporter.');
    return buildTransfer(monitors);
  }

  exportMonitor(id, { actor = null } = {}) {
    const monitor = db.getMonitor(id);
    assertCanManage(actor, monitor);
    return buildTransfer([monitor]);
  }

  importMonitors(payload, { actor = null } = {}) {
    if (!actor?.id) {
      throw new ValidationError('Connectez-vous pour importer des recherches.', 401);
    }

    const entries = readImportSearches(payload);
    const flags = db.getFeatureFlags();
    const rankLimits = db.getRankLimits();
    const imported = [];
    const skipped = [];
    const seen = new Set();
    const existing = new Set();
    for (const monitor of db.listMonitors()) {
      if (monitor.owner_id !== actor.id) continue;
      const links = (monitor.links?.length ? monitor.links : [{ url: monitor.normalized_url || monitor.url }])
        .map((link) => link.normalizedUrl || link.url);
      existing.add(importSignature(links, filtersToPublic(filtersFromDb(monitor.filters_json))));
    }

    for (const [index, entry] of entries.entries()) {
      const rawName = typeof entry?.name === 'string' ? entry.name : '';
      const label = normalizeName(rawName, `Recherche ${index + 1}`);
      try {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          throw new ValidationError('Entrée invalide.');
        }

        const rawUrls = Array.isArray(entry.urls) ? entry.urls : entry.url ? [entry.url] : [];
        const normalizedUrls = [];
        const localSeen = new Set();
        for (const value of rawUrls.slice(0, MAX_RANK_LINKS)) {
          if (typeof value !== 'string' || !value.trim()) continue;
          let normalized;
          try {
            normalized = normalizeVintedUrl(value).url;
          } catch {
            continue;
          }
          if (localSeen.has(normalized)) continue;
          localSeen.add(normalized);
          normalizedUrls.push(normalized);
        }
        if (!normalizedUrls.length) {
          throw new ValidationError('Cette recherche ne contient aucun lien valide.');
        }

        const allowedUrls = normalizedUrls.slice(0, effectiveLinkLimit(actor, flags, rankLimits));
        let entryFilters = {};
        if (entry.filters && typeof entry.filters === 'object') {
          const filters = normalizeFilters(entry.filters);
          if (featureAllowed(actor, 'filters', flags) || !hasFilters(filters)) {
            entryFilters = filtersToPublic(filters);
          }
        }
        const signature = importSignature(allowedUrls, entryFilters);
        if (seen.has(signature) || existing.has(signature)) {
          throw new ValidationError('Cette recherche est déjà suivie.');
        }
        seen.add(signature);

        const input = { urls: allowedUrls, notify: false };
        if (rawName) input.name = label;
        if (Object.keys(entryFilters).length) input.filters = entryFilters;

        const intervalSeconds = Number.parseInt(entry.intervalSeconds, 10);
        if (
          Number.isFinite(intervalSeconds) &&
          intervalSeconds >= config.minScanIntervalSeconds &&
          intervalSeconds <= config.maxScanIntervalSeconds &&
          (intervalSeconds >= STANDARD_MIN_SCAN_INTERVAL_SECONDS || actor?.isAdmin) &&
          featureAllowed(actor, featureForInterval(intervalSeconds), flags)
        ) {
          input.intervalSeconds = intervalSeconds;
        }

        const maxAgeHours = Number.parseInt(entry.maxAgeHours, 10);
        if (
          (maxAgeHours === -1 ||
            (Number.isFinite(maxAgeHours) && maxAgeHours >= 0 && maxAgeHours <= MAX_AGE_LIMIT_HOURS)) &&
          featureAllowed(actor, featureForAge(maxAgeHours), flags)
        ) {
          input.maxAgeHours = maxAgeHours;
        }

        imported.push(this.createMonitor(input, { source: 'dashboard', actor, trigger: false }));
      } catch (error) {
        skipped.push({ name: label, reason: error.message || 'Import impossible.' });
      }
    }

    return { imported, skipped, total: entries.length };
  }

  updateMonitor(id, input = {}, { actor = null } = {}) {
    const monitor = db.getMonitor(id);
    assertCanManage(actor, monitor);
    const flags = db.getFeatureFlags();

    const patch = {};
    if (input.name !== undefined) patch.name = normalizeName(input.name, monitor.name);
    if (input.intervalSeconds !== undefined) {
      const intervalSeconds = normalizeInterval(input.intervalSeconds, monitor.interval_seconds);
      if (intervalSeconds !== monitor.interval_seconds) {
        ensureIntervalAllowed(actor, intervalSeconds);
        ensureFeature(actor, featureForInterval(intervalSeconds), flags);
      }
      patch.intervalSeconds = intervalSeconds;
    }
    if (input.notify !== undefined) {
      if (Boolean(input.notify) && !monitor.notify) ensureFeature(actor, 'discord_alerts', flags);
      patch.notify = Boolean(input.notify);
    }
    if (input.enabled !== undefined) patch.enabled = Boolean(input.enabled);
    if (input.isPublic !== undefined) {
      if (!actor?.isAdmin) {
        throw new ValidationError('Seul un administrateur peut rendre une recherche publique.', 403);
      }
      patch.isPublic = Boolean(input.isPublic);
    }
    if (input.maxAgeHours !== undefined) {
      const maxAgeHours = normalizeMaxAgeHours(input.maxAgeHours, Number(monitor.max_age_hours) || 0);
      if (maxAgeHours !== monitor.max_age_hours) {
        ensureFeature(actor, featureForAge(maxAgeHours), flags);
      }
      patch.maxAgeHours = maxAgeHours;
    }
    if (input.filters !== undefined) {
      const filters = normalizeFilters(input.filters);
      if (hasFilters(filters) && JSON.stringify(filters) !== monitor.filters_json) {
        ensureFeature(actor, 'filters', flags);
      }
      patch.filtersJson = JSON.stringify(filters);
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

    let linksChanged = false;
    let nextLinks = null;
    if (input.links !== undefined || input.urls !== undefined || input.url !== undefined) {
      nextLinks = normalizeLinks(input);
      const currentUrls = (monitor.links || []).map((link) => link.normalizedUrl || link.url).join('|');
      const nextUrls = nextLinks.map((link) => link.normalizedUrl).join('|');
      linksChanged = currentUrls !== nextUrls;
      if (linksChanged) {
        if (nextLinks.length > monitor.links.length) {
          const maxLinks = linkLimitForActor(actor, flags, db.getRankLimits());
          if (nextLinks.length > maxLinks) {
            throw new ValidationError(
              `Votre niveau autorise ${maxLinks} lien${maxLinks > 1 ? 's' : ''} par recherche.`,
              403,
            );
          }
        }
        patch.initialSyncDone = false;
        patch.lastError = null;
        patch.consecutiveFailures = 0;
        patch.nextCheckAt = nowIso();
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

    let updated = db.updateMonitor(id, patch);
    if (input.filters !== undefined) {
      const filters = normalizeFilters(input.filters);
      if (filters.excludedTypes.length) {
        const removed = db.pruneItemsByTypes(id, filters.excludedTypes);
        if (removed) {
          db.addActivity(
            'items_filtered',
            `${removed} annonce${removed > 1 ? 's' : ''} exclue${removed > 1 ? 's' : ''} par les types bannis sur « ${updated.name} »`,
            updated,
          );
        }
      }
      updated = db.getMonitor(id) || updated;
    }
    if (linksChanged && nextLinks) {
      updated = db.replaceMonitorLinks(id, nextLinks);
    }
    db.addActivity('monitor_updated', `Recherche « ${updated.name} » mise à jour`, updated);
    this.emit('monitor:updated', toPublicMonitor(updated, this));
    if (patch.enabled === true && !monitor.enabled) this.trigger(id, { actor });
    if (linksChanged) this.trigger(id, { actor });
    return updated;
  }

  deleteMonitor(id, { actor = null } = {}) {
    const monitor = db.getMonitor(id);
    assertCanManage(actor, monitor);
    db.deleteMonitor(id);
    db.addActivity('monitor_deleted', `Recherche « ${monitor.name} » supprimée`, monitor);
    this.emit('monitor:deleted', { id });
    return monitor;
  }

  trigger(id, { actor = null } = {}) {
    const monitor = db.getMonitor(id);
    if (!monitor) return;
    if (actor && !canManageMonitor(actor, monitor)) return;
    if (this.running.has(id)) return;
    this.scan(id, { source: 'manual' }).catch((error) => {
      console.error(`[monitor:${id}]`, error);
    });
  }

  rescheduleAllMonitors() {
    const scheduled = db.rescheduleEnabledMonitors(nowIso());
    if (!scheduled) return 0;
    db.addActivity(
      'monitors_rescheduled',
      `${scheduled} recherche${scheduled > 1 ? 's' : ''} relancée${scheduled > 1 ? 's' : ''} par l’administrateur.`,
    );
    this.emit('monitors:rescheduled', { count: scheduled });
    void this.tick();
    return scheduled;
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
      const links = monitor.links?.length
        ? monitor.links
        : [{ url: monitor.url, normalizedUrl: monitor.normalized_url, domain: monitor.domain }];
      const scrapes = [];
      const scrapeErrors = [];
      await mapLimit(links, 2, async (link, index) => {
        try {
          const scrape = await scrapeVintedPage(link.url, { useCache: source === 'manual' });
          scrapes.push({ link, scrape, index });
        } catch (error) {
          scrapeErrors.push({ link, error, index });
        }
      });
      scrapes.sort((left, right) => left.index - right.index);

      if (!scrapes.length) {
        const details = scrapeErrors
          .map(({ link, error }) => `${link.domain || link.url} : ${error.message}`)
          .join(' · ');
        this.recordScanFailure(
          id,
          new Error(details || 'Aucun lien Vinted n’a pu être analysé.'),
          checkedAt,
        );
        return null;
      }

      monitor = db.getMonitor(id);
      if (!monitor) return null;

      try {
        const filters = filtersFromDb(monitor.filters_json);
        const itemLists = [];
        const matchingItems = [];
        const seen = new Set();
        let totalVisible = 0;
        for (const { link, scrape } of scrapes) {
          totalVisible += scrape.items.length;
          const filtered = scrape.items
            .filter((item) => !item.promoted)
            .filter((item) => itemMatchesFilters(item, filters))
            .map((item) => ({ ...item, domain: link.domain || monitor.domain, linkUrl: link.url }));
          itemLists.push(filtered);
          for (const item of filtered) {
            if (seen.has(item.vintedId)) continue;
            seen.add(item.vintedId);
            matchingItems.push(item);
          }
        }

        const baseline = !monitor.initial_sync_done;
        const wasEnabled = Boolean(monitor.enabled);
        const maxAgeHours = Number(monitor.max_age_hours) || 0;
        const onlyNew = maxAgeHours === -1;
        const canNotify =
          wasEnabled && Boolean(monitor.notify) && Boolean(monitor.webhook_url || monitor.discord_channel_id);

        let candidates = matchingItems;
        if (!baseline) {
          const known = db.getKnownItemIds(id);
          const candidateSeen = new Set();
          candidates = [];
          for (const list of itemLists) {
            let linkCandidates;
            const watermarkIndex = list.findIndex((item) => known.has(item.vintedId));
            if (watermarkIndex >= 0) {
              linkCandidates = list.slice(0, watermarkIndex);
            } else {
              const maxCandidates = onlyNew ? ONLY_NEW_MAX_CANDIDATES : list.length;
              linkCandidates = list.filter((item) => !known.has(item.vintedId)).slice(0, maxCandidates);
            }
            for (const item of linkCandidates) {
              if (candidateSeen.has(item.vintedId)) continue;
              candidateSeen.add(item.vintedId);
              candidates.push(item);
            }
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

        if (scrapeErrors.length) {
          db.addActivity(
            'scan_warning',
            `${scrapeErrors.length} lien${scrapeErrors.length > 1 ? 's' : ''} en erreur sur « ${fresh.name} » : ${scrapeErrors
              .map(({ link, error }) => `${link.domain || link.url} (${error.message})`)
              .join(' · ')}`,
            fresh,
          );
        }

        if (baseline) {
          db.addActivity(
            'baseline',
            matchingItems.length
              ? `Indexation initiale de « ${fresh.name} » — ${matchingItems.length} annonce${matchingItems.length > 1 ? 's' : ''}`
              : `Recherche « ${fresh.name} » prête, aucune annonce pour le moment`,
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
            this.emit(
              'item:new',
              toPublicItem({
                ...item,
                monitor_id: item.monitorId,
                monitor_name: fresh.name,
                monitor_domain: fresh.domain,
                monitor_is_public: fresh.is_public,
              }),
            );
          }
        }

        this.emit('scan:complete', {
          monitorId: id,
          found: inserted.length,
          ignoredByAge: ageSkipped,
          totalVisible,
          links: links.length,
          failedLinks: scrapeErrors.length,
          baseline,
        });
        return {
          inserted: inserted.length,
          items: matchingItems.length,
          baseline,
          ignoredByAge: ageSkipped,
          failedLinks: scrapeErrors.length,
        };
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

  async testNotification(id, { actor = null } = {}) {
    const monitor = db.getMonitor(id);
    assertCanManage(actor, monitor);
    if (!featureAllowed(actor, 'webhook_test', db.getFeatureFlags())) {
      throw new ValidationError(featureLockMessage('webhook_test'), 403);
    }
    if (monitor.webhook_url) {
      await notifications.testWebhook(monitor.webhook_url, monitor.name);
      return { type: 'webhook' };
    }
    if (monitor.discord_channel_id) {
      await notifications.testChannel(monitor.discord_channel_id, monitor.name);
      return { type: 'discord' };
    }
    throw new ValidationError('Ajoutez un webhook Discord à cette recherche pour tester les notifications.');
  }
}

export const engine = new MonitorEngine();
