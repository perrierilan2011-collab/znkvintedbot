import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('supabase recovery script ends with a visible, resilient diagnostic', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase', 'recovery.sql'), 'utf8');
  assert.match(sql, /create table if not exists public\.znk_state/);
  assert.match(sql, /create table if not exists public\.znk_state_backups/);
  assert.match(sql, /from pg_roles where rolname = 'service_role'/);
  assert.match(sql, /jsonb_typeof/);
  assert.match(sql, /case when jsonb_typeof\(tables->'monitors'\) = 'array'/);
  assert.match(sql, /coalesce\(sum\(jsonb_array_length\(monitors\)\), 0\)/);
  assert.match(sql, /AUCUNE SAUVEGARDE/);
  assert.match(sql, /SAUVEGARDE TROUVÉE MAIS 0 RECHERCHE/);
  assert.match(sql, /apercu_recherches/);
  assert.match(sql, /recherches_details/);
  assert.match(sql, /pg_size_pretty\(max\(pg_column_size\(payload\)\)::bigint\)/);
  const withoutComments = sql
    .split(/\r?\n/)
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n')
    .trim();
  assert.match(withoutComments, /from arrays;$/);
  assert.doesNotMatch(sql, /revoke all on table public\.znk_state from anon, authenticated/);
});

test('supabase schema does not fail when optional roles are absent', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase', 'schema.sql'), 'utf8');
  assert.match(sql, /create table if not exists public\.znk_state/);
  assert.match(sql, /from pg_roles where rolname = 'anon'/);
  assert.match(sql, /from pg_roles where rolname = 'authenticated'/);
  assert.match(sql, /from pg_roles where rolname = 'service_role'/);
  assert.match(sql, /jsonb_array_length\(coalesce\(payload->'tables'->'monitors'/);
});
