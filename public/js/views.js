import {
  $,
  $$,
  ICON,
  ROUTES,
  formatCompact,
  formatDateEyebrow,
  formatInterval,
  formatNumber,
  formatPrice,
  filtersSummary,
  itemCard,
  monitorPath,
  monitorStatus,
  nextScanLabel,
  plural,
  relativeTime,
  routeInfo,
  shortDomain,
  state,
  statusPill,
  destinationLabel,
  esc,
  emptyState,
  main,
} from './core.js';

function pageActions({ primary = 'Nouvelle surveillance', secondary = '' } = {}) {
  return `
    <div class="page-actions">
      ${secondary}
      <button class="btn btn-primary" type="button" data-action="add-monitor">
        ${ICON('plus')}
        <span>${esc(primary)}</span>
      </button>
    </div>
  `;
}

function eyebrowDate() {
  return `<span class="date-chip">${formatDateEyebrow()}</span>`;
}

function kpiCard({ label, value, unit = '', icon, detail, accent = false }) {
  return `
    <article class="kpi-card${accent ? ' is-accent' : ''}">
      <div class="kpi-top">
        <span>${esc(label)}</span>
        <span class="kpi-icon">${ICON(icon)}</span>
      </div>
      <div class="kpi-value">${formatNumber(value)}${unit ? `<span class="unit">${esc(unit)}</span>` : ''}</div>
      <div class="kpi-foot">${detail}</div>
    </article>
  `;
}

function activityIcon(type) {
  const mapping = {
    items_found: 'zap',
    items_aged: 'clock',
    baseline: 'radar',
    monitor_created: 'plus',
    monitor_updated: 'edit',
    monitor_deleted: 'trash',
    scan_error: 'alert',
  };
  const icon = mapping[type] || 'activity';
  const tone = type === 'items_found' || type === 'baseline' ? 'is-accent' : type === 'scan_error' ? 'is-error' : '';
  return `<span class="activity-icon ${tone}">${ICON(icon)}</span>`;
}

function renderActivity(activity = []) {
  if (!activity.length) {
    return `<div class="activity-empty">L'activité du radar apparaîtra ici dès la première analyse.</div>`;
  }
  return `
    <div class="activity-list">
      ${activity
        .map(
          (entry) => `
        <div class="activity-item">
          ${activityIcon(entry.type)}
          <div class="activity-copy">
            <p>${esc(entry.message)}</p>
            <div class="activity-meta">
              <span data-relative="${esc(entry.createdAt)}">${esc(relativeTime(entry.createdAt))}</span>
              ${entry.monitorName && !String(entry.message).includes(entry.monitorName) ? `<span class="meta-separator"></span><span>${esc(entry.monitorName)}</span>` : ''}
            </div>
          </div>
        </div>
      `,
        )
        .join('')}
    </div>
  `;
}

