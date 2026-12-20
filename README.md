# ZNK COP — Recherches Vinted & notifications Discord

ZNK COP analyse en continu des recherches, dressings et pages de marque Vinted. Chaque nouvelle annonce est indexée dans un dashboard sombre, puis envoyée automatiquement sur Discord avec sa photo, son prix et un lien direct.

> Projet indépendant, sans affiliation avec Vinted. Utilisez des fréquences raisonnables pour respecter le service.

## Fonctionnalités

- **Recherches illimitées** : URL de recherche, dressing (`/member/...`) ou marque (`/brand/...`), avec plusieurs liens Vinted par recherche.
- **Scan continu** : délai libre saisi au clavier entre 5 et 3600 secondes, ou préréglages de 5 secondes à 30 minutes, avec mise en pause, scan manuel et réessai automatique.
- **Détection sans doublons** : chaque annonce est mémorisée par son identifiant Vinted, y compris lorsqu'elle apparaît sur plusieurs liens d'une même recherche.
- **Scan initial silencieux** : les annonces déjà en ligne servent de référence et ne déclenchent aucune notification.
- **Seulement les nouvelles** : chaque annonce détectée après le scan initial est envoyée immédiatement. Un âge maximum (1 h, 6 h, 24 h, 3 j, 7 j ou 30 j) peut aussi être imposé ; les annonces trop anciennes restent visibles dans le dashboard mais ne sont pas envoyées sur Discord.
- **Notifications Discord** : webhook par recherche, avec aperçu photo, marque, taille, état, prix et boutons « Voir l'annonce » et « Ouvrir ZNK COP ».
- **Message personnalisable** : l'administrateur modifie le contenu, l'auteur, le titre, la description, le pied de page, les deux boutons, la couleur et la photo depuis `/admin`, avec des variables entre accolades. Chaque bouton du webhook peut être activé ou désactivé séparément.
- **Comptes Discord** : connexion OAuth2 (`identify` + `guilds.join`). Chaque compte ne voit et ne gère que ses propres recherches ; l'administrateur voit tout.
- **Ajout automatique au serveur** : chaque connexion Discord ajoute le compte au serveur `DISCORD_GUILD_ID`. La commande `/add` reste disponible pour rattraper les comptes existants.
- **VIP automatique par rôle Discord** : les membres du serveur officiel qui possèdent le rôle configuré par `DISCORD_VIP_ROLE_ID` deviennent VIP automatiquement (à la connexion, toutes les 5 minutes et instantanément quand le rôle change avec l'intent `GuildMembers`). Retirer le rôle retire le VIP accordé par le rôle, sans toucher aux attributions manuelles de l'administrateur.
- **Niveaux d'accès et panel admin** : statistiques serveur, liste et recherche des comptes, attribution ou retrait du VIP (avec origine manuelle ou rôle Discord), synchronisation manuelle des rôles VIP et choix du niveau **Libre**, **VIP** ou **Admin uniquement** pour chaque fonctionnalité. L'état Discord et Supabase reste visible.
- **Persistance Supabase** : les comptes, recherches, annonces, favoris, abonnements push, préférences de notification, livraisons et réglages sont sauvegardés dans une table Supabase et restaurés après un redéploiement.
- **Bot Discord facultatif** : commandes `/znk add`, `feeds`, `remove`, `latest`, `scan`, `status`, et notifications dans un salon.
- **Dashboard complet** : vue d'ensemble, flux d'annonces filtrable/triable, gestion des recherches, journal des envois, statistiques 7 jours, activité en temps réel (SSE). Chaque carte d'annonce indique depuis combien de temps elle a été reçue sur ZNK COP. Les nouvelles annonces arrivent **une par une en direct**, sans rechargement global ni rafraîchissement périodique de la liste, et les photos en échec sont retentées sans recharger la page. Le mode **une par une** affiche les annonces en colonne verticale, permet de choisir un type et se met à jour automatiquement, sans bouton à cliquer.
- **Favoris d'annonces** : un cœur sur chaque carte enregistre l'annonce dans la page **Favoris**, avec son compteur dans la navigation. Les favoris sont personnels, conservés dans Supabase et restent consultables même après la suppression de la recherche d'origine.
- **Application de bureau Windows** : un bouton **Télécharger l'app** en haut à droite télécharge l'installateur `ZNK-COP-Setup.exe`. ZNK COP s'installe comme une vraie application Windows (Electron), avec sa propre fenêtre, son icône d'application, son raccourci bureau et sa zone de notification. La fenêtre arbore une barre de titre ZNK COP entièrement personnalisée, sans barre native Windows, avec les boutons réduire, agrandir et fermer intégrés, ainsi qu'un contour violet discret. Une version portable est aussi publiée.
- **Notifications personnalisables, uniquement dans l'application** : les réglages se trouvent derrière l'icône curseurs de la barre supérieure (ou le menu de la zone de notification). Ils couvrent les notifications Windows natives (même fenêtre réduite), les alertes dans la page, six sonorités avec volume, la position et la durée d'affichage, le contenu (photo, prix, marque, recherche, temps), l'ouverture Vinted, les recherches autorisées, les prix, les mots-clés inclus/exclus et les heures calmes. Le site dans un navigateur n'affiche aucune notification et aucun onglet Application.
- **Web Push conservé en secours** : les anciennes installations PWA et les appareils mobiles peuvent toujours recevoir les alertes via le service worker, avec des abonnements privés liés au compte, des clés VAPID générées automatiquement et des filtres appliqués côté serveur.
- **Filtres façon Vinted** : catégorie, état, marque, taille, couleur et prix, en multi-sélection avec compteurs et recherche dans les listes. Les facettes sont alimentées par les annonces réellement captées ; la recherche libre, le filtre par recherche et le tri restent disponibles.
- **Types d'objets exclus par recherche** : bannissez des types (chaussures, bas, sacs…) pour un lien donné. Les annonces correspondantes sont écartées avant l'enregistrement : elles n'apparaissent ni sur le site ni dans les webhooks.
- **Recherches publiques** : un onglet dédié rassemble les recherches publiées par l'administrateur. Un clic sur une recherche ouvre directement ses annonces dans le flux, avec une bannière pour consulter les détails, l'ajouter à ses recherches sous forme de copie personnelle, puis la modifier librement avec ses propres filtres, son délai et son webhook.
- **Import / export des recherches** : téléchargez toutes vos recherches ou une seule dans un fichier JSON, puis importez un fichier partagé pour recréer les recherches sur un autre compte. Les webhooks et salons Discord ne sont jamais inclus dans le fichier.
- **Filtres par recherche** : mots-clés inclus/exclus et fourchette de prix.
- **Interface bilingue** : anglais par défaut, bascule FR/EN avec préférence mémorisée dans le navigateur. Les pages `/recherches` et `/notifications` remplacent les anciennes routes `/surveillances` et `/alertes`, qui redirigent automatiquement.
- **Sécurité** : sessions signées, OAuth Discord, en-tête anti-CSRF, limitation de débit, webhooks masqués dans l'API, CSP stricte, clé Supabase exclusivement côté serveur.

## Stack

- Node.js **24** (module natif `node:sqlite`)
- Express 5, Cheerio, Discord.js, Helmet, compression
- Frontend autonome en HTML/CSS/JS (aucun build, aucune dépendance front)
- SQLite en fichier local ou volume persistant
- Supabase (PostgREST + JSONB) pour la sauvegarde distante
- Electron 45 + electron-builder pour l'application Windows

## Démarrage local

```bash
npm install
cp .env.example .env
npm start
```

Ouvrir **http://localhost:3000**.

La connexion se fait **uniquement avec Discord**. Sans `DISCORD_CLIENT_ID` et `DISCORD_CLIENT_SECRET`, l'accès reste verrouillé : aucun mot de passe ni mode ouvert n'est proposé. Configurez Discord OAuth ci-dessous avant d'ouvrir le dashboard.

```bash
npm run dev   # rechargement automatique
npm test      # tests du parseur, des filtres, des comptes et de la persistance
```

## Variables d'environnement

| Variable | Obligatoire | Rôle |
| --- | --- | --- |
| `PORT` | Non | Port HTTP. Railway le fournit automatiquement. |
| `PUBLIC_URL` | Recommandé | URL publique complète, utilisée dans les boutons Discord et l'URL OAuth. Détectée automatiquement sur Railway via `RAILWAY_PUBLIC_DOMAIN` si elle est absente. Une valeur `localhost` est ignorée en production : les liens Discord utilisent toujours l'URL publique. |
| `DATA_DIR` | Recommandé | Dossier SQLite. Sur Railway : `/data` avec un volume. |
| `SESSION_SECRET` | Recommandé | Signature des sessions et chiffrement des jetons OAuth. Gardez-le stable. |
| `DISCORD_CLIENT_ID` | OAuth/bot | Identifiant de l'application Discord (OAuth et bot). |
| `DISCORD_CLIENT_SECRET` | OAuth | Secret OAuth2 de l'application Discord. |
| `DISCORD_REDIRECT_URI` | Non | URL de retour OAuth. Par défaut `${PUBLIC_URL}/api/auth/discord/callback`. |
| `ADMIN_DISCORD` | OAuth | ID Discord et/ou pseudo `@` de l'administrateur, séparés par des virgules. |
| `ADMIN_DISCORD_ID` | Non | Alias de `ADMIN_DISCORD`. |
| `SUPABASE_URL` | Non | URL du projet Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Non | Clé **secret** (`sb_secret_...`) ou ancienne clé `service_role` (jamais exposée au frontend). Alias : `SUPABASE_SECRET_KEY`. |
| `SUPABASE_STATE_TABLE` | Non | Nom de la table d'état, `znk_state` par défaut. |
| `NODE_ENV` | Non | `production` en ligne. |
| `SCAN_CONCURRENCY` | Non | Scans simultanés (1 à 5, défaut 2). |
| `DEFAULT_INTERVAL_SECONDS` | Non | Fréquence par défaut (5 à 3600, défaut 5). |
| `MAX_MONITOR_LINKS` | Non | Nombre maximal de liens par recherche (défaut 10, plafond 100). |
| `DISCORD_TOKEN` | Non | Active le bot Discord et l'ajout automatique au serveur. Requis pour le VIP automatique par rôle Discord. |
| `DISCORD_GUILD_ID` | Recommandé | Serveur cible : enregistrement des commandes, ajout automatique des comptes après connexion et vérification du rôle VIP. S'il est absent, le premier serveur du bot est utilisé. |
| `DISCORD_VIP_ROLE_ID` | Non | Un ou plusieurs IDs (ou noms) de rôles Discord séparés par des virgules qui donnent automatiquement le statut VIP aux membres du serveur officiel. |
| `DISCORD_VIP_SYNC_SECONDS` | Non | Intervalle de la synchronisation périodique des rôles VIP (30 à 3600, défaut 300). |
| `DISCORD_MEMBER_INTENT` | Non | `true` active l'intent privilégié `GuildMembers` pour une mise à jour VIP instantanée quand un rôle est ajouté ou retiré (à activer aussi dans le portail développeur Discord). |
| `VINTED_COOKIE` | Non | Cookie Vinted si une session est nécessaire. |
| `VINTED_USER_AGENT` | Non | User-Agent HTTP personnalisé. |

Les webhooks Discord se configurent **par recherche**, directement dans le dashboard : Paramètres du salon → Intégrations → Webhooks → Nouveau webhook.

## Comptes Discord, VIP et panel admin

1. Créez une application sur le [portail développeur Discord](https://discord.com/developers/applications).
2. Dans **OAuth2 → General**, ajoutez l'URL de retour :
   `https://votre-domaine/api/auth/discord/callback`
   (en local : `http://localhost:3000/api/auth/discord/callback`).
3. Renseignez `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`, `ADMIN_DISCORD`, ainsi que `DISCORD_TOKEN` et `DISCORD_GUILD_ID` pour l'ajout automatique au serveur.
4. Redémarrez ZNK COP et connectez-vous avec **Continuer avec Discord**.
5. Le premier compte administrateur revendique automatiquement les recherches historiques sans propriétaire.

La connexion demande les portées `identify` et `guilds.join`. À chaque connexion, ZNK COP ajoute automatiquement le compte au serveur défini par `DISCORD_GUILD_ID` (le bot doit y être présent avec la permission **Créer une invitation**). Si `DISCORD_GUILD_ID` est absent, le premier serveur du bot est utilisé : vérifiez que le bot n'est présent que dans le serveur officiel. Discord ignore silencieusement les membres déjà présents. Les comptes créés avant cette version doivent se reconnecter une fois pour accorder la nouvelle portée. Les jetons OAuth sont stockés chiffrés ; gardez `SESSION_SECRET` stable pour qu'ils restent lisibles après un redémarrage. La commande `/add` reste disponible pour rattraper les comptes existants.

`ADMIN_DISCORD` accepte un ID Discord (recommandé) ou un pseudo avec `@`, et plusieurs valeurs séparées par des virgules :

```env
ADMIN_DISCORD=123456789012345678,@monpseudo
```

Le panel **`/admin`** est réservé à cet administrateur. Il affiche les statistiques du serveur, tous les comptes Discord, une recherche par pseudo ou ID, et un bouton **Passer VIP / Retirer VIP**. Le bouton **Relancer toutes les recherches** reprogramme immédiatement toutes les recherches actives, sans supprimer l'historique ni les réglages. Il permet aussi de choisir le niveau d'accès de chaque fonctionnalité : **Libre**, **VIP** ou **Admin**.

### VIP automatique via un rôle Discord

Le plus simple est de tout configurer depuis le panel **`/admin`**, section **VIP par rôle Discord** :

1. Renseignez `DISCORD_TOKEN` et `DISCORD_CLIENT_ID` dans les variables d'environnement, puis redémarrez le bot.
2. Dans le panel admin, cliquez sur **Inviter le bot** : choisissez le serveur Discord où le bot doit être ajouté (à refaire uniquement quand vous voulez l'inviter sur un nouveau serveur).
3. Cliquez sur **Actualiser** : la liste des serveurs où le bot est présent apparaît. Cliquez sur le serveur à surveiller.
4. La liste des rôles de ce serveur s'affiche en dessous : cliquez sur le rôle qui donne le statut VIP. Le choix est enregistré immédiatement et les comptes sont resynchronisés.

```env
DISCORD_TOKEN=votre-token-bot
DISCORD_CLIENT_ID=123456789012345678
# Facultatif : mise à jour instantanée lors d'un changement de rôle
DISCORD_MEMBER_INTENT=true
```

- Le serveur et le rôle choisis dans le panel sont enregistrés en base (table `settings`) et priment sur les variables d'environnement.
- Les variables `DISCORD_GUILD_ID` et `DISCORD_VIP_ROLE_ID` (plusieurs IDs et/ou noms séparés par des virgules) restent utilisées comme solution de secours si aucun choix n'a été fait dans le panel admin.
- La vérification a lieu à chaque connexion Discord, périodiquement (par défaut toutes les 5 minutes) et, si `DISCORD_MEMBER_INTENT=true` **et** que l'intent privilégié **Server Members Intent** est activé dans le portail développeur Discord (onglet Bot), instantanément à l'ajout ou au retrait du rôle.
- Le lien **Inviter le bot** demande les permissions de lecture des salons et d'envoi de messages (aucune permission d'administration) ; le bot lit les rôles et les membres avec son jeton.
- Le panel admin permet aussi de lancer une synchronisation manuelle (**Synchroniser les VIP**) et indique l'origine du statut de chaque compte : **manuel**, **rôle Discord** ou les deux.
- Retirer le rôle Discord retire le VIP accordé par le rôle, mais ne retire jamais un VIP attribué manuellement par l'administrateur. Inversement, retirer manuellement le VIP ne retire pas le VIP issu du rôle tant que le membre possède encore le rôle.
- Sans l'intent `GuildMembers`, la synchronisation périodique et la vérification à la connexion continuent de fonctionner ; seul le changement de rôle n'est pas instantané.
- Changer de serveur dans le panel réinitialise le rôle : il faut cliquer sur le nouveau rôle VIP, puis la synchronisation met à jour les comptes (les anciens détenteurs perdent le VIP Discord s'ils n'ont pas le nouveau rôle).

Par défaut, le scan instantané (5 s), le scan 1 minute, le scan 2 minutes et les liens multiples sont réservés aux VIP. Toutes les autres fonctionnalités sont libres. Le niveau **Admin** réserve une fonctionnalité au seul compte administrateur, y compris face aux comptes VIP. Les comptes standards peuvent conserver une recherche existante mais ne peuvent pas choisir une fréquence verrouillée. Le délai de scan personnalisé est libre entre 5 et 3600 secondes et suit le palier du plus grand préréglage inférieur ou égal (par exemple 42 s dépend du palier 5 s).

Chaque rang dispose aussi d'un quota de **recherches** et de **URLs par recherche** : par défaut 5 recherches et 1 URL pour un compte Libre, 50 recherches et 10 URLs pour un compte VIP, 1000 recherches et 100 URLs pour l'administrateur. Ces valeurs par défaut se règlent avec `FREE_MAX_MONITORS`, `VIP_MAX_MONITORS`, `ADMIN_MAX_MONITORS`, `FREE_MAX_MONITOR_LINKS`, `VIP_MAX_MONITOR_LINKS` et `ADMIN_MAX_MONITOR_LINKS`, puis se modifient directement dans le panel admin, section **Quotas par grade**. Les nouveaux quotas sont enregistrés dans les réglages et appliqués immédiatement. Le plafond technique est de **100 URLs par recherche** ; un grade peut donc être réglé jusqu'à 100. Une même URL Vinted peut être utilisée dans plusieurs recherches : par exemple « Stone Island 50 € » et « Stone Island 100 € » avec des filtres de prix différents. Il suffit de rester dans le quota de recherches du compte.

Les recherches sont rattachées à leur propriétaire. Un compte standard ne voit que ses recherches, ses annonces et son activité. L'administrateur voit l'ensemble du serveur.

Chaque carte d'annonce possède un bouton **cœur** pour l'ajouter aux **Favoris**. La page `/favoris` rassemble ces annonces pour le compte connecté, avec le compteur dans la navigation. Un favori est un instantané personnel : il conserve le titre, le prix, la photo, l'URL Vinted et le nom de la recherche d'origine, et reste disponible même si cette recherche est supprimée ou si l'annonce sort de la rétention habituelle. Deux comptes ont des favoris indépendants.

### Application de bureau et notifications

Le bouton **Télécharger l'app** en haut à droite télécharge l'installateur Windows `ZNK-COP-Setup.exe`. L'application de bureau (Electron) s'installe en un clic dans le profil de l'utilisateur, crée un raccourci sur le bureau et dans le menu Démarrer, puis s'ouvre dans sa propre fenêtre avec une barre de titre ZNK COP personnalisée. Elle utilise le même compte Discord et retrouve les recherches, favoris et réglages. Seul l'onglet **Notifications** apparaît dans l'application ; les réglages s'ouvrent avec l'icône curseurs. Le site reste utilisable dans un navigateur classique et sur mobile, sans aucune notification ni onglet Application.

L'icône de l'application Windows, le favicon et les icônes PWA viennent de `logo.png` à la racine. Le logo (couronne + Z stylisé) est aussi affiché dans l'interface : barre de titre, démarrage, écran de connexion, menu latéral et aperçu téléphone. Après avoir remplacé `logo.png`, régénérez les déclinaisons avec `npm run icons` : la commande recadre le logo, crée le logo d'interface `public/logo-mark.png`, le favicon `public/favicon.ico`, les tailles PWA et met à jour `desktop/build/icon.png` utilisé par l'installateur Windows.

L'installateur est publié dans les releases GitHub du dépôt et téléchargé via la route `/telecharger`. Pour le compiler soi-même :

```bash
cd desktop
npm install
npm run dist
```

Les fichiers `desktop/dist/ZNK-COP-Setup.exe` (installateur) et `desktop/dist/ZNK-COP-Portable.exe` (portable) sont générés. La variable `DESKTOP_DOWNLOAD_URL` permet de pointer `/telecharger` vers un autre hébergement.

La page **Réglages des notifications** (`/application`, uniquement dans l'application de bureau) centralise les notifications. Elle n'apparaît plus comme un onglet : ouvrez-la avec l'icône curseurs en haut à droite, depuis la page **Notifications** ou depuis le menu de la zone de notification.

- **Notifications Windows** : l'application affiche une notification native Windows via son processus principal, même lorsque la fenêtre est réduite dans la barre des tâches. Fermer la fenêtre place ZNK COP dans la zone de notification : les alertes continuent tant que l'application tourne. Le menu de la zone de notification permet de la rouvrir ou de quitter complètement.
- **Alertes dans l'application** : une carte animée apparaît quand la page est ouverte, avec la photo, le prix, la marque, la recherche et le temps écoulé. La position (quatre coins), la durée (3 à 30 secondes) et le contenu se règlent séparément.
- **Son** : six sonorités (carillon, ping, pop, arcade, triple note, silencieux), volume réglable et bouton d'écoute. Le son personnalisé joue dans l'application ; Windows garde son propre son pour les notifications système.
- **Recherches** : notifier toutes les recherches ou seulement certaines. Les filtres de prix et les mots-clés inclus/exclus sont appliqués côté serveur, avant l'envoi.
- **Heures calmes** : une plage horaire pendant laquelle aucune alerte n'est envoyée.
- **Test** : le bouton **Tester maintenant** affiche l'aperçu local et envoie une notification Windows de test.

Les notifications sont strictement personnelles : elles partent vers les appareils du propriétaire de la recherche, jamais vers les autres comptes. Un abonnement push expiré (désinstallation, navigateur réinitialisé) est supprimé automatiquement au premier envoi en erreur.

L'onglet **Publiques** est visible par tous. L'administrateur y publie une recherche avec le bouton **Publier une recherche** ou depuis le panel admin. Plusieurs recherches publiques peuvent utiliser la même URL Vinted avec des filtres différents, par exemple **Stone Island 50 €** et **Stone Island 100 €**. Un clic sur une recherche publique ouvre le flux d'annonces filtré sur cette recherche, sans l'ajouter à votre compte. Utilisez le bouton **+** pour créer votre copie personnelle, puis le **cœur** pour la modifier. La bannière affiche son auteur, sa fréquence et ses filtres, avec les boutons **Détails**, **Ajouter à mes recherches** ou **Modifier**. Les annonces publiques n'apparaissent pas dans le flux général : elles restent visibles uniquement lorsqu'une recherche publique est ouverte explicitement. Une fois ajoutée, la copie personnelle apparaît dans **Recherches**, porte un badge **Favori** et reste entièrement modifiable. Supprimer cette copie retire le favori. Plusieurs comptes peuvent suivre la même URL Vinted sans conflit.

Chaque recherche personnelle peut être **dupliquée** depuis sa carte. La copie reprend les liens, la fréquence, l'âge maximum et les filtres autorisés par votre niveau d'accès, mais reste privée et sans notifications Discord pour éviter les doubles envois. Vous pouvez ensuite la personnaliser et lui ajouter son propre webhook. La duplication d'une recherche publique se fait avec le bouton **+** du catalogue.

Depuis **Recherches**, le bouton **Télécharger les réglages** télécharge un fichier JSON contenant vos recherches (nom, liens Vinted, fréquence, âge maximum et filtres). Le bouton **Importer des réglages** recrée les recherches d'un fichier partagé sur votre compte. L'import respecte votre niveau d'accès : les options verrouillées sont retirées, les quotas de recherches et de liens sont appliqués, et les doublons exacts (même URL et mêmes filtres) sont ignorés. Une même URL avec des filtres différents est conservée, ce qui permet de partager plusieurs variantes de prix. Les notifications restent désactivées jusqu'à ce que vous configuriez votre webhook. Le bouton de téléchargement sur chaque carte télécharge les réglages d'une seule recherche. Aucun webhook ni salon Discord n'est écrit dans le fichier.

## Persistance Supabase

Supabase conserve l'état complet de SQLite dans une seule ligne JSONB. C'est la solution recommandée sur Railway si le volume persistant n'est pas disponible.

1. Créez un projet Supabase.
2. Ouvrez le **SQL Editor** et exécutez **tout** [`supabase/schema.sql`](supabase/schema.sql), une seule fois. Le script est idempotent : il peut être relancé sans perdre les données et répare aussi une ancienne table incomplète (table d'état, table de copies, trigger, RLS, droits `service_role`, rechargement PostgREST).
3. Renseignez `SUPABASE_URL` (par exemple `https://xxxx.supabase.co`, sans `/rest/v1`), `SUPABASE_SERVICE_ROLE_KEY` (la clé **secret** `sb_secret_...` ou l'ancienne clé `service_role`, jamais la clé publishable/anon) et éventuellement `SUPABASE_STATE_TABLE`. Les alias `SUPABASE_SECRET_KEY` et `SUPABASE_SERVICE_KEY` sont aussi acceptés.
4. Déployez. Après tout changement de clé ou d'URL sur Railway, faites un redéploiement pour que le serveur relise les variables, puis cliquez sur **Réessayer** dans la carte **Sauvegarde Supabase** du panel admin si besoin.

Le script `schema.sql` prépare la table, les permissions et le rechargement de l'API. Il se termine par un résultat visible : `etat`, `lignes`, `derniere_sauvegarde`, `recherches`, `liens`, `comptes`, `annonces`, `favoris`, `notifications_envoyees`, `reglages` et `message`. **Il n'y a plus besoin de renvoyer du SQL quand vous ajoutez des recherches** : ZNK COP crée la ligne `id = 1` et la met à jour automatiquement. Le serveur envoie la clé sur l'en-tête `apikey` et réessaie automatiquement avec `Authorization: Bearer` si Supabase répond 401/403.

Le fichier [`supabase/recovery.sql`](supabase/recovery.sql) sert uniquement à contrôler ou restaurer une sauvegarde existante. Il vérifie le nombre de recherches, comptes, annonces et favoris sauvegardés, liste les recherches et crée une copie de sécurité horodatée.

Au démarrage, ZNK COP restaure la sauvegarde distante si la base locale ne contient aucune recherche. Une simple connexion Discord ne bloque donc plus la restauration des recherches : si la base locale est vide mais que Supabase contient des recherches, elles sont récupérées avant la première sauvegarde. Si des recherches existent déjà en local, elles sont conservées en priorité. L'état est ensuite sauvegardé quelques secondes après chaque modification, avec une sauvegarde de contrôle toutes les minutes et une dernière fois à l'arrêt du serveur.

La clé secret (ou l'ancienne clé `service_role`) contourne les policies RLS : gardez-la uniquement dans les variables du serveur. Le schéma active RLS avec une policy réservée à `service_role`, donc la clé publishable/anon ne peut rien lire ni écrire.

## Déploiement Railway

1. Poussez le dépôt sur GitHub puis connectez-le à un service Railway.
2. Railway détecte `package.json` et `railway.json` (Node 24, `npm start`, healthcheck `/api/health`).
3. Ajoutez un **volume** monté sur `/data` si vous voulez garder SQLite, ou configurez Supabase pour la persistance.
4. Renseignez au minimum `PUBLIC_URL`, `SESSION_SECRET`, les variables Discord OAuth (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `ADMIN_DISCORD`), l'ajout automatique (`DISCORD_TOKEN`, `DISCORD_GUILD_ID`) et, si utilisé, Supabase (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).
5. Vérifiez que l'URL de retour OAuth déclarée dans Discord correspond exactement à `PUBLIC_URL + /api/auth/discord/callback`.
6. Déployez. L'URL de production attendue est `https://znkvintedcop.up.railway.app`. Renseignez `PUBLIC_URL=https://znkvintedcop.up.railway.app` et `DISCORD_REDIRECT_URI=https://znkvintedcop.up.railway.app/api/auth/discord/callback` dans les variables du service Railway, puis ajoutez la même adresse de retour dans le portail développeur Discord.

Sans volume ni Supabase, la base SQLite est perdue à chaque redéploiement. Le dashboard exige Discord OAuth : configurez toujours `DISCORD_CLIENT_ID` et `DISCORD_CLIENT_SECRET`, sinon l'accès reste verrouillé.

## Bot Discord (facultatif)

1. Dans la même application Discord, ajoutez un bot et copiez son token dans `DISCORD_TOKEN`.
2. Invitez le bot avec les scopes `bot` + `applications.commands` et les permissions « Envoyer des messages » et « Créer une invitation ».
3. Renseignez `DISCORD_GUILD_ID` pour enregistrer immédiatement les commandes et ajouter automatiquement chaque compte à ce serveur après sa connexion.
4. Les commandes `/znk` créent des recherches au nom du compte Discord qui les utilise. L'option `liens` accepte des liens supplémentaires séparés par des virgules (VIP).

### Ajouter les comptes au serveur avec `/add`

L'ajout est désormais automatique à chaque connexion vers `DISCORD_GUILD_ID`. La commande **`/add`** reste utile pour rattraper les comptes déjà connectés avant l'activation de l'ajout automatique, ou pour ajouter les comptes au serveur courant. Elle est réservée à l'administrateur défini par `ADMIN_DISCORD` et aux membres ayant la permission « Gérer le serveur ».

1. Lance `/add` : ZNK COP affiche le nombre de comptes autorisés et demande une confirmation.
2. Relance `/add confirmer:true` pour lancer l'ajout.
3. L'option `limite` permet de traiter au maximum 500 comptes par exécution. Relance la commande s'il en reste.

Discord ignore les membres déjà présents. Les comptes qui ont révoqué l'application, dont le jeton a expiré sans refresh valide, ou qui n'ont pas accordé `guilds.join` sont comptés comme « autorisation expirée » : ils doivent se reconnecter à ZNK COP. Le bot doit être présent dans le serveur cible et y posséder la permission « Créer une invitation ».

> `/add` est une commande globale distincte de `/znk add`, qui sert à créer une recherche Vinted. Discord limite les ajouts en masse : privilégie des lots de 100 à 200 comptes et vérifie que les utilisateurs ont bien consenti à rejoindre le serveur.

## Notifications et modèle de webhook

Le message envoyé sur Discord est construit à partir du modèle global défini dans `/admin`. Variables disponibles entre accolades :

`{titre}`, `{marque}`, `{taille}`, `{etat}`, `{prix}`, `{prix_total}`, `{devise}`, `{lien}`, `{lien_cliquable}`, `{site}`, `{site_cliquable}`, `{image}`, `{recherche}`, `{domaine}`, `{id}`, `{date}`.

`{lien_cliquable}` devient un lien Discord cliquable « Voir l’annonce » dans le texte ou la description. `{site_cliquable}` devient « Ouvrir ZNK COP » et pointe vers `PUBLIC_URL`, tout comme le second bouton de la notification. `{site}` affiche l’URL brute du site. Le bouton principal et le titre de l’embed ouvrent l’annonce Vinted.

Dans l’éditeur `/admin`, le bouton **Insérer le lien du site** ajoute `{site}` au texte au-dessus de l’embed. Vous pouvez aussi utiliser `{site_cliquable}` pour obtenir directement un lien Markdown.

Les liens `localhost` ou `127.0.0.1` enregistrés dans un ancien modèle sont automatiquement remplacés par l’URL publique du site dans les notifications envoyées.

Le bouton « Ouvrir ZNK COP » est activé par défaut. Laissez son libellé vide dans `/admin` pour le masquer et ne garder que le bouton Vinted.

Le champ « texte au-dessus de l'embed » est facultatif. Les lignes de détail dont la variable est vide (par exemple « Protection comprise · ») sont retirées automatiquement. Le modèle est validé côté serveur : une variable inconnue est refusée avec un message explicite. Les anciens modèles qui utilisent encore `{surveillance}` restent compatibles : la variable est traitée comme un alias de `{recherche}`.

## API interne

Toutes les routes `/api/*` sont protégées par Discord OAuth. Les mutations exigent l'en-tête `x-znk-client: dashboard`.

| Méthode | Route | Usage |
| --- | --- | --- |
| `GET` | `/api/health` | État technique (public). |
| `GET` | `/api/auth/status` | Mode d'authentification et compte courant. |
| `GET` | `/api/auth/discord` | Redirection vers Discord OAuth2. |
| `GET` | `/api/auth/discord/callback` | Retour OAuth, création de session et ajout automatique au serveur. |
| `POST` | `/api/auth/logout` | Déconnexion. |
| `GET` | `/api/overview` | Statistiques, droits, recherches, annonces, activité, graphique. |
| `GET` | `/api/monitors` | Liste des recherches accessibles. |
| `POST` | `/api/monitors` | Créer une recherche (`urls` ou `links` pour plusieurs liens). |
| `POST` | `/api/monitors/:id/duplicate` | Dupliquer une recherche personnelle. |
| `PATCH` | `/api/monitors/:id` | Modifier, mettre en pause ou changer les liens et filtres. |
| `DELETE` | `/api/monitors/:id` | Supprimer une recherche et ses annonces. |
| `POST` | `/api/monitors/:id/scan` | Lancer un scan immédiat. |
| `POST` | `/api/monitors/:id/test` | Envoyer un message de test au webhook/salon. |
| `GET` | `/api/items` | Pagination, recherche, tri, filtres par recherche, prix, état, marque et taille. |
| `GET` | `/api/favorites` | Liste personnelle des annonces mises en favori. |
| `POST` | `/api/favorites` | Ajouter une annonce (`itemId`) à ses favoris. |
| `DELETE` | `/api/favorites/:vintedId` | Retirer une annonce de ses favoris. |
| `GET` | `/api/push/config` | Clé publique VAPID, appareils abonnés, recherches et préférences. |
| `PUT` | `/api/push/preferences` | Enregistrer les préférences de notification du compte. |
| `POST` | `/api/push/subscribe` | Enregistrer un abonnement Web Push pour l'appareil. |
| `DELETE` | `/api/push/subscribe` | Retirer l'abonnement d'un appareil (`endpoint`). |
| `DELETE` | `/api/push/subscriptions` | Retirer tous les appareils du compte. |
| `POST` | `/api/push/test` | Envoyer une notification push de test. |
| `GET` | `/api/deliveries` | Journal des notifications. |
| `POST` | `/api/deliveries/:id/retry` | Réessayer un envoi échoué. |
| `GET` | `/api/admin/overview` | Statistiques serveur, fonctionnalités, modèle, persistance (admin). |
| `POST` | `/api/admin/scan-all` | Relancer toutes les recherches actives (admin). |
| `GET` | `/api/admin/users` | Comptes Discord et recherche (admin). |
| `PATCH` | `/api/admin/users/:id` | Passer ou retirer le VIP manuel (admin). |
| `PUT` | `/api/admin/vip-config` | Enregistrer le serveur et/ou le rôle VIP choisis dans le panel (admin). |
| `GET` | `/api/admin/discord/guilds` | Lister les serveurs où le bot est invité et le lien d'invitation (admin). |
| `GET` | `/api/admin/discord/guilds/:guildId/roles` | Lister les rôles cliquables d'un serveur (admin). |
| `POST` | `/api/admin/vip-sync` | Synchroniser immédiatement les VIP depuis les rôles Discord (admin). |
| `PATCH` | `/api/admin/features` | Basculer une fonctionnalité en VIP-only (admin). |
| `PATCH` | `/api/admin/limits` | Régler les quotas de recherches et d'URLs par grade (admin). |
| `GET`/`PUT` | `/api/admin/webhook-template` | Lire ou enregistrer le modèle des notifications (admin). |
| `GET` | `/api/events` | Flux SSE temps réel. |

## Notes techniques

- Le scan interroge le service de recherche public de Vinted (`svc-catalogue`) et le dressing (`/api/v2/wardrobe`), avec repli automatique sur le HTML si l'API refuse la requête. Les résultats de recherche Vinted sont mis en cache environ deux minutes ; le scan varie donc légèrement la requête à chaque passage pour contourner ce cache. Une vérification de sécurité ou une limitation de Vinted place la recherche en erreur et déclenche un réessai avec backoff.
- Une recherche à plusieurs liens est scannée lien par lien (deux requêtes simultanées au maximum). Les annonces sont fusionnées, dédupliquées par identifiant Vinted et comparées à la référence de chaque lien. Si un lien échoue, les autres continuent et l'incident apparaît dans l'activité. Avec un grand nombre d'URLs (jusqu'à 100), privilégiez une fréquence plus espacée pour laisser le scan se terminer.
- Vinted met lui-même 15 à 30 secondes à indexer une nouvelle annonce dans ses résultats. Aucun outil ne peut la voir avant. Le mode instantané vérifie toutes les 5 secondes et envoie la notification dès qu'elle apparaît : le délai réel est donc d'environ 20 à 35 secondes après la publication, principalement dû à Vinted.
- « Seulement les nouvelles » compare chaque scan à l'annonce connue la plus récente de chaque lien : seules les annonces apparues au-dessus sont envoyées, ce qui évite de reprendre d'anciennes annonces qui entrent dans la première page. Les annonces sponsorisées sont ignorées et, pour les dressings, l'horodatage de la photo avec une fenêtre de fraîcheur de 20 minutes écarte les anciennes annonces. Les filtres d'âge numériques lisent l'âge affiché sur la page de l'annonce ; pour les dressings, l'horodatage exact de l'API est utilisé.
- Les images sont servies par le CDN Vinted (`vinted.net`) et les avatars par le CDN Discord, avec validation d'hôte ; les liens s'ouvrent sur Vinted dans un nouvel onglet.
- Les données locales sont conservées 90 jours pour les annonces, livraisons et activités anciennes. L'instantané Supabase contient l'état complet au moment de la sauvegarde.

## Structure

```
src/
  server.js            API Express, OAuth, admin, SSE, fichiers statiques
  auth.js              OAuth Discord, jetons guilds.join, sessions et admin
  token-crypto.js      chiffrement AES-256-GCM des jetons OAuth
  features.js          catalogue VIP et calcul des droits
  vip.js               synchronisation VIP automatique via les rôles Discord
  persistence.js       sauvegarde/restauration Supabase
  webhook-template.js  variables, validation et rendu des notifications
  engine.js            planificateur, scans multi-liens, détection
  db.js                schéma SQLite et requêtes
  notification.js      file d'envoi Discord et embeds
  push.js              Web Push VAPID, abonnements et filtres serveur
  discord.js           bot facultatif et commandes /znk
  lib/
    vinted.js          normalisation d'URL, fetch et parseur HTML
    filters.js         mots-clés et prix
    util.js            validation, formats, masquage des webhooks
public/
  index.html           shell du dashboard et dialogues
  styles.css           direction artistique noir & violet
  app.js               auth, routage, actions, SSE, PWA et push
  sw.js                service worker (cache, réception push, clic)
  manifest.webmanifest manifeste de l'application installable
  icons/               icônes PWA et badge de notification
  js/core.js           état, helpers et composants
  js/views.js          rendu des pages
  js/notification-prefs.js   préférences, filtres et textes des alertes
  js/notification-center.js  cartes animées et sonorités Web Audio
scripts/
  generate-icons.mjs   régénère les icônes PWA
desktop/
  main.cjs             fenêtre Electron, zone de notification, notifications Windows
  preload.cjs          pont sécurisé window.znkDesktop
  package.json         configuration electron-builder (NSIS + portable)
supabase/
  schema.sql           table znk_state et RLS
  recovery.sql         vérification et copie de sécurité des sauvegardes
test/                  tests unitaires
```
