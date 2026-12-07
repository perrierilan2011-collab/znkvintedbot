import { config } from './config.js';
import { db } from './db.js';

const SAVE_INTERVAL_MS = 10000;
const RESTORE_RETRY_MS = 30000;

function safeTableName() {
  return /^[a-z_][a-z0-9_]*$/i.test(config.supabaseStateTable)
    ? config.supabaseStateTable
    : 'znk_state';
}

function headers() {
  return {
    apikey: config.supabaseServiceKey,
    authorization: `Bearer ${config.supabaseServiceKey}`,
    'content-type': 'application/json',
  };
}

function normalizeSupabaseError(error) {
  const message = String(error?.message || error || 'Erreur Supabase inconnue.');
  if (/relation .* does not exist|42P01|Could not find the table/i.test(message)) {
    return new Error(
      'La table Supabase de sauvegarde est absente. Exécutez le fichier supabase/schema.sql dans Supabase.',
    );
  }
  if (/Invalid API key|JWT|401|403/i.test(message)) {
    return new Error('Clé Supabase refusée. Vérifiez SUPABASE_SERVICE_ROLE_KEY.');
  }
  return new Error(message);
}

class PersistenceService {
  constructor() {
    this.configured = Boolean(config.supabaseUrl && config.supabaseServiceKey);
    this.ready = !this.configured;
    this.saving = false;
    this.stopped = true;
    this.timer = null;
    this.retryTimer = null;
    this.lastSavedRevision = -1;
    this.lastSavedAt = null;
    this.restoredAt = null;
    this.lastError = null;
    this.restoreAttempt = 0;
    this.restoreInfo = null;
  }

  status() {
    return {
      provider: this.configured ? 'supabase' : 'local',
      configured: this.configured,
      ready: this.ready,
      lastSavedAt: this.lastSavedAt,
      restoredAt: this.restoredAt,
      lastError: this.lastError,
      restoreAttempt: this.restoreAttempt,
      remote: this.restoreInfo,
    };
  }

  async restore() {
    if (!this.configured) return { skipped: true };
    const table = safeTableName();
    try {
      const url = new URL(`${config.supabaseUrl}/rest/v1/${table}`);
      url.searchParams.set('id', 'eq.1');
      url.searchParams.set('select', 'payload,updated_at');
      const response = await fetch(url, {
        headers: headers(),
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new Error(`Supabase ${response.status} : ${text.slice(0, 240)}`);
      }
      const rows = await response.json();
      const row = Array.isArray(rows) ? rows[0] : null;
      const localState = db.hasLocalState();
      if (row?.payload) {
        const state = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
        if (localState) {
          this.restoreInfo = {
            source: 'local',
            remoteUpdatedAt: row.updated_at || null,
            message: 'Base locale conservée, sauvegarde distante ignorée.',
          };
          this.lastSavedRevision = -1;
        } else {
          db.importState(state);
          this.restoreInfo = {
            source: 'supabase',
            remoteUpdatedAt: row.updated_at || null,
            message: 'Surveillances et comptes restaurés depuis Supabase.',
          };
          this.restoredAt = new Date().toISOString();
          this.lastSavedRevision = db.revision;
        }
      } else if (localState) {
        this.restoreInfo = { source: 'local', message: 'Aucune sauvegarde distante, base locale utilisée.' };
        this.lastSavedRevision = -1;
      } else {
        this.restoreInfo = { source: 'empty', message: 'Aucune sauvegarde distante pour le moment.' };
        this.lastSavedRevision = db.revision;
      }
      this.ready = true;
      this.lastError = null;
      this.restoreAttempt += 1;
      console.log(`[persistence] ${this.restoreInfo.message}`);
      return this.restoreInfo;
    } catch (error) {
      this.ready = false;
      this.restoreAttempt += 1;
      this.lastError = normalizeSupabaseError(error).message;
      console.error(`[persistence] ${this.lastError}`);
      return { error: this.lastError };
    }
  }

  start() {
    if (!this.configured || this.timer) return;
    this.stopped = false;
    this.timer = setInterval(() => {
      void this.tick();
    }, SAVE_INTERVAL_MS);
    this.timer.unref?.();
    this.retryTimer = setInterval(() => {
      if (!this.ready) void this.restore();
    }, RESTORE_RETRY_MS);
    this.retryTimer.unref?.();
    void this.tick();
  }

  async tick() {
    if (this.stopped || !this.configured) return;
    if (!this.ready) return;
    if (this.saving) return;
    const revision = db.revision;
    if (revision === this.lastSavedRevision) return;
    await this.save(revision);
  }

  async save(revision = db.revision) {
    if (!this.configured || !this.ready || this.saving) return false;
    this.saving = true;
    try {
      const state = db.exportState();
      const table = safeTableName();
      const response = await fetch(`${config.supabaseUrl}/rest/v1/${table}?on_conflict=id`, {
        method: 'POST',
        headers: {
          ...headers(),
          prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          id: 1,
          payload: state,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new Error(`Supabase ${response.status} : ${text.slice(0, 240)}`);
      }
      this.lastSavedRevision = revision;
      this.lastSavedAt = new Date().toISOString();
      this.lastError = null;
      return true;
    } catch (error) {
      this.lastError = normalizeSupabaseError(error).message;
      console.error(`[persistence] ${this.lastError}`);
      return false;
    } finally {
      this.saving = false;
    }
  }

  async flush() {
    if (!this.configured || !this.ready) return false;
    return this.save(db.revision);
  }

  async stop() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    if (this.retryTimer) clearInterval(this.retryTimer);
    this.timer = null;
    this.retryTimer = null;
    await this.flush().catch(() => {});
  }
}

export const persistence = new PersistenceService();
