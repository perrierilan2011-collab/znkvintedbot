import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

test('supabase restore and save fall back to a bearer header on 401', async () => {
  const requests = [];
  let storedPayload = null;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      requests.push({ method: req.method, url: req.url, headers: req.headers, body });
      const authorized =
        req.headers.apikey === 'sb_secret_test_key' &&
        req.headers.authorization === 'Bearer sb_secret_test_key';
      if (!authorized) {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end('{"message":"Invalid API key"}');
        return;
      }
      if (req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('[]');
        return;
      }
      if (req.method === 'POST') {
        const parsed = JSON.parse(body);
        storedPayload = parsed.payload;
        res.writeHead(201, { 'content-type': 'application/json' });
        res.end('');
        return;
      }
      res.writeHead(405);
      res.end();
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'znk-persistence-'));
  process.env.SUPABASE_URL = `http://127.0.0.1:${port}/rest/v1/`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test_key';
  process.env.SUPABASE_STATE_TABLE = 'znk_state';

  let closeDatabase;
  try {
    const dbModule = await import('../src/db.js');
    closeDatabase = dbModule.closeDatabase;
    dbModule.initDatabase(dataDir);
    const { persistence } = await import('../src/persistence.js');
    assert.equal(persistence.configured, true);

    const restored = await persistence.restore();
    assert.equal(restored.error, undefined);
    assert.equal(persistence.ready, true);
    assert.equal(persistence.lastError, null);
    assert.equal(requests[0].headers.apikey, 'sb_secret_test_key');
    assert.equal(requests[0].headers.authorization, undefined);
    assert.equal(requests[1].headers.authorization, 'Bearer sb_secret_test_key');

    const saved = await persistence.save();
    assert.equal(saved, true);
    assert.equal(storedPayload.format, 'znk-cop-state');
    assert.ok(Array.isArray(storedPayload.tables.monitors));
    assert.ok(Array.isArray(storedPayload.tables.users));
    assert.ok(Array.isArray(storedPayload.tables.settings));
    const post = requests.filter((entry) => entry.method === 'POST' && entry.body).at(-1);
    assert.match(post.headers.prefer, /resolution=merge-duplicates/);
    assert.equal(post.headers.authorization, 'Bearer sb_secret_test_key');
    assert.equal(persistence.status().keyKind, 'secret');
  } finally {
    closeDatabase?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
