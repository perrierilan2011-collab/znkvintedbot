const MYINSTANTS_HOSTS = new Set(['myinstants.com', 'www.myinstants.com']);
const MAX_PAGE_BYTES = 1_500_000;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export class SoundError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'SoundError';
    this.status = status;
  }
}

function hostAllowed(url) {
  return MYINSTANTS_HOSTS.has(String(url.hostname || '').toLowerCase());
}

function decodeMediaUrl(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&#x2f;/gi, '/')
    .replace(/&#47;/g, '/');
}

function titleFromPath(pathname) {
  const slug = String(pathname || '')
    .split('/')
    .filter(Boolean)
    .pop();
  return decodeURIComponent(slug || '')
    .replace(/\.(mp3|wav|ogg|m4a)$/i, '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .slice(0, 80);
}

function pageTitle(html) {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!match) return '';
  return match[1]
    .replace(/\s+/g, ' ')
    .replace(/\s*[|-]\s*Myinstants.*$/i, '')
    .replace(/\s*[|-]\s*(?:Instant\s+)?Sound(?: Effect)?(?: Button)?\s*$/i, '')
    .trim()
    .slice(0, 80);
}

export function isMyInstantsUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:' && hostAllowed(url);
  } catch {
    return false;
  }
}

export function extractMyInstantsMediaUrl(html) {
  const match = /(?:(?:https?:)?\/\/(?:www\.)?myinstants\.com)?\/media\/sounds\/[^"'\\\s<>]+?\.mp3/i.exec(
    String(html || ''),
  );
  if (!match) return '';
  const raw = decodeMediaUrl(match[0]);
  try {
    return new URL(raw, 'https://www.myinstants.com').href;
  } catch {
    return '';
  }
}

export async function resolveMyInstantsSound(value, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  let input;
  try {
    input = new URL(String(value || '').trim());
  } catch {
    throw new SoundError('Collez un lien MyInstants valide.');
  }
  if (input.protocol !== 'https:') {
    throw new SoundError('Le lien MyInstants doit commencer par https://.');
  }
  if (!hostAllowed(input)) {
    throw new SoundError('Seuls les liens myinstants.com sont acceptés.');
  }
  if (/\.mp3$/i.test(input.pathname)) {
    return { url: input.href, title: titleFromPath(input.pathname) };
  }

  let response;
  try {
    response = await fetchImpl(input.href, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'user-agent': USER_AGENT,
      },
    });
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      throw new SoundError('MyInstants met trop de temps à répondre. Réessayez.', 504);
    }
    throw new SoundError('Impossible de joindre MyInstants pour le moment.', 502);
  }
  if (!response.ok) {
    throw new SoundError(`MyInstants a refusé ce lien (${response.status}).`, 502);
  }

  let finalUrl;
  try {
    finalUrl = new URL(response.url || input.href);
  } catch {
    throw new SoundError('Réponse MyInstants invalide.', 502);
  }
  if (!hostAllowed(finalUrl)) {
    throw new SoundError('Le lien MyInstants redirige vers un autre site.', 502);
  }
  const length = Number(response.headers.get('content-length') || 0);
  if (length > MAX_PAGE_BYTES) {
    throw new SoundError('La page MyInstants est trop volumineuse.', 502);
  }
  const html = await response.text();
  if (html.length > MAX_PAGE_BYTES) {
    throw new SoundError('La page MyInstants est trop volumineuse.', 502);
  }
  const media = extractMyInstantsMediaUrl(html);
  if (!media) {
    throw new SoundError('Aucun son MP3 trouvé sur cette page MyInstants.');
  }
  let mediaUrl;
  try {
    mediaUrl = new URL(media);
  } catch {
    throw new SoundError('Lien audio MyInstants invalide.', 502);
  }
  if (!hostAllowed(mediaUrl)) {
    throw new SoundError('Lien audio MyInstants invalide.', 502);
  }
  return { url: mediaUrl.href, title: pageTitle(html) || titleFromPath(input.pathname) };
}
