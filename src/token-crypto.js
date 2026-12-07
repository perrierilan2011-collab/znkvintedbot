import crypto from 'node:crypto';
import { config } from './config.js';

const secret =
  config.sessionSecret ||
  config.discordClientSecret ||
  config.dashboardPassword ||
  'znk-cop-oauth-fallback';
const key = crypto.createHash('sha256').update(`znk-oauth::${secret}`).digest();

export function encryptToken(value) {
  if (!value) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decodePart(part) {
  if (!part || !/^[A-Za-z0-9_-]+$/.test(part)) return null;
  const buffer = Buffer.from(part, 'base64url');
  return buffer.toString('base64url') === part ? buffer : null;
}

export function decryptToken(value) {
  if (!value || typeof value !== 'string') return null;
  const [version, ivPart, tagPart, payloadPart] = value.split('.');
  if (version !== 'v1' || !ivPart || !tagPart || !payloadPart) return null;
  const iv = decodePart(ivPart);
  const tag = decodePart(tagPart);
  const payload = decodePart(payloadPart);
  if (!iv || iv.length !== 12 || !tag || tag.length !== 16 || !payload) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(payload), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
