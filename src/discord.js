import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  MessageFlags,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} from 'discord.js';
import { config } from './config.js';
import { db } from './db.js';
import { actorFromUser, addGuildMember, ensureDiscordUser, getDiscordAccessToken } from './auth.js';
import { engine, toPublicMonitor, ValidationError } from './engine.js';
import { buildAccess } from './features.js';
import { filtersToPublic } from './lib/filters.js';
import { formatRelativeShort, formatMoney, startOfToday } from './lib/util.js';
import { normalizeVintedUrl } from './lib/vinted.js';
import { parseVipRoles, resolveGuildId, vipSync } from './vip.js';

const COLOR = 0x8b5cf6;
const STATUS_LABELS = {
  active: 'Actif',
  paused: 'En pause',
  scanning: 'Scan en cours',
  error: 'Erreur',
  setup: 'Synchronisation',
};

function truncate(value, length = 1024) {
  const string = String(value || '');
  return string.length > length ? `${string.slice(0, length - 1)}…` : string;
}

function scopeOwnerId(actor) {
  return actor?.id && !actor?.isAdmin ? actor.id : null;
}

function dashboardRow(label = 'Ouvrir ZNK COP') {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(config.publicUrl),
  );
}

export function commandDefinitions() {
  return [
    new SlashCommandBuilder()
      .setName('znk')
      .setDescription('Recherche Vinted ZNK COP')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addSubcommand((sub) =>
        sub
          .setName('add')
          .setDescription('Analyser une recherche ou un dressing Vinted')
          .addStringOption((option) =>
            option.setName('url').setDescription('Lien Vinted à analyser').setRequired(true).setMaxLength(1000),
          )
          .addStringOption((option) =>
            option
              .setName('liens')
              .setDescription('Autres liens Vinted, séparés par des virgules (VIP)')
              .setRequired(false)
              .setMaxLength(1000),
          )
          .addStringOption((option) =>
            option
              .setName('webhook')
              .setDescription('Webhook Discord (facultatif, sinon notification dans ce salon)')
              .setRequired(false)
              .setMaxLength(500),
          )
          .addIntegerOption((option) =>
            option
              .setName('frequence')
              .setDescription('Fréquence de vérification')
              .setRequired(false)
              .addChoices(
                { name: '2 secondes (admin)', value: 2 },
                { name: 'Instantané (5 s)', value: 5 },
                { name: '1 minute', value: 60 },
                { name: '2 minutes', value: 120 },
                { name: '5 minutes', value: 300 },
                { name: '15 minutes', value: 900 },
                { name: '30 minutes', value: 1800 },
              ),
          )
          .addIntegerOption((option) =>
            option
              .setName('age')
              .setDescription('Âge maximum de l’annonce pour envoyer une notification')
              .setRequired(false)
              .addChoices(
                { name: 'Seulement les nouvelles', value: -1 },
                { name: 'Toutes les annonces', value: 0 },
                { name: '1 heure maximum', value: 1 },
                { name: '6 heures maximum', value: 6 },
                { name: '24 heures maximum', value: 24 },
                { name: '3 jours maximum', value: 72 },
                { name: '7 jours maximum', value: 168 },
              ),
          )
          .addStringOption((option) =>
            option.setName('nom').setDescription('Nom de la recherche').setRequired(false).setMaxLength(80),
          ),
      )
      .addSubcommand((sub) => sub.setName('feeds').setDescription('Voir les recherches actives'))
      .addSubcommand((sub) =>
        sub
          .setName('remove')
          .setDescription('Supprimer une recherche')
          .addStringOption((option) =>
            option
              .setName('url')
              .setDescription('URL de la recherche')
              .setRequired(true)
              .setAutocomplete(true)
              .setMaxLength(1000),
          ),
      )
      .addSubcommand((sub) => sub.setName('latest').setDescription('Voir les dernières annonces captées'))
      .addSubcommand((sub) =>
        sub
          .setName('scan')
          .setDescription('Lancer un scan immédiat')
          .addStringOption((option) =>
            option
              .setName('url')
              .setDescription('Recherche à scanner (toutes si vide)')
              .setRequired(false)
              .setAutocomplete(true)
              .setMaxLength(1000),
          ),
      )
      .addSubcommand((sub) => sub.setName('status').setDescription('État des recherches et statistiques')),
    new SlashCommandBuilder()
      .setName('add')
      .setDescription('Ajouter les comptes ZNK COP autorisés à ce serveur')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addBooleanOption((option) =>
        option
          .setName('confirmer')
          .setDescription('Confirmer l’ajout de tous les comptes autorisés')
          .setRequired(false),
      )
      .addIntegerOption((option) =>
        option
          .setName('limite')
          .setDescription('Nombre maximum de comptes traités (500 par défaut)')
          .setRequired(false)
          .setMinValue(1)
          .setMaxValue(500),
      ),
  ].map((command) => command.toJSON());
}

