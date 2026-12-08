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
  return INTERVAL_FEATURES[Number(seconds)] || null;
}

export function featureForAge(hours) {
  return AGE_FEATURES[String(Number(hours))] || null;
}

export function featureAllowed(actor, key, vipOnlyByKey = {}) {
  if (!key) return true;
  if (!vipOnlyByKey[key]) return true;
  return Boolean(actor?.isVip || actor?.isAdmin || !actor?.id);
}

export function featureAccess(actor, key, vipOnlyByKey = {}) {
  const meta = featureMeta(key);
  const vipOnly = Boolean(vipOnlyByKey[key]);
  return {
    key,
    label: meta?.label || key,
    description: meta?.description || '',
    group: meta?.group || 'Autres',
    vipOnly,
    allowed: featureAllowed(actor, key, vipOnlyByKey),
  };
}

export function buildAccess(actor, vipOnlyByKey = {}) {
  const features = {};
  for (const feature of FEATURES) {
    features[feature.key] = featureAccess(actor, feature.key, vipOnlyByKey);
  }
  const intervals = {};
  for (const [seconds, key] of Object.entries(INTERVAL_FEATURES)) {
    intervals[seconds] = featureAllowed(actor, key, vipOnlyByKey);
  }
  const ages = { 0: true };
  for (const [hours, key] of Object.entries(AGE_FEATURES)) {
    ages[hours] = featureAllowed(actor, key, vipOnlyByKey);
  }
  return {
    isAdmin: Boolean(actor?.isAdmin),
    isVip: Boolean(actor?.isVip),
    authenticated: Boolean(actor),
    features,
    intervals,
    ages,
    multipleLinks: featureAllowed(actor, 'multiple_links', vipOnlyByKey),
    filters: featureAllowed(actor, 'filters', vipOnlyByKey),
    discordAlerts: featureAllowed(actor, 'discord_alerts', vipOnlyByKey),
    manualScan: featureAllowed(actor, 'manual_scan', vipOnlyByKey),
    webhookTest: featureAllowed(actor, 'webhook_test', vipOnlyByKey),
  };
}

export function featureLockMessage(key) {
  const label = featureMeta(key)?.label || 'Cette fonctionnalité';
  return `${label} est réservé aux comptes VIP.`;
}
