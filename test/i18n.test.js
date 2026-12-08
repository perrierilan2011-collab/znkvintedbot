import test from 'node:test';
import assert from 'node:assert/strict';
import { getLanguage, t } from '../public/js/i18n.js';

test('the interface defaults to English', () => {
  assert.equal(getLanguage(), 'en');
  assert.equal(t('Surveillances'), 'Monitors');
  assert.equal(t('Vue d’ensemble'), 'Overview');
  assert.equal(t('Image indisponible'), 'Image unavailable');
});

test('dynamic radar and monitor messages are translated', () => {
  assert.equal(t('12 annonces'), '12 listings');
  assert.equal(t('1 annonce'), '1 listing');
  assert.equal(t('erreurs'), 'errors');
  assert.equal(t('alertes'), 'alerts');
  assert.equal(t('Size Taille unique'), 'One size');
  assert.equal(t('Size 3 ans / 98 cm'), 'Size 3 years / 98 cm');
  assert.equal(
    t('3 sources actives scrutent Vinted en continu. Chaque nouveauté atterrit ici, puis dans votre Discord.'),
    '3 active sources are scanning Vinted continuously. Every new listing lands here, then in your Discord.',
  );
  assert.equal(t('Surveillance « Nike » créée'), 'Monitor “Nike” created');
  assert.equal(t('il y a 5 min'), '5 min ago');
  assert.equal(t('Dans 30 s'), 'In 30s');
  assert.equal(
    t('La connexion vous ajoute automatiquement au serveur Discord officiel.'),
    'Signing in automatically adds you to the official Discord server.',
  );
});

test('unknown strings and empty values are left untouched', () => {
  assert.equal(t('Un texte inconnu'), 'Un texte inconnu');
  assert.equal(t(''), '');
  assert.equal(t(null), '');
});