async function registerCommands(client) {
  const clientId = config.discordClientId || client.application?.id || client.user?.id;
  if (!clientId) throw new Error('DISCORD_CLIENT_ID manquant.');
  const rest = new REST({ version: '10' }).setToken(config.discordToken);
  const body = commandDefinitions();
  if (config.discordGuildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, config.discordGuildId), { body });
    console.log(`[discord] Commandes enregistrées sur la guilde ${config.discordGuildId}.`);
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body });
    console.log('[discord] Commandes globales enregistrées (propagation jusqu’à 1 h).');
  }
}

function intervalLabel(seconds) {
  const value = Number(seconds) || 0;
  if (value === 5) return 'Instantané';
  if (value < 60) return `${value} s`;
  if (value % 60 === 0) return `${value / 60} min`;
  return `${Math.floor(value / 60)} min ${value % 60} s`;
}

function statusEmbed(monitor) {
  const destination = monitor.webhookConfigured
    ? `Webhook Discord ${monitor.webhookHint}`
    : monitor.discordConfigured
      ? 'Notification dans le salon Discord'
      : 'Dashboard uniquement';
  const age =
    monitor.maxAgeHours === -1
      ? ' · nouvelles uniquement'
      : monitor.maxAgeHours
        ? ` · âge max ${monitor.maxAgeHours >= 24 && monitor.maxAgeHours % 24 === 0 ? `${monitor.maxAgeHours / 24} j` : `${monitor.maxAgeHours} h`}`
        : '';
  return {
    name: truncate(monitor.name, 256),
    value: truncate(
      `**${STATUS_LABELS[monitor.status] || monitor.status}** · ${intervalLabel(monitor.intervalSeconds)} · ${monitor.itemCount} annonces${age}\n${destination}\n[Voir la recherche](${monitor.url})`,
      1024,
    ),
    inline: false,
  };
}

async function safeReply(interaction, payload) {
  try {
    if (interaction.replied || interaction.deferred) return await interaction.followUp(payload);
    return await interaction.reply(payload);
  } catch (error) {
    console.error('[discord] Réponse impossible :', error.message);
  }
}

