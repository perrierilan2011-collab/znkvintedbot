import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatMoney,
  formatRelativeShort,
  isDiscordChannelId,
  isDiscordWebhook,
  isSafeVintedImage,
  redactWebhook,
  truncate,
} from '../src/lib/util.js';

test('isDiscordWebhook only accepts Discord webhook URLs', () => {
  const valid = 'https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_1234';
  assert.equal(isDiscordWebhook(valid), true);
  assert.equal(isDiscordWebhook('https://canary.discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz'), true);
  assert.equal(isDiscordWebhook('http://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz'), false);
  assert.equal(isDiscordWebhook('https://discord.com/api/webhooks/123/short'), false);
  assert.equal(isDiscordWebhook('https://example.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz'), false);
  assert.equal(isDiscordWebhook(''), false);
});

test('redactWebhook keeps only the suffix', () => {
  assert.equal(
    redactWebhook('https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_1234'),
    '••••••••1234',
  );
});

test('isDiscordChannelId validates snowflakes', () => {
  assert.equal(isDiscordChannelId('123456789012345678'), true);
  assert.equal(isDiscordChannelId('1234'), false);
  assert.equal(isDiscordChannelId('channel'), false);
});

test('isSafeVintedImage restricts images to Vinted CDN', () => {
  assert.equal(isSafeVintedImage('https://images1.vinted.net/t/01/310x430/a.webp'), true);
  assert.equal(isSafeVintedImage('https://vinted.net/a.webp'), true);
  assert.equal(isSafeVintedImage('https://vinted.net.evil.com/a.webp'), false);
  assert.equal(isSafeVintedImage('http://images1.vinted.net/a.webp'), false);
  assert.equal(isSafeVintedImage('data:image/png;base64,abc'), false);
});

test('formatMoney formats cents in French currency style', () => {
  assert.match(formatMoney(2500, 'EUR'), /25,00\s€/);
  assert.equal(formatMoney(null), 'Prix non indiqué');
});

test('truncate keeps short values and adds an ellipsis', () => {
  assert.equal(truncate('hello', 10), 'hello');
  assert.equal(truncate('hello world', 6), 'hello…');
});

test('formatRelativeShort handles empty and recent values', () => {
  assert.equal(formatRelativeShort(null), '—');
  assert.equal(formatRelativeShort(new Date().toISOString()), "à l'instant");
});
