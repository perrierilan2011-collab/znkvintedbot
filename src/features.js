import { config } from './config.js';

export const MAX_RANK_MONITORS = 10000;
export const MAX_RANK_LINKS = 100;

const FEATURE_DEFINITIONS = [
  {
    key: 'interval_5',
    label: 'Scan instantané (5 s)',
    description: 'Vérifie les nouvelles annonces toutes les 5 secondes.',
    group: 'Fréquences de scan',
    defaultVipOnly: true,
  },
  {
    key: 'interval_60',
    label: 'Scan 1 minute',
    description: 'Vérifie les nouvelles annonces toutes les minutes.',
    group: 'Fréquences de scan',
    defaultVipOnly: true,
  },
  {
    key: 'interval_120',
    label: 'Scan 2 minutes',
    description: 'Vérifie les nouvelles annonces toutes les 2 minutes.',
    group: 'Fréquences de scan',
    defaultVipOnly: true,
  },
  {
    key: 'interval_300',
    label: 'Scan 5 minutes',
    description: 'Vérifie les nouvelles annonces toutes les 5 minutes.',
    group: 'Fréquences de scan',
    defaultVipOnly: false,
  },
  {
    key: 'interval_900',
    label: 'Scan 15 minutes',
    description: 'Vérifie les nouvelles annonces toutes les 15 minutes.',
    group: 'Fréquences de scan',
    defaultVipOnly: false,
  },
  {
    key: 'interval_1800',
    label: 'Scan 30 minutes',
    description: 'Vérifie les nouvelles annonces toutes les 30 minutes.',
    group: 'Fréquences de scan',
    defaultVipOnly: false,
  },
  {
    key: 'age_only_new',
    label: 'Seulement les nouvelles',
    description: 'N’envoie que les annonces qui viennent d’apparaître.',
    group: 'Filtres d’âge',
    defaultVipOnly: false,
  },
  {
    key: 'age_1h',
    label: 'Âge maximum 1 heure',
    description: 'Ignore les annonces de plus d’une heure.',
    group: 'Filtres d’âge',
    defaultVipOnly: false,
  },
  {
    key: 'age_6h',
    label: 'Âge maximum 6 heures',
    description: 'Ignore les annonces de plus de 6 heures.',
    group: 'Filtres d’âge',
    defaultVipOnly: false,
  },
  {
    key: 'age_24h',
    label: 'Âge maximum 24 heures',
    description: 'Ignore les annonces de plus de 24 heures.',
    group: 'Filtres d’âge',
    defaultVipOnly: false,
  },
  {
    key: 'age_72h',
    label: 'Âge maximum 3 jours',
    description: 'Ignore les annonces de plus de 3 jours.',
    group: 'Filtres d’âge',
    defaultVipOnly: false,
  },
  {
    key: 'age_168h',
    label: 'Âge maximum 7 jours',
    description: 'Ignore les annonces de plus de 7 jours.',
    group: 'Filtres d’âge',
    defaultVipOnly: false,
  },
  {
    key: 'age_720h',
    label: 'Âge maximum 30 jours',
    description: 'Ignore les annonces de plus de 30 jours.',
    group: 'Filtres d’âge',
    defaultVipOnly: false,
  },
  {
    key: 'multiple_links',
    label: 'Plusieurs liens par recherche',
    description: 'Permet de regrouper plusieurs liens, dressings ou marques dans une seule recherche.',
    group: 'Recherches',
    defaultVipOnly: true,
  },
  {
    key: 'filters',
    label: 'Filtres mots-clés et prix',
    description: 'Affiner les annonces avec des mots-clés inclus/exclus et un prix minimum/maximum.',
    group: 'Recherches',
    defaultVipOnly: false,
  },
  {
    key: 'discord_alerts',
    label: 'Notifications Discord',
    description: 'Envoyer automatiquement les nouvelles annonces sur Discord.',
    group: 'Notifications',
    defaultVipOnly: false,
  },
  {
    key: 'manual_scan',
    label: 'Scan manuel',
    description: 'Lancer un scan immédiat depuis le dashboard ou Discord.',
    group: 'Notifications',
    defaultVipOnly: false,
  },
  {
    key: 'webhook_test',
    label: 'Test des notifications',
    description: 'Envoyer un message de test vers un webhook ou un salon Discord.',
    group: 'Notifications',
    defaultVipOnly: false,
  },
];

export const FEATURES = Object.freeze(
  FEATURE_DEFINITIONS.map((feature) => Object.freeze({ ...feature })),
);

export const FEATURE_KEYS = new Set(FEATURES.map((feature) => feature.key));

export const FEATURE_LEVELS = Object.freeze(['free', 'vip', 'admin']);

export function normalizeFeatureLevel(value) {
  if (value === true) return 'vip';
  if (value === false || value === undefined || value === null) return 'free';
  const level = String(value).toLowerCase();
  return FEATURE_LEVELS.includes(level) ? level : 'free';
}

