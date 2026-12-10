import { config } from './config.js';
import { db } from './db.js';
import { chooseRestoreSource } from './restore-policy.js';

const SAVE_INTERVAL_MS = 5000;
const SAVE_HEARTBEAT_MS = 60000;
const RESTORE_RETRY_MS = 30000;

function safeTableName() {
  return /^[a-z_][a-z0-9_]*$/i.test(config.supabaseStateTable)
    ? config.supabaseStateTable
    : 'znk_state';
}

export function supabaseHeaders(key) {
  const value = String(key || '').trim();
  const result = {
    apikey: value,
    'content-type': 'application/json',
  };
  // New Supabase secret keys (sb_secret_...) are opaque, not JWTs. Supabase
  // recommends sending them on the apikey header only. Legacy service_role
  // keys are JWTs and still use both headers.
  if (value && !value.startsWith('sb_')) {
    result.authorization = `Bearer ${value}`;
  }
  return result;
}

function headers() {
  return supabaseHeaders(config.supabaseServiceKey);
}

function isMissingTableError(error) {
  return /relation .* does not exist|42P01|PGRST205|Could not find the table/i.test(
    String(error?.message || error || ''),
  );
}

function normalizeSupabaseError(error) {
  const message = String(error?.message || error || 'Erreur Supabase inconnue.');
  if (isMissingTableError(message)) {
    return new Error(
      'La table Supabase de sauvegarde est absente. Exécutez supabase/schema.sql une seule fois dans Supabase.',
    );
  }
  if (/row-level security|new row violates|permission denied|42501/i.test(message)) {
    return new Error(
      'Supabase refuse la sauvegarde. Utilisez la clé secret (sb_secret_...) ou service_role, jamais la clé publishable/anon, puis exécutez supabase/schema.sql.',
    );
  }
  if (/Invalid API key|JWT|401|403|No API key/i.test(message)) {
    return new Error(
      'Clé Supabase refusée. Copiez la clé secret (sb_secret_...) dans Supabase → Project Settings → API Keys, puis collez-la dans SUPABASE_SERVICE_ROLE_KEY sur Railway.',
    );
  }
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|timed out|aborted/i.test(message)) {
    return new Error(
      'Connexion Supabase impossible. Vérifiez SUPABASE_URL : elle doit ressembler à https://xxxx.supabase.co, sans /rest/v1.',
    );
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
      const localHasData = db.hasLocalState();
      const localMonitors = db.countMonitors();
      if (row?.payload) {
        const state = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
        const source = chooseRestoreSource({ localHasData, localMonitors, remoteState: state });
        if (source === 'remote') {
          db.importState(state);
          this.restoreInfo = {
            source: 'supabase',
            remoteUpdatedAt: row.updated_at || null,
            message: 'Recherches et comptes restaurés depuis Supabase.',
          };
          this.restoredAt = new Date().toISOString();
          this.lastSavedRevision = db.revision;
        } else if (source === 'local') {
          this.restoreInfo = {
            source: 'local',
            remoteUpdatedAt: row.updated_at || null,
            message: 'Base locale conservée, sauvegarde distante ignorée.',
          };
          this.lastSavedRevision = -1;
        } else {
          this.restoreInfo = {
            source: 'empty',
            remoteUpdatedAt: row.updated_at || null,
            message: 'Aucune recherche locale ou distante pour le moment.',
          };
          this.lastSavedRevision = db.revision;
        }
      } else if (localHasData) {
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
      this.lastRawError = String(error?.message || error || '').slice(0, 400);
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
    const heartbeatDue =
      !this.lastSavedAt || Date.now() - Date.parse(this.lastSavedAt) >= SAVE_HEARTBEAT_MS;
    if (revision === this.lastSavedRevision && !heartbeatDue) return;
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
      if (isMissingTableError(error)) this.ready = false;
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