function serverErrorEmbed(message) {
  return new EmbedBuilder()
    .setColor(0xfb7185)
    .setTitle('Action impossible')
    .setDescription(truncate(message, 1900))
    .setFooter({ text: 'ZNK COP · Recherche Vinted' });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function massAddCounts(counts) {
  return [
    { name: 'Ajoutés', value: String(counts.added), inline: true },
    { name: 'Déjà membres', value: String(counts.already), inline: true },
    { name: 'Autorisation expirée', value: String(counts.invalid), inline: true },
    { name: 'Refusés', value: String(counts.forbidden), inline: true },
    { name: 'Erreurs', value: String(counts.error), inline: true },
  ];
}

async function handleMassAdd(interaction, actor) {
  if (!actor?.isAdmin) {
    return safeReply(interaction, {
      content: 'Cette commande est réservée à l’administrateur ZNK COP.',
      flags: MessageFlags.Ephemeral,
    });
  }
  const guild = interaction.guild;
  if (!guild) {
    return safeReply(interaction, {
      content: 'Cette commande doit être utilisée dans un serveur Discord.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const total = db.countGuildJoinUsers();
  const limit = Math.min(500, interaction.options.getInteger('limite') || 500);
  const candidates = db.listGuildJoinUsers(limit);
  const confirmed = interaction.options.getBoolean('confirmer') === true;

  if (!total) {
    return safeReply(interaction, {
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setTitle('Aucun compte autorisé')
          .setDescription(
            'Aucun compte n’a encore accordé la portée `guilds.join`. Les membres doivent se reconnecter à ZNK COP avec Discord pour autoriser l’ajout au serveur.',
          )
          .setFooter({ text: 'ZNK COP · Ajout de membres' }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  }

  if (!confirmed) {
    return safeReply(interaction, {
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setTitle('Ajouter les comptes à ce serveur')
          .setDescription(
            `**${total}** compte${total > 1 ? 's' : ''} ont autorisé ZNK COP avec la portée \`guilds.join\`.\nLa commande va les ajouter à **${truncate(guild.name, 100)}**. Discord ignorera ceux qui sont déjà membres.`,
          )
          .addFields(
            { name: 'Traitement prévu', value: `${Math.min(limit, total)} compte${Math.min(limit, total) > 1 ? 's' : ''}`, inline: true },
            { name: 'Limite', value: String(limit), inline: true },
          )
          .addFields({
            name: 'Important',
            value:
              'Relance la commande avec `confirmer:true` pour lancer l’ajout. Les comptes connectés avant l’activation de `guilds.join` doivent se reconnecter.',
          })
          .setFooter({ text: 'ZNK COP · Ajout de membres' }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  }

  if (!candidates.length) {
    return safeReply(interaction, {
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setTitle('Aucun compte à traiter')
          .setDescription('Les comptes autorisés ont peut-être révoqué leur accès. Demande-leur de se reconnecter à ZNK COP.')
          .setFooter({ text: 'ZNK COP · Ajout de membres' }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const counts = { added: 0, already: 0, invalid: 0, forbidden: 0, error: 0 };
  let processed = 0;
  let lastUpdate = Date.now();

  for (const candidate of candidates) {
    const accessToken = await getDiscordAccessToken(candidate.id);
    const outcome = accessToken
      ? await addGuildMember(guild.id, candidate.id, accessToken)
      : 'invalid';
    if (outcome === 'added') counts.added += 1;
    else if (outcome === 'already') counts.already += 1;
    else if (outcome === 'invalid') counts.invalid += 1;
    else if (outcome === 'forbidden') counts.forbidden += 1;
    else counts.error += 1;
    processed += 1;

    if (Date.now() - lastUpdate > 4000) {
      await interaction
        .editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLOR)
              .setTitle('Ajout des comptes…')
              .setDescription(`**${processed} / ${candidates.length}** comptes traités.`)
              .addFields(massAddCounts(counts))
              .setFooter({ text: 'ZNK COP · Ajout de membres' }),
          ],
        })
        .catch(() => {});
      lastUpdate = Date.now();
    }
    await delay(250);
  }

  const remaining = Math.max(0, total - processed);
  const notes = [];
  if (counts.invalid) {
    notes.push(
      `${counts.invalid} compte${counts.invalid > 1 ? 's' : ''} doivent se reconnecter à ZNK COP pour renouveler leur autorisation.`,
    );
  }
  if (counts.forbidden) {
    notes.push(
      'Vérifie que le bot possède la permission « Créer une invitation » dans ce serveur.',
    );
  }
  if (remaining) {
    notes.push(
      `${remaining} compte${remaining > 1 ? 's' : ''} supplémentaire${remaining > 1 ? 's' : ''} non traité${remaining > 1 ? 's' : ''} : relance la commande pour continuer.`,
    );
  }

  await interaction
    .editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setTitle('Ajout terminé')
          .setDescription(
            `**${processed}** compte${processed > 1 ? 's' : ''} traité${processed > 1 ? 's' : ''} sur **${total}** autorisé${total > 1 ? 's' : ''}.${
              notes.length ? `\n\n${notes.join('\n')}` : ''
            }`,
          )
          .addFields(massAddCounts(counts))
          .setFooter({ text: 'ZNK COP · Ajout de membres' }),
      ],
    })
    .catch(() => {});
}

async function handleAdd(interaction, actor) {
  const url = interaction.options.getString('url', true);
  const extraLinks = interaction.options.getString('liens');
  const webhook = interaction.options.getString('webhook');
  const interval = interaction.options.getInteger('frequence') || config.defaultIntervalSeconds;
  const maxAgeHours = interaction.options.getInteger('age') ?? -1;
  const name = interaction.options.getString('nom');
  if (!interaction.guildId) {
    return safeReply(interaction, {
      content: 'Cette commande doit être utilisée dans un serveur Discord.',
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const urls = [url, ...String(extraLinks || '').split(',').map((entry) => entry.trim()).filter(Boolean)];
    const monitor = engine.createMonitor(
      {
        urls,
        name,
        webhookUrl: webhook,
        intervalSeconds: interval,
        maxAgeHours,
        discordChannelId: interaction.channelId,
        notify: true,
      },
      { source: 'discord', actor },
    );
    const publicMonitor = toPublicMonitor(monitor, engine);
    const embed = new EmbedBuilder()
      .setColor(COLOR)
      .setAuthor({ name: 'Recherche créée' })
      .setTitle(truncate(monitor.name, 240))
      .setDescription(
        'Le premier scan démarre maintenant. Les annonces déjà en ligne servent de référence : seules les prochaines déclencheront une notification.',
      )
      .addFields(
        { name: 'Fréquence', value: intervalLabel(monitor.interval_seconds), inline: true },
        {
          name: 'Notifications',
          value: webhook ? 'Webhook Discord' : 'Ce salon Discord',
          inline: true,
        },
        {
          name: 'Âge max',
          value:
            monitor.max_age_hours === -1
              ? 'Seulement les nouvelles'
              : monitor.max_age_hours
                ? monitor.max_age_hours >= 24 && monitor.max_age_hours % 24 === 0
                  ? `${monitor.max_age_hours / 24} jour${monitor.max_age_hours / 24 > 1 ? 's' : ''}`
                  : `${monitor.max_age_hours} heure${monitor.max_age_hours > 1 ? 's' : ''}`
                : 'Toutes les annonces',
          inline: true,
        },
        {
          name: 'Liens',
          value: truncate(
            publicMonitor.links.map((link) => link.url).join('\n'),
            1024,
          ),
        },
      )
      .setFooter({ text: 'ZNK COP · Recherche Vinted' })
      .setTimestamp();
    if (publicMonitor.filters.include.length || publicMonitor.filters.maxPrice) {
      const bits = [];
      if (publicMonitor.filters.include.length) bits.push(`Inclut : ${publicMonitor.filters.include.join(', ')}`);
      if (publicMonitor.filters.maxPrice) bits.push(`Prix max : ${publicMonitor.filters.maxPrice} €`);
      embed.addFields({ name: 'Filtres', value: truncate(bits.join(' · '), 1024) });
    }
    return interaction.editReply({ embeds: [embed], components: [dashboardRow()] });
  } catch (error) {
    return interaction.editReply({ embeds: [serverErrorEmbed(error.message)] });
  }
}

async function handleFeeds(interaction, actor) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const monitors = db.listMonitorsWithCounts(startOfToday().toISOString(), scopeOwnerId(actor));
  const publicMonitors = monitors.map((monitor) => toPublicMonitor(monitor, engine));
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: 'Recherches Vinted' })
    .setTitle(`${publicMonitors.length} recherche${publicMonitors.length > 1 ? 's' : ''} configurée${publicMonitors.length > 1 ? 's' : ''}`)
    .setDescription(
      publicMonitors.length
        ? 'Gérez vos fréquences, filtres et webhooks depuis le dashboard.'
        : 'Aucune recherche pour le moment. Utilisez `/znk add` pour en créer une.',
    )
    .setFooter({ text: 'ZNK COP · Recherche Vinted' });

  for (const monitor of publicMonitors.slice(0, 8)) {
    embed.addFields(statusEmbed(monitor));
  }
  if (publicMonitors.length > 8) {
    embed.addFields({ name: `+ ${publicMonitors.length - 8} autres`, value: 'Retrouvez-les sur le dashboard.' });
  }
  return interaction.editReply({ embeds: [embed], components: [dashboardRow('Gérer sur le dashboard')] });
}

async function handleRemove(interaction, actor) {
  const input = interaction.options.getString('url', true);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  let monitor = db.getMonitor(input);
  if (!monitor) {
    try {
      const normalized = normalizeVintedUrl(input);
      monitor = db.findMonitorByUrl(normalized.url, actor?.id && !actor.isAdmin ? actor.id : undefined);
    } catch {
      monitor = null;
    }
  }
  if (!monitor || (actor?.id && !actor.isAdmin && monitor.owner_id !== actor.id)) {
    return interaction.editReply({ embeds: [serverErrorEmbed('Aucune recherche ne correspond à cette URL.')] });
  }
  engine.deleteMonitor(monitor.id, { actor });
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle('Recherche supprimée')
    .setDescription(`« ${truncate(monitor.name, 200)} » ne sera plus analysée.`)
    .setFooter({ text: 'ZNK COP · Recherche Vinted' });
  return interaction.editReply({ embeds: [embed] });
}

async function handleLatest(interaction, actor) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const items = db.getLatestItems(5, scopeOwnerId(actor));
  if (!items.length) {
    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setTitle('Aucune annonce pour le moment')
          .setDescription('Les premières annonces apparaîtront ici après le scan initial.')
          .setFooter({ text: 'ZNK COP · Recherche Vinted' }),
      ],
      components: [dashboardRow()],
    });
  }

  const embeds = items.slice(0, 5).map((item) => {
    const embed = new EmbedBuilder()
      .setColor(COLOR)
      .setTitle(truncate(item.title, 240))
      .setURL(item.url)
      .setDescription(
        truncate(
          `${formatMoney(item.price_cents, item.currency)}${item.brand ? ` · ${item.brand}` : ''}${item.size ? ` · ${item.size}` : ''}\n${item.monitor_name}`,
          400,
        ),
      )
      .setFooter({ text: `ZNK COP · ${formatRelativeShort(item.discovered_at)}` });
    if (item.image_url) embed.setImage(item.image_url);
    return embed;
  });
  return interaction.editReply({ embeds, components: [dashboardRow('Voir toutes les annonces')] });
}

async function handleScan(interaction, actor) {
  const input = interaction.options.getString('url');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (!buildAccess(actor, db.getFeatureFlags(), db.getRankLimits()).manualScan) {
    return interaction.editReply({ embeds: [serverErrorEmbed('Le scan manuel est réservé aux comptes VIP.')] });
  }
  const ownerId = scopeOwnerId(actor);
  let monitor = null;
  if (input) {
    monitor = db.getMonitor(input);
    if (!monitor) {
      try {
        monitor = db.findMonitorByUrl(
          normalizeVintedUrl(input).url,
          actor?.id && !actor.isAdmin ? actor.id : undefined,
        );
      } catch {
        monitor = null;
      }
    }
    if (!monitor || (ownerId && monitor.owner_id !== ownerId)) {
      return interaction.editReply({ embeds: [serverErrorEmbed('Aucune recherche ne correspond à cette URL.')] });
    }
    engine.trigger(monitor.id, { actor });
  } else {
    const monitors = db
      .listMonitors()
      .filter((row) => row.enabled && (!ownerId || row.owner_id === ownerId));
    for (const row of monitors) engine.trigger(row.id, { actor });
    monitor = { name: `${monitors.length} recherche${monitors.length > 1 ? 's' : ''}` };
  }
  return interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setColor(COLOR)
        .setTitle('Scan lancé')
        .setDescription(`Analyse en cours pour **${truncate(monitor.name, 200)}**.`)
        .setFooter({ text: 'ZNK COP · Recherche Vinted' }),
    ],
  });
}