function renderChart(days = []) {
  const safeDays = days.length
    ? days
    : Array.from({ length: 7 }).map((_, index) => {
        const date = new Date();
        date.setDate(date.getDate() - (6 - index));
        return { date: date.toISOString().slice(0, 10), count: 0 };
      });
  const max = Math.max(1, ...safeDays.map((day) => Number(day.count) || 0));
  const total = safeDays.reduce((sum, day) => sum + (Number(day.count) || 0), 0);
  return `
    <section class="panel chart-panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">${ICON('trend')}Volume capté</h2>
          <p class="panel-subtitle">Annonces découvertes sur 7 jours</p>
        </div>
        <span class="pill">7 JOURS</span>
      </div>
      <div class="chart-wrap">
        <div class="chart-total">
          <strong>${formatNumber(total)}</strong>
          <span>${esc(plural(total, 'annonce'))}</span>
        </div>
        <div class="bar-chart" role="img" aria-label="Annonces captées sur les sept derniers jours">
          ${safeDays
            .map((day) => {
              const count = Number(day.count) || 0;
              const height = count === 0 ? 3 : Math.max(9, Math.round((count / max) * 100));
              const date = new Date(`${day.date}T12:00:00`);
              const label = Number.isNaN(date.getTime())
                ? ''
                : new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(date).replace('.', '');
              return `
                <div class="bar-col${count === 0 ? ' is-zero' : ''}" title="${esc(`${count} ${plural(count, 'annonce')} — ${day.date}`)}">
                  <div class="bar-track"><div class="bar" style="height:${height}%"></div></div>
                  <span class="bar-label">${esc(label)}</span>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
      <div class="chart-foot">
        <span>Détection continue</span>
        <span><strong>${formatNumber(Math.max(...safeDays.map((day) => Number(day.count) || 0)))}</strong> au pic</span>
      </div>
    </section>
  `;
}

function activityPanel(activity = []) {
  return `
    <section class="panel activity-panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">${ICON('activity')}Activité</h2>
          <p class="panel-subtitle">Les derniers mouvements du radar</p>
        </div>
        <span class="live-dot"></span>
      </div>
      ${renderActivity(activity)}
    </section>
  `;
}

function sourceStrip(monitors = []) {
  if (!monitors.length) return '';
  return `
    <section class="panel source-strip">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">${ICON('radar')}Sources en veille</h2>
          <p class="panel-subtitle">${monitors.length} ${plural(monitors.length, 'surveillance')} dans votre radar</p>
        </div>
        <a class="panel-link" href="/surveillances" data-nav="monitors">Gérer ${ICON('arrow-right')}</a>
      </div>
      <div class="source-mini-list">
        ${monitors
          .slice(0, 4)
          .map((monitor) => {
            const meta = monitorStatus(monitor);
            return `
              <a class="source-mini" href="/surveillances" data-nav="monitors" title="${esc(monitor.name)}">
                <span class="source-mini-glyph">${ICON('radar')}</span>
                <span class="source-mini-copy">
                  <strong>${esc(monitor.name)}</strong>
                  <span>${esc(monitorPath(monitor.url))}</span>
                </span>
                <span class="source-mini-meta">
                  <strong>${formatCompact(monitor.itemCount)}</strong>
                  ${esc(meta.label)}
                </span>
              </a>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

export function renderOverviewPage() {
  const overview = state.overview;
  if (!overview) return renderInitialLoader();
  const { stats, monitors, items, activity, days } = overview;
  const active = stats.activeMonitors;
  const errors = stats.errorMonitors;
  const pending = stats.pendingDeliveries;
  const latest = items.slice(0, 6);

  const detailTotal = pending
    ? `${ICON('clock')} ${formatNumber(pending)} alerte${pending > 1 ? 's' : ''} en attente`
    : `${ICON('layers')} ${formatNumber(stats.totalMonitors)} ${plural(stats.totalMonitors, 'source')}`;
  const detailToday = stats.todayItems
    ? `<span class="positive">+${formatNumber(stats.todayItems)}</span> depuis minuit`
    : `${ICON('clock')} en attente de la prochaine trouvaille`;
  const detailAlerts = stats.failedDeliveries
    ? `<span style="color:var(--red)">${formatNumber(stats.failedDeliveries)} échec${stats.failedDeliveries > 1 ? 's' : ''}</span> · ${formatNumber(stats.sentTotal)} au total`
    : pending
      ? `${ICON('clock')} ${formatNumber(pending)} en file d'envoi`
      : `${formatNumber(stats.sentTotal)} ${plural(stats.sentTotal, 'alerte')} depuis le lancement`;
  const detailSources = errors
    ? `<span style="color:var(--amber)">${formatNumber(errors)} ${plural(errors, 'source')} à vérifier</span>`
    : stats.discordConfigured
      ? `${stats.discordReady ? 'Bot Discord connecté' : 'Bot Discord hors ligne'}`
      : `${formatNumber(monitors.filter((monitor) => monitor.webhookConfigured).length)} webhook${monitors.filter((monitor) => monitor.webhookConfigured).length > 1 ? 's' : ''} actif${monitors.filter((monitor) => monitor.webhookConfigured).length > 1 ? 's' : ''}`;

  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow"><span class="eyebrow-line"></span>Vue d'ensemble <span class="meta-separator"></span> ${eyebrowDate()}</div>
        <h1>Le radar, en un coup d'œil.</h1>
        <p>${
          monitors.length
            ? `${formatNumber(active)} ${plural(active, 'source')} active${active > 1 ? 's' : ''} scrute${active > 1 ? 'nt' : ''} Vinted en continu. Chaque nouveauté atterrit ici, puis dans votre Discord.`
            : "Votre radar est prêt. Ajoutez une URL Vinted pour commencer à capter les nouvelles annonces."
        }</p>
      </div>
      ${pageActions()}
    </div>

    <div class="kpi-grid">
      ${kpiCard({
        label: 'Annonces suivies',
        value: stats.totalItems,
        icon: 'tag',
        detail: detailTotal,
      })}
      ${kpiCard({
        label: "Nouvelles aujourd'hui",
        value: stats.todayItems,
        icon: 'zap',
        detail: detailToday,
        accent: true,
      })}
      ${kpiCard({
        label: 'Alertes envoyées',
        value: stats.sentToday,
        icon: 'send',
        detail: detailAlerts,
      })}
      ${kpiCard({
        label: 'Sources actives',
        value: stats.activeMonitors,
        unit: `/ ${formatNumber(stats.totalMonitors)}`,
        icon: 'radar',
        detail: detailSources,
      })}
    </div>

    <div class="overview-grid">
      <div class="overview-main">
        <section class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">${ICON('tag')}Dernières trouvailles</h2>
              <p class="panel-subtitle">Les annonces les plus récemment captées</p>
            </div>
            <a class="panel-link" href="/annonces" data-nav="listings">Tout voir ${ICON('arrow-right')}</a>
          </div>
          ${
            latest.length
              ? `<div class="overview-listings" id="overview-listings">${latest.map((item) => itemCard(item, { compact: true })).join('')}</div>`
              : `<div class="empty-overview">
                  ${emptyState({
                    icon: monitors.length ? 'radar' : 'scan',
                    title: monitors.length ? 'Le radar est silencieux.' : 'Votre première source vous attend.',
                    copy: monitors.length
                      ? "La synchronisation initiale est peut-être encore en cours. Les prochaines annonces apparaîtront ici en direct."
                      : "Collez l'URL d'une recherche, d'un dressing ou d'une marque Vinted. Les nouveautés seront captées automatiquement.",
                    action: `<button class="btn btn-primary" type="button" data-action="add-monitor">${ICON('plus')}<span>Ajouter une source</span></button>`,
                    secondary: monitors.length
                      ? `<a class="btn btn-ghost" href="/annonces" data-nav="listings">Voir les annonces</a>`
                      : '',
                  })}
                </div>`
          }
        </section>
        ${sourceStrip(monitors)}
      </div>
      <aside class="overview-side">
        ${renderChart(days)}
        ${activityPanel(activity)}
      </aside>
    </div>
  `;
}

function renderInitialLoader() {
  main.innerHTML = `
    <div class="initial-loader">
      <span class="loader-ring"></span>
      <p>Chargement du radar…</p>
    </div>
  `;
}

function listingSkeleton(count = 8) {
  return Array.from({ length: count })
    .map(
      () => `
      <div class="listing-skeleton">
        <div class="skeleton skeleton-media"></div>
        <div class="skeleton skeleton-line"></div>
        <div class="skeleton skeleton-line short"></div>
      </div>
    `,
    )
    .join('');
}

function listingsGrid() {
  if (state.listingLoading && !state.listingItems.length) return listingSkeleton(8);
  if (!state.listingItems.length) {
    if (!state.overview?.monitors?.length) {
      return emptyState({
        icon: 'scan',
        title: 'Votre radar est silencieux.',
        copy: "Ajoutez une première URL Vinted pour commencer à capter les nouvelles annonces.",
        action: `<button class="btn btn-primary" type="button" data-action="add-monitor">${ICON('plus')}<span>Ajouter une source</span></button>`,
      });
    }
    return emptyState({
      icon: 'search',
      title: 'Aucune annonce ici.',
      copy: state.listingFilters.search || state.listingFilters.monitor
        ? 'Aucun résultat pour ces filtres. Essayez une autre recherche ou réinitialisez les filtres.'
        : "Les prochaines annonces captées par vos surveillances apparaîtront ici.",
      action:
        state.listingFilters.search || state.listingFilters.monitor
          ? `<button class="btn btn-ghost" type="button" data-action="clear-listing-filters">${ICON('refresh')}<span>Réinitialiser</span></button>`
          : `<button class="btn btn-quiet" type="button" data-action="scan-all">${ICON('scan')}<span>Scanner maintenant</span></button>`,
    });
  }
  return state.listingItems
    .map((item, index) => itemCard(item, { arriving: index < 2 && state.listingItems[0]?.discoveredAt === item.discoveredAt }))
    .join('');
}

function listingsFooter() {
  if (!state.listingItems.length) return '';
  return `
    <div id="listings-footer" class="listings-footer">
      ${
        state.listingHasMore
          ? `<button class="btn btn-ghost" type="button" data-action="load-more" ${state.listingLoading ? 'disabled' : ''}>
              ${state.listingLoading ? '<span class="loader-ring mini-loader"></span>' : ''}
              <span>${state.listingLoading ? 'Chargement…' : 'Charger plus'}</span>
            </button>`
          : `<p>TOUT EST LÀ · ${formatNumber(state.listingTotal)} ${plural(state.listingTotal, 'ANNONCE')}</p>`
      }
    </div>
  `;
}

export function renderNewItemsBanner() {
  const root = $('#new-items-banner-root');
  if (!root) return;
  if (!state.newListings) {
    root.innerHTML = '';
    return;
  }
  const label = `${formatNumber(state.newListings)} nouvelle${state.newListings > 1 ? 's' : ''} annonce${state.newListings > 1 ? 's' : ''}`;
  root.innerHTML = `
    <button class="new-items-banner" type="button" data-action="show-new-listings">
      ${ICON('zap')}
      <span>${label} captée${state.newListings > 1 ? 's' : ''} — afficher</span>
    </button>
  `;
}

export function updateListingsUI() {
  if (state.route !== '/annonces') return;
  const grid = $('#listings-grid');
  const count = $('#listings-count');
  const footer = $('#listings-footer');
  if (grid) grid.innerHTML = listingsGrid();
  if (count) {
    count.textContent = `${formatNumber(state.listingTotal)} ${plural(state.listingTotal, 'annonce')}`;
  }
  if (footer) footer.outerHTML = listingsFooter();
  renderNewItemsBanner();
}

export function renderListingsPage() {
  const monitors = state.overview?.monitors || [];
  const validMonitor = monitors.some((monitor) => monitor.id === state.listingFilters.monitor);
  if (!validMonitor && state.listingFilters.monitor) {
    state.listingFilters.monitor = '';
    state.listingLoaded = false;
  }
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow"><span class="eyebrow-line"></span>Flux d'annonces <span class="meta-separator"></span> ${eyebrowDate()}</div>
        <h1>Les trouvailles du radar.</h1>
        <p>Toutes les annonces captées par vos surveillances, au même endroit. Cliquez sur une annonce pour l'ouvrir sur Vinted.</p>
      </div>
      ${pageActions()}
    </div>
    <div class="filter-bar">
      <div class="filter-search">
        <span class="input-icon">${ICON('search')}</span>
        <input id="listing-search" type="search" autocomplete="off" placeholder="Rechercher un titre, une marque, une taille…" value="${esc(state.listingFilters.search)}" />
      </div>
      <div class="filter-divider"></div>
      <div class="filter-select">
        <select id="listing-monitor-filter" aria-label="Filtrer par surveillance">
          <option value="">Toutes les sources</option>
          ${monitors
            .map(
              (monitor) =>
                `<option value="${esc(monitor.id)}" ${state.listingFilters.monitor === monitor.id ? 'selected' : ''}>${esc(monitor.name)}</option>`,
            )
            .join('')}
        </select>
      </div>
      <div class="filter-select">
        <select id="listing-sort" aria-label="Trier les annonces">
          <option value="recent" ${state.listingFilters.sort === 'recent' ? 'selected' : ''}>Plus récentes</option>
          <option value="price_asc" ${state.listingFilters.sort === 'price_asc' ? 'selected' : ''}>Prix croissant</option>
          <option value="price_desc" ${state.listingFilters.sort === 'price_desc' ? 'selected' : ''}>Prix décroissant</option>
        </select>
      </div>
      <div class="filter-divider"></div>
      <button class="icon-btn" type="button" data-action="reload-listings" aria-label="Actualiser les annonces" title="Actualiser">${ICON('refresh')}</button>
      <span class="filter-count" id="listings-count">${formatNumber(state.listingTotal || 0)} ${plural(state.listingTotal || 0, 'annonce')}</span>
    </div>
    <div id="new-items-banner-root"></div>
    <div class="listings-layout">
      <div class="listing-grid" id="listings-grid">${listingsGrid()}</div>
      ${listingsFooter()}
    </div>
  `;
  renderNewItemsBanner();
}

function ageLimitLabel(hours) {
  const value = Number(hours) || 0;
  if (value === -1) return 'Nouvelles uniquement';
  if (!value) return '';
  if (value >= 24 && value % 24 === 0) {
    const days = value / 24;
    return days === 1 ? '24 h' : `${days} j`;
  }
  return `${value} h`;
}

function monitorCard(monitor) {
  const meta = monitorStatus(monitor);
  const filterText = filtersSummary(monitor.filters);
  const itemDestination = destinationLabel(monitor);
  const ageLimit = ageLimitLabel(monitor.maxAgeHours);
  return `
    <article class="monitor-card${monitor.status === 'error' ? ' is-error' : ''}${!monitor.enabled ? ' is-paused' : ''}" data-monitor-card="${esc(monitor.id)}">
      <div class="monitor-head">
        <span class="monitor-glyph">${ICON('radar')}</span>
        <div class="monitor-title">
          <div class="monitor-title-head">
            <h3>${esc(monitor.name)}</h3>
            ${statusPill(monitor)}
          </div>
          <a class="monitor-url" href="${esc(monitor.url)}" target="_blank" rel="noopener noreferrer" title="${esc(monitor.url)}">
            ${ICON('link')} ${esc(monitorPath(monitor.url))}
          </a>
        </div>
        <div class="monitor-actions-head">
          <button class="icon-btn mini" type="button" data-action="toggle-monitor" data-id="${esc(monitor.id)}" aria-label="${monitor.enabled ? 'Mettre en pause' : 'Reprendre'}" title="${monitor.enabled ? 'Mettre en pause' : 'Reprendre'}">
            ${ICON(monitor.enabled ? 'pause' : 'play')}
          </button>
          <button class="icon-btn mini" type="button" data-action="delete-monitor" data-id="${esc(monitor.id)}" aria-label="Supprimer la surveillance" title="Supprimer">
            ${ICON('trash')}
          </button>
        </div>
      </div>
      <div class="monitor-stats">
        <div class="monitor-stat"><span>Annonces</span><strong>${formatNumber(monitor.itemCount)}</strong></div>
        <div class="monitor-stat"><span>Aujourd'hui</span><strong>${formatNumber(monitor.todayCount)}</strong></div>
        <div class="monitor-stat"><span>Fréquence</span><strong>${esc(formatInterval(monitor.intervalSeconds))}</strong></div>
        <div class="monitor-stat"><span>Prochain scan</span><strong class="is-muted" data-countdown="${esc(monitor.nextCheckAt)}" data-status="${esc(monitor.status)}">${esc(nextScanLabel(monitor.nextCheckAt, monitor.status))}</strong></div>
      </div>
      <div class="monitor-info">
        <span class="monitor-info-item ${monitor.webhookConfigured || monitor.discordConfigured ? 'is-on' : ''}">
          ${ICON(monitor.discordConfigured && !monitor.webhookConfigured ? 'message' : 'send')} ${esc(itemDestination)}
        </span>
        <span class="monitor-info-item">${ICON('clock')} <span data-relative="${esc(monitor.lastSuccessAt)}">${esc(relativeTime(monitor.lastSuccessAt))}</span></span>
        ${
          ageLimit
            ? `<span class="monitor-info-item is-on" title="${ageLimit === 'Nouvelles uniquement' ? 'Seules les nouvelles annonces sont envoyées sur Discord' : 'Les annonces plus anciennes ne sont pas envoyées sur Discord'}">${ICON('clock')} ${ageLimit === 'Nouvelles uniquement' ? esc(ageLimit) : `Âge max ${esc(ageLimit)}`}</span>`
            : ''
        }
        ${filterText ? `<span class="monitor-info-item is-on" title="${esc(filterText)}">${ICON('sliders')} ${esc(filterText)}</span>` : ''}
        ${monitor.source === 'discord' ? `<span class="monitor-info-item is-discord">${ICON('message')} via /znk</span>` : ''}
      </div>
      ${
        monitor.lastError
          ? `<div class="monitor-error">${ICON('alert')}<span>${esc(monitor.lastError)}</span></div>`
          : ''
      }
      <div class="monitor-foot">
        <button class="btn btn-quiet" type="button" data-action="scan-monitor" data-id="${esc(monitor.id)}">${ICON('scan')}<span>Scanner</span></button>
        <button class="btn btn-ghost${!monitor.webhookConfigured && !monitor.discordConfigured ? ' is-unavailable' : ''}" type="button" data-action="test-monitor" data-id="${esc(monitor.id)}" ${!monitor.webhookConfigured && !monitor.discordConfigured ? 'disabled title="Ajoutez un webhook pour tester"' : ''}>
          ${ICON('send')}<span>Tester</span>
        </button>
        <span class="monitor-foot-spacer"></span>
        <button class="btn btn-ghost" type="button" data-action="edit-monitor" data-id="${esc(monitor.id)}">${ICON('edit')}<span>Modifier</span></button>
      </div>
    </article>
  `;
}

export function renderMonitorsPage() {
  const monitors = state.overview?.monitors || [];
  const active = monitors.filter((monitor) => monitor.enabled).length;
  const paused = monitors.filter((monitor) => !monitor.enabled).length;
  const errors = monitors.filter((monitor) => monitor.status === 'error').length;
  const pending = state.overview?.stats?.pendingDeliveries || 0;

  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow"><span class="eyebrow-line"></span>Surveillances <span class="meta-separator"></span> ${eyebrowDate()}</div>
        <h1>Vos sources, sous contrôle.</h1>
        <p>Recherches, dressings, marques : chaque source est analysée à son propre rythme. Les nouveautés sont mémorisées, puis poussées sur Discord.</p>
      </div>
      ${pageActions()}
    </div>
    ${
      monitors.length
        ? `<div class="page-summary">
            <span class="summary-item">${ICON('radar')}<strong>${formatNumber(active)}</strong> ${plural(active, 'active', 'actives')}</span>
            <span class="summary-divider"></span>
            <span class="summary-item">${ICON('pause-circle')}<strong>${formatNumber(paused)}</strong> en pause</span>
            <span class="summary-divider"></span>
            <span class="summary-item">${ICON('alert')}<strong>${formatNumber(errors)}</strong> ${plural(errors, 'erreur')}</span>
            <span class="summary-divider"></span>
            <span class="summary-item">${ICON('send')}<strong>${formatNumber(pending)}</strong> ${plural(pending, 'alerte')} en file</span>
            <span class="summary-spacer"></span>
            <span class="summary-hint">Dernière analyse ${esc(relativeTime(state.overview?.stats?.lastSuccess))}</span>
          </div>
          <div class="monitor-grid">
            ${monitors.map(monitorCard).join('')}
            <button class="add-source-card" type="button" data-action="add-monitor">
              <span class="add-source-plus">${ICON('plus')}</span>
              <strong>Ajouter une source</strong>
              <span>Recherche, dressing ou marque Vinted</span>
            </button>
          </div>`
        : `<section class="panel">
            ${emptyState({
              icon: 'radar',
              title: 'Votre radar attend sa première source.',
              copy: "Ajoutez une URL de recherche, de dressing ou de marque Vinted. Le premier scan établit la référence, puis chaque nouveauté est captée en continu.",
              action: `<button class="btn btn-primary" type="button" data-action="add-monitor">${ICON('plus')}<span>Ajouter une source</span></button>`,
              secondary: `<button class="btn btn-ghost" type="button" data-action="open-guide">${ICON('help')}<span>Voir le guide</span></button>`,
            })}
          </section>`
    }
  `;
}

function deliveryStatus(delivery) {
  if (delivery.status === 'sent') return `<span class="pill pill-green">Envoyée</span>`;
  if (delivery.status === 'failed') return `<span class="pill pill-red">Échec</span>`;
  if (delivery.status === 'sending') return `<span class="pill pill-accent">Envoi</span>`;
  return `<span class="pill pill-amber">En file</span>`;
}

function renderDeliveries() {
  if (state.deliveriesLoading && !state.deliveries.length) {
    return `<div class="delivery-list">${Array.from({ length: 5 })
      .map(
        () => `<div class="delivery-item"><div class="skeleton" style="width:35px;height:44px;flex:0 0 auto;border-radius:5px"></div><div class="delivery-copy"><div class="skeleton" style="width:60%;height:9px"></div><div class="skeleton" style="width:35%;height:7px;margin-top:5px"></div></div></div>`,
      )
      .join('')}</div>`;
  }
  if (!state.deliveries.length) {
    return emptyState({
      icon: 'bell',
      title: 'Aucune alerte envoyée.',
      copy: "Les alertes Discord apparaîtront ici dès qu'une nouvelle annonce sera captée. La synchronisation initiale ne déclenche volontairement aucune alerte.",
      action: `<button class="btn btn-quiet" type="button" data-action="add-monitor">${ICON('plus')}<span>Ajouter une surveillance</span></button>`,
    });
  }

  return `
    <div class="delivery-list">
      ${state.deliveries
        .map(
          (delivery) => `
          <div class="delivery-item">
            <div class="delivery-thumb">
              ${delivery.itemImage ? `<img src="${esc(delivery.itemImage)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : ''}
            </div>
            <div class="delivery-copy">
              <strong>${esc(delivery.itemTitle || 'Annonce supprimée')}</strong>
              <span>${esc(delivery.monitorName || 'Surveillance')} · ${esc(delivery.destinationType === 'webhook' ? 'Webhook Discord' : 'Salon Discord')}${delivery.priceCents !== null ? ` · ${formatPrice(delivery.priceCents, delivery.currency)}` : ''}</span>
            </div>
            <div class="delivery-status">
              ${deliveryStatus(delivery)}
              <span class="delivery-time" data-relative="${esc(delivery.sentAt || delivery.createdAt)}">${esc(relativeTime(delivery.sentAt || delivery.createdAt))}</span>
              ${delivery.status === 'failed' ? `<button class="text-button" type="button" data-action="retry-delivery" data-id="${delivery.id}">Réessayer</button>` : ''}
            </div>
          </div>
          ${delivery.lastError ? `<div class="delivery-error" title="${esc(delivery.lastError)}">${esc(delivery.lastError)}</div>` : ''}
        `,
        )
        .join('')}
    </div>
  `;
}

export function renderAlertsPage() {
  const monitors = state.overview?.monitors || [];
  const stats = state.overview?.stats;
  const destinations = monitors.filter((monitor) => monitor.webhookConfigured || monitor.discordConfigured);
  const errors = monitors.filter((monitor) => monitor.status === 'error');
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow"><span class="eyebrow-line"></span>Alertes <span class="meta-separator"></span> ${eyebrowDate()}</div>
        <h1>Chaque trouvaille, au bon endroit.</h1>
        <p>Quand une annonce apparaît, ZNK COP l'envoie sur Discord avec sa photo, son prix et un lien direct — sans jamais noyer le salon.</p>
      </div>
      ${pageActions({ primary: 'Nouvelle surveillance' })}
    </div>
    <div class="alerts-grid">
      <aside class="alerts-side">
        <section class="alert-info-card">
          <h3>Une alerte, pas un spam.</h3>
          <p>Le premier scan est silencieux. Ensuite, chaque nouvelle annonce déclenche un message unique. Les doublons sont automatiquement écartés.</p>
          <button class="btn btn-quiet btn-sm" type="button" data-action="open-guide">${ICON('help')}<span>Configurer un webhook</span></button>
          <div class="bot-status-row">
            <span class="live-dot" style="${!stats?.discordReady ? 'background:var(--muted-2);box-shadow:none;animation:none' : ''}"></span>
            ${stats?.discordConfigured ? (stats.discordReady ? 'Bot Discord connecté' : 'Bot Discord configuré · hors ligne') : 'Bot Discord non configuré · webhooks disponibles'}
          </div>
        </section>

        <section class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">${ICON('send')}Destinations</h2>
              <p class="panel-subtitle">${destinations.length} ${plural(destinations.length, 'source')} reliée${destinations.length > 1 ? 's' : ''} à Discord</p>
            </div>
            <span class="pill ${destinations.length ? 'pill-accent' : ''}">DISCORD</span>
          </div>
          ${
            monitors.length
              ? `<div class="destination-list">
                  ${monitors
                    .map(
                      (monitor) => `
                      <div class="destination-item">
                        <span class="destination-icon">${ICON(monitor.webhookConfigured ? 'message' : monitor.discordConfigured ? 'message' : 'inbox')}</span>
                        <span class="destination-info">
                          <strong>${esc(monitor.name)}</strong>
                          <span>${esc(destinationLabel(monitor))}</span>
                        </span>
                        ${
                          monitor.webhookConfigured || monitor.discordConfigured
                            ? `<button class="btn btn-ghost" type="button" data-action="test-monitor" data-id="${esc(monitor.id)}">Tester</button>`
                            : `<button class="btn btn-ghost" type="button" data-action="edit-monitor" data-id="${esc(monitor.id)}">Configurer</button>`
                        }
                      </div>
                    `,
                    )
                    .join('')}
                </div>`
              : `<div class="activity-empty">Ajoutez une surveillance pour configurer une destination.</div>`
          }
        </section>

        ${
          errors.length
            ? `<section class="alert-info-card">
                <h3>${ICON('alert')} ${errors.length} ${plural(errors.length, 'source')} en erreur</h3>
                <p>${esc(errors.map((monitor) => monitor.name).join(', '))} — Vinted a peut-être limité la requête. Le radar réessaiera automatiquement.</p>
              </section>`
            : ''
        }
      </aside>

      <section class="panel">
        <div class="panel-head">
          <div>
            <h2 class="panel-title">${ICON('bell')}Journal des alertes</h2>
            <p class="panel-subtitle">Les ${Math.min(state.deliveries.length, 40)} dernières alertes traitées</p>
          </div>
          <span class="pill ${stats?.failedDeliveries ? 'pill-red' : 'pill-green'}">${stats?.failedDeliveries ? `${stats.failedDeliveries} ÉCHEC${stats.failedDeliveries > 1 ? 'S' : ''}` : 'OPÉRATIONNEL'}</span>
        </div>
        ${renderDeliveries()}
      </section>
    </div>
  `;
}

export function renderRoute() {
  const route = routeInfo();
  state.route = route.path;
  if (!state.overview) {
    renderInitialLoader();
    return;
  }
  if (route.key === 'overview') renderOverviewPage();
  else if (route.key === 'listings') renderListingsPage();
  else if (route.key === 'monitors') renderMonitorsPage();
  else if (route.key === 'alertes') renderAlertsPage();
  updateChrome();
  main.setAttribute('aria-busy', 'false');
}

export function updateChrome() {
  const route = ROUTES[state.route] ? { path: state.route, ...ROUTES[state.route] } : ROUTES['/'];
  const overview = state.overview;
  const stats = overview?.stats;
  const monitors = overview?.monitors || state.monitors || [];
  const active = stats?.activeMonitors ?? monitors.filter((monitor) => monitor.enabled).length;
  const errors = stats?.errorMonitors ?? monitors.filter((monitor) => monitor.status === 'error').length;

  document.title = `${route.title} · ZNK COP`;
  const current = $('#breadcrumb-current');
  if (current) current.textContent = route.label;
  $$('.nav-item[data-nav]').forEach((item) => {
    const target = item.getAttribute('data-nav');
    item.classList.toggle(
      'active',
      (target === 'overview' && route.key === 'overview') ||
        (target === 'listings' && route.key === 'listings') ||
        (target === 'monitors' && route.key === 'monitors') ||
        (target === 'alerts' && route.key === 'alertes'),
    );
  });

  const listCount = $('#nav-listings-count');
  if (listCount) listCount.textContent = formatCompact(stats?.totalItems || 0);
  const monitorCount = $('#nav-monitors-count');
  if (monitorCount) monitorCount.textContent = formatCompact(monitors.length);

  const alertDot = $('#nav-alerts-dot');
  if (alertDot) alertDot.hidden = !(stats?.failedDeliveries > 0 || errors > 0);

  const systemDot = $('#system-status-dot');
  const systemLabel = $('#system-status-label');
  const systemCopy = $('#system-card-copy');
  const systemPulse = $('#system-pulse');
  const lastScan = $('#last-scan-value');
  if (systemLabel && systemCopy && systemDot) {
    systemDot.className = 'status-dot';
    if (errors > 0) {
      systemDot.classList.add('is-warning');
      systemLabel.textContent = 'Attention requise';
      systemCopy.textContent = `${errors} ${plural(errors, 'source')} en erreur. Le radar réessaiera automatiquement.`;
    } else if (active > 0) {
      systemLabel.textContent = 'Radar opérationnel';
      systemCopy.textContent = `${active} ${plural(active, 'source')} surveille${active > 1 ? 'nt' : ''} Vinted en continu.`;
    } else if (monitors.length) {
      systemDot.classList.add('is-idle');
      systemLabel.textContent = 'Radar en pause';
      systemCopy.textContent = 'Reprenez une surveillance pour relancer la détection.';
    } else {
      systemDot.classList.add('is-idle');
      systemLabel.textContent = 'Radar en veille';
      systemCopy.textContent = 'Ajoutez une première source pour commencer.';
    }
    if (systemPulse) systemPulse.hidden = active === 0;
  }
  if (lastScan) lastScan.textContent = relativeTime(stats?.lastSuccess);
  const version = $('#app-version');
  if (version) version.textContent = `v${state.auth.version || '1.0.0'}`;

  const globalScan = $('#global-scan-btn');
  if (globalScan) {
    globalScan.disabled = active === 0;
    globalScan.title = active ? 'Lancer un scan sur toutes les sources' : 'Aucune source active';
  }

  const avatar = $('.topbar-avatar');
  if (avatar) avatar.hidden = !state.auth.required;
  const sidebarUser = $('#sidebar-user');
  if (sidebarUser) sidebarUser.hidden = !state.auth.required;
}

export function updateCountdowns() {
  $$('[data-countdown]').forEach((element) => {
    const status = element.getAttribute('data-status') || '';
    element.textContent = nextScanLabel(element.getAttribute('data-countdown'), status);
  });
  $$('[data-relative]').forEach((element) => {
    element.textContent = relativeTime(element.getAttribute('data-relative'));
  });
}
