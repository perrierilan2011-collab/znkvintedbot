import test from 'node:test';
import assert from 'node:assert/strict';
import { getLanguage, t } from '../public/js/i18n.js';

test('the interface defaults to English', () => {
  assert.equal(getLanguage(), 'en');
  assert.equal(t('Recherches'), 'Searches');
  assert.equal(t('Notifications'), 'Notifications');
  assert.equal(t('Vue d’ensemble'), 'Overview');
  assert.equal(t('Image indisponible'), 'Image unavailable');
  assert.equal(t('Insérer le lien du site'), 'Insert site link');
  assert.equal(t('Niveaux d’accès'), 'Access levels');
  assert.equal(t('Libre'), 'Free');
  assert.equal(t('Publiques'), 'Public');
  assert.equal(t('Ajouter à mes recherches'), 'Add to my searches');
  assert.equal(t('Aucune recherche publique pour le moment.'), 'No public search yet.');
  assert.equal(t('Nouvelle recherche publique'), 'New public search');
  assert.equal(t('Recherche publique publiée'), 'Public search published');
  assert.equal(t('Télécharger les liens'), 'Download links');
  assert.equal(t('Importer des liens'), 'Import links');
  assert.equal(t('Fichier texte, un lien par ligne.'), 'Text file, one link per line.');
  assert.equal(t('Aucun lien trouvé dans le fichier.'), 'No links found in the file.');
  assert.equal(t('Aucun lien Vinted valide dans le fichier.'), 'No valid Vinted link in the file.');
  assert.equal(t('Liens importés'), 'Links imported');
  assert.equal(t('lien importé'), 'link imported');
  assert.equal(t('liens ignorés'), 'links skipped');
  assert.equal(t('Importer'), 'Import');
  assert.equal(t('Exporter'), 'Export');
  assert.equal(t('Recherches importées'), 'Searches imported');
  assert.equal(t('Fichier JSON invalide.'), 'Invalid JSON file.');
  assert.equal(t('recherches ignorées'), 'searches skipped');
  assert.equal(t('Voir les annonces'), 'View listings');
  assert.equal(t('Détails'), 'Details');
  assert.equal(t('Ajouter'), 'Add');
  assert.equal(t('Dupliquer'), 'Duplicate');
  assert.equal(t('Recherche dupliquée'), 'Search duplicated');
  assert.equal(t('Duplication impossible'), 'Could not duplicate');
  assert.equal(t('Limite de liens atteinte'), 'Link limit reached');
  assert.equal(t('Limite de recherches atteinte'), 'Search limit reached');
  assert.equal(t('Votre niveau autorise {max} recherches.'), 'Your plan allows {max} searches.');
  assert.equal(t('Envoyé sur ZNK COP'), 'Sent to ZNK COP');
  assert.equal(t('Favoris'), 'Favourites');
  assert.equal(t('Ajouter aux favoris'), 'Add to favourites');
  assert.equal(t('Retirer des favoris'), 'Remove from favourites');
  assert.equal(t('Favori ajouté'), 'Added to favourites');
  assert.equal(t('Favori retiré'), 'Removed from favourites');
  assert.equal(t('Aucun favori pour le moment.'), 'No favourites yet.');
  assert.equal(t('Mise à jour instantanée active : le VIP est accordé ou retiré dès que le rôle change.'),
    'Instant updates are on: VIP is granted or removed as soon as the role changes.');
  assert.equal(
    t('Mise à jour instantanée inactive : activez « Server Members Intent » dans le portail développeur Discord (Applications → Bot → Privileged Gateway Intents), puis reconnectez le bot.'),
    'Instant updates are off: enable “Server Members Intent” in the Discord Developer Portal (Applications → Bot → Privileged Gateway Intents), then reconnect the bot.',
  );
  assert.equal(t('Réessayer l’instantané'), 'Retry instant updates');
  assert.equal(t('Mise à jour instantanée activée'), 'Instant updates enabled');
  assert.equal(t('Mise à jour instantanée indisponible'), 'Instant updates unavailable');
  assert.equal(t('Reconnexion…'), 'Reconnecting…');
  assert.equal(t('Reconnexion impossible'), 'Reconnection failed');
  assert.equal(t('Quotas par grade'), 'Plan quotas');
  assert.equal(t('URLs / recherche'), 'URLs / search');
  assert.equal(t('Enregistrer les quotas'), 'Save quotas');
  assert.equal(t('Quotas enregistrés'), 'Quotas saved');
  assert.equal(t('Quotas invalides'), 'Invalid quotas');
  assert.equal(t('Application'), 'App');
  assert.equal(t('Application & notifications'), 'App & notifications');
  assert.equal(t('Installer l’application'), 'Install the app');
  assert.equal(t('Le bot, directement sur votre écran.'), 'The bot, right on your screen.');
  assert.equal(t('Notifications système'), 'System notifications');
  assert.equal(t('Notifications activées'), 'Notifications enabled');
  assert.equal(t('Alertes dans l’application'), 'In-app alerts');
  assert.equal(t('Carillon'), 'Chime');
  assert.equal(t('Heures calmes'), 'Quiet hours');
  assert.equal(t('Toutes mes recherches'), 'All my searches');
  assert.equal(t('Mots-clés à inclure'), 'Keywords to include');
  assert.equal(t('Aperçu affiché'), 'Preview shown');
  assert.equal(t('Application installée'), 'App installed');
  assert.equal(t('Télécharger l’app'), 'Get the app');
  assert.equal(t('Application requise'), 'App required');
  assert.equal(
    t('Les notifications sont disponibles uniquement dans l’application installée.'),
    'Notifications are only available in the installed app.',
  );
  assert.equal(
    t('Les notifications et leurs réglages sont disponibles uniquement dans l’application installée.'),
    'Notifications and their settings are only available in the installed app.',
  );
  assert.equal(t('Notifications de bureau'), 'Desktop notifications');
  assert.equal(t('Notifications Windows'), 'Windows notifications');
  assert.equal(t('Même fenêtre réduite'), 'Even when minimized');
  assert.equal(t('Application de bureau installée.'), 'Desktop app installed.');
  assert.equal(
    t('Téléchargement de l’installateur'),
    'Downloading the installer',
  );
  assert.equal(
    t('ZNK-COP-Setup.exe — ouvrez-le puis suivez l’installation.'),
    'ZNK-COP-Setup.exe — open it and follow the installation.',
  );
  assert.equal(t('Tout est prêt.'), 'Everything is ready.');
  assert.equal(t('Ce délai est réservé au compte administrateur.'), 'This delay is reserved for the administrator account.');
  assert.equal(t('Tapez un délai entre 5 et 3600 secondes. Vinted peut limiter les requêtes.'), 'Type a delay between 5 and 3600 seconds. Vinted may rate-limit requests.');
  assert.equal(
    t('Utilisez {site} pour afficher l’URL du site ou {site_cliquable} pour un lien cliquable dans ce message.'),
    'Use {site} to show the site URL or {site_cliquable} for a clickable link in this message.',
  );
});

test('dynamic search and notification messages are translated', () => {
  assert.equal(t('12 annonces'), '12 listings');
  assert.equal(t('1 annonce'), '1 listing');
  assert.equal(t('2 appareils'), '2 devices');
  assert.equal(t('1 appareil'), '1 device');
  assert.equal(t('3 choisies'), '3 selected');
  assert.equal(t('erreurs'), 'errors');
  assert.equal(t('Size Taille unique'), 'One size');
  assert.equal(t('Size 3 ans / 98 cm'), 'Size 3 years / 98 cm');
  assert.equal(
    t('3 recherches actives analysent Vinted en continu. Chaque nouveauté atterrit ici, puis dans votre Discord.'),
    '3 active searches are scanning Vinted continuously. Every new listing lands here, then in your Discord.',
  );
  assert.equal(t('Recherche « Nike » créée'), 'Search “Nike” created');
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
