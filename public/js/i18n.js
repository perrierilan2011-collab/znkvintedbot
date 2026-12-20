import { hasConsent, readConsent } from './consent.js';

const STORAGE_KEY = 'znk-language';
const SUPPORTED = new Set(['en', 'fr']);

const FR_TO_EN = {
  // Boot / auth
  'Initialisation de ZNK COP': 'Initialising ZNK COP',
  "Accès privé": 'Private access',
  'Le bon article.': 'The right item.',
  'Avant tout le monde.': 'Before everyone else.',
  'Connectez votre compte Discord pour retrouver vos recherches Vinted et vos notifications.':
    'Connect your Discord account to get back to your Vinted searches and notifications.',
  'Continuer avec Discord': 'Continue with Discord',
  'La connexion autorise un administrateur à vous ajouter au serveur Discord officiel.':
    'Signing in lets an administrator add you to the official Discord server.',
  'La connexion vous ajoute automatiquement au serveur Discord officiel.':
    'Signing in automatically adds you to the official Discord server.',
  "La connexion Discord n'est pas configurée sur ce serveur. L'accès reste verrouillé jusqu'à la configuration par un administrateur.":
    'Discord sign-in is not configured on this server. Access stays locked until an administrator configures it.',
  'ou avec le mot de passe administrateur': 'or with the administrator password',
  'Mot de passe': 'Password',
  'Votre mot de passe': 'Your password',
  'Afficher le mot de passe': 'Show password',
  'Masquer le mot de passe': 'Hide password',
  'Entrer dans la recherche': 'Enter ZNK COP',
  'Accès réservé. Sessions chiffrées, recherches privées.':
    'Restricted access. Encrypted sessions, private searches.',
  'DERNIÈRE TROUVAILLE': 'LATEST FIND',
  'Veste Nike — 18,00 €': 'Nike jacket — €18.00',
  'il y a 12 secondes': '12 seconds ago',
  '3 recherches scannées': '3 searches scanned',
  'Chaque nouvelle annonce arrive ici.': 'Every new listing lands here.',
  'Puis directement sur votre Discord.': 'Then straight to your Discord.',
  'Connexion impossible': 'Unable to sign in',
  'Connexion Discord annulée.': 'Discord sign-in cancelled.',
  'La session de connexion Discord a expiré. Réessayez.':
    'The Discord sign-in session expired. Try again.',
  'Discord n’a pas pu confirmer votre compte. Réessayez dans un instant.':
    'Discord could not confirm your account. Try again in a moment.',
  'La connexion Discord n’est pas encore configurée sur ce serveur.':
    'Discord sign-in is not configured on this server yet.',
  'Réessayez.': 'Try again.',
  'Votre session a expiré. Reconnectez-vous.': 'Your session expired. Sign in again.',

  // Shell
  'Espace de recherche': 'Search space',
  Pilotage: 'Control',
  "Vue d'ensemble": 'Overview',
  Annonces: 'Listings',
  Recherches: 'Searches',
  Notifications: 'Notifications',
  'Panel admin': 'Admin panel',
  Ressources: 'Resources',
  'Guide de démarrage': 'Getting started',
  'Aucune recherche active': 'Search idle',
  'Recherche opérationnelle': 'Search running',
  'Recherche en pause': 'Search paused',
  'Attention requise': 'Attention needed',
  'Ajoutez une première recherche pour commencer.': 'Add your first search to get started.',
  'Dernier scan': 'Last scan',
  Administrateur: 'Administrator',
  'Administrateur · VIP': 'Administrator · VIP',
  'Session privée': 'Private session',
  'Se déconnecter': 'Sign out',
  'Ouvrir le menu': 'Open menu',
  'Fermer le menu': 'Close menu',
  'Mon compte': 'My account',
  'En direct': 'Live',
  Reconnexion: 'Reconnecting',
  Scanner: 'Scan',
  'Ouvrir le guide': 'Open the guide',
  'ZNK COP — recherche Vinted indépendante': 'ZNK COP — independent Vinted search',
  'Analyse en continu': 'Continuous scanning',
  'Chargement des recherches, un instant…': 'Loading searches, one moment…',
  'Chargement des recherches…': 'Loading searches…',
  'Chargement du panel admin…': 'Loading the admin panel…',

  // Routes / status
  'Annonces captées': 'Captured listings',
  'Notifications Discord': 'Discord notifications',
  'Panel administrateur': 'Administrator panel',
  Actif: 'Active',
  'En pause': 'Paused',
  'Scan en cours': 'Scanning',
  Erreur: 'Error',
  Initialisation: 'Initialising',
  'En cours': 'In progress',
  Imminent: 'Imminent',
  Instantané: 'Instant',
  "à l'instant": 'just now',
  hier: 'yesterday',

  // Item taxonomy
  Chaussures: 'Shoes',
  Bas: 'Bottoms',
  Hauts: 'Tops',
  Robes: 'Dresses',
  'Vestes et manteaux': 'Outerwear',
  Sacs: 'Bags',
  Accessoires: 'Accessories',
  'Maillots de bain': 'Swimwear',
  'Sous-vêtements': 'Underwear',
  Enfant: 'Kids',
  Beauté: 'Beauty',
  Maison: 'Home',
  Tech: 'Tech',
  Collection: 'Collectibles',
  Noir: 'Black',
  Blanc: 'White',
  Gris: 'Grey',
  Beige: 'Beige',
  Marron: 'Brown',
  Rouge: 'Red',
  Rose: 'Pink',
  Orange: 'Orange',
  Jaune: 'Yellow',
  Vert: 'Green',
  Bleu: 'Blue',
  Violet: 'Purple',
  Doré: 'Gold',
  Argenté: 'Silver',
  Multicolore: 'Multicolour',

  // Overview
  "Vue d'ensemble": 'Overview',
  'Vos recherches, en un coup d’œil.': 'Your searches at a glance.',
  "Vos recherches, en un coup d'œil.": 'Your searches at a glance.',
  'Vos recherches sont prêtes. Ajoutez une URL Vinted pour commencer à capter les nouvelles annonces.':
    'Your searches are ready. Add a Vinted URL to start catching new listings.',
  'Annonces suivies': 'Tracked listings',
  "Nouvelles aujourd'hui": 'New today',
  'Notifications envoyées': 'Notifications sent',
  'Recherches actives': 'Active searches',
  'Dernières trouvailles': 'Latest finds',
  'Les annonces les plus récemment captées': 'The most recently captured listings',
  'Tout voir': 'View all',
  'Aucune annonce pour le moment.': 'No listings yet.',
  'Vos recherches sont silencieuses.': 'Your searches are quiet.',
  'Votre première recherche vous attend.': 'Your first search is waiting.',
  'La synchronisation initiale est peut-être encore en cours. Les prochaines annonces apparaîtront ici en direct.':
    'The initial sync may still be running. New listings will appear here live.',
  "Collez l'URL d'une recherche, d'un dressing ou d'une marque Vinted. Les nouveautés seront captées automatiquement.":
    'Paste a Vinted search, closet or brand URL. New listings will be captured automatically.',
  'Ajouter une recherche': 'Add a search',
  'Voir les annonces': 'View listings',
  'Volume capté': 'Captured volume',
  'Annonces découvertes sur 7 jours': 'Listings discovered over 7 days',
  '7 JOURS': '7 DAYS',
  'Détection continue': 'Continuous detection',
  'au pic': 'at peak',
  Activité: 'Activity',
  'Les derniers mouvements des recherches': 'The latest search activity',
  "L'activité des recherches apparaîtra ici dès la première analyse.":
    'Search activity will appear here after the first scan.',
  'Recherches actives': 'Active searches',
  'dans vos recherches': 'in your searches',
  Gérer: 'Manage',
  'Aucune recherche active': 'No active searches',
  'Ajoutez ou reprenez une recherche.': 'Add or resume a search.',

  // Listings
  "Flux d'annonces": 'Listing feed',
  'Les trouvailles de vos recherches.': 'What your searches find.',
  "Toutes les annonces captées par vos recherches, au même endroit. Cliquez sur une annonce pour l'ouvrir sur Vinted.":
    'Every listing captured by your searches, all in one place. Click a listing to open it on Vinted.',
  'Rechercher un titre, une marque, une taille…': 'Search a title, brand or size…',
  'Filtrer par recherche': 'Filter by search',
  'Toutes les recherches': 'All searches',
  'Trier les annonces': 'Sort listings',
  'Plus récentes': 'Newest first',
  'Prix croissant': 'Price: low to high',
  'Prix décroissant': 'Price: high to low',
  'Actualiser les annonces': 'Refresh listings',
  Actualiser: 'Refresh',
  'Mode une par une': 'One by one',
  'Mode grille': 'Grid view',
  "Type d'annonce": 'Listing type',
  'Tous les types': 'All types',
  'Choisissez un type à afficher.': 'Pick a type to display.',
  Direct: 'Live',
  "Les annonces arrivent une par une, dès qu'elles sont trouvées.":
    'Listings arrive one by one, as soon as they are found.',
  Catégorie: 'Category',
  'État': 'Condition',
  Marque: 'Brand',
  Taille: 'Size',
  Couleur: 'Colour',
  Toutes: 'All',
  Tous: 'All',
  Prix: 'Price',
  'Prix minimum en euros': 'Minimum price in euros',
  'Prix maximum en euros': 'Maximum price in euros',
  'Filtrer par prix': 'Filter by price',
  Réinitialiser: 'Reset',
  Effacer: 'Clear',
  'Rechercher…': 'Search…',
  'Sélectionné': 'selected',
  'sélectionné': 'selected',
  'sélectionnés': 'selected',
  'Aucune valeur disponible.': 'No values available.',
  'Chargement…': 'Loading…',
  'Page précédente': 'Previous page',
  'Page suivante': 'Next page',
  'Aucun résultat pour ces filtres. Essayez d’élargir le prix, la marque ou l’état, ou réinitialisez les filtres.':
    'No results for these filters. Try widening the price, brand or condition, or reset the filters.',
  "Aucun résultat pour ces filtres. Essayez d'élargir le prix, la marque ou l'état, ou réinitialisez les filtres.":
    'No results for these filters. Try widening the price, brand or condition, or reset the filters.',
  'Les prochaines annonces captées par vos recherches apparaîtront ici.':
    'New listings captured by your searches will appear here.',
  'Aucune annonce ici.': 'No listings here.',
  'Annonces indisponibles': 'Listings unavailable',
  'Flux actualisé': 'Feed refreshed',
  'Nouvelle annonce captée': 'New listing captured',
  'Elles viennent d’arriver dans vos recherches.': 'They just landed in your searches.',
  "Elles viennent d'arriver dans vos recherches.": 'They just landed in your searches.',
  'Image indisponible': 'Image unavailable',
  Nouveau: 'New',
  Ouvrir: 'Open',
  'Voir sur Vinted': 'View on Vinted',
  'Annonce Vinted': 'Vinted listing',
  Recherche: 'Search',
  'Annonce supprimée': 'Listing removed',
  'Webhook Discord': 'Discord webhook',
  'Salon Discord': 'Discord channel',
  'Dashboard uniquement': 'Dashboard only',
  'Aucun webhook configuré': 'No webhook configured',
  'configuré': 'configured',

  // Favourites
  Favoris: 'Favourites',
  Favori: 'Favourite',
  'Vos favoris.': 'Your favourites.',
  'Vos favoris,': 'Your favourites,',
  'au même endroit.': 'all in one place.',
  'Toutes les annonces que vous gardez de côté, au même endroit.':
    'Every listing you save, all in one place.',
  'Ajouter aux favoris': 'Add to favourites',
  'Retirer des favoris': 'Remove from favourites',
  'Favori ajouté': 'Added to favourites',
  'Favori retiré': 'Removed from favourites',
  'Favori impossible': 'Could not update favourite',
  'Favoris indisponibles': 'Favourites unavailable',
  'Aucun favori pour le moment.': 'No favourites yet.',
  'Cliquez sur le cœur d’une annonce pour la garder de côté. Vous la retrouverez ici.':
    'Click the heart on a listing to save it. You will find it here.',
  'Parcourir les annonces': 'Browse listings',

  // Searches
  'Vos recherches, sous contrôle.': 'Your searches, under control.',
  'Recherches, dressings, marques : chaque recherche est analysée à son propre rythme. Les nouveautés sont mémorisées, puis poussées sur Discord.':
    'Searches, closets, brands: every search is scanned at its own pace. New listings are remembered, then pushed to Discord.',
  'Ajoutez votre première recherche.': 'Add your first search.',
  "Ajoutez une URL de recherche, de dressing ou de marque Vinted. Le premier scan établit la référence, puis chaque nouveauté est captée en continu.":
    'Add a Vinted search, closet or brand URL. The first scan sets the baseline, then every new listing is captured continuously.',
  'Recherche, dressing ou marque Vinted': 'Vinted search, closet or brand',
  'Ajouter une recherche': 'Add a search',
  'Nouvelle recherche': 'New search',
  'Voir le guide': 'View the guide',
  'Dernière analyse': 'Last scan',
  'en file': 'queued',
  'Annonces': 'Listings',
  "Aujourd'hui": 'Today',
  Fréquence: 'Frequency',
  'Prochain scan': 'Next scan',
  'Mettre en pause': 'Pause',
  Reprendre: 'Resume',
  Tester: 'Test',
  Modifier: 'Edit',
  Scanner: 'Scan',
  Supprimer: 'Delete',
  'Supprimer la recherche': 'Delete search',
  'Recherche publique — lecture seule': 'Public search — read only',
  Public: 'Public',
  'Âge max': 'Max age',
  'Nouvelles uniquement': 'New only',
  'Seules les nouvelles annonces sont envoyées sur Discord':
    'Only new listings are sent to Discord',
  'Les annonces plus anciennes ne sont pas envoyées sur Discord':
    'Older listings are not sent to Discord',
  'Le test des notifications est réservé aux comptes VIP':
    'Notification testing is reserved for VIP accounts',
  'Le scan manuel est réservé aux comptes VIP': 'Manual scanning is reserved for VIP accounts',
  'Ajoutez un webhook ou un salon Discord pour tester':
    'Add a webhook or Discord channel to test',
  'Envoyer un message de test': 'Send a test message',
  'via /znk': 'via /znk',
  'Recherche publique': 'Public search',
  'Visible par tous les membres connectés. Seuls l’administrateur et le propriétaire peuvent la modifier, la mettre en pause ou la supprimer.':
    'Visible to every signed-in member. Only the administrator and the owner can edit, pause or delete it.',
  "Visible par tous les membres connectés. Seuls l'administrateur et le propriétaire peuvent la modifier, la mettre en pause ou la supprimer.":
    'Visible to every signed-in member. Only the administrator and the owner can edit, pause or delete it.',

  // Notifications
  'Chaque trouvaille, au bon endroit.': 'Every find, in the right place.',
  "Quand une annonce apparaît, ZNK COP l'envoie sur Discord avec sa photo, son prix et un lien direct — sans jamais noyer le salon.":
    'When a listing appears, ZNK COP sends it to Discord with its photo, price and a direct link — without flooding the channel.',
  'Une notification, pas un spam.': 'A notification, not spam.',
  'Le premier scan est silencieux. Ensuite, chaque nouvelle annonce déclenche un message unique. Les doublons sont automatiquement écartés.':
    'The first scan is silent. After that, each new listing triggers a single message. Duplicates are skipped automatically.',
  'Configurer un webhook': 'Set up a webhook',
  Destinations: 'Destinations',
  'reliée': 'connected',
  'reliées': 'connected',
  'à Discord': 'to Discord',
  'Ajoutez une recherche pour configurer une destination.':
    'Add a search to configure a destination.',
  Configurer: 'Configure',
  'Journal des notifications': 'Notification log',
  'dernières notifications traitées': 'latest notifications processed',
  'OPÉRATIONNEL': 'OPERATIONAL',
  'ÉCHEC': 'FAILED',
  'ÉCHECS': 'FAILED',
  'Aucune notification envoyée.': 'No notifications sent.',
  "Les notifications Discord apparaîtront ici dès qu'une nouvelle annonce sera captée. La synchronisation initiale ne déclenche volontairement aucune notification.":
    'Discord notifications will appear here as soon as a new listing is captured. The initial sync intentionally sends no notifications.',
  'Ajouter une recherche': 'Add a search',
  Envoyée: 'Sent',
  Échec: 'Failed',
  Envoi: 'Sending',
  'En file': 'Queued',
  Réessayer: 'Retry',
  'Notification remise en file': 'Notification queued again',
  'Journal indisponible': 'Log unavailable',
  'Nouvel essai impossible': 'Retry failed',

  // Admin
  Administration: 'Administration',
  'Le serveur, sous contrôle.': 'The server, under control.',
  'Comptes Discord, statut VIP, fonctionnalités et message des webhooks. Tout se pilote ici.':
    'Discord accounts, VIP status, features and webhook message. Everything is managed here.',
  'Comptes Discord': 'Discord accounts',
  'Fonctionnalités VIP': 'VIP features',
  'Niveaux d’accès': 'Access levels',
  'Niveau d’accès': 'Access level',
  Libre: 'Free',
  Admin: 'Admin',
  'Bouton Vinted': 'Vinted button',
  'Les boutons sont ajoutés sous l’embed Discord. Les webhooks ne peuvent ouvrir que des liens ; les actions passent par les commandes du bot.':
    'Buttons are added below the Discord embed. Webhooks can only open links; actions run through the bot commands.',
  'Fonctionnalité réservée au compte administrateur':
    'Feature reserved for the administrator account',
  'Fonctionnalité réservée au compte admin': 'Feature reserved for the admin account',
  'Réservé au compte administrateur': 'Reserved for the administrator account',
  'Réservé aux comptes VIP': 'Reserved for VIP accounts',
  'Ce délai est réservé au compte administrateur.':
    'This delay is reserved for the administrator account.',
  'Ce délai est réservé aux comptes VIP.': 'This delay is reserved for VIP accounts.',
  'Le délai doit être compris entre 5 et 3600 secondes.':
    'The delay must be between 5 and 3600 seconds.',
  'Le délai doit être compris entre 2 et 3600 secondes.':
    'The delay must be between 2 and 3600 seconds.',
  'Le scan à 2 secondes est réservé au compte administrateur.':
    'The 2-second scan is reserved for the administrator account.',
  'Tapez un délai entre 5 et 3600 secondes. Vinted peut limiter les requêtes.':
    'Type a delay between 5 and 3600 seconds. Vinted may rate-limit requests.',
  'Tapez un délai entre 2 et 3600 secondes. Le scan à 2 secondes est disponible pour les administrateurs.':
    'Type a delay between 2 and 3600 seconds. The 2-second scan is available to administrators.',
  'Délai personnalisé': 'Custom delay',
  'Les liens multiples sont réservés au compte administrateur.':
    'Multiple links are reserved for the administrator account.',
  'Recherches publiques': 'Public searches',
  'Recherches publiques,': 'Public searches,',
  'ouvertes à tous.': 'open to everyone.',
  Publiques: 'Public',
  'Catalogue partagé': 'Shared catalogue',
  'Gérer les publications': 'Manage publications',
  'Publier une recherche': 'Publish a search',
  'Les recherches publiées par l’administrateur sont visibles par tous. Ouvrez-en une pour l’ajouter à vos recherches et la personnaliser.':
    'Searches published by the administrator are visible to everyone. Open one to add it to your searches and customise it.',
  'Les recherches publiées par l’administrateur sont visibles par tous. Cliquez sur une recherche pour voir ses annonces, sur + pour l’ajouter à vos recherches, puis sur le cœur pour modifier votre copie.':
    'Searches published by the administrator are visible to everyone. Click a search to see its listings, + to add it to your searches, then the heart to edit your copy.',
  'recherche publique': 'public search',
  'recherches publiques': 'public searches',
  'déjà dans vos recherches': 'already in your searches',
  'Cliquez sur une recherche pour voir tous les détails.':
    'Click a search to see every detail.',
  'Cliquez sur une recherche pour voir ses annonces.':
    'Click a search to see its listings.',
  'Voir les annonces': 'View listings',
  Détails: 'Details',
  'Nouvelle recherche publique': 'New public search',
  'Créez une recherche publiée directement dans la section Publiques.':
    'Create a search published straight to the Public section.',
  'Publier la recherche': 'Publish search',
  'Recherche publique publiée': 'Public search published',
  'Elle est maintenant visible dans la section Publiques.':
    'It is now visible in the Public section.',
  'Cette recherche est publiée dans la section Publiques et visible par tous les membres.':
    'This search is published in the Public section and visible to every member.',
  'Créez une recherche publique directement ici : elle sera visible par tous les membres.':
    'Create a public search right here: it will be visible to every member.',
  'Créez une recherche publique directement depuis cette page. Elle apparaîtra ici pour tous les membres.':
    'Create a public search directly from this page. It will appear here for every member.',
  'Les recherches publiées par l’administrateur apparaîtront ici pour tous les membres.':
    'Searches published by the administrator will appear here for every member.',
  'Télécharger les liens': 'Download links',
  'Importer des liens': 'Import links',
  'Fichier texte, un lien par ligne.': 'Text file, one link per line.',
  'Aucun lien à télécharger.': 'No links to download.',
  'Liens téléchargés': 'Links downloaded',
  'Liens importés': 'Links imported',
  'Import de liens impossible': 'Could not import links',
  'Lecture du fichier impossible.': 'Could not read the file.',
  'Aucun lien trouvé dans le fichier.': 'No links found in the file.',
  'Aucun lien Vinted valide dans le fichier.': 'No valid Vinted link in the file.',
  lien: 'link',
  'lien importé': 'link imported',
  'liens importés': 'links imported',
  'lien ignoré': 'link skipped',
  'liens ignorés': 'links skipped',
  'Aucune recherche publique pour le moment.': 'No public search yet.',
  'L’administrateur peut publier une recherche depuis le panel admin. Elle apparaîtra ici pour tous les membres.':
    'The administrator can publish a search from the admin panel. It will appear here for every member.',
  Publique: 'Public',
  'Dans mes recherches': 'In my searches',
  'Publiée par': 'Published by',
  'lien Vinted': 'Vinted link',
  'liens Vinted': 'Vinted links',
  'Liens analysés': 'Analysed links',
  Filtres: 'Filters',
  'Aucun filtre': 'No filters',
  'Âge maximum': 'Maximum age',
  'En ajoutant cette recherche, vous obtenez votre propre copie modifiable. Pensez à configurer votre webhook Discord pour recevoir les alertes.':
    'By adding this search, you get your own editable copy. Remember to configure your Discord webhook to receive alerts.',
  'Ouvrir ma recherche': 'Open my search',
  'Ajouter à mes recherches': 'Add to my searches',
  'Recherche ajoutée à vos recherches': 'Search added to your searches',
  'Recherche déjà dans vos recherches': 'Search already in your searches',
  'Personnalisez-la et ajoutez votre webhook Discord.':
    'Customise it and add your Discord webhook.',
  'Ajout impossible': 'Add failed',
  Favori: 'Favourite',
  Ajouter: 'Add',
  Dupliquer: 'Duplicate',
  'Dupliquer cette recherche': 'Duplicate this search',
  'Recherche dupliquée': 'Search duplicated',
  'Duplication impossible': 'Could not duplicate',
  'Limite de liens atteinte': 'Link limit reached',
  'Limite de recherches atteinte': 'Search limit reached',
  'Votre niveau autorise {max} recherches.': 'Your plan allows {max} searches.',
  'Quotas par grade': 'Plan quotas',
  'Nombre de recherches et d’URLs autorisées pour chaque niveau.':
    'Number of searches and URLs allowed for each plan.',
  'URLs / recherche': 'URLs / search',
  'Le nombre d’URLs s’applique à chaque recherche.': 'The URL limit applies to each search.',
  'Enregistrer les quotas': 'Save quotas',
  'Quotas enregistrés': 'Quotas saved',
  'Quotas invalides': 'Invalid quotas',
  'Chaque quota doit être un nombre entier positif dans les limites affichées.':
    'Each quota must be a positive whole number within the displayed limits.',
  'Les nouveaux quotas sont appliqués immédiatement.': 'The new quotas apply immediately.',
  'Envoyé sur ZNK COP': 'Sent to ZNK COP',
  'La copie est privée et ses notifications sont désactivées. Personnalisez-la puis ajoutez votre webhook Discord.':
    'The copy is private and its notifications are disabled. Customise it, then add your Discord webhook.',
  Importer: 'Import',
  Exporter: 'Export',
  'Importer des réglages': 'Import settings',
  'Télécharger les réglages': 'Download settings',
  'Télécharger les réglages de cette recherche': "Download this search's settings",
  'Partagez une recherche : téléchargez ses réglages, puis importez le fichier chez l’autre personne.':
    'Share a search: download its settings, then import the file on the other person’s account.',
  'Exporter cette recherche': 'Export this search',
  'Exporter mes recherches': 'Export my searches',
  'Recherches exportées': 'Searches exported',
  'Recherche exportée': 'Search exported',
  'Export impossible': 'Export failed',
  'Recherches importées': 'Searches imported',
  'Aucune recherche importée': 'No search imported',
  'Import impossible': 'Import failed',
  'Fichier JSON invalide.': 'Invalid JSON file.',
  'Fichier trop volumineux (256 Ko maximum).': 'File too large (256 KB maximum).',
  'recherche importée': 'search imported',
  'recherches importées': 'searches imported',
  'recherche ignorée': 'search skipped',
  'recherches ignorées': 'searches skipped',
  'Aucune recherche à exporter.': 'No search to export.',
  'Aucune recherche à importer.': 'No search to import.',
  'Ce fichier ne vient pas de ZNK COP.': 'This file does not come from ZNK COP.',
  'Cette version de fichier n’est pas prise en charge.': 'This file version is not supported.',
  "Cette version de fichier n'est pas prise en charge.": 'This file version is not supported.',
  'Fichier d’import invalide.': 'Invalid import file.',
  "Fichier d'import invalide.": 'Invalid import file.',
  'Un fichier ne peut pas dépasser 100 recherches.': 'A file cannot contain more than 100 searches.',
  'Visibles par tous les membres connectés': 'Visible to every signed-in member',
  PubliqUES: 'PUBLIC',
  PUBLIQUES: 'PUBLIC',
  'Aucune recherche à publier pour le moment.': 'No searches to publish yet.',
  Comptes: 'Accounts',
  'compte': 'account',
  'comptes': 'accounts',
  'enregistré': 'registered',
  'enregistrés': 'registered',
  'Rechercher un pseudo ou un ID…': 'Search a username or ID…',
  'Recherche des comptes…': 'Searching accounts…',
  'Aucun compte ne correspond à cette recherche.': 'No account matches this search.',
  'Aucun compte Discord enregistré pour le moment.': 'No Discord account registered yet.',
  'Comptes indisponibles': 'Accounts unavailable',
  'Message des webhooks': 'Webhook message',
  'Personnalisez chaque notification avec des variables entre accolades.':
    'Customise every notification with variables in braces.',
  GLOBAL: 'GLOBAL',
  'Texte au-dessus de l’embed': 'Text above the embed',
  "(facultatif)": '(optional)',
  '(facultatif)': '(optional)',
  Auteur: 'Author',
  Titre: 'Title',
  Description: 'Description',
  'Pied de page': 'Footer',
  'Bouton (ouvre l’annonce)': 'Button (opens the listing)',
  'Bouton ZNK COP': 'ZNK COP button',
  '(ouvre le site - laisser vide pour le masquer)': '(opens the site - leave empty to hide)',
  '(ouvre le site)': '(opens the site)',
  'Couleur de l’embed': 'Embed colour',
  'Afficher la photo': 'Show photo',
  'Variables disponibles': 'Available variables',
  '— cliquez pour insérer': '— click to insert',
  'Insérer le lien du site': 'Insert site link',
  'Utilisez {site} pour afficher l’URL du site ou {site_cliquable} pour un lien cliquable dans ce message.':
    'Use {site} to show the site URL or {site_cliquable} for a clickable link in this message.',
  'Astuce :': 'Tip:',
  'ouvre l’annonce Vinted,': 'opens the Vinted listing,',
  'ouvre ZNK COP.': 'opens ZNK COP.',
  'affiche simplement l’URL du site.': 'simply shows the site URL.',
  'Enregistrer le message': 'Save message',
  'Réinitialiser': 'Reset',
  'Modèle réinitialisé': 'Template reset',
  'Enregistrez pour appliquer le message par défaut.':
    'Save to apply the default message.',
  'Message des webhooks enregistré': 'Webhook message saved',
  'Les prochaines notifications utiliseront ce modèle.':
    'Upcoming notifications will use this template.',
  'Enregistrement impossible': 'Save failed',
  'Enregistrement…': 'Saving…',
  'Enregistrer les modifications': 'Save changes',
  Aperçu: 'Preview',
  'Chaque notification utilise ce modèle. Les variables vides sont retirées automatiquement des lignes de détail.':
    'Every notification uses this template. Empty variables are removed from detail lines automatically.',
  'Serveur & Discord': 'Server & Discord',
  'État technique en temps réel': 'Live technical status',
  'BOT CONNECTÉ': 'BOT CONNECTED',
  'BOT HORS LIGNE': 'BOT OFFLINE',
  'BOT DÉSACTIVÉ': 'BOT DISABLED',
  'Sauvegarde Supabase': 'Supabase backup',
  'Synchronisation active': 'Sync active',
  'Synchronisation en erreur': 'Sync error',
  'Stockage local uniquement': 'Local storage only',
  'Réessayer': 'Retry',
  'Connexion Supabase rétablie': 'Supabase connection restored',
  'Connexion Supabase impossible': 'Supabase connection failed',
  'Vérifiez SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY.':
    'Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.',
  'Base locale': 'Local database',
  'Processus': 'Process',
  'Aucun serveur détecté': 'No server detected',
  'Ajoutez le bot Discord avec DISCORD_TOKEN et DISCORD_GUILD_ID.':
    'Add the Discord bot with DISCORD_TOKEN and DISCORD_GUILD_ID.',
  'Dernière sauvegarde': 'Last backup',
  'Restauré': 'Restored',
  'Aucune sauvegarde distante': 'No remote backup',
  'membres': 'members',
  'boost': 'boost',
  'boosts': 'boosts',
  'salons': 'channels',
  'liens': 'links',
  'recherches': 'searches',
  'SUPABASE ACTIF': 'SUPABASE ACTIVE',
  'SUPABASE EN ERREUR': 'SUPABASE ERROR',
  'LOCAL UNIQUEMENT': 'LOCAL ONLY',
  'RÉGLAGES': 'SETTINGS',
  'PUBLIQUES': 'PUBLIC',
  'LIBRE': 'FREE',
  'Traitement…': 'Processing…',
  'Panel actualisé': 'Panel refreshed',
  'Relancer toutes les recherches': 'Restart all searches',
  'Relancer toutes les recherches actives': 'Restart all active searches',
  'Tout relancer': 'Restart all',
  'Relance…': 'Restarting…',
  'Recherches relancées': 'Searches restarted',
  'Relance impossible': 'Unable to restart',
  'Aucune recherche active à relancer.': 'No active search to restart.',
  'Panel admin indisponible': 'Admin panel unavailable',
  'Le panel admin est réservé à l’administrateur.': 'The admin panel is restricted to the administrator.',
  "Le panel admin est réservé à l'administrateur.": 'The admin panel is restricted to the administrator.',
  'Retour aux recherches': 'Back to your searches',
  'Accès administrateur requis.': 'Administrator access required.',
  'Ce panel est réservé au compte Discord défini dans ADMIN_DISCORD.':
    'This panel is restricted to the Discord account set in ADMIN_DISCORD.',
  'Action impossible': 'Action failed',
  'Réglage impossible': 'Setting failed',
  'Fonctionnalité verrouillée': 'Feature locked',
  'Fonctionnalité VIP': 'VIP feature',
  'Fonctionnalité ouverte à tous': 'Feature opened to everyone',
  'Fonctionnalité passée en VIP': 'Feature restricted to VIPs',
  'Fonctionnalité réservée aux comptes VIP': 'Feature reserved for VIP accounts',
  'Compte passé en VIP': 'Account upgraded to VIP',
  'Statut VIP retiré': 'VIP status removed',
  'Passer VIP': 'Make VIP',
  'Retirer VIP': 'Remove VIP',
  'Inscrit': 'Joined',
  'Compte VIP': 'VIP account',
  'Accès libre': 'Open access',
  'Compte Discord': 'Discord account',
  'Compte standard': 'Standard account',
  'COMPTE STANDARD': 'STANDARD ACCOUNT',
  VIP: 'VIP',
  ADMIN: 'ADMIN',
  'Panel admin indisponible': 'Admin panel unavailable',
  'Impossible de charger les recherches.': 'Unable to load searches.',
  "Les recherches n'ont pas pu démarrer.": 'The searches could not start.',
  'Erreur inconnue.': 'Unknown error.',
  'Réessayer': 'Try again',

  // Account
  Profil: 'Profile',
  'Votre accès à ZNK COP.': 'Your access to ZNK COP.',
  'Accès local': 'Local access',
  'Ouvrir le panel admin': 'Open the admin panel',
  Fermer: 'Close',
  'Accès libre. Configurez Discord OAuth pour activer les comptes et le VIP.':
    'Open access. Configure Discord OAuth to enable accounts and VIP.',
  'Session administrateur locale': 'Local administrator session',
  'Compte créé': 'Account created',
  'Dernière connexion': 'Last sign-in',
  'Accès administrateur sans compte Discord.':
    'Administrator access without a Discord account.',
  'Fermer cette session ?': 'Close this session?',
  'Vous devrez vous reconnecter avec Discord pour revenir sur ZNK COP.':
    'You will need to sign in with Discord again to return to ZNK COP.',

  // Guide
  'Trois étapes. Zéro friction.': 'Three steps. Zero friction.',
  'Un espace prêt à traquer les bonnes affaires pendant que vous vaquez à vos occupations.':
    'A space ready to hunt bargains while you get on with your day.',
  'Copiez une URL de recherche, de dressing ou de marque':
    'Copy a search, closet or brand URL',
  "Sur Vinted, lancez votre recherche puis copiez l'URL de la barre d'adresse. Un dressing et une page de marque fonctionnent aussi.":
    'On Vinted, run your search then copy the address bar URL. A closet and a brand page work too.',
  'Copier l’exemple': 'Copy the example',
  'Créez votre webhook Discord': 'Create your Discord webhook',
  'Dans Discord : Paramètres du salon → Intégrations → Webhooks → Nouveau webhook. Copiez l’URL du webhook, puis collez-la dans la recherche.':
    'In Discord: Channel settings → Integrations → Webhooks → New webhook. Copy the webhook URL, then paste it into the search settings.',
  'Laissez ZNK COP travailler': 'Let ZNK COP do the work',
  'La première analyse crée la référence. Ensuite, chaque nouvelle annonce est affichée ici et envoyée sur Discord avec sa photo, son prix et un bouton direct.':
    'The first scan sets the baseline. After that, every new listing is shown here and sent to Discord with its photo, price and a direct button.',
  'Conseil : privilégiez la recherche “Nouveautés” (tri par plus récent) pour détecter les annonces au plus vite.':
    'Tip: use the “Newest” search (sorted by most recent) to spot listings as early as possible.',
  'Aide Discord': 'Discord help',

  // Search form
  'Nouvelle recherche': 'New search',
  "Collez un lien Vinted. ZNK COP s'occupe du reste.":
    'Paste a Vinted link. The search handles the rest.',
  'Liens Vinted à analyser': 'Vinted links to search',
  'Retirer ce lien': 'Remove this link',
  'Ajouter un autre lien': 'Add another link',
  'Ajouter un autre lien Vinted': 'Add another Vinted link',
  'Regroupez plusieurs liens dans une seule recherche. Les liens supplémentaires sont réservés aux comptes VIP.':
    'Group several links in one search. Extra links are reserved for VIP accounts.',
  'Regroupez plusieurs liens, dressings ou marques dans une seule recherche.':
    'Group several links, closets or brands in one search.',
  'Nom de la recherche': 'Search name',
  'Ex. Nike — taille M': 'e.g. Nike — size M',
  'Fréquence de scan': 'Scan frequency',
  'Vérification toutes les 5 secondes': 'Check every 5 seconds',
  'Le mode instantané vérifie toutes les 5 secondes. Vinted peut limiter les requêtes.':
    'Instant mode checks every 5 seconds. Vinted may rate-limit requests.',
  'Âge maximum de l’annonce': 'Maximum listing age',
  "Âge maximum de l'annonce": 'Maximum listing age',
  'Seulement les nouvelles': 'New listings only',
  'Toutes les annonces': 'All listings',
  '1 heure maximum': 'Up to 1 hour',
  '6 heures maximum': 'Up to 6 hours',
  '24 heures maximum': 'Up to 24 hours',
  '3 jours maximum': 'Up to 3 days',
  '7 jours maximum': 'Up to 7 days',
  '30 jours maximum': 'Up to 30 days',
  '« Seulement les nouvelles » envoie chaque annonce dès sa détection. Les autres filtres limitent l’âge maximum ; les annonces trop anciennes restent visibles dans le dashboard.':
    '“New listings only” sends every listing as soon as it is detected. Other filters cap the maximum age; older listings remain visible in the dashboard.',
  "« Seulement les nouvelles » envoie chaque annonce dès sa détection. Les autres filtres limitent l'âge maximum ; les annonces trop anciennes restent visibles dans le dashboard.":
    '“New listings only” sends every listing as soon as it is detected. Other filters cap the maximum age; older listings remain visible in the dashboard.',
  'Notifications Discord': 'Discord notifications',
  'Chaque nouvelle annonce peut partir automatiquement sur Discord.':
    'Every new listing can be sent to Discord automatically.',
  Actives: 'Enabled',
  'Salon Discord déjà connecté': 'Discord channel already connected',
  'Cette recherche a été créée via': 'This search was created via',
  'Les notifications partent dans le salon configuré.':
    'Notifications go to the configured channel.',
  'Webhook Discord': 'Discord webhook',
  '(conseillé)': '(recommended)',
  Retirer: 'Remove',
  'Paramètres du salon → Intégrations → Webhooks. Laissez vide pour consulter les annonces ici uniquement.':
    'Channel settings → Integrations → Webhooks. Leave empty to view listings here only.',
  'Aucun webhook configuré': 'No webhook configured',
  'Le webhook sera retiré à l’enregistrement. Les annonces resteront visibles dans le dashboard.':
    'The webhook will be removed on save. Listings stay visible in the dashboard.',
  'Un webhook est déjà configuré. Laissez vide pour le conserver, ou collez une nouvelle URL pour le remplacer.':
    'A webhook is already configured. Leave empty to keep it, or paste a new URL to replace it.',
  "Un webhook est déjà configuré. Laissez vide pour le conserver, ou collez une nouvelle URL pour le remplacer.":
    'A webhook is already configured. Leave empty to keep it, or paste a new URL to replace it.',
  'Aujourd’hui': 'Today',
  "Aujourd'hui": 'Today',
  'aujourd’hui': 'today',
  "aujourd'hui": 'today',
  'Nouvelle annonce · votre recherche': 'New listing · your search',
  'Le titre de l’annonce apparaîtra ici': 'The listing title will appear here',
  "Le titre de l'annonce apparaîtra ici": 'The listing title will appear here',
  'Marque · Taille · État': 'Brand · Size · Condition',
  'Prix · 25,00 €': 'Price · €25.00',
  'Voir l’annonce': 'View listing',
  "Voir l'annonce": 'View listing',
  'Affiner avec des filtres': 'Refine with filters',
  'Mots-clés et fourchette de prix — facultatif': 'Keywords and price range — optional',
  'Mots-clés inclus': 'Included keywords',
  'Séparés par des virgules. Un seul suffit.': 'Comma-separated. One is enough.',
  'Mots-clés exclus': 'Excluded keywords',
  'Toute annonce contenant un de ces mots est ignorée.':
    'Any listing containing one of these words is ignored.',
  'Prix minimum': 'Minimum price',
  'Prix maximum': 'Maximum price',
  'Sans limite': 'No limit',
  'Types d’objets à exclure': 'Item types to exclude',
  "Types d'objets à exclure": 'Item types to exclude',
  'Les annonces correspondant à ces types sont ignorées : elles n’apparaissent ni sur le site ni dans les webhooks. Exemple : un lien Nike avec « Chaussures » et « Bas » exclus ne garde que les hauts et accessoires.':
    'Listings matching these types are ignored: they appear neither on the site nor in webhooks. Example: a Nike link excluding “Shoes” and “Bottoms” keeps only tops and accessories.',
  "Les annonces correspondant à ces types sont ignorées : elles n'apparaissent ni sur le site ni dans les webhooks. Exemple : un lien Nike avec « Chaussures » et « Bas » exclus ne garde que les hauts et accessoires.":
    'Listings matching these types are ignored: they appear neither on the site nor in webhooks. Example: a Nike link excluding “Shoes” and “Bottoms” keeps only tops and accessories.',
  'Le scan initial': 'The initial scan',
  'Les annonces déjà en ligne servent de point de départ. Vous ne recevez pas 90 notifications d’un coup.':
    'Listings already online become the starting point. You do not get 90 notifications at once.',
  'Ensuite, en continu': 'Then, continuously',
  'À chaque nouveau dépôt, l’annonce apparaît ici et votre webhook Discord est prévenu.':
    'Each time a listing is posted, it appears here and your Discord webhook is notified.',
  'Sans doublons': 'No duplicates',
  'Chaque annonce est mémorisée par son identifiant Vinted. Aucune notification en double.':
    'Every listing is remembered by its Vinted ID. No duplicate notifications.',
  'Comment récupérer une URL Vinted ?': 'How do I get a Vinted URL?',
  Annuler: 'Cancel',
  'Lancer la recherche': 'Start searching',
  'Modifier la recherche': 'Edit search',
  'Réglages de la recherche': 'Search settings',
  'Ajustez la fréquence, les notifications ou les filtres de cette recherche.':
    'Adjust the frequency, notifications or filters for this search.',
  'Création…': 'Creating…',
  'Recherche créée': 'Search created',
  'Analyse initiale lancée. Les prochaines annonces déclencheront vos notifications.':
    'Initial scan started. Upcoming listings will trigger your notifications.',
  'Recherche mise à jour': 'Search updated',
  'Recherche supprimée': 'Search deleted',
  'Recherche en pause': 'Search paused',
  'Recherche reprise': 'Search resumed',
  'Recherche rendue publique': 'Search made public',
  'Recherche redevenue privée': 'Search made private',
  'Supprimer cette recherche ?': 'Delete this search?',
  'Supprimer définitivement': 'Delete permanently',
  'Confirmation': 'Confirmation',
  'Cette action est définitive. Les annonces déjà captées seront retirées des recherches.':
    'This action is permanent. Listings already captured will be removed from your searches.',
  'Scan lancé': 'Scan started',
  'Scan impossible': 'Scan failed',
  'Les nouvelles annonces apparaîtront dès que possible.':
    'New listings will appear as soon as possible.',
  'Message de test envoyé': 'Test message sent',
  'Le webhook Discord répond correctement.': 'The Discord webhook responded correctly.',
  'Le salon Discord a reçu le message.': 'The Discord channel received the message.',
  'Test impossible': 'Test failed',
  'Actualisation impossible': 'Refresh failed',
  'Copie impossible': 'Copy failed',
  'Exemple copié': 'Example copied',
  'Remplacez « nike » par votre recherche.': 'Replace “nike” with your search.',
  'Copiez l’URL manuellement.': 'Copy the URL manually.',
  'Action impossible': 'Action failed',
  'Fonctionnalité VIP': 'VIP feature',
  'Les liens multiples sont réservés aux comptes VIP.':
    'Multiple links are reserved for VIP accounts.',
  'Les liens multiples sont réservés aux comptes VIP':
    'Multiple links are reserved for VIP accounts',
  'Les liens supplémentaires sont réservés aux comptes VIP. Vous pouvez conserver les liens déjà configurés.':
    'Extra links are reserved for VIP accounts. You can keep links already configured.',
  'Les liens supplémentaires sont réservés au compte administrateur. Vous pouvez conserver les liens déjà configurés.':
    'Extra links are reserved for the administrator account. You can keep links already configured.',
  'Les filtres avancés sont réservés aux comptes VIP':
    'Advanced filters are reserved for VIP accounts',
  'Ajoutez au moins un lien Vinted.': 'Add at least one Vinted link.',
  'Collez une URL Vinted pour continuer.': 'Paste a Vinted URL to continue.',
  'Cette URL n’est pas valide.': 'This URL is not valid.',
  "Cette URL n'est pas valide.": 'This URL is not valid.',
  'Utilisez un lien Vinted (vinted.fr, vinted.de, vinted.be…).':
    'Use a Vinted link (vinted.fr, vinted.de, vinted.be…).',
  "Ce lien pointe vers une annonce. Utilisez l'URL d'une recherche ou d'un dressing.":
    'This link points to a listing. Use a search or closet URL.',
  "Utilisez une recherche, un dressing ou une marque — pas la page d'accueil.":
    'Use a search, closet or brand — not the home page.',
  'Cette page Vinted ne peut pas être suivie.': 'This Vinted page cannot be followed.',
  'Recherche Vinted': 'Vinted search',
  'Page Vinted': 'Vinted page',
  'Recherche Vinted reconnue': 'Vinted search recognised',
  'Catalogue Vinted reconnu': 'Vinted catalogue recognised',
  'Dressing Vinted reconnu': 'Vinted closet recognised',
  'Marque Vinted reconnue': 'Vinted brand recognised',
  'Catalogue Vinted': 'Vinted catalogue',
  'Lien Vinted reconnu': 'Vinted link recognised',
  'Le webhook Discord n’est pas valide. Vérifiez l’URL copiée.':
    'The Discord webhook is not valid. Check the copied URL.',
  'Le prix minimum est invalide.': 'The minimum price is invalid.',
  'Le prix maximum est invalide.': 'The maximum price is invalid.',
  'Le prix minimum doit être inférieur au prix maximum.':
    'The minimum price must be lower than the maximum price.',
  'Un autre lien Vinted…': 'Another Vinted link…',
  'Webhook configuré': 'Webhook configured',
  'laisser vide pour conserver': 'leave empty to keep',
  'Aucun lien Vinted': 'No Vinted link',

  // Server / API messages
  'Recherche introuvable.': 'Search not found.',
  'Annonce introuvable.': 'Listing not found.',
  'Notification introuvable.': 'Notification not found.',
  'Notification introuvable ou déjà en cours.': 'Notification not found or already in progress.',
  'Compte introuvable.': 'Account not found.',
  'Le statut VIP est invalide.': 'The VIP status is invalid.',
  'Fonctionnalité inconnue.': 'Unknown feature.',
  'Valeur VIP invalide.': 'Invalid VIP value.',
  'Le salon Discord est invalide.': 'The Discord channel is invalid.',
  'Le webhook doit être une URL de webhook Discord valide.':
    'The webhook must be a valid Discord webhook URL.',
  'Seul un administrateur peut rendre une recherche publique.':
    'Only an administrator can make a search public.',
  'Aucune recherche active': 'No active searches',
  'Ajoutez ou reprenez une recherche.': 'Add or resume a search.',
  'Aucune fréquence de scan n’est disponible pour ce compte.':
    'No scan frequency is available for this account.',
  'Cette URL est déjà suivie.': 'This URL is already followed.',
  'La requête a échoué': 'The request failed',
  'Connexion impossible. Vérifiez votre réseau puis réessayez.':
    'Connection failed. Check your network and try again.',

  // Server and parser errors shown in the dashboard
  'Cette recherche appartient à un autre compte.':
    'This search belongs to another account.',
  'Choisissez une fréquence de scan valide.': 'Choose a valid scan frequency.',
  "L'âge maximum doit être un nombre d'heures positif.":
    'The maximum age must be a positive number of hours.',
  "L’âge maximum doit être un nombre d’heures positif.":
    'The maximum age must be a positive number of hours.',
  'Ajoutez un webhook Discord à cette recherche pour tester les notifications.':
    'Add a Discord webhook to this search to test notifications.',
  "Aucun lien Vinted n'a pu être analysé.": 'No Vinted link could be scanned.',
  "Aucun lien Vinted n’a pu être analysé.": 'No Vinted link could be scanned.',
  'Accès réservé à l’administrateur.': 'Administrator access required.',
  "Accès réservé à l'administrateur.": 'Administrator access required.',
  'Discord ne répond pas pour le moment. Réessayez dans quelques secondes.':
    'Discord is not responding right now. Try again in a few seconds.',
  "La connexion Discord n'est pas configurée.":
    'Discord sign-in is not configured.',
  'Le scan manuel est réservé aux comptes VIP.':
    'Manual scanning is reserved for VIP accounts.',
  'Requête refusée.': 'Request denied.',
  'Requête invalide.': 'Invalid request.',
  'La requête est trop volumineuse.': 'The request is too large.',
  'Trop de tentatives. Réessayez dans quelques minutes.':
    'Too many attempts. Try again in a few minutes.',
  'Utilisez la connexion Discord pour accéder à ZNK COP.':
    'Use Discord sign-in to access ZNK COP.',
  'Seules les URL Vinted sont acceptées.': 'Only Vinted URLs are accepted.',
  'Réponse API incomplète.': 'Incomplete API response.',
  "Réponse API sans liste d’annonces.": 'API response without a listing list.',
  "Réponse API sans liste d'annonces.": 'API response without a listing list.',
  'Vinted a renvoyé une réponse invalide.': 'Vinted returned an invalid response.',
  "Vinted n'a pas renvoyé de données JSON.": 'Vinted did not return JSON data.',
  "Vinted n’a pas renvoyé de données JSON.": 'Vinted did not return JSON data.',
  "Vinted n'a pas renvoyé une page valide.": 'Vinted did not return a valid page.',
  "Vinted n’a pas renvoyé une page valide.": 'Vinted did not return a valid page.',
  "Cette page Vinted n'a pas pu être analysée.":
    'This Vinted page could not be scanned.',
  "Cette page Vinted n’a pas pu être analysée.":
    'This Vinted page could not be scanned.',
  'Cette page Vinted est introuvable. Vérifiez l’URL.':
    'This Vinted page could not be found. Check the URL.',
  "Cette page Vinted est introuvable. Vérifiez l'URL.":
    'This Vinted page could not be found. Check the URL.',
  'Cette page Vinted ne peut pas être suivie. Utilisez une recherche, un dressing ou une marque.':
    'This Vinted page cannot be followed. Use a search, closet or brand.',
  'La page Vinted est trop volumineuse pour être analysée.':
    'The Vinted page is too large to scan.',
  'Aucune annonce détectée sur cette page. Vérifiez que le lien pointe bien vers une recherche, un dressing ou une marque Vinted.':
    'No listings found on this page. Check that the link points to a Vinted search, closet or brand.',
  "Ce lien pointe vers une annonce. Utilisez plutôt l'URL d'une recherche, d'un dressing ou d'une marque.":
    'This link points to a listing. Use a search, closet or brand URL instead.',
  "Ce lien pointe vers une annonce. Utilisez plutôt l’URL d’une recherche, d’un dressing ou d’une marque.":
    'This link points to a listing. Use a search, closet or brand URL instead.',
  'Vinted a affiché une vérification de sécurité. La recherche réessaiera automatiquement.':
    'Vinted showed a security check. The search will retry automatically.',
  'Vinted a refusé la requête. La recherche réessaiera automatiquement.':
    'Vinted rejected the request. The search will retry automatically.',
  "Vinted n'a pas fourni de session. La recherche réessaiera automatiquement.":
    'Vinted did not provide a session. The search will retry automatically.',
  "Vinted n’a pas fourni de session. La recherche réessaiera automatiquement.":
    'Vinted did not provide a session. The search will retry automatically.',
  'aucun résultat': 'no results',
  'pas encore publié': 'not published yet',

  // Remaining interface labels
  Confirmation: 'Confirmation',
  'Navigation principale': 'Main navigation',
  "ZNK COP - vue d'ensemble": 'ZNK COP - overview',
  'ZNK COP — vue d’ensemble': 'ZNK COP — overview',
  'Passer en français': 'Switch to French',
  'Passer en anglais': 'Switch to English',
  'enfant, lot, défaut': 'kids, lot, flaws',
  'Ajoutez une première URL Vinted pour commencer à capter les nouvelles annonces.':
    'Add your first Vinted URL to start capturing new listings.',
  'Reprenez une recherche pour relancer la détection.':
    'Resume a search to restart detection.',
  'Scanner maintenant': 'Scan now',
  'Photo de l’annonce': 'Listing photo',
  'Annonces captées sur les sept derniers jours': 'Listings captured over the last seven days',
  'Accès refusé': 'Access denied',
  'Scan…': 'Scanning…',
  'Ouvrir ZNK COP': 'Open ZNK COP',
  'Bot Discord connecté': 'Discord bot connected',
  'Bot Discord hors ligne': 'Discord bot offline',
  'Bot Discord configuré · hors ligne': 'Discord bot configured · offline',
  'Bot Discord non configuré · webhooks disponibles':
    'Discord bot not configured · webhooks available',
  'en attente de la prochaine trouvaille': 'waiting for the next find',
  annonce: 'listing',
  annonces: 'listings',
  active: 'active',
  actives: 'active',
  'en pause': 'paused',
  erreur: 'error',
  erreurs: 'errors',
  notification: 'notification',
  notifications: 'notifications',
  'en file': 'queued',
  'Taille unique': 'One size',
  'Size Taille unique': 'One size',
  'Votre accès Discord à ZNK COP.': 'Your Discord access to ZNK COP.',
  'Très bon état': 'Very good condition',
  'Bon état': 'Good condition',
  'Neuf avec étiquette': 'New with tags',
  'Neuf sans étiquette': 'New without tags',
  Satisfaisant: 'Satisfactory',

  // Feature catalogue (admin)
  'Fréquences de scan': 'Scan frequencies',
  'Filtres d’âge': 'Age filters',
  "Filtres d'âge": 'Age filters',
  'Scan instantané (5 s)': 'Instant scan (5s)',
  'Vérifie les nouvelles annonces toutes les 5 secondes.':
    'Checks for new listings every 5 seconds.',
  'Scan 1 minute': '1-minute scan',
  'Vérifie les nouvelles annonces toutes les minutes.':
    'Checks for new listings every minute.',
  'Scan 2 minutes': '2-minute scan',
  'Vérifie les nouvelles annonces toutes les 2 minutes.':
    'Checks for new listings every 2 minutes.',
  'Scan 5 minutes': '5-minute scan',
  'Vérifie les nouvelles annonces toutes les 5 minutes.':
    'Checks for new listings every 5 minutes.',
  'Scan 15 minutes': '15-minute scan',
  'Vérifie les nouvelles annonces toutes les 15 minutes.':
    'Checks for new listings every 15 minutes.',
  'Scan 30 minutes': '30-minute scan',
  'Vérifie les nouvelles annonces toutes les 30 minutes.':
    'Checks for new listings every 30 minutes.',
  'N’envoie que les annonces qui viennent d’apparaître.':
    'Only sends listings that have just appeared.',
  "N'envoie que les annonces qui viennent d'apparaître.":
    'Only sends listings that have just appeared.',
  'Âge maximum 1 heure': 'Maximum age 1 hour',
  'Ignore les annonces de plus d’une heure.': 'Ignores listings older than one hour.',
  "Ignore les annonces de plus d'une heure.": 'Ignores listings older than one hour.',
  'Âge maximum 6 heures': 'Maximum age 6 hours',
  'Ignore les annonces de plus de 6 heures.': 'Ignores listings older than 6 hours.',
  'Âge maximum 24 heures': 'Maximum age 24 hours',
  'Ignore les annonces de plus de 24 heures.': 'Ignores listings older than 24 hours.',
  'Âge maximum 3 jours': 'Maximum age 3 days',
  'Ignore les annonces de plus de 3 jours.': 'Ignores listings older than 3 days.',
  'Âge maximum 7 jours': 'Maximum age 7 days',
  'Ignore les annonces de plus de 7 jours.': 'Ignores listings older than 7 days.',
  'Âge maximum 30 jours': 'Maximum age 30 days',
  'Ignore les annonces de plus de 30 jours.': 'Ignores listings older than 30 days.',
  'Plusieurs liens par recherche': 'Multiple links per search',
  'Permet de regrouper plusieurs liens, dressings ou marques dans une seule recherche.':
    'Lets you group several links, closets or brands in a single search.',
  'Filtres mots-clés et prix': 'Keyword and price filters',
  'Affiner les annonces avec des mots-clés inclus/exclus et un prix minimum/maximum.':
    'Refine listings with included/excluded keywords and a minimum/maximum price.',
  'Envoyer automatiquement les nouvelles annonces sur Discord.':
    'Automatically send new listings to Discord.',
  'Scan manuel': 'Manual scan',
  'Lancer un scan immédiat depuis le dashboard ou Discord.':
    'Run an immediate scan from the dashboard or Discord.',
  'Test des notifications': 'Notification testing',
  'Envoyer un message de test vers un webhook ou un salon Discord.':
    'Send a test message to a webhook or Discord channel.',

  // PWA application and notification settings
  Application: 'App',
  'Application & notifications': 'App & notifications',
  'Application ZNK COP': 'ZNK COP app',
  Réglages: 'Settings',
  'Réglages des notifications': 'Notification settings',
  'Réglages des alertes': 'Alert settings',
  'Vos alertes, exactement comme vous voulez.': 'Your alerts, exactly how you want them.',
  'Tester une notification': 'Test a notification',
  'Le bot, directement sur votre écran.': 'The bot, right on your screen.',
  'Installez ZNK COP comme une vraie application et choisissez exactement comment le bot vous prévient.':
    'Install ZNK COP like a real app and choose exactly how the bot alerts you.',
  'Application installée': 'App installed',
  'Installer l’application': 'Install the app',
  "Installer l'application": 'Install the app',
  'Installer l’app': 'Install app',
  "Installer l'app": 'Install app',
  'SUR MESURE': 'CUSTOM',
  'Votre bot ne dort jamais.': 'Your bot never sleeps.',
  'Notifications système même application fermée, alertes dans la page, sonorités, position, contenu et recherches : tout se règle ici.':
    'System notifications with the app closed, in-page alerts, sounds, position, content and searches: everything is configured here.',
  'Ajouter cet appareil': 'Add this device',
  'Activer les notifications': 'Enable notifications',
  'Tester maintenant': 'Test now',
  'Même application fermée': 'Even with the app closed',
  'Filtres par recherche': 'Per-search filters',
  'Heures calmes': 'Quiet hours',
  'Nouvelle annonce': 'New listing',
  Installation: 'Installation',
  'Notifications système': 'System notifications',
  'Le bot peut vous réveiller.': 'The bot can wake you up.',
  'Activez-les pour être prévenu.': 'Enable them to get alerted.',
  Autorisation: 'Permission',
  'Non prises en charge': 'Not supported',
  Autorisées: 'Allowed',
  Refusées: 'Blocked',
  'À demander': 'To request',
  'À réautoriser dans les réglages du navigateur.': 'Allow them again in your browser settings.',
  'Contrôlée par votre navigateur.': 'Controlled by your browser.',
  'Son des alertes': 'Alert sound',
  'Volume réglé sur {volume} %.': 'Volume set to {volume}%.',
  'Aucune sonnerie dans l’application.': 'No sound inside the app.',
  'Choisissez où et quand le bot vous prévient.': 'Choose where and when the bot alerts you.',
  'Notifications activées': 'Notifications enabled',
  'Coupe ou relance toutes les alertes d’un seul geste.': 'Mute or resume every alert with one tap.',
  'Alertes dans l’application': 'In-app alerts',
  'Une carte animée s’affiche dans la page quand elle est ouverte.':
    'An animated card appears in the page while it is open.',
  'Même application fermée, sur cet appareil et vos autres écrans.':
    'Even with the app closed, on this device and your other screens.',
  'Notifications système actives': 'System notifications active',
  'Aucun appareil abonné': 'No subscribed device',
  appareil: 'device',
  appareils: 'devices',
  'Le navigateur demandera l’autorisation. Sur iPhone, ajoutez d’abord le site à l’écran d’accueil.':
    'The browser will ask for permission. On iPhone, add the site to your home screen first.',
  'Ce navigateur ne prend pas en charge les notifications push. Utilisez Chrome, Edge ou Safari récent.':
    'This browser does not support push notifications. Use a recent Chrome, Edge or Safari.',
  'Activer sur cet appareil': 'Enable on this device',
  'Désactiver cet appareil': 'Disable this device',
  'Retirer tous les appareils': 'Remove all devices',
  'Appareil abonné': 'Subscribed device',
  'Dernière alerte': 'Last alert',
  'En attente de la première alerte': 'Waiting for the first alert',
  Prêt: 'Ready',
  'Son et durée': 'Sound and duration',
  'Le son joue quand l’application est ouverte. Les notifications système gardent le son du téléphone.':
    'Sound plays while the app is open. System notifications keep your phone sound.',
  'Son des notifications': 'Notification sound',
  'Une sonnerie courte à chaque nouvelle annonce.': 'A short sound for every new listing.',
  Sonorité: 'Sound style',
  Carillon: 'Chime',
  Ping: 'Ping',
  Pop: 'Pop',
  Arcade: 'Arcade',
  'Triple note': 'Triple note',
  Silencieux: 'Silent',
  Volume: 'Volume',
  'Durée d’affichage': 'Display duration',
  'Écouter ce son': 'Play this sound',
  'Aperçu de la notification': 'Preview the notification',
  'Affichage et contenu': 'Display and content',
  'Décidez exactement ce que chaque notification montre.': 'Decide exactly what every notification shows.',
  'Position à l’écran': 'On-screen position',
  'Position des notifications': 'Notification position',
  'En haut à droite': 'Top right',
  'En haut à gauche': 'Top left',
  'En bas à droite': 'Bottom right',
  'En bas à gauche': 'Bottom left',
  'Contenu affiché': 'Displayed content',
  'Photo de l’annonce': 'Listing photo',
  'Marque, taille et état': 'Brand, size and condition',
  'Nom de la recherche': 'Search name',
  'Temps écoulé': 'Elapsed time',
  Comportement: 'Behaviour',
  'Un clic ouvre directement Vinted': 'A click opens Vinted directly',
  'Garder la notification jusqu’à interaction': 'Keep the notification until interaction',
  'Ne pas notifier la nuit': 'Do not notify at night',
  'Les alertes sont mises en pause pendant cette plage.': 'Alerts are paused during this time range.',
  De: 'From',
  À: 'To',
  'Recherches et filtres': 'Searches and filters',
  'Seules les annonces qui passent ces filtres déclenchent une alerte.':
    'Only listings matching these filters trigger an alert.',
  choisies: 'selected',
  Toutes: 'All',
  'Toutes mes recherches': 'All my searches',
  'Désactivez pour choisir les recherches qui peuvent vous notifier.':
    'Turn off to choose which searches can notify you.',
  Active: 'Active',
  'Ajoutez une recherche pour pouvoir la sélectionner.': 'Add a search to be able to select it.',
  'Fourchette de prix': 'Price range',
  'Prix minimum': 'Minimum price',
  'Prix maximum': 'Maximum price',
  'Mots-clés à inclure': 'Keywords to include',
  'Mots-clés à exclure': 'Keywords to exclude',
  'nike, vintage, cuir': 'nike, vintage, leather',
  'Séparez les mots par des virgules. Au moins un mot doit correspondre.':
    'Separate words with commas. At least one word must match.',
  'enfant, lot, réplique': 'kids, bundle, replica',
  'Une annonce contenant un de ces mots est ignorée.': 'A listing containing one of these words is ignored.',
  'Un accès plein écran, plus rapide, avec son icône sur votre écran d’accueil.':
    'A faster full-screen experience with its icon on your home screen.',
  Installée: 'Installed',
  Disponible: 'Available',
  'Ouvrez ce site dans Safari.': 'Open this site in Safari.',
  'Touchez le bouton Partager en bas de l’écran.': 'Tap the Share button at the bottom of the screen.',
  'Choisissez « Sur l’écran d’accueil » puis « Ajouter ».':
    'Choose “Add to Home Screen”, then “Add”.',
  'Appuyez sur « Installer l’application ».': 'Tap “Install the app”.',
  'Confirmez l’installation dans votre navigateur.': 'Confirm the installation in your browser.',
  'Retrouvez ZNK COP sur votre bureau ou votre écran d’accueil.':
    'Find ZNK COP on your desktop or home screen.',
  'Ouvrir les instructions': 'Open instructions',
  'Installer maintenant': 'Install now',
  'Aucune boutique d’applications : le site s’installe directement depuis votre navigateur.':
    'No app store needed: the site installs straight from your browser.',
  Navigateur: 'Browser',
  'Prête à installer': 'Ready to install',
  'Ouvrez-la depuis votre écran d’accueil.': 'Open it from your home screen.',
  'Installez-la pour un accès en plein écran.': 'Install it for a full-screen experience.',
  Fermer: 'Close',
  'Aperçu des notifications': 'Notification preview',
  'Tout est prêt.': 'Everything is ready.',
  'Vos nouvelles annonces apparaîtront exactement comme ceci.':
    'Your new listings will appear exactly like this.',
  'Cliquez pour ouvrir l’annonce': 'Click to open the listing',
  'Notifications indisponibles': 'Notifications unavailable',
  'Notifications non prises en charge': 'Notifications not supported',
  'Utilisez Chrome, Edge ou Safari récent, de préférence avec l’application installée.':
    'Use a recent Chrome, Edge or Safari, preferably with the app installed.',
  'Connexion sécurisée requise': 'Secure connection required',
  'Les notifications nécessitent HTTPS.': 'Notifications require HTTPS.',
  'Notifications refusées': 'Notifications blocked',
  'Autorisation nécessaire': 'Permission required',
  'Réautorisez les notifications dans les réglages du navigateur pour cet appareil.':
    'Allow notifications again in this device’s browser settings.',
  'Acceptez la demande du navigateur pour recevoir les alertes.':
    'Accept the browser prompt to receive alerts.',
  'Les notifications push ne sont pas encore configurées sur ce serveur.':
    'Push notifications are not configured on this server yet.',
  'Cet appareil recevra les nouvelles annonces selon vos réglages.':
    'This device will receive new listings according to your settings.',
  'Activation impossible': 'Could not enable',
  'Appareils retirés': 'Devices removed',
  'Appareil désactivé': 'Device disabled',
  'Aucun appareil ne recevra plus les notifications système.':
    'No device will receive system notifications anymore.',
  'Cet appareil ne recevra plus les notifications système.':
    'This device will no longer receive system notifications.',
  'Désactivation impossible': 'Could not disable',
  'Test push impossible': 'Push test impossible',
  'Aperçu affiché': 'Preview shown',
  'notification système envoyée': 'system notification sent',
  'notifications système envoyées': 'system notifications sent',
  'Le son, la position et le contenu sont prévisualisés sur cet écran.':
    'Sound, position and content are previewed on this screen.',
  'Application déjà installée': 'App already installed',
  'Ouvrez ZNK COP depuis votre bureau ou la zone de notification Windows.':
    'Open ZNK COP from your desktop or the Windows notification area.',
  'Application Windows': 'Windows app',
  'ZNK COP s’installe sur PC Windows. Sur mobile, continuez avec le site ou ajoutez-le à votre écran d’accueil.':
    'ZNK COP installs on Windows PCs. On mobile, keep using the website or add it to your home screen.',
  'Téléchargement de l’installateur': 'Downloading the installer',
  'ZNK-COP-Setup.exe — ouvrez-le puis suivez l’installation.':
    'ZNK-COP-Setup.exe — open it and follow the installation.',
  'Installation lancée': 'Installation started',
  'ZNK COP rejoint votre écran d’accueil.': 'ZNK COP is joining your home screen.',
  'Installation annulée': 'Installation cancelled',
  'Vous pouvez réessayer plus tard depuis cette page.': 'You can try again later from this page.',
  'Vous pouvez réessayer avec le bouton en haut à droite.':
    'You can try again with the button in the top right.',
  'Installation impossible': 'Installation failed',
  'Installer ZNK COP': 'Install ZNK COP',
  'Télécharger l’app': 'Get the app',
  'Application requise': 'App required',
  'Les notifications sont disponibles uniquement dans l’application installée.':
    'Notifications are only available in the installed app.',
  'Les notifications et leurs réglages sont disponibles uniquement dans l’application installée.':
    'Notifications and their settings are only available in the installed app.',
  'Votre application de bureau est installée. Choisissez comment le bot vous prévient sur ce PC.':
    'Your desktop app is installed. Choose how the bot alerts you on this PC.',
  'Notifications Windows, alertes dans la page, sonorités, position, contenu et recherches : tout se règle ici.':
    'Windows notifications, in-page alerts, sounds, position, content and searches: everything is configured here.',
  'Même fenêtre réduite': 'Even when minimized',
  'Notifications de bureau': 'Desktop notifications',
  'Les alertes s’affichent dans Windows, même fenêtre réduite.':
    'Alerts appear in Windows, even when the window is minimized.',
  'Gérée par l’application Windows.': 'Managed by the Windows app.',
  'Application de bureau installée.': 'Desktop app installed.',
  'Notifications de bureau actives': 'Desktop notifications active',
  'Les alertes s’affichent dans Windows, même quand la fenêtre est réduite dans la barre des tâches.':
    'Alerts appear in Windows even when the window is minimized to the taskbar.',
  'Notifications Windows': 'Windows notifications',
  'Même fenêtre réduite, l’application continue de vous prévenir.':
    'Even when minimized, the app keeps alerting you.',
  'Le son joue dans l’application. Les notifications Windows gardent le son de Windows.':
    'Sound plays in the app. Windows notifications keep the Windows sound.',
  'Les notifications Windows sont activées.': 'Windows notifications are enabled.',
  'Notifications de bureau activées': 'Desktop notifications enabled',
  'ZNK COP — test': 'ZNK COP — test',
  'Notification Windows : tout fonctionne.': 'Windows notification: everything works.',
  'Aperçu affiché et notification Windows envoyée.':
    'Preview shown and Windows notification sent.',
  'Alertes à l’écran': 'On-screen alerts',
  'Surcouche active': 'Overlay active',
  'Surcouche en pause': 'Overlay paused',
  'Surcouche ZNK COP': 'ZNK COP overlay',
  'Surcouche ZNK COP active': 'ZNK COP overlay active',
  'Par-dessus toutes les fenêtres, à la position choisie.':
    'Above every window, at the chosen position.',
  'Alertes par-dessus les fenêtres': 'Alerts above other windows',
  'Les cartes apparaissent au-dessus de vos applications, à la position choisie, sans passer par le centre de notifications Windows.':
    'Cards appear above your apps, at the chosen position, without going through the Windows notification center.',
  'Les alertes s’affichent à la position choisie, par-dessus toutes vos fenêtres, même quand ZNK COP est réduite.':
    'Alerts appear at the chosen position, above all your windows, even when ZNK COP is minimized.',
  'Alertes par-dessus vos fenêtres, sonorités, position, contenu et recherches : tout se règle ici.':
    'Alerts above your windows, sounds, position, content and searches: everything is configured here.',
  'Au-dessus de vos fenêtres': 'Above your windows',
  'Le son joue avec la surcouche ZNK COP, au volume choisi.':
    'Sound plays with the ZNK COP overlay, at the chosen volume.',
  'Son MyInstants': 'MyInstants sound',
  'Son personnalisé MyInstants': 'Custom MyInstants sound',
  'Parcourir MyInstants': 'Browse MyInstants',
  Utiliser: 'Use',
  'Collez un lien MyInstants : le son MP3 est récupéré automatiquement. Laissez vide pour garder la sonorité ci-dessus.':
    'Paste a MyInstants link: the MP3 is fetched automatically. Leave empty to keep the sound style above.',
  'Son MyInstants activé': 'MyInstants sound enabled',
  'Récupération du son MyInstants…': 'Fetching MyInstants sound…',
  'Le son sera joué à chaque alerte.': 'The sound will play on every alert.',
  'Lien MyInstants invalide': 'Invalid MyInstants link',
  'Impossible de récupérer ce son.': 'Could not fetch that sound.',
  'Son personnalisé retiré': 'Custom sound removed',
  'La sonorité choisie sera utilisée.': 'The selected sound style will be used.',
  'Ouvrez MyInstants pour trouver un son, puis collez son lien ici.':
    'Open MyInstants to find a sound, then paste its link here.',
  'Impossible d’ouvrir MyInstants.': 'Could not open MyInstants.',
  'Alertes à l’écran activées': 'On-screen alerts enabled',
  'Les notifications apparaissent par-dessus vos fenêtres, à la position configurée.':
    'Notifications appear above your windows, at the configured position.',
  'Notification de test envoyée sur la surcouche.': 'Test notification sent to the overlay.',
  'Surcouche ZNK COP : tout fonctionne.': 'ZNK COP overlay: everything works.',
  'Aperçu affiché dans la surcouche ZNK COP.': 'Preview shown in the ZNK COP overlay.',
  'Safari : bouton Partager, puis « Sur l’écran d’accueil ».':
    'Safari: Share button, then “Add to Home Screen”.',
  'Navigateur : menu ou icône d’installation, puis « Installer l’application ».':
    'Browser: install menu or icon, then “Install app”.',

  // Theme, consent and UI effects
  'Activer le thème clair': 'Switch to light theme',
  'Activer le thème sombre': 'Switch to dark theme',
  'Préférences enregistrées': 'Preferences saved',
  'Vos choix sont appliqués sur cet appareil.': 'Your choices are applied on this device.',
  'Seul le stockage strictement nécessaire est conservé.': 'Only strictly necessary storage is kept.',
  'Dernière mise à jour': 'Last updated',
  'Aucun choix enregistré pour le moment.': 'No choice saved yet.',
  'Copié': 'Copied',
  'Copie impossible': 'Copy failed',
  'Copiez le texte manuellement.': 'Copy the text manually.',
  'Exemple copié': 'Example copied',
  'Remplacez « nike » par votre recherche.': 'Replace “nike” with your search.',
  'Adresse du site copiée': 'Site address copied',
  'Lien Vinted copié': 'Vinted link copied',
  'Confidentialité / Cookies': 'Privacy / Cookies',
  'CONFIDENTIALITÉ / COOKIES': 'PRIVACY / COOKIES',
  'Vos préférences, votre choix.': 'Your preferences, your choice.',
  "ZNK COP n'utilise aucun cookie publicitaire. Vous choisissez ce que cet appareil mémorise : langue, thème et mode d'affichage.":
    'ZNK COP uses no advertising cookies. You choose what this device remembers: language, theme and listing view.',
  Personnaliser: 'Customise',
  'Tout refuser': 'Refuse all',
  'Tout accepter': 'Accept all',
  'Cookies & confidentialité': 'Cookies & privacy',
  'Choisissez ce que nous mémorisons.': 'Choose what we remember.',
  'Aucun traceur publicitaire. Seulement des préférences utiles, stockées dans votre navigateur.':
    'No advertising trackers. Only useful preferences, stored in your browser.',
  'Strictement nécessaire': 'Strictly necessary',
  'Session de connexion Discord et mémorisation de votre choix de consentement. Toujours actif.':
    'Discord sign-in session and your consent choice. Always on.',
  'Toujours actif': 'Always on',
  Préférences: 'Preferences',
  "Langue de l'interface, thème clair ou sombre et préférences d’alertes.":
    'Interface language, light or dark theme and alert preferences.',
  "Confort d'affichage": 'Display comfort',
  "Mémorise le mode d'affichage des annonces (grille ou flux une par une).":
    'Remembers how listings are shown (grid or one-by-one feed).',
  'Enregistrer mes choix': 'Save my choices',
  Cookies: 'Cookies',
  'Préférences cookies': 'Cookie preferences',
  'Revenir en haut de la page': 'Back to top',
  HAUT: 'TOP',
  'Aller au contenu': 'Skip to content',
  'Sections de la page': 'Page sections',
  'Chiffres clés': 'Key figures',

  // Section headings (split for highlighted accents)
  'Vos recherches,': 'Your searches,',
  "en un coup d'œil.": 'at a glance.',
  'sous contrôle.': 'under control.',
  'Le serveur,': 'The server,',
  'Les trouvailles': 'What your searches',
  'de vos recherches.': 'find.',
  'Chaque trouvaille,': 'Every find,',
  'au bon endroit.': 'in the right place.',
  'Vos alertes,': 'Your alerts,',
  'exactement comme vous voulez.': 'exactly how you want them.',

  // Hold / morphing feedback
  'Maintenez le bouton pour confirmer': 'Hold the button to confirm',
  'Maintenez pour confirmer': 'Hold to confirm',
  'Traitement…': 'Processing…',
  'Relance…': 'Restarting…',
  'Synchronisation…': 'Syncing…',
  Synchronisé: 'Synced',
  Échec: 'Failed',
  'Supprimer définitivement': 'Delete permanently',
  Supprimer: 'Delete',
  Tester: 'Test',
  Scanner: 'Scan',
  Activité: 'Activity',
  Actualiser: 'Refresh',
  Ouvrir: 'Open',
  Prix: 'Price',
  Catégorie: 'Category',
  État: 'Condition',
  Marque: 'Brand',
  Taille: 'Size',
  Couleur: 'Colour',
  'Tout relancer': 'Rescan all',
  'Retirer tous les appareils': 'Remove all devices',
  'Tout voir': 'View all',

  // VIP sync and badges
  'VIP par rôle Discord': 'VIP via Discord role',
  'Synchronisation automatique avec le rôle configuré.': 'Automatic sync with the configured role.',
  'Configurez DISCORD_VIP_ROLE_ID pour activer la synchronisation.':
    'Set DISCORD_VIP_ROLE_ID to enable syncing.',
  ACTIF: 'ACTIVE',
  'NON CONFIGURÉ': 'NOT CONFIGURED',
  'TOKEN MANQUANT': 'TOKEN MISSING',
  'RÔLE À CHOISIR': 'ROLE TO PICK',
  'Inviter le bot': 'Invite the bot',
  'Copier le lien d’invitation': 'Copy invite link',
  'Le lien d’invitation ouvre Discord : choisissez le serveur et autorisez l’ajout du bot.':
    'The invite link opens Discord: pick the server and allow the bot to join.',
  'Ajoutez le bot sur le ou les serveurs où vérifier le rôle VIP. Aucune permission d’administration n’est demandée.':
    'Add the bot to any server where the VIP role should be checked. No administrator permission is requested.',
  'Bot connecté': 'Bot online',
  'Bot configuré · hors ligne': 'Bot configured · offline',
  'Bot non configuré': 'Bot not configured',
  'DISCORD_TOKEN manquant : ajoutez le jeton du bot dans les variables d’environnement puis redémarrez le serveur.':
    'Missing DISCORD_TOKEN: add the bot token to the environment variables and restart the server.',
  'Le bot Discord n’est pas configuré : ajoutez DISCORD_TOKEN dans les variables d’environnement, puis redémarrez le serveur.':
    'The Discord bot is not configured: add DISCORD_TOKEN to the environment variables, then restart the server.',
  'Le bot n’est invité sur aucun serveur pour le moment. Cliquez sur « Inviter le bot », puis sur « Actualiser ».':
    'The bot has not joined any server yet. Click “Invite the bot”, then “Refresh”.',
  'Choisir le serveur à surveiller': 'Choose the server to watch',
  'Cliquez sur le serveur où le rôle VIP doit être vérifié.':
    'Click the server where the VIP role should be checked.',
  'Cliquer sur le rôle VIP': 'Click the VIP role',
  'Les membres qui possèdent ce rôle deviennent VIP automatiquement. Cliquez sur un rôle pour l’enregistrer.':
    'Members with this role become VIP automatically. Click a role to save it.',
  'Choisissez d’abord un serveur ci-dessus : les rôles disponibles s’afficheront ici.':
    'Choose a server above first: available roles will appear here.',
  'Aucun rôle trouvé sur ce serveur.': 'No role found on this server.',
  'Filtrer les rôles…': 'Filter roles…',
  rôles: 'roles',
  'Rôles du serveur': 'Server roles',
  'Aucun rôle ne correspond à cette recherche.': 'No role matches this search.',
  'Rôle géré par Discord': 'Managed by Discord',
  'Rôle du serveur': 'Server role',
  'Rôle VIP': 'VIP role',
  'Serveur surveillé': 'Watched server',
  'Serveur Discord': 'Discord server',
  'Aucun serveur sélectionné': 'No server selected',
  'Aucun rôle sélectionné': 'No role selected',
  'Chargement de la configuration VIP…': 'Loading VIP settings…',
  'Choisissez un serveur et un rôle VIP pour activer la synchronisation.':
    'Choose a server and a VIP role to enable syncing.',
  'Mise à jour instantanée active : le VIP est accordé ou retiré dès que le rôle change.':
    'Instant updates are on: VIP is granted or removed as soon as the role changes.',
  'Mise à jour instantanée inactive : activez « Server Members Intent » dans le portail développeur Discord (Applications → Bot → Privileged Gateway Intents), puis reconnectez le bot.':
    'Instant updates are off: enable “Server Members Intent” in the Discord Developer Portal (Applications → Bot → Privileged Gateway Intents), then reconnect the bot.',
  'Réessayer l’instantané': 'Retry instant updates',
  'Mise à jour instantanée activée': 'Instant updates enabled',
  'Le VIP est accordé ou retiré dès que le rôle Discord change.':
    'VIP is granted or removed as soon as the Discord role changes.',
  'Mise à jour instantanée indisponible': 'Instant updates unavailable',
  'Activez « Server Members Intent » dans le portail développeur Discord, puis réessayez.':
    'Enable “Server Members Intent” in the Discord Developer Portal, then try again.',
  'Reconnexion…': 'Reconnecting…',
  'Reconnexion impossible': 'Reconnection failed',
  'Vérification à chaque connexion et toutes les': 'Checked on every sign-in and every',
  'Activez DISCORD_MEMBER_INTENT pour une mise à jour instantanée.':
    'Enable DISCORD_MEMBER_INTENT for instant updates.',
  'Serveur choisi : cliquez sur le rôle VIP ci-dessous.':
    'Server selected: click the VIP role below.',
  'Invitez le bot, choisissez le serveur puis cliquez sur le rôle qui donne le VIP.':
    'Invite the bot, choose the server, then click the role that grants VIP.',
  'Serveurs Discord indisponibles': 'Discord servers unavailable',
  'Serveurs Discord actualisés': 'Discord servers refreshed',
  'serveur avec le bot': 'server with the bot',
  'serveurs avec le bot': 'servers with the bot',
  'Invitez le bot sur un serveur pour commencer.': 'Invite the bot to a server to get started.',
  'Serveur enregistré': 'Server saved',
  'Cliquez maintenant sur le rôle VIP ci-dessous.': 'Now click the VIP role below.',
  'Choisissez d’abord un serveur': 'Choose a server first',
  'Cliquez sur le serveur à surveiller avant de choisir le rôle VIP.':
    'Click the server to watch before choosing the VIP role.',
  'Rôle VIP enregistré': 'VIP role saved',
  'Les comptes sont resynchronisés automatiquement.': 'Accounts are resynced automatically.',
  'Le rôle VIP est prêt.': 'The VIP role is ready.',
  'Synchronisation VIP indisponible : choisissez un serveur et un rôle VIP dans le panneau admin et configurez DISCORD_TOKEN.':
    'VIP sync unavailable: choose a server and a VIP role in the admin panel and configure DISCORD_TOKEN.',
  'Synchronisation VIP indisponible : configurez DISCORD_VIP_ROLE_ID et DISCORD_TOKEN.':
    'VIP sync unavailable: configure DISCORD_VIP_ROLE_ID and DISCORD_TOKEN.',
  'Rôle(s) surveillé(s)': 'Watched role(s)',
  'Intervalle de synchronisation': 'Sync interval',
  'Toutes les': 'Every',
  'Synchroniser les VIP': 'Sync VIPs',
  'Synchronisation VIP terminée': 'VIP sync complete',
  'Les VIP manuels restent VIP même sans le rôle. Retirer le rôle ne retire que le VIP Discord.':
    'Manual VIPs stay VIP without the role. Removing the role only removes Discord VIP.',
  'Rôle Discord': 'Discord role',
  Manuel: 'Manual',
  'Attribution manuelle': 'Manual grant',
  'VIP manuel': 'Manual VIP',
  'Retirer VIP manuel': 'Remove manual VIP',
  'VIP manuel activé': 'Manual VIP enabled',
  'VIP manuel retiré': 'Manual VIP removed',
  'Statut VIP retiré': 'VIP status removed',
  'Statut VIP activé': 'VIP status enabled',
  'Compte passé en VIP': 'Account upgraded to VIP',
  'Votre rôle Discord vous donne accès aux fonctions VIP.':
    'Your Discord role unlocks VIP features.',
  'Les limites standard s’appliquent à nouveau.': 'Standard limits apply again.',
  'Compte VIP': 'VIP account',
  'VIP · rôle Discord': 'VIP · Discord role',
  'VIP · manuel': 'VIP · manual',
  'VIP · manuel + rôle': 'VIP · manual + role',
  'Recherche mise à jour': 'Search updated',
  'Recherche supprimée': 'Search deleted',
  'Recherche en pause': 'Search paused',
  'Recherche reprise': 'Search resumed',
  'Scan lancé': 'Scan started',
  'Flux actualisé': 'Feed refreshed',
  'Panel actualisé': 'Admin panel refreshed',
  'Statut VIP': 'VIP status',
  'Le statut VIP est invalide.': 'Invalid VIP status.',
  'Accès administrateur requis.': 'Administrator access required.',
  'Accorder manuellement le statut VIP.': 'Grant VIP status manually.',
  'Retirer uniquement le VIP accordé manuellement.': 'Remove only the manually granted VIP.',
  'Ce compte est déjà VIP via son rôle Discord. Ajouter un VIP manuel.':
    'This account is already VIP via its Discord role. Add a manual VIP.',
  'Copier le lien Vinted': 'Copy Vinted link',
  'Copier l’adresse du site': 'Copy site address',
  'Activation…': 'Enabling…',
  'Retrait…': 'Removing…',
  'Envoi…': 'Sending…',
  'Synchronisation impossible': 'Sync failed',
  Désactivées: 'Disabled',
  Page: 'Page',
  'Accès VIP par rôle': 'VIP access by role',
  'Adresse du tableau de bord': 'Dashboard address',
  'Alertes Discord': 'Discord alerts',
  "Centre d'opérations Vinted": 'Vinted operations centre',
  'Chaque recherche Vinted est analysée à son propre rythme.':
    'Every Vinted search is scanned at its own pace.',
  'Détection en continu': 'Continuous detection',
  ENVOYÉ: 'SENT',
  NOUVEAU: 'NEW',
  'Haut de page': 'Back to top',
  'Photo, prix et lien direct, sans doublon ni bruit.':
    'Photo, price and direct link, no duplicates or noise.',
  'Publiée par l’administrateur.': 'Published by the administrator.',
  'Votre grade Discord débloque les limites étendues automatiquement.':
    'Your Discord role automatically unlocks extended limits.',
  'recherches scannées': 'searches scanned',
};