async function handleStatus(interaction, actor) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const ownerId = scopeOwnerId(actor);
  const today = startOfToday().toISOString();
  const stats = db.getStats(today, ownerId);
  const monitors = db.listMonitorsWithCounts(today, ownerId).map((row) => toPublicMonitor(row, engine));
  const botState = activeBotClient?.isReady() ? 'Connecté' : 'Hors ligne';
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: 'État des recherches' })
    .setTitle('ZNK COP')
    .addFields(
      { name: 'Annonces suivies', value: String(stats.totalItems), inline: true },
      { name: 'Nouvelles (24 h)', value: String(stats.todayItems), inline: true },
      { name: 'Recherches actives', value: `${stats.activeMonitors} / ${stats.totalMonitors}`, inline: true },
      { name: 'Notifications envoyées', value: String(stats.sentTotal), inline: true },
      { name: 'En attente', value: String(stats.pendingDeliveries), inline: true },
      { name: 'Bot', value: botState, inline: true },
    )
    .setFooter({ text: `Dernier scan : ${formatRelativeShort(stats.lastSuccess)} · ZNK COP` })
    .setTimestamp();
  if (monitors.length) {
    const errors = monitors.filter((monitor) => monitor.status === 'error');
    if (errors.length) {
      embed.addFields({
        name: 'Attention',
        value: truncate(errors.map((monitor) => `${monitor.name} : ${monitor.lastError || 'erreur inconnue'}`).join('\n')),
      });
    }
  }
  return interaction.editReply({ embeds: [embed], components: [dashboardRow()] });
}