export const INTERVAL_FEATURES = Object.freeze({
  5: 'interval_5',
  60: 'interval_60',
  120: 'interval_120',
  300: 'interval_300',
  900: 'interval_900',
  1800: 'interval_1800',
});

export const AGE_FEATURES = Object.freeze({
  '-1': 'age_only_new',
  1: 'age_1h',
  6: 'age_6h',
  24: 'age_24h',
  72: 'age_72h',
  168: 'age_168h',
  720: 'age_720h',
});

export function featureMeta(key) {
  return FEATURES.find((feature) => feature.key === key) || null;
}

export function featureForInterval(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return null;
  const tier = [1800, 900, 300, 120, 60, 5].find((candidate) => value >= candidate) || 5;
  return INTERVAL_FEATURES[tier] || null;
}

export function featureForAge(hours) {
  return AGE_FEATURES[String(Number(hours))] || null;
}

export function featureAllowed(actor, key, levelByKey = {}) {
  if (!key) return true;
  const level = normalizeFeatureLevel(levelByKey[key]);
  if (level === 'free') return true;
  if (level === 'admin') return Boolean(actor?.isAdmin);
  return Boolean(actor?.isVip || actor?.isAdmin || !actor?.id);
}

export function accessRank(actor) {
  if (actor?.isAdmin) return 'admin';
  if (actor?.isVip) return 'vip';
  return 'free';
}

function clampRankValue(value, fallback, max) {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(1, parsed));
}

export function normalizeRankLimits(input = null) {
  const source = input && typeof input === 'object' ? input : {};
  const limits = {};
  for (const rank of ['free', 'vip', 'admin']) {
    const defaults = config.rankLimits[rank];
    const entry = source[rank] && typeof source[rank] === 'object' ? source[rank] : {};
    limits[rank] = {
      monitors: clampRankValue(entry.monitors, defaults.monitors, MAX_RANK_MONITORS),
      links: clampRankValue(entry.links, defaults.links, MAX_RANK_LINKS),
    };
  }
  return limits;
}

export function accessLimits(actor, rankLimits = config.rankLimits) {
  const rank = accessRank(actor);
  const limits = rankLimits?.[rank] || config.rankLimits[rank];
  return {
    rank,
    maxMonitors: Number(limits?.monitors) || config.rankLimits[rank].monitors,
    maxMonitorLinks: Number(limits?.links) || config.rankLimits[rank].links,
  };
}

export function effectiveLinkLimit(actor, levelByKey = {}, rankLimits = config.rankLimits) {
  const limits = accessLimits(actor, rankLimits);
  if (!featureAllowed(actor, 'multiple_links', levelByKey)) {
    return Math.min(1, limits.maxMonitorLinks);
  }
  return limits.maxMonitorLinks;
}

export function featureAccess(actor, key, levelByKey = {}) {
  const meta = featureMeta(key);
  const level = normalizeFeatureLevel(levelByKey[key]);
  return {
    key,
    label: meta?.label || key,
    description: meta?.description || '',
    group: meta?.group || 'Autres',
    level,
    vipOnly: level === 'vip',
    adminOnly: level === 'admin',
    allowed: featureAllowed(actor, key, levelByKey),
  };
}

export function buildAccess(actor, levelByKey = {}, rankLimits = config.rankLimits) {
  const features = {};
  for (const feature of FEATURES) {
    features[feature.key] = featureAccess(actor, feature.key, levelByKey);
  }
  const intervals = {};
  for (const [seconds, key] of Object.entries(INTERVAL_FEATURES)) {
    intervals[seconds] = featureAllowed(actor, key, levelByKey);
  }
  const ages = { 0: true };
  for (const [hours, key] of Object.entries(AGE_FEATURES)) {
    ages[hours] = featureAllowed(actor, key, levelByKey);
  }
  return {
    isAdmin: Boolean(actor?.isAdmin),
    isVip: Boolean(actor?.isVip),
    authenticated: Boolean(actor),
    features,
    intervals,
    ages,
    limits: accessLimits(actor, rankLimits),
    multipleLinks: featureAllowed(actor, 'multiple_links', levelByKey),
    filters: featureAllowed(actor, 'filters', levelByKey),
    discordAlerts: featureAllowed(actor, 'discord_alerts', levelByKey),
    manualScan: featureAllowed(actor, 'manual_scan', levelByKey),
    webhookTest: featureAllowed(actor, 'webhook_test', levelByKey),
  };
}

export function featureLockMessage(key, level = 'vip') {
  const label = featureMeta(key)?.label || 'Cette fonctionnalité';
  if (normalizeFeatureLevel(level) === 'admin') {
    return `${label} est réservé au compte administrateur.`;
  }
  return `${label} est réservé aux comptes VIP.`;
}
