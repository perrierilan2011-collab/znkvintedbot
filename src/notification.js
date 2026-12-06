import { db } from './db.js';
import { cleanSingleLine, formatMoney, truncate } from './lib/util.js';

const BRAND_COLOR = 0x8b5cf6;
const MAX_ATTEMPTS = 3;

export function buildItemMessage(job) {
  const details = [];
  if (job.brand) details.push(`Marque · ${cleanSingleLine(job.brand, 80)}`);
  if (job.size) details.push(`Taille · ${cleanSingleLine(job.size, 40)}`);
  if (job.condition) details.push(`État · ${cleanSingleLine(job.condition, 80)}`);
  details.push(`Prix · ${formatMoney(job.price_cents, job.currency)}`);
  if (job.total_price_cents && job.total_price_cents !== job.price_cents) {
    details.push(`Protection comprise · ${formatMoney(job.total_price_cents, job.currency)}`);
  }

  const embed = {
    author: { name: `Nouvelle annonce · ${truncate(job.monitor_name, 100)}` },
    title: cleanSingleLine(job.title, 240) || 'Nouvelle annonce Vinted',
    url: job.url,
    description: details.join('\n'),
    color: BRAND_COLOR,
    footer: { text: 'ZNK COP · Radar Vinted' },
    timestamp: new Date().toISOString(),
  };

  if (job.image_url) {
    embed.image = { url: job.image_url };
  }

  return {
    username: 'ZNK COP',
    allowed_mentions: { parse: [] },
    embeds: [embed],
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 5,
            label: "Voir l'annonce",
            url: job.url,
          },
        ],
      },
    ],
  };
}

export function buildTestMessage(monitorName = 'test') {
  return {
    username: 'ZNK COP',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        author: { name: `Test de connexion · ${truncate(monitorName, 100)}` },
        title: 'Votre radar est prêt.',
        description:
          'Ce message confirme que ZNK COP peut envoyer les nouvelles annonces dans ce salon.\nLes prochaines alertes arriveront automatiquement.',
        color: BRAND_COLOR,
        footer: { text: 'ZNK COP · Radar Vinted' },
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

async function sendWebhook(webhookUrl, payload, { timeoutMs = 15000 } = {}) {
  const url = new URL(webhookUrl);
  url.searchParams.set('wait', 'true');
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (response.status === 429) {
    let retryAfter = 2;
    try {
      const body = await response.json();
      retryAfter = Number(body.retry_after) || retryAfter;
    } catch {
      retryAfter = Number(response.headers.get('retry-after')) || retryAfter;
    }
    const error = new Error(`Discord limite l'envoi (${Math.ceil(retryAfter)} s).`);
    error.code = 'DISCORD_RATE_LIMIT';
    error.retryAfterMs = Math.ceil(retryAfter * 1000);
    throw error;
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let reason = '';
    try {
      const json = JSON.parse(text);
      reason = json.message || '';
    } catch {
      reason = text.slice(0, 120);
    }
    const error = new Error(`Discord a refusé le webhook (${response.status})${reason ? ` : ${reason}` : ''}`);
    error.status = response.status;
    error.permanent = [401, 403, 404, 410].includes(response.status);
    throw error;
  }
  return response;
}

export class NotificationService {
  constructor() {
    this.timer = null;
    this.processing = false;
    this.discord = null;
    this.stopped = false;
  }

  setDiscordService(discord) {
    this.discord = discord;
  }

  start() {
    if (this.timer) return;
    this.stopped = false;
    this.timer = setInterval(() => {
      this.tick().catch((error) => console.error('[notifications]', error));
    }, 2500);
    this.timer.unref?.();
    void this.tick();
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async sendToDestination({ destinationType, destination, payload, monitorName }) {
    if (destinationType === 'webhook') {
      await sendWebhook(destination, payload);
      return;
    }
    if (destinationType === 'discord') {
      if (!this.discord?.isReady()) {
        throw new Error('Le bot Discord est hors ligne. Vérifiez DISCORD_TOKEN.');
      }
      await this.discord.sendToChannel(destination, payload, monitorName);
      return;
    }
    throw new Error('Aucune destination de notification configurée.');
  }

  async tick() {
    if (this.processing || this.stopped) return;
    this.processing = true;
    try {
      const jobs = db.getDeliveryJobs(4);
      for (const job of jobs) {
        if (this.stopped) break;
        db.markDeliverySending(job.delivery_id);
        try {
          await this.sendToDestination({
            destinationType: job.destination_type,
            destination: job.destination,
            payload: buildItemMessage(job),
            monitorName: job.monitor_name,
          });
          db.markDeliverySent(job.delivery_id, job.item_id);
        } catch (error) {
          const attempts = (job.delivery_attempts || 0) + 1;
          const rateLimited = error.code === 'DISCORD_RATE_LIMIT';
          const retry = !error.permanent && attempts < MAX_ATTEMPTS;
          const delay = rateLimited ? error.retryAfterMs : retry ? 5000 * attempts : 0;
          db.markDeliveryFailed(job.delivery_id, job.item_id, error.message, { retry, delayMs: delay });
          console.error(`[notifications] ${job.monitor_name}: ${error.message}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    } finally {
      this.processing = false;
    }
  }

  async testWebhook(webhookUrl, monitorName) {
    await sendWebhook(webhookUrl, buildTestMessage(monitorName));
  }

  async testChannel(channelId, monitorName) {
    if (!this.discord?.isReady()) {
      throw new Error('Le bot Discord est hors ligne. Vérifiez DISCORD_TOKEN.');
    }
    await this.discord.sendToChannel(channelId, buildTestMessage(monitorName), monitorName);
  }
}

export const notifications = new NotificationService();
export { sendWebhook };