async function handleAutocomplete(interaction, actor) {
  const focused = interaction.options.getFocused(true);
  const query = String(focused.value || '').toLowerCase();
  const ownerId = scopeOwnerId(actor);
  const choices = db
    .listMonitors()
    .filter((monitor) => !ownerId || monitor.owner_id === ownerId)
    .filter((monitor) => !query || monitor.name.toLowerCase().includes(query) || monitor.url.toLowerCase().includes(query))
    .slice(0, 25)
    .map((monitor) => ({ name: truncate(monitor.name, 100), value: monitor.id }));
  await interaction.respond(choices).catch(() => {});
}

export async function handleVipMemberUpdate(oldMember, newMember) {
  const guildId = resolveGuildId();
  if (guildId && String(newMember?.guild?.id || '') !== String(guildId)) return;
  const expected = parseVipRoles();
  if (!expected.ids.size && !expected.names.size) return;
  const watchedIds = new Set(expected.ids);
  if (expected.names.size) {
    const guild = newMember.guild;
    if (guild?.roles?.fetch) {
      try {
        await guild.roles.fetch();
      } catch (error) {
        console.warn(`[vip] Liste des rôles du serveur indisponible : ${error.message}`);
      }
    }
    for (const role of guild?.roles?.cache?.values?.() || []) {
      if (expected.names.has(String(role.name || '').trim().toLowerCase())) {
        watchedIds.add(String(role.id));
      }
    }
  }
  if (!watchedIds.size) return;
  const oldIds = new Set(oldMember?.roles?.cache ? oldMember.roles.cache.keys() : []);
  const newIds = new Set(newMember?.roles?.cache ? newMember.roles.cache.keys() : []);
  let relevant = false;
  for (const id of watchedIds) {
    if (oldIds.has(id) !== newIds.has(id)) {
      relevant = true;
      break;
    }
  }
  if (!relevant) return;
  const hasRole = [...watchedIds].some((id) => newIds.has(id));
  const result = vipSync.applyDiscordVip(newMember.id || newMember.user?.id, hasRole);
  if (result.changed) {
    db.addActivity(
      'vip_role',
      `${hasRole ? 'VIP activé' : 'VIP retiré'} via le rôle Discord pour ${result.user?.username || newMember.id}`,
      null,
      newMember.id || newMember.user?.id,
    );
  }
}

