# ZNK COP — Radar Vinted & alertes Discord

ZNK COP surveille en continu des recherches, dressings et pages de marque Vinted. Chaque nouvelle annonce est indexée dans un dashboard sombre, puis envoyée automatiquement sur Discord avec sa photo, son prix et un lien direct.

> Projet indépendant, sans affiliation avec Vinted. Utilisez des fréquences raisonnables pour respecter le service.

## Fonctionnalités

- **Surveillances illimitées** : URL de recherche, dressing (`/member/...`) ou marque (`/brand/...`).
- **Scan continu** : mode instantané (5 secondes) ou fréquence de 1 à 30 minutes, avec mise en pause, scan manuel et réessai automatique.
- **Détection sans doublons** : chaque annonce est mémorisée par son identifiant Vinted.
- **Scan initial silencieux** : les annonces déjà en ligne servent de référence et ne déclenchent aucune alerte.
- **Filtre d'âge par source** : choisissez l'âge maximum d'une annonce (1 h, 6 h, 24 h, 3 j, 7 j ou 30 j). Les annonces plus anciennes restent visibles dans le dashboard mais ne sont pas envoyées sur Discord.
- **Alertes Discord** : webhook par surveillance, avec aperçu photo, marque, taille, état, prix et bouton « Voir l'annonce ».
- **Bot Discord facultatif** : commandes `/znk add`, `feeds`, `remove`, `latest`, `scan`, `status`, et alertes dans un salon.
- **Dashboard complet** : vue d'ensemble, flux d'annonces filtrable/triable, gestion des sources, journal des envois, statistiques 7 jours, activité en temps réel (SSE).
- **Filtres par source** : mots-clés inclus/exclus et fourchette de prix.
- **Sécurité** : mot de passe facultatif, sessions signées, en-tête anti-CSRF, limitation de débit, webhooks masqués dans l'API, CSP stricte.

## Stack

- Node.js **24** (module natif `node:sqlite`)
- Express 5, Cheerio, Discord.js, Helmet, compression
- Frontend autonome en HTML/CSS/JS (aucun build, aucune dépendance front)
- SQLite en fichier local ou volume persistant

## Démarrage local

```bash
npm install
cp .env.example .env
npm start
```

Ouvrir **http://localhost:3000**.

Le dashboard est ouvert par défaut. Pour le protéger, renseignez `DASHBOARD_PASSWORD` dans `.env` puis redémarrez. Utilisez `SESSION_SECRET` avec une valeur aléatoire longue en production.

```bash
npm run dev   # rechargement automatique
npm test      # tests du parseur, des filtres et des utilitaires
```

## Variables d'environnement

| Variable | Obligatoire | Rôle |
| --- | --- | --- |
| `PORT` | Non | Port HTTP. Railway le fournit automatiquement. |
| `PUBLIC_URL` | Recommandé | URL publique complète, utilisée dans les boutons Discord. Détectée automatiquement sur Railway via `RAILWAY_PUBLIC_DOMAIN` si elle est absente. |
| `DATA_DIR` | Recommandé | Dossier SQLite. Sur Railway : `/data` avec un volume. |
| `DASHBOARD_PASSWORD` | Recommandé | Active la protection par mot de passe. |
| `SESSION_SECRET` | Recommandé | Secret de signature des sessions. |
| `NODE_ENV` | Non | `production` en ligne. |
| `SCAN_CONCURRENCY` | Non | Scans simultanés (1 à 5, défaut 2). |
| `DEFAULT_INTERVAL_SECONDS` | Non | Fréquence par défaut (5 à 3600, défaut 120). |
| `DISCORD_TOKEN` | Non | Active le bot Discord. |
| `DISCORD_CLIENT_ID` | Non | Identifiant de l'application Discord. |
| `DISCORD_GUILD_ID` | Non | Serveur cible pour enregistrer les commandes immédiatement. |
| `VINTED_COOKIE` | Non | Cookie Vinted si une session est nécessaire. |
| `VINTED_USER_AGENT` | Non | User-Agent HTTP personnalisé. |

Les webhooks Discord se configurent **par surveillance**, directement dans le dashboard : Paramètres du salon → Intégrations → Webhooks → Nouveau webhook. Aucune variable d'environnement n'est nécessaire pour les webhooks.

### Guide Discord bot (facultatif)

