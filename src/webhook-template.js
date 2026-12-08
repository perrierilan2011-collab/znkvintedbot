import { cleanSingleLine, formatMoney, truncate } from './lib/util.js';
import { config } from './config.js';

export const DEFAULT_WEBHOOK_TEMPLATE = Object.freeze({
  content: '',
  author: 'Nouvelle annonce · {recherche}',
  title: '{titre}',
  description:
    'Marque · {marque}\nTaille · {taille}\nÉtat · {etat}\nPrix · {prix}\nProtection comprise · {prix_total}',
  footer: 'ZNK COP · Recherche Vinted',
  button: "Voir l'annonce",
  siteButton: 'Ouvrir ZNK COP',
  showButton: true,
  showSiteButton: true,
  color: '#8b5cf6',
  showImage: true,
});

export const WEBHOOK_VARIABLES = Object.freeze([
  { key: 'titre', label: 'Titre de l’annonce' },
  { key: 'marque', label: 'Marque' },
  { key: 'taille', label: 'Taille' },
  { key: 'etat', label: 'État' },
  { key: 'prix', label: 'Prix formaté' },
  { key: 'prix_total', label: 'Prix avec protection (vide si identique)' },
  { key: 'devise', label: 'Devise' },
  { key: 'lien', label: 'URL Vinted brute' },
  { key: 'lien_cliquable', label: 'Lien cliquable « Voir l’annonce » (texte)' },
  { key: 'site', label: 'URL du site ZNK COP' },
  { key: 'site_cliquable', label: 'Lien cliquable « Ouvrir ZNK COP » (texte)' },
  { key: 'image', label: 'URL de l’image' },
  { key: 'recherche', label: 'Nom de la recherche' },
  { key: 'domaine', label: 'Domaine Vinted' },
  { key: 'id', label: 'Identifiant Vinted' },
  { key: 'date', label: 'Date de la notification' },
]);

const VARIABLE_KEYS = new Set([
  ...WEBHOOK_VARIABLES.map((variable) => variable.key),
  'surveillance',
]);
const TEMPLATE_FIELDS = ['content', 'author', 'title', 'description', 'footer', 'button', 'siteButton'];
const FIELD_LIMITS = {
  content: 500,
  author: 256,
  title: 256,
  description: 3900,
  footer: 2048,
  button: 80,
  siteButton: 80,
};
const VARIABLE_PATTERN = /\{([a-z_]+)\}/g;
const LOCAL_SITE_URL_PATTERN =
  /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/[^\s)\]]*)?/gi;

function replaceLocalSiteUrls(value) {
  return String(value || '').replace(LOCAL_SITE_URL_PATTERN, (match) => {
    try {
      const url = new URL(match);
      const suffix = `${url.pathname === '/' ? '' : url.pathname}${url.search}${url.hash}`;
      return `${config.publicUrl}${suffix}`;
    } catch {
      return config.publicUrl;
    }
  });
}

export function sanitizeWebhookTemplateLinks(template) {
  if (!template || typeof template !== 'object') return template;
  const next = { ...template };
  for (const field of TEMPLATE_FIELDS) {
    if (typeof next[field] === 'string') next[field] = replaceLocalSiteUrls(next[field]);
  }
  return next;
}

function normalizeColor(value) {
  const clean = String(value || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(clean)) return clean.toLowerCase();
  return DEFAULT_WEBHOOK_TEMPLATE.color;
}

export function validateWebhookTemplate(input = {}) {
  const template = {};
  for (const field of TEMPLATE_FIELDS) {
    const raw = input[field] === undefined ? DEFAULT_WEBHOOK_TEMPLATE[field] : input[field];
    if (typeof raw !== 'string') {
      const error = new Error(`Le champ « ${field} » doit être du texte.`);
      error.status = 400;
      throw error;
    }
    const value = raw.replace(/\r\n/g, '\n').trim();
    if (value.length > FIELD_LIMITS[field]) {
      const error = new Error(`Le champ « ${field} » dépasse la limite de ${FIELD_LIMITS[field]} caractères.`);
      error.status = 400;
      throw error;
    }
    for (const match of value.matchAll(VARIABLE_PATTERN)) {
      if (!VARIABLE_KEYS.has(match[1])) {
        const error = new Error(`Variable inconnue : {${match[1]}}.`);
        error.status = 400;
        throw error;
      }
    }
    template[field] = value;
  }
  template.color = normalizeColor(input.color);
  template.showImage = input.showImage === undefined ? true : Boolean(input.showImage);
  template.showButton = input.showButton === undefined ? true : Boolean(input.showButton);
  template.showSiteButton = input.showSiteButton === undefined ? true : Boolean(input.showSiteButton);
  if (!template.title.trim()) {
    const error = new Error('Le titre du message webhook ne peut pas être vide.');
    error.status = 400;
    throw error;
  }
  return template;
}