const MEMBER_INTENT_RETRY_MS = 5 * 60 * 1000;
const LOGIN_TIMEOUT_MS = 30 * 1000;

function awaitDiscordLogin(client, token, timeoutMs = LOGIN_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      client.off('shardDisconnect', onShardDisconnect);
      client.off('shardError', onShardError);
    };
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };
    const disallowedError = () => {
      const error = new Error('Server Members Intent refusé par Discord.');
      error.code = 'DISALLOWED_INTENTS';
      return error;
    };
    const onShardDisconnect = (event) => {
      if (Number(event?.code) === 4014) finish(reject, disallowedError());
    };
    const onShardError = (error) => {
      if (/disallowed intents/i.test(String(error?.message || ''))) {
        finish(reject, disallowedError());
      }
    };
    const timer = setTimeout(() => {
      const error = new Error('Discord ne répond pas dans le délai imparti.');
      error.code = 'LOGIN_TIMEOUT';
      finish(reject, error);
    }, timeoutMs);
    timer.unref?.();
    client.on('shardDisconnect', onShardDisconnect);
    client.on('shardError', onShardError);
    client.login(token).then(
      () => finish(resolve),
      (error) => finish(reject, error),
    );
  });
}

class DiscordService {
  constructor() {
    this.client = null;
    this.ready = false;
    this.starting = false;
    this.memberIntentActive = false;
    this.memberIntentBlocked = false;
    this.memberIntentRetryTimer = null;
  }

  getMemberIntentStatus() {
    return {
      requested: Boolean(config.discordMemberIntent),
      active: Boolean(this.ready && this.memberIntentActive),
      blocked: Boolean(this.memberIntentBlocked),
    };
  }

  hasMemberIntent() {
    return this.getMemberIntentStatus().active;
  }

  isReady() {
    return this.ready && Boolean(this.client?.isReady());
  }

  getGuildId() {
    return config.discordGuildId || this.client?.guilds?.cache?.first()?.id || null;
  }

  getBotUserId() {
    return this.client?.user?.id || config.discordClientId || null;
  }

  async getGuildStats() {
    if (!this.isReady()) return null;
    try {
      const guild = config.discordGuildId
        ? await this.client.guilds.fetch(config.discordGuildId)
        : this.client.guilds.cache.first();
      if (!guild) return null;
      return {
        id: guild.id,
        name: guild.name,
        memberCount: guild.memberCount,
        boostCount: guild.premiumSubscriptionCount || 0,
        boostTier: guild.premiumTier,
        channelCount: guild.channels.cache.size,
        roleCount: guild.roles.cache.size,
        createdAt: guild.createdAt?.toISOString() || null,
        iconUrl: guild.iconURL?.({ size: 128 }) || null,
      };
    } catch (error) {
      console.warn(`[discord] Statistiques du serveur indisponibles : ${error.message}`);
      return null;
    }
  }