1. Créez une application sur le [portail développeur Discord](https://discord.com/developers/applications).
2. Ajoutez un bot, copiez son token dans `DISCORD_TOKEN` et l'application ID dans `DISCORD_CLIENT_ID`.
3. Invitez le bot avec les scopes `bot` + `applications.commands` et la permission « Envoyer des messages ».
4. Renseignez `DISCORD_GUILD_ID` pour un enregistrement immédiat des commandes, sinon elles se propagent globalement en une heure.
5. Les commandes `/znk` nécessitent la permission « Gérer le serveur ».

## Déploiement Railway

1. Poussez le dépôt sur GitHub puis connectez-le à un service Railway.
2. Railway détecte `package.json` et `railway.json` (Node 24, `npm start`, healthcheck `/api/health`).
3. Ajoutez un **volume** monté sur `/data`.
4. Renseignez les variables : `PUBLIC_URL`, `DATA_DIR=/data`, `DASHBOARD_PASSWORD`, `SESSION_SECRET`, puis éventuellement les variables Discord.
5. Déployez. L'URL de production attendue est `https://znkvintedbot-production.up.railway.app`.

Sans volume persistant, la base SQLite est perdue à chaque redéploiement. Si le dashboard n'a pas de mot de passe, toute personne disposant de l'URL peut accéder aux surveillances et aux webhooks : protégez-le en production.

## API interne

Toutes les routes `/api/*` sont protégées si `DASHBOARD_PASSWORD` est défini. Les mutations exigent l'en-tête `x-znk-client: dashboard`.

| Méthode | Route | Usage |
| --- | --- | --- |
| `GET` | `/api/health` | État technique (public). |
| `GET` | `/api/overview` | Statistiques, sources, dernières annonces, activité, graphique. |
| `GET` | `/api/monitors` | Liste des surveillances. |
| `POST` | `/api/monitors` | Créer une surveillance. |
| `PATCH` | `/api/monitors/:id` | Modifier, mettre en pause ou changer les filtres. |
| `DELETE` | `/api/monitors/:id` | Supprimer une surveillance et ses annonces. |
| `POST` | `/api/monitors/:id/scan` | Lancer un scan immédiat. |
| `POST` | `/api/monitors/:id/test` | Envoyer un message de test au webhook/salon. |
| `GET` | `/api/items` | Pagination, recherche, tri, filtre par source. |
| `GET` | `/api/deliveries` | Journal des alertes. |
| `POST` | `/api/deliveries/:id/retry` | Réessayer un envoi échoué. |
| `GET` | `/api/events` | Flux SSE temps réel. |

## Notes techniques

- Le scraping s'appuie sur le HTML rendu par Vinted et non sur une API privée. Une vérification de sécurité ou une limitation de Vinted place la source en erreur et déclenche un réessai avec backoff.
- Le mode instantané vérifie la source toutes les 5 secondes. Vinted limite le débit des requêtes : si le service ralentit ou bloque temporairement, le scan passe en erreur et réessaie avec un backoff. Sur une recherche très active, plusieurs alertes peuvent partir à chaque scan : c'est le comportement attendu pour ne rater aucune annonce.
- Le filtre d'âge lit l'âge affiché par Vinted sur la page de l'annonce (« Ajouté il y a… »). Vinted ne fournit pas d'horodatage absolu fiable dans les résultats de recherche : l'âge est donc approximatif à l'unité affichée par Vinted. Quand ce filtre est actif, une requête supplémentaire est faite pour chaque nouvelle annonce ; si l'âge ne peut pas être lu, l'alerte est envoyée par prudence et l'incident apparaît dans les logs du serveur.
- Les images sont servies par le CDN Vinted (`vinted.net`), avec validation d'hôte ; les liens s'ouvrent sur Vinted dans un nouvel onglet.
- Les données sont conservées 90 jours pour les annonces, livraisons et activités anciennes.

## Structure

```
src/
  server.js        API Express, auth, SSE, fichiers statiques
  engine.js        planificateur, scans, détection des nouveautés
  db.js            schéma SQLite et requêtes
  notification.js  file d'envoi Discord et embeds
  discord.js       bot facultatif et commandes /znk
  lib/
    vinted.js      normalisation d'URL, fetch et parseur HTML
    filters.js     mots-clés et prix
    util.js        validation, formats, masquage des webhooks
public/
  index.html       shell du dashboard et dialogues
  styles.css       direction artistique noir & violet
  app.js           auth, routage, actions, SSE
  js/core.js       état, helpers et composants
  js/views.js      rendu des pages
test/              tests unitaires
```
