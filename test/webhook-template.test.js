import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WEBHOOK_TEMPLATE,
  renderWebhookTemplate,
  sanitizeWebhookTemplateLinks,
  templateToEmbed,
  templateValuesForJob,
  validateWebhookTemplate,
} from '../src/webhook-template.js';
import { buildItemMessage } from '../src/notification.js';
import { config } from '../src/config.js';

const job = {
  title: 'Nike Air Max',
  brand: 'Nike',
  size: 'M',
  condition: 'Très bon état',
  price_cents: 4500,
  total_price_cents: 4989,
  currency: 'EUR',
  image_url: 'https://images1.vinted.net/test.webp',
  url: 'https://www.vinted.fr/items/123-nike-air-max',
  monitor_name: 'Nike — taille M',
  vinted_id: '123',
};

test('webhook template rejects unknown variables and invalid titles', () => {
  assert.throws(() => validateWebhookTemplate({ title: '{inconnue}' }), /Variable inconnue/);
  assert.throws(() => validateWebhookTemplate({ title: '   ' }), /titre/);
  assert.throws(() => validateWebhookTemplate({ description: 12 }), /texte/);
});

test('webhook template fills defaults and normalizes color', () => {
  const template = validateWebhookTemplate({ title: '{titre}', color: 'violet' });
  assert.equal(template.title, '{titre}');
  assert.equal(template.color, DEFAULT_WEBHOOK_TEMPLATE.color);
  assert.equal(template.author, DEFAULT_WEBHOOK_TEMPLATE.author);
  assert.equal(template.showImage, true);
});

test('webhook rendering replaces braces and drops empty detail lines', () => {
  const rendered = renderWebhookTemplate(DEFAULT_WEBHOOK_TEMPLATE, job);
  assert.match(rendered.title, /Nike Air Max/);
  assert.match(rendered.author, /Nike — taille M/);
  assert.match(rendered.description, /Marque · Nike/);
  assert.match(rendered.description, /Prix · 45,00/);
  assert.match(rendered.description, /Protection comprise · 49,89/);
  assert.doesNotMatch(rendered.description, /\{[a-z_]+\}/);
});

test('clickable link variable opens the Vinted listing', () => {
  const rendered = renderWebhookTemplate(
    { ...DEFAULT_WEBHOOK_TEMPLATE, content: '➡️ {lien_cliquable}' },
    job,
  );
  assert.equal(rendered.content, '➡️ [Voir l’annonce](https://www.vinted.fr/items/123-nike-air-max)');
  assert.match(rendered.values.lien_cliquable, /^\[Voir l’annonce\]\(https:\/\/www\.vinted\.fr\/items\/123/);
});

test('webhook exposes the ZNK COP site link and a second button', () => {
  const template = validateWebhookTemplate({
    ...DEFAULT_WEBHOOK_TEMPLATE,
    content: '➡️ {site}\n{site_cliquable}',
  });
  const rendered = renderWebhookTemplate(template, job);
  assert.match(rendered.values.site, /^https?:\/\//);
  assert.equal(rendered.values.site_cliquable, `[Ouvrir ZNK COP](${rendered.values.site})`);
  assert.equal(rendered.content, `➡️ ${rendered.values.site}\n[Ouvrir ZNK COP](${rendered.values.site})`);
  assert.equal(rendered.siteButton, 'Ouvrir ZNK COP');

  const message = buildItemMessage(job, template);
  const buttons = message.components[0].components;
  assert.equal(buttons.length, 2);
  assert.equal(buttons[0].url, job.url);
  assert.equal(buttons[1].url, rendered.values.site);
  assert.equal(buttons[1].label, 'Ouvrir ZNK COP');

  const withoutSite = buildItemMessage(job, validateWebhookTemplate({ ...DEFAULT_WEBHOOK_TEMPLATE, siteButton: '' }));
  assert.equal(withoutSite.components[0].components.length, 1);
});

test('webhook rendering removes empty priced details instead of blank labels', () => {
  const rendered = renderWebhookTemplate(DEFAULT_WEBHOOK_TEMPLATE, {
    ...job,
    brand: '',
    size: '',
    condition: '',
    total_price_cents: 4500,
  });
  assert.match(rendered.description, /Prix · 45,00/);
  assert.doesNotMatch(rendered.description, /Marque/);
  assert.doesNotMatch(rendered.description, /Protection comprise/);
});

test('webhook embed honors custom content, footer, button and image toggle', () => {
  const template = validateWebhookTemplate({
    content: '🔥 {titre}',
    author: '{marque}',
    title: '{titre}',
    description: '{taille} · {etat}',
    footer: 'ZNK COP · {recherche}',
    button: 'Ouvrir',
    color: '#112233',
    showImage: false,
  });
  const { rendered, embed } = templateToEmbed(template, job);
  assert.equal(rendered.content, '🔥 Nike Air Max');
  assert.equal(embed.color, 0x112233);
  assert.equal(embed.author.name, 'Nike');
  assert.equal(embed.title, 'Nike Air Max');
  assert.equal(embed.footer.text, 'ZNK COP · Nike — taille M');
  assert.equal(embed.image, undefined);
});

test('template values format prices and derive the domain', () => {
  const values = templateValuesForJob(job);
  assert.match(values.prix, /45,00/);
  assert.match(values.prix_total, /49,89/);
  assert.equal(values.domaine, 'www.vinted.fr');
  assert.equal(values.id, '123');
});

test('webhook buttons can be shown or hidden independently', () => {
  const onlySite = buildItemMessage(
    job,
    validateWebhookTemplate({ ...DEFAULT_WEBHOOK_TEMPLATE, showButton: false }),
  );
  assert.equal(onlySite.components[0].components.length, 1);
  assert.equal(onlySite.components[0].components[0].label, 'Ouvrir ZNK COP');

  const onlyListing = buildItemMessage(
    job,
    validateWebhookTemplate({ ...DEFAULT_WEBHOOK_TEMPLATE, showSiteButton: false }),
  );
  assert.equal(onlyListing.components[0].components.length, 1);
  assert.equal(onlyListing.components[0].components[0].label, "Voir l'annonce");

  const noButtons = buildItemMessage(
    job,
    validateWebhookTemplate({ ...DEFAULT_WEBHOOK_TEMPLATE, showButton: false, showSiteButton: false }),
  );
  assert.equal(noButtons.components, undefined);
});

test('legacy {surveillance} templates keep working', () => {
  const template = validateWebhookTemplate({
    ...DEFAULT_WEBHOOK_TEMPLATE,
    footer: 'ZNK COP · {surveillance}',
  });
  const rendered = renderWebhookTemplate(template, job);
  assert.equal(rendered.footer, 'ZNK COP · Nike — taille M');
});

test('saved localhost links are rewritten to the public site URL', () => {
  const template = validateWebhookTemplate({
    ...DEFAULT_WEBHOOK_TEMPLATE,
    content: 'Site : http://localhost:3000/recherches',
    footer: 'http://127.0.0.1:3000/notifications',
  });
  const rendered = renderWebhookTemplate(template, job);
  assert.equal(rendered.content, `Site : ${config.publicUrl}/recherches`);
  assert.equal(rendered.footer, `${config.publicUrl}/notifications`);
  assert.doesNotMatch(rendered.content, /localhost|127\.0\.0\.1/);
});

test('the admin template payload exposes public links instead of localhost', () => {
  const sanitized = sanitizeWebhookTemplateLinks({
    ...DEFAULT_WEBHOOK_TEMPLATE,
    content: 'http://localhost:3000/recherches',
  });
  assert.equal(sanitized.content, `${config.publicUrl}/recherches`);
});
