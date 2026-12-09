import * as webpush from 'web-push';
import { config } from './config.js';
import { db } from './db.js';
import {
  DEFAULT_NOTIFICATION_PREFS,
  buildNotificationCopy,
  normalizeNotificationPrefs,
  notificationMatchesItem,
} from '../public/js/notification-prefs.js';

const VAPID_SETTING = 'vapid_keys';
const ICON = '/icons/icon-192.png';
const BADGE = '/icons/badge-96.png';

function vapidSubject() {
  try {
    const url = new URL(config.publicUrl);
    if (url.protocol === 'https:') return url.origin;
  } catch {}
  // web-push exige une URL https ou un mailto. En local, le serveur reste en HTTP.
  return 'mailto:contact@znkvintedbot.app';
}

function publicSubscription(row) {
  return {
    id: row.id,
    endpoint: row.endpoint,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastSuccessAt: row.last_success_at,
    lastError: row.last_error,
    userAgent: row.user_agent || '',
  };
}

function notificationUrl(preferences, item) {
  if (preferences.clickOpensVinted && item?.url) return item.url;
  return '/annonces';
}

function buildPushPayload(preferences, item, { test = false } = {}) {
  const copy = test
    ? {
        title: preferences.language === 'en' ? 'ZNK COP · notifications ready' : 'ZNK COP · notifications prêtes',
        body:
          preferences.language === 'en'
            ? 'This is how a new listing will appear on your screen.'
            : 'Voici comment une nouvelle annonce apparaîtra sur votre écran.',
        language: preferences.language === 'en' ? 'en' : 'fr',
      }
    : buildNotificationCopy(preferences, item);
  return {
    title: copy.title,
    body: copy.body,
    icon: ICON,
    badge: BADGE,
    image: !test && preferences.showImage ? item?.imageUrl || undefined : undefined,
    tag: test ? 'znk-test' : `znk-${item?.vintedId || item?.id || Date.now()}`,
    renotify: true,
    requireInteraction: Boolean(preferences.requireInteraction),
    silent: !preferences.sound,
    timestamp: Date.now(),
    url: test ? '/notifications' : notificationUrl(preferences, item),
    siteUrl: '/annonces',
    vintedUrl: item?.url || '',
    itemId: item?.id || null,
    vintedId: item?.vintedId || null,
    monitorName: item?.monitor?.name || '',
    test,
    actions: test
      ? []
      : [
          {
            action: 'open',
            title: preferences.language === 'en' ? 'Open listing' : "Voir l'annonce",
            url: notificationUrl(preferences, item),
          },
        ],
  };
}

class PushService {
  constructor() {
    this.vapid = null;
    this.ready = false;
  }

  ensureVapid() {
    if (this.vapid) return this.vapid;
    let keys = db.getSetting(VAPID_SETTING, null);
    if (!keys?.publicKey || !keys?.privateKey) {
      keys = webpush.generateVAPIDKeys();
      db.setSetting(VAPID_SETTING, keys);
      console.log('[push] nouvelles clés VAPID générées.');
    }
    try {
      webpush.setVapidDetails(vapidSubject(), keys.publicKey, keys.privateKey);
      this.vapid = keys;
      this.ready = true;
    } catch (error) {
      this.ready = false;
      console.error('[push] clés VAPID invalides :', error.message);
    }
    return this.vapid;
  }

  publicKey() {
    return this.ensureVapid()?.publicKey || '';
  }

  preferences(userId) {
    const stored = db.getPushPreferences(userId);
    return normalizeNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS, ...(stored || {}) });
  }

  savePreferences(userId, input) {
    const normalized = normalizeNotificationPrefs({ ...this.preferences(userId), ...(input || {}) });
    db.setPushPreferences(userId, normalized);
    return normalized;
  }

  status(userId) {
    return {
      publicKey: this.publicKey(),
      subscriptions: db.countPushSubscriptions(userId),
      preferences: this.preferences(userId),
      stored: Boolean(db.getPushPreferences(userId)),
      configured: Boolean(this.ready),
    };
  }

  subscribe(userId, subscription, userAgent = '') {
    return db.upsertPushSubscription(userId, { ...subscription, userAgent });
  }

  unsubscribe(userId, endpoint) {
    return db.deletePushSubscription(userId, endpoint);
  }

  unsubscribeAll(userId) {
    return db.deleteAllPushSubscriptions(userId);
  }

  list(userId) {
    return db.listPushSubscriptions(userId).map(publicSubscription);
  }

  async sendToSubscription(subscription, payload) {
    if (!this.ensureVapid()) {
      throw new Error('Notifications push indisponibles.');
    }
    try {
      await webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        JSON.stringify(payload),
        {
          TTL: 60 * 60 * 24,
          urgency: 'high',
          vapidDetails: {
            subject: vapidSubject(),
            publicKey: this.vapid.publicKey,
            privateKey: this.vapid.privateKey,
          },
        },
      );
      db.markPushSubscriptionSent(subscription.id);
      return { ok: true };
    } catch (error) {
      const statusCode = Number(error?.statusCode) || 0;
      const gone = statusCode === 404 || statusCode === 410;
      if (gone) {
        this.unsubscribe(subscription.user_id, subscription.endpoint);
        db.markPushSubscriptionError(subscription.id, `Abonnement expiré (${statusCode}).`);
      } else {
        db.markPushSubscriptionError(subscription.id, error?.message || 'Envoi push impossible.');
      }
      return { ok: false, gone, statusCode, error: error?.message || 'Envoi push impossible.' };
    }
  }

  async sendToUser(userId, payload) {
    const subscriptions = db.listPushSubscriptions(userId);
    if (!subscriptions.length) return { sent: 0, failed: 0, subscriptions: 0 };
    const results = await Promise.allSettled(subscriptions.map((row) => this.sendToSubscription(row, payload)));
    let sent = 0;
    let failed = 0;
    for (const result of results) {
      if (result.status === 'fulfilled' && result.value.ok) sent += 1;
      else failed += 1;
    }
    return { sent, failed, subscriptions: subscriptions.length };
  }

  async notifyNewItem(item) {
    try {
      if (!this.ready && !this.vapid) {
        const keys = db.getSetting(VAPID_SETTING, null);
        if (!keys?.publicKey) return;
      }
      const monitor = item?.monitor?.id ? db.getMonitor(item.monitor.id) : null;
      const ownerId = monitor?.owner_id;
      if (!ownerId) return;
      if (!db.countPushSubscriptions(ownerId)) return;
      const preferences = this.preferences(ownerId);
      if (!preferences.enabled || !preferences.system) return;
      if (!notificationMatchesItem(preferences, item)) return;
      const payload = buildPushPayload(preferences, item);
      const result = await this.sendToUser(ownerId, payload);
      if (result.sent) {
        console.log(`[push] ${item.monitor?.name || 'recherche'} → ${result.sent} appareil(s)`);
      }
    } catch (error) {
      console.error('[push]', error.message);
    }
  }

  async test(userId) {
    const preferences = this.preferences(userId);
    const payload = buildPushPayload(preferences, null, { test: true });
    return this.sendToUser(userId, payload);
  }
}

export const push = new PushService();
export { buildPushPayload };