const PATTERNS = [
  // Search activity from the server
  [/^Recherche « (.+) » créée$/, (m, name) => `Search “${name}” created`],
  [/^Recherche « (.+) » mise à jour$/, (m, name) => `Search “${name}” updated`],
  [/^Recherche « (.+) » supprimée$/, (m, name) => `Search “${name}” deleted`],
  [
    /^Indexation initiale de « (.+) » — (\d+) annonces?$/,
    (m, name, count) => `Initial indexing of “${name}” — ${count} ${Number(count) === 1 ? 'listing' : 'listings'}`,
  ],
  [
    /^Indexation initiale de « (.+) » — (\d+) annonces?$/,
    (m, name, count) => `Initial indexing of “${name}” — ${count} listings`,
  ],
  [
    /^Recherche « (.+) » prête, aucune annonce pour le moment$/,
    (m, name) => `Search “${name}” ready, no listings yet`,
  ],
  [
    /^(\d+) nouvelle(?:s)? annonce(?:s)? sur « (.+) »$/,
    (m, count, name) => `${count} new ${Number(count) === 1 ? 'listing' : 'listings'} on “${name}”`,
  ],
  [
    /^(\d+) annonce(?:s)? plus ancienne(?:s)? que (.+) ignorée(?:s)? sur « (.+) »$/,
    (m, count, age, name) =>
      `${count} ${Number(count) === 1 ? 'listing' : 'listings'} older than ${age} ignored on “${name}”`,
  ],
  [
    /^(\d+) annonce(?:s)? exclue(?:s)? par les types bannis sur « (.+) »$/,
    (m, count, name) =>
      `${count} ${Number(count) === 1 ? 'listing' : 'listings'} excluded by banned types on “${name}”`,
  ],
  [
    /^(\d+) lien(?:s)? en erreur sur « (.+) » : (.+)$/,
    (m, count, name, details) =>
      `${count} ${Number(count) === 1 ? 'link' : 'links'} failed on “${name}”: ${translateCore(details)}`,
  ],
  [/^Erreur de scan pour « (.+) » : (.+)$/, (m, name, details) => `Scan error for “${name}”: ${translateCore(details)}`],
  [/^VIP activé pour (.+)$/, (m, name) => `VIP enabled for ${name}`],
  [/^VIP retiré pour (.+)$/, (m, name) => `VIP removed from ${name}`],

  // Counts and plurals
  [/^([\d\s.,]+) annonces?$/i, (m, count) => `${count} ${count.trim() === '1' ? 'listing' : 'listings'}`],
  [/^([\d\s.,]+) recherches?$/i, (m, count) => `${count} ${count.trim() === '1' ? 'search' : 'searches'}`],
  [/^([\d\s.,]+) notifications?$/i, (m, count) => `${count} ${count.trim() === '1' ? 'notification' : 'notifications'}`],
  [/^([\d\s.,]+) liens?$/i, (m, count) => `${count} ${count.trim() === '1' ? 'link' : 'links'}`],
  [/^([\d\s.,]+) comptes?$/i, (m, count) => `${count} ${count.trim() === '1' ? 'account' : 'accounts'}`],
  [/^([\d\s.,]+) échecs?$/i, (m, count) => `${count} ${count.trim() === '1' ? 'failure' : 'failures'}`],
  [/^([\d\s.,]+) erreurs?$/i, (m, count) => `${count} ${count.trim() === '1' ? 'error' : 'errors'}`],
  [/^([\d\s.,]+) sélectionnés?$/i, (m, count) => `${count} selected`],
  [/^([\d\s.,]+) choisies$/i, (m, count) => `${count} selected`],
  [/^([\d\s.,]+) appareils?$/i, (m, count) => `${count} ${count.trim() === '1' ? 'device' : 'devices'}`],
  [/^([\d\s.,]+) options?$/i, (m, count) => `${count} ${count.trim() === '1' ? 'option' : 'options'}`],
  [/^([\d\s.,]+) comptes? enregistrés?$/i, (m, count) => `${count} ${count.trim() === '1' ? 'account' : 'accounts'} registered`],
  [
    /^([\d\s.,]+) fonctionnalités? réservées? aux VIP$/i,
    (m, count) => `${count} ${count.trim() === '1' ? 'feature' : 'features'} restricted to VIPs`,
  ],
  [/^([\d\s.,]+) en file d'envoi$/i, (m, count) => `${count} queued`],
  [/^([\d\s.,]+) en attente$/i, (m, count) => `${count} pending`],
  [
    /^([\d\s.,]+) notifications? en attente$/i,
    (m, count) => `${count} ${count.trim() === '1' ? 'notification' : 'notifications'} pending`,
  ],
  [/^([\d\s.,]+) en file$/i, (m, count) => `${count} queued`],
  [/^\+([\d\s.,]+) depuis minuit$/i, (m, count) => `+${count} since midnight`],
  [/^Âge max (.+)$/, (m, value) => `Max age ${translateCore(value)}`],
  [/^([\d\s.,]+) au total$/, (m, count) => `${count} total`],
  [
    /^([\d\s.,]+) recherches? à vérifier$/,
    (m, count) => `${count} ${count.trim() === '1' ? 'search' : 'searches'} to check`,
  ],
  [
    /^([\d\s.,]+) webhooks? actifs?$/,
    (m, count) => `${count} active ${count.trim() === '1' ? 'webhook' : 'webhooks'}`,
  ],
  [
    /^([\d\s.,]+) recherches? suivie(?:s)?$/,
    (m, count) => `${count} ${count.trim() === '1' ? 'search' : 'searches'} followed`,
  ],
  [
    /^([\d\s.,]+) recherches? reliées? à Discord$/,
    (m, count) => `${count} ${count.trim() === '1' ? 'search' : 'searches'} connected to Discord`,
  ],
  [
    /^([\d\s.,]+) recherches? en erreur$/,
    (m, count) => `${count} ${count.trim() === '1' ? 'search' : 'searches'} in error`,
  ],
  [/^([\d\s.,]+) RÉGLAGES$/, (m, count) => `${count} SETTINGS`],
  [/^([\d\s.,]+) PUBLIQUES$/, (m, count) => `${count} PUBLIC`],
  [/^Dernière sauvegarde (.+)$/, (m, value) => `Last backup ${translateCore(value)}`],
  [/^Restauré (.+)$/, (m, value) => `Restored ${translateCore(value)}`],
  [/^Compte créé (.+)$/, (m, value) => `Account created ${translateCore(value)}`],
  [/^Dernière connexion (.+)$/, (m, value) => `Last sign-in ${translateCore(value)}`],
  [
    /^Webhook configuré \((.+)\) — laisser vide pour conserver$/,
    (m, hint) => `Webhook configured (${hint}) — leave empty to keep`,
  ],
  [/^Lien (\d+) : (.+)$/, (m, index, message) => `Link ${index}: ${translateCore(message)}`],
  [
    /^« (.+) » et ses annonces seront retirées des recherches\. Cette action est définitive\.$/,
    (m, name) => `“${name}” and its listings will be removed from your searches. This action is permanent.`,
  ],
  [
    /^(.+) — Vinted a peut-être limité la requête\. La recherche réessaiera automatiquement\.$/,
    (m, names) => `${names} — Vinted may have rate-limited the request. The search will retry automatically.`,
  ],
  [
    /^Les (\d+) dernières notifications traitées$/,
    (m, count) => `The latest ${count} notifications processed`,
  ],
  [
    /^([\d\s.,]+) recherches? actives? analyse(?:nt)? Vinted en continu\. Chaque nouveauté atterrit ici, puis dans votre Discord\.$/,
    (m, count) =>
      `${count} active ${count.trim() === '1' ? 'search is' : 'searches are'} scanning Vinted continuously. Every new listing lands here, then in your Discord.`,
  ],
  [
    /^([\d\s.,]+) recherches? analyse(?:nt)? Vinted en continu\.$/,
    (m, count) => `${count} ${count.trim() === '1' ? 'search is' : 'searches are'} scanning Vinted continuously.`,
  ],
  [
    /^([\d\s.,]+) recherches? en erreur\. La recherche réessaiera automatiquement\.$/,
    (m, count) => `${count} ${count.trim() === '1' ? 'search is' : 'searches are'} in error. The search will retry automatically.`,
  ],
  [
    /^([\d\s.,]+) recherches? en cours d'analyse\.$/,
    (m, count) => `${count} ${count.trim() === '1' ? 'search is' : 'searches are'} being scanned.`,
  ],
  [
    /^([\d\s.,]+) membres · ([\d\s.,]+) boosts? · ([\d\s.,]+) salons$/,
    (m, members, boosts, channels) => `${members} members · ${boosts} boosts · ${channels} channels`,
  ],
  [
    /^([\d\s.,]+) liens? · ([\d\s.,]+) recherches$/,
    (m, links, searches) => `${links} links · ${searches} searches`,
  ],
  [
    /^([\d\s.,]+) admin(?:s)? · ([\d\s.,]+) VIP$/,
    (m, admins, vip) => `${admins} admins · ${vip} VIP`,
  ],
  [
    /^([\d\s.,]+) liens? suivis?$/,
    (m, count) => `${count} ${count.trim() === '1' ? 'link' : 'links'} tracked`,
  ],
  [
    /^([\d\s.,]+) (?:annonce|annonces) — (\d{4}-\d{2}-\d{2})$/,
    (m, count, date) => `${count} ${Number(count) === 1 ? 'listing' : 'listings'} — ${date}`,
  ],

  [
    /^([\d\s.,]+) notifications? depuis le lancement$/i,
    (m, count) => `${count} ${count.trim() === '1' ? 'notification' : 'notifications'} since launch`,
  ],
  [
    /^([\d\s.,]+) en file d'envoi$/i,
    (m, count) => `${count} queued for delivery`,
  ],
  [
    /^([\d\s.,]+) en file · ([\d\s.,]+) échecs?$/i,
    (m, queued, failed) =>
      `${queued} queued · ${failed} ${failed.trim() === '1' ? 'failure' : 'failures'}`,
  ],
  [
    /^([\d\s.,]+) échecs? · ([\d\s.,]+) au total$/i,
    (m, failed, total) =>
      `${failed} ${failed.trim() === '1' ? 'failure' : 'failures'} · ${total} total`,
  ],
  [/^Dernière analyse (.+)$/, (m, value) => `Last scan ${translateCore(value)}`],
  [/^Size (\d+) ans(.*)$/i, (m, count, suffix) => `Size ${count} years${suffix}`],
  [/^Size (\d+) mois(.*)$/i, (m, count, suffix) => `Size ${count} months${suffix}`],
  [/^(\d+) ans(.*)$/i, (m, count, suffix) => `${count} years${suffix}`],
  [/^(\d+) mois(.*)$/i, (m, count, suffix) => `${count} months${suffix}`],
  [
    /^(\d+) nouvelles annonces captées$/,
    (m, count) => `${count} new listings captured`,
  ],
  [/^(\d+) nouvelle annonce captée$/, (m, count) => `${count} new listing captured`],
  [
    /^(\d+) recherche(s?) reprogrammée(s?)\. Le scan démarre immédiatement\.$/,
    (m, count, plural) =>
      `${count} search${plural ? 'es' : ''} rescheduled. Scanning starts immediately.`,
  ],

  // Relative time and countdowns
  [/^il y a (\d+) min$/, (m, value) => `${value} min ago`],
  [/^il y a (\d+) h$/, (m, value) => `${value} h ago`],
  [/^il y a (\d+) j$/, (m, value) => `${value} d ago`],
  [/^Dans (\d+) s$/, (m, value) => `In ${value}s`],
  [/^Dans (\d+) min$/, (m, value) => `In ${value} min`],
  [/^Dans (\d+) h$/, (m, value) => `In ${value} h`],
  [/^(\d+) h (\d+) min$/, (m, hours, minutes) => `${hours} h ${minutes} min`],
  [/^(\d+) j$/, (m, value) => `${value} d`],
  [/^(\d+) min$/, (m, value) => `${value} min`],
  [/^(\d+) s$/, (m, value) => `${value}s`],

  [/^Rechercher dans (.+)$/, (m, label) => `Search in ${translateCore(label)}`],
  [/^(.+) sélectionné(?:s)?$/, (m, count) => `${count} selected`],
];

function normalizeKey(value) {
  return String(value || '').replace(/[’‘]/g, "'");
}

const NORMALIZED_DICTIONARY = new Map(
  Object.entries(FR_TO_EN).map(([fr, en]) => [normalizeKey(fr), en]),
);

const storage = {
  get() {
    try {
      const consent = readConsent();
      if (consent && !consent.preferences) return null;
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  },
  set(value) {
    try {
      if (!hasConsent('preferences')) return;
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      /* ignore */
    }
  },
};

let language = SUPPORTED.has(storage.get()) ? storage.get() : 'en';

const textOriginals = new Map();
const attributeOriginals = new Map();
let observer = null;

export function getLanguage() {
  return language;
}

export function isEnglish() {
  return language === 'en';
}

export function locale() {
  return language === 'en' ? 'en-GB' : 'fr-FR';
}

function translateCore(text) {
  const search = String(text ?? '').replace(/\s+/g, ' ').trim();
  const exact = NORMALIZED_DICTIONARY.get(normalizeKey(search));
  if (exact !== undefined) return exact;
  for (const [pattern, replacement] of PATTERNS) {
    const match = pattern.exec(search);
    if (match) {
      try {
        return replacement(...match);
      } catch {
        return text;
      }
    }
  }
  return text;
}

export function t(value) {
  const text = String(value ?? '');
  if (!text || language === 'fr') return text;
  return translateCore(text);
}

function translateText(raw) {
  const leading = raw.match(/^\s*/)?.[0] || '';
  const trailing = raw.match(/\s*$/)?.[0] || '';
  const core = raw.slice(leading.length, raw.length - trailing.length);
  if (!core) return raw;
  const translated = translateCore(core);
  return translated === core ? raw : `${leading}${translated}${trailing}`;
}

function shouldSkip(node) {
  const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  if (!element) return true;
  return Boolean(
    element.closest(
      'script, style, svg, code, pre, textarea, [data-i18n-skip], [contenteditable="true"]',
    ),
  );
}

function translateNode(node) {
  if (!node || shouldSkip(node)) return;
  if (node.nodeType === Node.TEXT_NODE) {
    const current = node.data;
    if (!current.trim()) return;
    const translated = translateText(current);
    if (translated === current) return;
    textOriginals.set(node, current);
    node.data = translated;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;

  for (const attribute of ['placeholder', 'title', 'aria-label']) {
    const current = node.getAttribute(attribute);
    if (!current) continue;
    const translated = translateText(current);
    if (translated === current) continue;
    let original = attributeOriginals.get(node);
    if (!original) {
      original = new Map();
      attributeOriginals.set(node, original);
    }
    original.set(attribute, current);
    node.setAttribute(attribute, translated);
  }

  for (const child of node.childNodes) translateNode(child);
}

export function applyTranslations(root = document.body) {
  if (language !== 'en' || !root) return;
  if (root.nodeType === Node.TEXT_NODE) {
    translateNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  if (root === document.body) {
    translateNode(document.documentElement);
    return;
  }
  translateNode(root);
}

function restoreFrench() {
  for (const [node, original] of textOriginals) {
    if (!node.isConnected) {
      textOriginals.delete(node);
      continue;
    }
    node.data = original;
  }
  for (const [node, original] of attributeOriginals) {
    if (!node.isConnected) {
      attributeOriginals.delete(node);
      continue;
    }
    for (const [attribute, value] of original) node.setAttribute(attribute, value);
  }
}

export function setLanguage(next) {
  const target = SUPPORTED.has(next) ? next : 'en';
  if (target === language) return;
  language = target;
  storage.set(target);
  document.documentElement.lang = target;
  if (target === 'fr') {
    restoreFrench();
  } else {
    applyTranslations(document.body);
  }
  updateLanguageToggle();
  updateDocumentMeta();
  document.dispatchEvent(new CustomEvent('znk:language', { detail: { language: target } }));
}

export function updateLanguageToggle() {
  const button = document.querySelector('#lang-toggle');
  if (!button) return;
  const target = language === 'en' ? 'fr' : 'en';
  button.dataset.targetLanguage = target;
  button.setAttribute(
    'aria-label',
    language === 'en' ? 'Switch to French' : 'Passer en anglais',
  );
  button.setAttribute(
    'title',
    language === 'en' ? 'Switch to French' : 'Passer en anglais',
  );
  const label = button.querySelector('#lang-toggle-label');
  if (label) label.textContent = language === 'en' ? 'FR' : 'EN';
}

function updateDocumentMeta() {
  const description = document.querySelector('meta[name="description"]');
  if (!description) return;
  description.setAttribute(
    'content',
    language === 'en'
      ? 'ZNK COP — your Vinted searches. Get every new listing on Discord.'
      : 'ZNK COP — vos recherches Vinted. Recevez chaque nouvelle annonce sur Discord.',
  );
}

export function toggleLanguage() {
  setLanguage(language === 'en' ? 'fr' : 'en');
}

function startObserver() {
  if (observer || typeof MutationObserver === 'undefined') return;
  observer = new MutationObserver((mutations) => {
    if (language !== 'en') return;
    for (const mutation of mutations) {
      if (mutation.type === 'characterData') {
        translateNode(mutation.target);
      } else if (mutation.type === 'attributes') {
        translateNode(mutation.target);
      } else {
        mutation.addedNodes.forEach((node) => translateNode(node));
      }
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['placeholder', 'title', 'aria-label'],
  });
}

export function initI18n() {
  document.documentElement.lang = language;
  applyTranslations(document.body);
  updateLanguageToggle();
  updateDocumentMeta();
  startObserver();
  document.addEventListener('click', (event) => {
    if (event.target.closest('#lang-toggle')) {
      event.preventDefault();
      toggleLanguage();
    }
  });
  document.addEventListener('znk:language', () => {
    applyTranslations(document.body);
  });
}