export function sampleTemplateValues() {
  return {
    titre: 'Nike Air Max 95 Essential',
    marque: 'Nike',
    taille: 'M',
    etat: 'Très bon état',
    prix: formatMoney(4500, 'EUR'),
    prix_total: formatMoney(4989, 'EUR'),
    devise: 'EUR',
    lien: 'https://www.vinted.fr/items/123456-nike-air-max-95',
    lien_cliquable: '[Voir l’annonce](https://www.vinted.fr/items/123456-nike-air-max-95)',
    site: config.publicUrl,
    site_cliquable: `[Ouvrir ZNK COP](${config.publicUrl})`,
    image: 'https://images1.vinted.net/sample.webp',
    recherche: 'Nike — taille M',
    surveillance: 'Nike — taille M',
    domaine: 'www.vinted.fr',
    id: '123456',
    date: new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date()),
  };
}

export function templateValuesForJob(job, now = new Date()) {
  const currency = job.currency || 'EUR';
  const price = formatMoney(job.price_cents, currency);
  const total =
    job.total_price_cents && job.total_price_cents !== job.price_cents
      ? formatMoney(job.total_price_cents, currency)
      : '';
  let domain = '';
  try {
    domain = new URL(job.url).hostname;
  } catch {
    domain = '';
  }
  const link = job.url || '';
  return {
    titre: job.title || '',
    marque: job.brand || '',
    taille: job.size || '',
    etat: job.condition || '',
    prix: job.price_cents === null || job.price_cents === undefined ? '' : price,
    prix_total: total,
    devise: currency,
    lien: link,
    lien_cliquable: link ? `[Voir l’annonce](${link})` : '',
    site: config.publicUrl,
    site_cliquable: `[Ouvrir ZNK COP](${config.publicUrl})`,
    image: job.image_url || '',
    recherche: job.monitor_name || '',
    surveillance: job.monitor_name || '',
    domaine: domain,
    id: job.vinted_id || '',
    date: new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(now),
  };
}

function replaceVariables(value, values) {
  return String(value || '').replace(VARIABLE_PATTERN, (match, key) => {
    if (!(key in values)) return match;
    return String(values[key] ?? '');
  });
}

function dropEmptyDetailLines(value) {
  return String(value || '')
    .split('\n')
    .filter((line) => !/^\s*[^·\n]{1,48}\s*·\s*$/.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function renderWebhookTemplate(template, job, now = new Date()) {
  const safeTemplate = validateWebhookTemplate(template || DEFAULT_WEBHOOK_TEMPLATE);
  const values = templateValuesForJob(job, now);
  const fill = (value) => replaceLocalSiteUrls(replaceVariables(value, values));
  return {
    content: truncate(fill(safeTemplate.content).trim(), 1900),
    author: cleanSingleLine(fill(safeTemplate.author), 250),
    title: cleanSingleLine(fill(safeTemplate.title), 250) || 'Nouvelle annonce Vinted',
    description: truncate(dropEmptyDetailLines(fill(safeTemplate.description)), 3900),
    footer: cleanSingleLine(fill(safeTemplate.footer), 2000),
    button: cleanSingleLine(fill(safeTemplate.button), 75),
    siteButton: cleanSingleLine(fill(safeTemplate.siteButton), 75),
    showButton: safeTemplate.showButton !== false,
    showSiteButton: safeTemplate.showSiteButton !== false,
    siteUrl: config.publicUrl,
    color: normalizeColor(safeTemplate.color),
    showImage: safeTemplate.showImage,
    values,
  };
}

export function templateToEmbed(template, job, now = new Date()) {
  const rendered = renderWebhookTemplate(template, job, now);
  const embed = {
    title: rendered.title,
    url: job.url,
    color: Number.parseInt(rendered.color.slice(1), 16),
    timestamp: now.toISOString(),
  };
  if (rendered.author) embed.author = { name: rendered.author };
  if (rendered.description) embed.description = rendered.description;
  if (rendered.footer) embed.footer = { text: rendered.footer };
  if (rendered.showImage && job.image_url) embed.image = { url: job.image_url };
  return { rendered, embed };
}