  async start() {
    if (!config.discordToken || this.starting || this.client) return;
    this.starting = true;
    try {
      if (!config.discordMemberIntent) {
        await this.launch({ memberIntent: false });
        return;
      }
      const attempt = await this.launch({ memberIntent: true });
      if (attempt.ok) {
        this.memberIntentBlocked = false;
        return;
      }
      if (attempt.reason !== 'disallowed-intents') return;
      this.memberIntentBlocked = true;
      console.warn(
        '[vip] Server Members Intent désactivé dans le portail Discord : activez-le dans Applications → Bot → Privileged Gateway Intents pour une mise à jour VIP instantanée. Le bot continue avec la vérification périodique.',
      );
      const fallback = await this.launch({ memberIntent: false });
      if (fallback.ok) this.scheduleMemberIntentRetry();
    } finally {
      this.starting = false;
    }
  }

  scheduleMemberIntentRetry() {
    if (this.memberIntentRetryTimer || !config.discordMemberIntent) return;
    this.memberIntentRetryTimer = setTimeout(() => {
      this.memberIntentRetryTimer = null;
      void this.upgradeMemberIntent().catch((error) => {
        console.warn(`[vip] Reconnexion instantanée impossible : ${error.message}`);
      });
    }, MEMBER_INTENT_RETRY_MS);
    this.memberIntentRetryTimer.unref?.();
  }

  async upgradeMemberIntent() {
    const status = this.getMemberIntentStatus();
    if (!config.discordToken || !config.discordMemberIntent || this.starting) {
      return { ...status, retried: false };
    }
    if (status.active) return { ...status, retried: false };
    if (this.memberIntentRetryTimer) {
      clearTimeout(this.memberIntentRetryTimer);
      this.memberIntentRetryTimer = null;
    }
    this.starting = true;
    try {
      await this.destroyClient();
      const attempt = await this.launch({ memberIntent: true });
      if (attempt.ok) {
        this.memberIntentBlocked = false;
        console.log('[vip] Mise à jour instantanée des rôles Discord activée.');
        return { ...this.getMemberIntentStatus(), retried: true };
      }
      if (attempt.reason === 'disallowed-intents') {
        this.memberIntentBlocked = true;
        const fallback = await this.launch({ memberIntent: false });
        if (fallback.ok) this.scheduleMemberIntentRetry();
        return { ...this.getMemberIntentStatus(), retried: true };
      }
      const fallback = await this.launch({ memberIntent: false });
      if (fallback.ok) this.scheduleMemberIntentRetry();
      return { ...this.getMemberIntentStatus(), retried: true };
    } finally {
      this.starting = false;
    }
  }

  async destroyClient() {
    const client = this.client;
    this.client = null;
    this.ready = false;
    this.memberIntentActive = false;
    if (activeBotClient === client) activeBotClient = null;
    if (client) await client.destroy().catch(() => {});
  }

