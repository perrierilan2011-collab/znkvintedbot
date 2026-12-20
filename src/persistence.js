import { config } from './config.js';
import { db } from './db.js';
import { chooseRestoreSource } from './restore-policy.js';

const SAVE_INTERVAL_MS = 5000;
const SAVE_HEARTBEAT_MS = 60000;
const RESTORE_RETRY_MS = 30000;
const REQUEST_TIMEOUT_MS = 30000;
const USER_AGENT = `ZNK-COP/${config.version}`;

function safeTableName() {
  return /^[a-z_][a-z0-9_]*$/i.test(config.supabaseStateTable)
    ? config.supabaseStateTable
    : 'znk_state';
}

function keyKind(value) {
  const key = String(value || '').trim();
  if (!key) return 'missing';
  if (key.startsWith('sb_secret_')) return 'secret';
  if (key.startsWith('sb_publishable_')) return 'publishable';
  if (key.startsWith('eyJ')) return 'legacy-jwt';
  return 'unknown';
}

export function supabaseHeaders(key) {
  const value = String(key || '').trim();
  const result = {
    apikey: value,
    accept: 'application/json',
    'content-type': 'application/json',
    'user-agent': USER_AGENT,
  };
  // New Supabase secret keys (sb_secret_...) are opaque, not JWTs. Supabase
  // recommends sending them on the apikey header only. Legacy service_role
  // keys are JWTs and still use both headers.
  if (value && !value.startsWith('sb_')) {
    result.authorization = `Bearer ${value}`;
  }
  return result;
}

// Some Supabase projects still expect the opaque secret key on the
// Authorization header as well. Only used as a fallback after a 401/403.
export function supabaseFallbackHeaders(key) {
  const value = String(key || '').trim();
  const result = supabaseHeaders(value);
  if (value.startsWith('sb_secret_') && !result.authorization) {
    result.authorization = `Bearer ${value}`;
  }
  return result;
}

function headers() {
  return supabaseHeaders(config.supabaseServiceKey);
}

async function supabaseFetch(url, { method = 'GET', headers: requestHeaders, body, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const initial = requestHeaders || headers();
  const send = (nextHeaders) =>
    fetch(url, {
      method,
      headers: nextHeaders,
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  let response = await send(initial);
  if (
    (response.status === 401 || response.status === 403) &&
    !initial.authorization &&
    keyKind(config.supabaseServiceKey) === 'secret'
  ) {
    try {
      await response.body?.cancel?.();
    } catch {}
    const retryHeaders = {
      ...supabaseFallbackHeaders(config.supabaseServiceKey),
      ...initial,
      authorization: `Bearer ${String(config.supabaseServiceKey).trim()}`,
    };
    response = await send(retryHeaders);
  }
  return response;
}

function isMissingTableError(error) {
  return /relation .* does not exist|42P01|PGRST205|Could not find the table/i.test(
    String(error?.message || error || ''),
  );
}

function isAuthError(error) {
  return /Invalid API key|JWT|401|403|No API key/i.test(String(error?.message || error || ''));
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
  if (isAuthError(message)) {
    return new Error(
      'Clé Supabase refusée. Copiez la clé secret (sb_secret_...) dans Supabase → Project Settings → API Keys, puis collez-la dans SUPABASE_SERVICE_ROLE_KEY sur Railway.',
    );
  }
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|timed out|aborted|EAI_AGAIN|UND_ERR/i.test(message)) {
    return new Error(
      'Connexion Supabase impossible. Vérifiez SUPABASE_URL : elle doit ressembler à https://xxxx.supabase.co, sans /rest/v1.',
    );
  }
  return new Error(message);
}

function detailOf(error) {
  return String(error?.message || error || '').slice(0, 300);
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
    this.lastErrorDetail = null;
    this.restoreAttempt = 0;
    this.restoreInfo = null;
  }

  status() {
    return {
      provider: this.configured ? 'supabase' : 'local',
      configured: this.configured,
      ready: this.ready,
      table: safeTableName(),
      keyKind: keyKind(config.supabaseServiceKey),
      lastSavedAt: this.lastSavedAt,
      restoredAt: this.restoredAt,
      lastError: this.lastError,
      lastErrorDetail: this.lastErrorDetail,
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
      const response = await supabaseFetch(url, { timeoutMs: 45000 });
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
      this.lastErrorDetail = null;
      this.restoreAttempt += 1;
      console.log(`[persistence] ${this.restoreInfo.message}`);
      return this.restoreInfo;
    } catch (error) {
      this.ready = false;
      this.restoreAttempt += 1;
      this.lastError = normalizeSupabaseError(error).message;
      this.lastErrorDetail = detailOf(error);
      console.error(`[persistence] ${this.lastError} (${this.lastErrorDetail})`);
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
      const response = await supabaseFetch(`${config.supabaseUrl}/rest/v1/${table}?on_conflict=id`, {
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
      });
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new Error(`Supabase ${response.status} : ${text.slice(0, 240)}`);
      }
      this.lastSavedRevision = revision;
      this.lastSavedAt = new Date().toISOString();
      this.lastError = null;
      this.lastErrorDetail = null;
      return true;
    } catch (error) {
      this.lastError = normalizeSupabaseError(error).message;
      this.lastErrorDetail = detailOf(error);
      if (isMissingTableError(error)) this.ready = false;
      console.error(`[persistence] ${this.lastError} (${this.lastErrorDetail})`);
      return false;
    } finally {
      this.saving = false;
    }
  }

  async flush() {
    if (!this.configured || !this.ready) return false;
    return this.save(db.revision);
  }

  async retry() {
    if (!this.configured) return { ok: false, configured: false };
    if (!this.ready) {
      const result = await this.restore();
      return { ok: this.ready && !result?.error, restored: this.ready, result };
    }
    const saved = await this.flush();
    return { ok: saved, saved };
  }

  async check() {
    const table = safeTableName();
    let host = '';
    try {
      host = new URL(config.supabaseUrl).host;
    } catch {}
    const base = {
      configured: this.configured,
      host,
      table,
      keyKind: keyKind(config.supabaseServiceKey),
    };
    if (!this.configured) {
      return { ...base, ok: false, error: 'SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY manquant.' };
    }
    try {
      const url = new URL(`${config.supabaseUrl}/rest/v1/${table}`);
      url.searchParams.set('id', 'eq.1');
      url.searchParams.set('select', 'id,updated_at');
      const response = await supabaseFetch(url, { timeoutMs: 15000 });
      const text = await response.text().catch(() => '');
      if (!response.ok) {
        const error = normalizeSupabaseError(new Error(`Supabase ${response.status} : ${text.slice(0, 240)}`)).message;
        return { ...base, ok: false, status: response.status, error, detail: `Supabase ${response.status} : ${text.slice(0, 240)}` };
      }
      let row = null;
      try {
        const rows = JSON.parse(text);
        row = Array.isArray(rows) ? rows[0] || null : null;
      } catch {}
      return { ...base, ok: true, status: response.status, hasSnapshot: Boolean(row), updatedAt: row?.updated_at || null };
    } catch (error) {
      return { ...base, ok: false, error: normalizeSupabaseError(error).message, detail: detailOf(error) };
    }
  }
}

export const persistence = new PersistenceService();