  async launch({ memberIntent = false } = {}) {
    const intents = [GatewayIntentBits.Guilds];
    // Intent privilégié : le bot retombe automatiquement sur Guilds seul si
    // Discord le refuse (option Server Members Intent non activée).
    if (memberIntent) intents.push(GatewayIntentBits.GuildMembers);
    const client = new Client({ intents });
    this.client = client;
    this.ready = false;
    this.memberIntentActive = Boolean(memberIntent);
    activeBotClient = client;

    client.once('ready', async () => {
      if (this.client !== client) return;
      this.ready = true;
      console.log(
        `[discord] Connecté en tant que ${client.user.tag}${memberIntent ? ' (VIP instantané actif)' : ''}.`,
      );
      client.user.setPresence({
        status: 'online',
        activities: [{ name: 'les nouveautés Vinted', type: 3 }],
      });
      try {
        await registerCommands(client);
      } catch (error) {
        console.error('[discord] Enregistrement des commandes impossible :', error.message);
      }
      if (vipSync.start({ syncNow: true })) {
        console.log(
          `[vip] Synchronisation automatique des rôles Discord active (${vipSync.describe().roles.join(', ')} - ${
            memberIntent ? 'mise à jour instantanée' : 'vérification périodique'
          }).`,
        );
      }
    });

    client.on('guildMemberUpdate', (oldMember, newMember) => {
      void handleVipMemberUpdate(oldMember, newMember).catch((error) => {
        console.warn(`[vip] Mise à jour du membre impossible : ${error.message}`);
      });
    });

    client.on('guildCreate', (guild) => {
      console.log(`[discord] Bot ajouté au serveur ${guild.name} (${guild.id}).`);
    });

    client.on('interactionCreate', async (interaction) => {
      try {
        if (!interaction.isAutocomplete() && !interaction.isChatInputCommand()) return;
        let actor = null;
        try {
          const user = ensureDiscordUser(interaction.user);
          actor = actorFromUser(user, 'discord');
          void vipSync.syncUserThrottled(user.id);
        } catch (error) {
          console.error('[discord] Compte impossible à enregistrer :', error.message);
        }
        if (interaction.isAutocomplete()) {
          await handleAutocomplete(interaction, actor);
          return;
        }
        if (interaction.commandName !== 'znk' && interaction.commandName !== 'add') return;

        if (!interaction.guildId) {
          await safeReply(interaction, {
            content: 'Les commandes ZNK COP sont disponibles uniquement dans un serveur.',
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
          await safeReply(interaction, {
            content: 'Vous devez avoir la permission « Gérer le serveur » pour utiliser ZNK COP.',
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (interaction.commandName === 'add') return await handleMassAdd(interaction, actor);

        const subcommand = interaction.options.getSubcommand();
        if (subcommand === 'add') return await handleAdd(interaction, actor);
        if (subcommand === 'feeds') return await handleFeeds(interaction, actor);
        if (subcommand === 'remove') return await handleRemove(interaction, actor);
        if (subcommand === 'latest') return await handleLatest(interaction, actor);
        if (subcommand === 'scan') return await handleScan(interaction, actor);
        if (subcommand === 'status') return await handleStatus(interaction, actor);
      } catch (error) {
        console.error('[discord] Interaction :', error);
        if (error instanceof ValidationError) {
          await safeReply(interaction, {
            content: error.message,
            embeds: [serverErrorEmbed(error.message)],
            flags: MessageFlags.Ephemeral,
          });
        } else {
          await safeReply(interaction, {
            content: 'Une erreur inattendue est survenue.',
            embeds: [serverErrorEmbed(error.message || 'Erreur inconnue')],
            flags: MessageFlags.Ephemeral,
          });
        }
      }
    });

    client.on('error', (error) => {
      console.error('[discord]', error.message);
    });

    try {
      await awaitDiscordLogin(client, config.discordToken);
      if (this.client === client) this.ready = true;
      return { ok: true };
    } catch (error) {
      if (this.client === client) {
        this.client = null;
        this.ready = false;
        this.memberIntentActive = false;
      }
      if (activeBotClient === client) activeBotClient = null;
      await client.destroy().catch(() => {});
      if (error.code === 'DISALLOWED_INTENTS') {
        return { ok: false, reason: 'disallowed-intents' };
      }
      console.error('[discord] Connexion impossible :', error.message);
      return { ok: false, reason: 'error', error };
    }
  }

  async sendToChannel(channelId, payload, monitorName = '') {
    if (!this.isReady()) throw new Error('Le bot Discord est hors ligne.');
    let channel;
    try {
      channel = await this.client.channels.fetch(channelId);
    } catch (error) {
      const wrapped = new Error(`Salon Discord introuvable ou inaccessible (${monitorName}).`);
      wrapped.permanent = true;
      throw wrapped;
    }
    if (!channel || !channel.isTextBased()) {
      const error = new Error('La destination Discord n’est pas un salon textuel.');
      error.permanent = true;
      throw error;
    }
    try {
      const sent = await Promise.race([
        channel.send({
          ...(payload.content ? { content: payload.content } : {}),
          embeds: payload.embeds,
          components: payload.components,
          allowedMentions: { parse: [] },
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Discord n’a pas répondu dans le délai imparti.')), 15000),
        ),
      ]);
      return sent;
    } catch (error) {
      const permanentCodes = [10003, 50001, 50013];
      if (permanentCodes.includes(error.code)) {
        const wrapped = new Error('Le bot n’a pas les permissions d’écrire dans ce salon.');
        wrapped.permanent = true;
        throw wrapped;
      }
      throw new Error(`Envoi Discord impossible : ${error.message}`);
    }
  }

  async stop() {
    if (this.memberIntentRetryTimer) {
      clearTimeout(this.memberIntentRetryTimer);
      this.memberIntentRetryTimer = null;
    }
    this.memberIntentBlocked = false;
    await this.destroyClient();
  }
}

let activeBotClient = null;

export function createDiscordService() {
  return new DiscordService();
}

export { DiscordService };
