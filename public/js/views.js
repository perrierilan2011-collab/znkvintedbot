import {
  $,
  $$,
  ICON,
  ITEM_COLOR_LABELS,
  ITEM_TYPE_LABELS,
  ROUTES,
  formatCompact,
  formatDateEyebrow,
  formatDateTime,
  formatInterval,
  formatNumber,
  formatPrice,
  filtersSummary,
  getLanguage,
  itemCard,
  locale,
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
  featureLockText,
  main,
  t,
} from './core.js';

function pageActions({ primary = 'Nouvelle recherche', secondary = '', className = '' } = {}) {
  return `
    <div class="page-actions${className ? ` ${className}` : ''}">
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

function pageEyebrow(index, label, extra = true) {
  return `<div class="eyebrow"><span class="eyebrow-index">${index}</span><span class="eyebrow-rule"></span><span>${label}</span>${
    extra ? ` <span class="meta-separator"></span> ${eyebrowDate()}` : ''
  }</div>`;
}

function anchorNav(items = []) {
  if (!items.length) return '';
  return `
    <nav class="page-anchors" aria-label="${esc(t('Sections de la page'))}">
      ${items
        .map(
          ([index, href, label]) =>
            `<a class="anchor-link" href="${esc(href)}"><span class="anchor-index">${index}</span><span>${esc(label)}</span></a>`,
        )
        .join('')}
    </nav>
  `;
}

function copyButton(value, label, { className = 'icon-btn mini copy-confirm' } = {}) {
  return `<button class="${className}" type="button" data-action="copy-text" data-copy="${esc(value)}" aria-label="${esc(label)}" title="${esc(label)}">${ICON('copy')}</button>`;
}

function statSkeleton() {
  return `
    <div class="kpi-card kpi-skeleton" aria-hidden="true">
      <div class="skeleton skeleton-line tiny"></div>
      <div class="skeleton skeleton-value"></div>
      <div class="skeleton skeleton-line short"></div>
    </div>
  `;
}

function cardSkeleton(rows = 3) {
  return `
    <div class="panel skeleton-panel" aria-hidden="true">
      <div class="skeleton skeleton-line tiny"></div>
      <div class="skeleton skeleton-line medium"></div>
      ${Array.from({ length: rows })
        .map(
          () => `
            <div class="skeleton-row">
              <div class="skeleton skeleton-avatar"></div>
              <div class="skeleton-row-copy">
                <div class="skeleton skeleton-line"></div>
                <div class="skeleton skeleton-line short"></div>
              </div>
            </div>
          `,
        )
        .join('')}
    </div>
  `;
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
    items_filtered: 'sliders',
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
    return `<div class="activity-empty">L'activité des recherches apparaîtra ici dès la première analyse.</div>`;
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

function renderChart(days = [], { id = 'overview-volume' } = {}) {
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
    <section class="panel chart-panel" id="${esc(id)}">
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
          <span>${esc(t(total === 1 ? 'annonce' : 'annonces'))}</span>
        </div>
        <div class="bar-chart" role="img" aria-label="Annonces captées sur les sept derniers jours">
          ${safeDays
            .map((day) => {
              const count = Number(day.count) || 0;
              const height = count === 0 ? 3 : Math.max(9, Math.round((count / max) * 100));
              const date = new Date(`${day.date}T12:00:00`);
              const label = Number.isNaN(date.getTime())
                ? ''
                : new Intl.DateTimeFormat(locale(), { weekday: 'short' }).format(date).replace('.', '');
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
    <section class="panel activity-panel" id="overview-activity">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">${ICON('activity')}Activité</h2>
          <p class="panel-subtitle">Les derniers mouvements des recherches</p>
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
          <h2 class="panel-title">${ICON('radar')}Recherches actives</h2>
          <p class="panel-subtitle">${monitors.length} ${plural(monitors.length, 'recherche')} suivie${monitors.length > 1 ? 's' : ''}</p>
        </div>
        <a class="panel-link" href="/recherches" data-nav="monitors">Gérer ${ICON('arrow-right')}</a>
      </div>
      <div class="source-mini-list">
        ${monitors
          .slice(0, 4)
          .map((monitor) => {
            const meta = monitorStatus(monitor);
            return `
              <a class="source-mini" href="/recherches" data-nav="monitors" title="${esc(monitor.name)}">
                <span class="source-mini-glyph">${ICON('radar')}</span>
                <span class="source-mini-copy">
                  <strong data-i18n-skip>${esc(monitor.name)}</strong>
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
    ? `${ICON('clock')} ${formatNumber(pending)} notification${pending > 1 ? 's' : ''} en attente`
    : `${ICON('layers')} ${formatNumber(stats.totalMonitors)} ${plural(stats.totalMonitors, 'recherche')}`;
  const detailToday = stats.todayItems
    ? `<span class="positive">+${formatNumber(stats.todayItems)}</span> depuis minuit`
    : `${ICON('clock')} en attente de la prochaine trouvaille`;
  const detailAlerts = stats.failedDeliveries
    ? `<span style="color:var(--red)">${formatNumber(stats.failedDeliveries)} échec${stats.failedDeliveries > 1 ? 's' : ''}</span> · ${formatNumber(stats.sentTotal)} au total`
    : pending
      ? `${ICON('clock')} ${formatNumber(pending)} en file d'envoi`
      : `${formatNumber(stats.sentTotal)} ${plural(stats.sentTotal, 'notification')} depuis le lancement`;
  const detailRecherches = errors
    ? `<span style="color:var(--amber)">${formatNumber(errors)} ${plural(errors, 'recherche')} à vérifier</span>`
    : stats.discordConfigured
      ? `${stats.discordReady ? 'Bot Discord connecté' : 'Bot Discord hors ligne'}`
      : `${formatNumber(monitors.filter((monitor) => monitor.webhookConfigured).length)} webhook${monitors.filter((monitor) => monitor.webhookConfigured).length > 1 ? 's' : ''} actif${monitors.filter((monitor) => monitor.webhookConfigured).length > 1 ? 's' : ''}`;

  main.innerHTML = `
    <div class="page-head">
      <div>
        ${pageEyebrow('01', "Vue d'ensemble")}
        <h1>Vos recherches, <em>en un coup d'œil.</em></h1>
        <p>${
          monitors.length
            ? `${formatNumber(active)} ${plural(active, 'recherche')} active${active > 1 ? 's' : ''} analyse${active > 1 ? 'nt' : ''} Vinted en continu. Chaque nouveauté atterrit ici, puis dans votre Discord.`
            : "Vos recherches sont prêtes. Ajoutez une URL Vinted pour commencer à capter les nouvelles annonces."
        }</p>
      </div>
      ${pageActions()}
    </div>

    ${anchorNav([
      ['01', '#overview-metrics', t('Chiffres clés')],
      ['02', '#overview-latest', t('Dernières trouvailles')],
      ['03', '#overview-volume', t('Volume capté')],
      ['04', '#overview-activity', t('Activité')],
    ])}

    <div class="kpi-grid" id="overview-metrics">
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
        label: 'Notifications envoyées',
        value: stats.sentToday,
        icon: 'send',
        detail: detailAlerts,
      })}
      ${kpiCard({
        label: 'Recherches actives',
        value: stats.activeMonitors,
        unit: `/ ${formatNumber(stats.totalMonitors)}`,
        icon: 'radar',
        detail: detailRecherches,
      })}
    </div>

    <div class="overview-grid">
      <div class="overview-main">
        <section class="panel" id="overview-latest">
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
                    title: monitors.length ? 'Aucune annonce pour le moment.' : 'Votre première recherche vous attend.',
                    copy: monitors.length
                      ? "La synchronisation initiale est peut-être encore en cours. Les prochaines annonces apparaîtront ici en direct."
                      : "Collez l'URL d'une recherche, d'un dressing ou d'une marque Vinted. Les nouveautés seront captées automatiquement.",
                    action: `<button class="btn btn-primary" type="button" data-action="add-monitor">${ICON('plus')}<span>Ajouter une recherche</span></button>`,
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
    <div class="page-loading-skeleton" aria-busy="true" aria-live="polite">
      <div class="skeleton skeleton-eyebrow"></div>
      <div class="skeleton skeleton-title"></div>
      <div class="skeleton skeleton-subtitle"></div>
      <div class="kpi-grid">${Array.from({ length: 4 }).map(statSkeleton).join('')}</div>
      <div class="overview-grid">
        <div class="overview-main">${cardSkeleton(4)}</div>
        <aside class="overview-side">${cardSkeleton(2)}${cardSkeleton(3)}</aside>
      </div>
      <span class="sr-only">Chargement des recherches…</span>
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

function selectedValues(value) {
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
}

function hasListingFilters() {
  const filters = state.listingFilters;
  return Boolean(
    filters.search ||
      filters.monitor ||
      selectedValues(filters.condition).length ||
      selectedValues(filters.brand).length ||
      selectedValues(filters.size).length ||
      selectedValues(filters.category).length ||
      selectedValues(filters.color).length ||
      filters.minPrice ||
      filters.maxPrice,
  );
}

function facetValueLabel(group, value) {
  if (group === 'category') return ITEM_TYPE_LABELS[value] || value;
  if (group === 'color') return ITEM_COLOR_LABELS[value] || value;
  return value;
}

function facetMenu(group, label, allLabel, items, selected) {
  const list = Array.isArray(items) ? items : [];
  const selectedList = selectedValues(selected);
  const normalized = new Set(list.map((entry) => String(entry.value).toLowerCase()));
  const extras = selectedList
    .filter((value) => !normalized.has(String(value).toLowerCase()))
    .map((value) => ({ value, count: 0 }));
  const all = [...list, ...extras];
  const searchable = group === 'brand' || group === 'size' || all.length > 10;
  const summary =
    selectedList.length > 0
      ? `${selectedList.length} sélectionné${selectedList.length > 1 ? 's' : ''}`
      : allLabel;
  return `
    <details class="facet-menu" data-facet-menu="${group}">
      <summary aria-label="${esc(label)}">
        <span class="facet-title">${esc(label)}</span>
        <span class="facet-selection">${esc(summary)}</span>
        <svg class="icon summary-chevron"><use href="#i-chevron-down"></use></svg>
      </summary>
      <div class="facet-popover">
        ${
          searchable
            ? `<div class="facet-search"><span class="input-icon">${ICON('search')}</span><input type="search" autocomplete="off" placeholder="Rechercher…" data-facet-search="${group}" aria-label="Rechercher dans ${esc(label)}" /></div>`
            : ''
        }
        <div class="facet-options">
          ${
            all.length
              ? all
                  .map((entry) => {
                    const value = String(entry.value);
                    const active = selectedList.some((item) => String(item).toLowerCase() === value.toLowerCase());
                    const display = facetValueLabel(group, value);
                    return `<label class="facet-option" data-search="${esc(`${value} ${display}`.toLowerCase())}">
                      <input type="checkbox" data-facet="${group}" value="${esc(value)}" ${active ? 'checked' : ''} />
                      <span class="facet-option-label"${group === 'brand' ? ' data-i18n-skip' : ''}>${esc(display)}</span>
                      <span class="facet-count">${formatNumber(entry.count || 0)}</span>
                    </label>`;
                  })
                  .join('')
              : `<p class="facet-empty">Aucune valeur disponible.</p>`
          }
        </div>
        <div class="facet-actions">
          <span>${formatNumber(all.length)} option${all.length > 1 ? 's' : ''}</span>
          <button class="text-button" type="button" data-action="clear-facet" data-facet="${group}">Effacer</button>
        </div>
      </div>
    </details>
  `;
}

function listingsGrid() {
  if (state.listingLoading && !state.listingItems.length) return listingSkeleton(state.listingView === 'feed' ? 3 : 8);
  if (!state.listingItems.length) {
    if (!state.overview?.monitors?.length) {
      return emptyState({
        icon: 'scan',
        title: 'Vos recherches sont silencieuses.',
        copy: "Ajoutez une première URL Vinted pour commencer à capter les nouvelles annonces.",
        action: `<button class="btn btn-primary" type="button" data-action="add-monitor">${ICON('plus')}<span>Ajouter une recherche</span></button>`,
      });
    }
    return emptyState({
      icon: 'search',
      title: 'Aucune annonce ici.',
      copy: hasListingFilters()
        ? 'Aucun résultat pour ces filtres. Essayez d’élargir le prix, la marque ou l’état, ou réinitialisez les filtres.'
        : "Les prochaines annonces captées par vos recherches apparaîtront ici.",
      action: hasListingFilters()
        ? `<button class="btn btn-ghost" type="button" data-action="clear-listing-filters">${ICON('refresh')}<span>Réinitialiser</span></button>`
        : `<button class="btn btn-quiet${state.access?.manualScan === false ? ' is-vip-locked' : ''}" type="button" data-action="scan-all" ${state.access?.manualScan === false ? `disabled title="${featureLockText('manual_scan')}"` : ''}>${ICON('scan')}<span>Scanner maintenant</span></button>`,
    });
  }
  return state.listingItems
    .map((item, index) => itemCard(item, { arriving: index < 2 && state.listingItems[0]?.discoveredAt === item.discoveredAt, priority: index < 4 }))
    .join('');
}

function reconcileListingsGrid(grid) {
  if (state.listingLoading && !state.listingItems.length) {
    grid.innerHTML = listingSkeleton(state.listingView === 'feed' ? 3 : 8);
    return;
  }
  if (!state.listingItems.length) {
    grid.innerHTML = listingsGrid();
    return;
  }
  const desired = state.listingItems;
  const indexById = new Map(desired.map((item, index) => [String(item.id ?? ''), index]));
  const cards = [...grid.children].filter((child) => child.classList.contains('listing-card'));
  if (!cards.length) {
    grid.innerHTML = listingsGrid();
    return;
  }

  const stale = cards.filter((card) => !indexById.has(card.dataset.itemId));
  for (const card of stale) card.remove();

  let previous = -1;
  let ordered = true;
  const currentIndexes = [];
  for (const card of grid.children) {
    if (!card.classList.contains('listing-card')) continue;
    const index = indexById.get(card.dataset.itemId);
    if (index === undefined || index < previous) {
      ordered = false;
      break;
    }
    previous = index;
    currentIndexes.push(index);
  }
  if (!ordered) {
    grid.innerHTML = listingsGrid();
    return;
  }

  const currentIds = new Set(
    [...grid.children].filter((child) => child.classList.contains('listing-card')).map((card) => card.dataset.itemId),
  );
  const missing = desired.filter((item) => !currentIds.has(String(item.id ?? '')));
  if (!missing.length) return;

  const firstExisting = currentIndexes.length ? Math.min(...currentIndexes) : desired.length;
  const allBeforeExisting = missing.every((item) => indexById.get(String(item.id ?? '')) < firstExisting);
  if (!allBeforeExisting) {
    grid.innerHTML = listingsGrid();
    return;
  }

  const anchor = grid.firstElementChild;
  const firstDiscoveredAt = desired[0]?.discoveredAt;
  for (const item of missing) {
    const template = document.createElement('template');
    template.innerHTML = itemCard(item, {
      arriving: indexById.get(String(item.id ?? '')) < 2 && firstDiscoveredAt === item.discoveredAt,
      priority: (indexById.get(String(item.id ?? '')) || 0) < 4,
    }).trim();
    grid.insertBefore(template.content.firstElementChild, anchor);
  }
}

function listingsFooter() {
  const total = Math.max(0, Number(state.listingTotal) || 0);
  if (!state.listingItems.length && !total) return '';
  const totalPages = Math.max(1, Math.ceil(total / state.listingLimit));
  if (totalPages <= 1) return '';
  const page = Math.min(Math.max(1, state.listingPage || 1), totalPages);
  const windowSize = Math.min(7, totalPages);
  let start = Math.max(1, page - Math.floor(windowSize / 2));
  let end = start + windowSize - 1;
  if (end > totalPages) {
    end = totalPages;
    start = end - windowSize + 1;
  }
  const dots = [];
  for (let index = start; index <= end; index += 1) {
    dots.push(
      `<button class="pagination-dot${index === page ? ' is-active' : ''}" type="button" data-action="listings-page" data-page="${index}" aria-label="${t('Page')} ${index}" ${index === page ? 'aria-current="page"' : ''} ${state.listingLoading ? 'disabled' : ''}></button>`,
    );
  }
  return `
    <div id="listings-footer" class="listings-footer listings-pagination${state.listingLoading ? ' is-loading' : ''}">
      <button class="pagination-arrow" type="button" data-action="listings-prev" aria-label="${t('Page précédente')}" ${page <= 1 || state.listingLoading ? 'disabled' : ''}>
        ${ICON('chevron-left')}
      </button>
      <div class="pagination-dots">${dots.join('')}</div>
      <button class="pagination-arrow" type="button" data-action="listings-next" aria-label="${t('Page suivante')}" ${page >= totalPages || state.listingLoading ? 'disabled' : ''}>
        ${ICON('chevron-right')}
      </button>
    </div>
  `;
}

let lastFacetSignature = '';

export function updateListingFacetsUI() {
  const facets = state.listingFacets || { brands: [], sizes: [], conditions: [], categories: [], colors: [] };
  const signature = JSON.stringify([
    facets.brands,
    facets.sizes,
    facets.conditions,
    facets.categories,
    facets.colors,
  ]);
  const filters = state.listingFilters;
  const configs = [
    ['category', 'Catégorie', 'Toutes', facets.categories, filters.category],
    ['condition', 'État', 'Tous', facets.conditions, filters.condition],
    ['brand', 'Marque', 'Toutes', facets.brands, filters.brand],
    ['size', 'Taille', 'Toutes', facets.sizes, filters.size],
    ['color', 'Couleur', 'Toutes', facets.colors, filters.color],
  ];
  if (signature !== lastFacetSignature) {
    lastFacetSignature = signature;
    for (const [group, label, allLabel, items, selected] of configs) {
      const current = $(`.facet-menu[data-facet-menu="${group}"]`);
      if (!current) continue;
      const wasOpen = current.open;
      const wrapper = document.createElement('div');
      wrapper.innerHTML = facetMenu(group, label, allLabel, items, selected);
      const replacement = wrapper.firstElementChild;
      if (wasOpen) replacement.open = true;
      current.replaceWith(replacement);
    }
  }
  for (const [group, label, allLabel, , selected] of configs) {
    const menu = $(`.facet-menu[data-facet-menu="${group}"]`);
    if (!menu) continue;
    const values = selectedValues(selected);
    menu.querySelectorAll(`input[data-facet="${group}"]`).forEach((input) => {
      input.checked = values.some((value) => String(value).toLowerCase() === input.value.toLowerCase());
    });
    const summary = menu.querySelector('.facet-selection');
    if (summary) {
      summary.textContent = values.length
        ? `${values.length} sélectionné${values.length > 1 ? 's' : ''}`
        : allLabel;
    }
    const search = menu.querySelector(`[data-facet-search="${group}"]`);
    if (search && search.value) {
      facetSearch(menu, search.value);
    }
  }
}

export function facetSearch(menu, query) {
  const term = String(query || '').trim().toLowerCase();
  menu.querySelectorAll('.facet-option').forEach((option) => {
    option.hidden = Boolean(term) && !option.dataset.search.includes(term);
  });
}

export function updateListingsMetaUI() {
  if (state.route !== '/annonces') return;
  const count = $('#listings-count');
  const layout = $('.listings-layout');
  const footer = $('#listings-footer');
  if (count) {
    count.textContent = `${formatNumber(state.listingTotal)} ${plural(state.listingTotal, 'annonce')}`;
  }
  const footerMarkup = listingsFooter();
  if (footer) {
    footer.outerHTML = footerMarkup;
  } else if (layout && footerMarkup) {
    layout.insertAdjacentHTML('beforeend', footerMarkup);
  }
  updateFeedToolbar();
  updateListingFacetsUI();
}

export function updateListingsUI() {
  if (state.route !== '/annonces') return;
  const grid = $('#listings-grid');
  if (grid) reconcileListingsGrid(grid);
  updateListingsMetaUI();
}

function publicListingBanner(monitor) {
  const summary = filtersSummary(monitor.filters);
  const copied = Boolean(monitor.copyId);
  const action = monitor.canManage
    ? `<button class="btn btn-ghost" type="button" data-action="edit-monitor" data-id="${esc(monitor.id)}">${ICON('edit')}<span>${t('Modifier la recherche')}</span></button>`
    : copied
      ? `<button class="btn btn-primary" type="button" data-action="edit-monitor" data-id="${esc(monitor.copyId)}">${ICON('heart')}<span>${t('Modifier')}</span></button>`
      : `<button class="btn btn-primary" type="button" data-action="copy-public-monitor" data-id="${esc(monitor.id)}">${ICON('plus')}<span>${t('Ajouter à mes recherches')}</span></button>`;
  return `
    <section class="public-listing-banner">
      <span class="public-search-icon">${ICON('eye')}</span>
      <div class="public-listing-copy">
        <div class="public-listing-badges">
          <span class="pill pill-accent">${t('Recherche publique')}</span>
          ${copied ? `<span class="pill pill-green">${ICON('heart')} ${t('Dans mes recherches')}</span>` : ''}
        </div>
        <strong data-i18n-skip>${esc(monitor.name)}</strong>
        <span class="public-listing-meta">
          <span>${ICON('shield')} ${esc(monitor.ownerName || t('Administrateur'))}</span>
          <span>${ICON('clock')} ${esc(formatInterval(monitor.intervalSeconds))}</span>
          <span>${ICON('tag')} ${formatNumber(monitor.itemCount || 0)} ${t('annonces')}</span>
          ${summary ? `<span>${ICON('sliders')} ${esc(summary)}</span>` : ''}
        </span>
      </div>
      <div class="public-listing-actions">
        <button class="btn btn-ghost" type="button" data-action="open-public-monitor" data-id="${esc(monitor.id)}">${ICON('eye')}<span>${t('Détails')}</span></button>
        ${action}
      </div>
    </section>
  `;
}

function feedTypeEntries(facets) {
  const selected = selectedValues(state.listingFilters.category);
  const seen = new Set();
  const entries = [];
  const maxTypes = 14;
  for (const entry of Array.isArray(facets?.categories) ? facets.categories : []) {
    if (entries.length >= maxTypes) break;
    const value = String(entry?.value || '').trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    entries.push({ value, count: Number(entry.count) || 0 });
  }
  for (const value of selected) {
    const normalized = String(value || '').trim();
    if (!normalized || seen.has(normalized.toLowerCase())) continue;
    seen.add(normalized.toLowerCase());
    entries.push({ value: normalized, count: 0 });
  }
  return { entries, selected };
}

function feedToolbar() {
  const { entries, selected } = feedTypeEntries(state.listingFacets);
  const selectedSet = new Set(selected.map((value) => String(value).toLowerCase()));
  const allActive = selectedSet.size === 0;
  return `
    <div class="feed-toolbar" aria-busy="${state.listingLoading ? 'true' : 'false'}">
      <div class="feed-toolbar-head">
        <div class="feed-toolbar-title">
          <span class="feed-toolbar-label">${esc(t("Type d'annonce"))}</span>
          <span class="feed-toolbar-copy">${esc(t('Choisissez un type à afficher.'))}</span>
        </div>
        <span class="pill pill-green feed-auto-badge"><span class="live-dot"></span><span>${esc(t('Direct'))}</span></span>
      </div>
      <div class="feed-type-chips" role="group" aria-label="${esc(t("Type d'annonce"))}">
        <button type="button" class="feed-type-chip${allActive ? ' is-active' : ''}" data-action="feed-category" data-category="" aria-pressed="${allActive ? 'true' : 'false'}">
          ${esc(t('Tous les types'))}
        </button>
        ${entries
          .map((entry) => {
            const active = selectedSet.has(entry.value.toLowerCase());
            return `<button type="button" class="feed-type-chip${active ? ' is-active' : ''}" data-action="feed-category" data-category="${esc(entry.value)}" aria-pressed="${active ? 'true' : 'false'}">
              <span>${esc(ITEM_TYPE_LABELS[entry.value] || entry.value)}</span>
              ${entry.count ? `<span class="feed-type-count">${formatNumber(entry.count)}</span>` : ''}
            </button>`;
          })
          .join('')}
      </div>
      <p class="feed-auto-note">${ICON('zap')}<span>${esc(t("Les annonces arrivent une par une, dès qu'elles sont trouvées."))}</span></p>
    </div>
  `;
}

export function updateFeedToolbar() {
  const root = $('#feed-toolbar-root');
  if (!root) return;
  if (state.listingView !== 'feed') {
    root.innerHTML = '';
    return;
  }
  const scroller = root.querySelector('.feed-type-chips');
  const scrollLeft = scroller?.scrollLeft || 0;
  root.innerHTML = feedToolbar();
  const nextScroller = root.querySelector('.feed-type-chips');
  if (nextScroller && scrollLeft) nextScroller.scrollLeft = scrollLeft;
}

export function renderFavoritesPage() {
  const favorites = state.favorites || [];
  const loading = !state.favoritesLoaded || (state.favoritesLoading && !favorites.length);
  main.innerHTML = `
    <div class="page-head">
      <div>
        ${pageEyebrow('03', esc(t('Favoris')))}
        <h1>Vos favoris, <em>au même endroit.</em></h1>
        <p>${esc(t('Toutes les annonces que vous gardez de côté, au même endroit.'))}</p>
      </div>
      <div class="page-actions">
        <a class="btn btn-ghost" href="/annonces" data-nav="listings">${ICON('tag')}<span>${esc(t('Voir les annonces'))}</span></a>
      </div>
    </div>
    ${
      loading
        ? `<div class="listing-grid favorites-grid">${listingSkeleton(8)}</div>`
        : favorites.length
          ? `<div class="listings-layout">
              <div class="listing-grid favorites-grid" id="favorites-grid">${favorites.map((item) => itemCard(item)).join('')}</div>
              <p class="favorites-summary">${formatNumber(favorites.length)} ${plural(favorites.length, 'annonce')}</p>
            </div>`
          : emptyState({
              icon: 'heart',
              title: 'Aucun favori pour le moment.',
              copy: 'Cliquez sur le cœur d’une annonce pour la garder de côté. Vous la retrouverez ici.',
              action: `<a class="btn btn-primary" href="/annonces" data-nav="listings">${ICON('tag')}<span>${esc(t('Parcourir les annonces'))}</span></a>`,
            })
    }
  `;
}

export function renderListingsPage() {
  const monitors = state.overview?.monitors || [];
  const publicMonitors = state.overview?.publicMonitors || [];
  const facets = state.listingFacets || { brands: [], sizes: [], conditions: [], categories: [], colors: [] };
  const filters = state.listingFilters;
  const feedMode = state.listingView === 'feed';
  const selectedPublic = publicMonitors.find((monitor) => monitor.id === filters.monitor) || null;
  const validMonitor = monitors.some((monitor) => monitor.id === filters.monitor) || Boolean(selectedPublic);
  if (!validMonitor && filters.monitor) {
    filters.monitor = '';
    state.listingLoaded = false;
  }
  const selectedPublicOption =
    selectedPublic && !monitors.some((monitor) => monitor.id === selectedPublic.id)
      ? selectedPublic
      : null;
  main.innerHTML = `
    <div class="page-head">
      <div>
        ${pageEyebrow('02', "Flux d'annonces")}
        <h1>Les trouvailles <em>de vos recherches.</em></h1>
        <p>Toutes les annonces captées par vos recherches, au même endroit. Cliquez sur une annonce pour l'ouvrir sur Vinted.</p>
      </div>
      ${pageActions({
        secondary: `<button class="btn btn-ghost" type="button" data-action="toggle-listing-view">${ICON(feedMode ? 'grid' : 'list')}<span>${esc(t(feedMode ? 'Mode grille' : 'Mode une par une'))}</span></button>`,
      })}
    </div>
    ${selectedPublic ? publicListingBanner(selectedPublic) : ''}
    <div class="filter-stack">
      <div class="filter-bar">
        <div class="filter-search">
          <span class="input-icon">${ICON('search')}</span>
          <input id="listing-search" type="search" autocomplete="off" placeholder="${esc(t('Rechercher un titre, une marque, une taille…'))}" aria-label="${esc(t('Rechercher un titre, une marque, une taille…'))}" value="${esc(filters.search)}" />
        </div>
        <div class="filter-divider"></div>
        <div class="filter-select">
          <select id="listing-monitor-filter" aria-label="Filtrer par recherche">
            <option value="">Toutes les recherches</option>
            ${monitors
              .map(
                (monitor) =>
                  `<option value="${esc(monitor.id)}" ${filters.monitor === monitor.id ? 'selected' : ''}>${esc(monitor.name)}</option>`,
              )
              .join('')}
            ${
              selectedPublicOption
                ? `<optgroup label="${esc(t('Recherche publique'))}">
                    <option value="${esc(selectedPublicOption.id)}" selected>${esc(selectedPublicOption.name)}</option>
                  </optgroup>`
                : ''
            }
          </select>
        </div>
        <div class="filter-select">
          <select id="listing-sort" aria-label="Trier les annonces">
            <option value="recent" ${filters.sort === 'recent' ? 'selected' : ''}>Plus récentes</option>
            <option value="price_asc" ${filters.sort === 'price_asc' ? 'selected' : ''}>Prix croissant</option>
            <option value="price_desc" ${filters.sort === 'price_desc' ? 'selected' : ''}>Prix décroissant</option>
          </select>
        </div>
        <div class="filter-divider"></div>
        <button class="icon-btn" type="button" data-action="reload-listings" aria-label="Actualiser les annonces" title="Actualiser">${ICON('refresh')}</button>
        <span class="filter-count" id="listings-count">${formatNumber(state.listingTotal || 0)} ${plural(state.listingTotal || 0, 'annonce')}</span>
      </div>
      <div class="filter-bar filter-bar-facets">
        <div class="filter-price" role="group" aria-label="Filtrer par prix">
          <span class="filter-price-label">Prix</span>
          <input id="listing-price-min" type="text" inputmode="decimal" autocomplete="off" maxlength="10" placeholder="Min" value="${esc(filters.minPrice)}" aria-label="Prix minimum en euros" />
          <span class="filter-price-sep">—</span>
          <input id="listing-price-max" type="text" inputmode="decimal" autocomplete="off" maxlength="10" placeholder="Max" value="${esc(filters.maxPrice)}" aria-label="Prix maximum en euros" />
          <span class="filter-price-currency">€</span>
        </div>
        <div class="filter-divider"></div>
        ${feedMode ? '' : facetMenu('category', 'Catégorie', 'Toutes', facets.categories, filters.category)}
        ${facetMenu('condition', 'État', 'Tous', facets.conditions, filters.condition)}
        ${facetMenu('brand', 'Marque', 'Toutes', facets.brands, filters.brand)}
        ${facetMenu('size', 'Taille', 'Toutes', facets.sizes, filters.size)}
        ${facetMenu('color', 'Couleur', 'Toutes', facets.colors, filters.color)}
        <button class="filter-reset" type="button" data-action="clear-listing-filters">${ICON('refresh')}<span>Réinitialiser</span></button>
      </div>
    </div>
    <div id="feed-toolbar-root">${feedMode ? feedToolbar() : ''}</div>
    <div class="listings-layout${feedMode ? ' is-feed' : ''}">
      <div class="listing-grid${feedMode ? ' is-feed' : ''}" id="listings-grid">${listingsGrid()}</div>
      ${listingsFooter()}
    </div>
  `;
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
  const linkCount = Number(monitor.linkCount || monitor.links?.length || 1);
  const scanBlocked = state.access?.manualScan === false;
  const testVipBlocked = state.access?.webhookTest === false;
  const testUnavailable = !monitor.webhookConfigured && !monitor.discordConfigured;
  const testDisabled = testVipBlocked || testUnavailable;
  const testTitle = testVipBlocked
    ? `Le test des notifications — ${featureLockText('webhook_test')}`
    : testUnavailable
      ? 'Ajoutez un webhook ou un salon Discord pour tester'
      : 'Envoyer un message de test';
  const canManage = monitor.canManage !== false;
  return `
    <article class="monitor-card${monitor.status === 'error' ? ' is-error' : ''}${!monitor.enabled ? ' is-paused' : ''}" data-monitor-card="${esc(monitor.id)}">
      <div class="monitor-head">
        <span class="monitor-glyph">${ICON('radar')}</span>
        <div class="monitor-title">
          <div class="monitor-title-head">
            <h3 data-i18n-skip>${esc(monitor.name)}</h3>
            ${statusPill(monitor)}
            ${monitor.isPublic ? '<span class="pill pill-accent public-monitor-pill">Public</span>' : ''}
            ${monitor.copiedFromId ? `<span class="pill pill-green public-favorite-pill">${ICON('heart')} ${t('Favori')}</span>` : ''}
          </div>
          <a class="monitor-url" href="${esc(monitor.url)}" target="_blank" rel="noopener noreferrer" title="${esc(monitor.url)}" data-i18n-skip>
            ${ICON('link')} ${esc(monitorPath(monitor.url))}
            ${linkCount > 1 ? `<span class="monitor-link-count">+${linkCount - 1} ${getLanguage() === 'en' ? `link${linkCount - 1 > 1 ? 's' : ''}` : `lien${linkCount - 1 > 1 ? 's' : ''}`}</span>` : ''}
          </a>
        </div>
        <div class="monitor-actions-head">
          ${
            canManage
              ? `${copyButton(monitor.url, t('Copier le lien Vinted'))}
                <button class="icon-btn mini" type="button" data-action="export-monitor" data-id="${esc(monitor.id)}" aria-label="${t('Télécharger les réglages de cette recherche')}" title="${t('Télécharger les réglages')}">
                  ${ICON('download')}
                </button>
                <button class="icon-btn mini" type="button" data-action="toggle-monitor" data-id="${esc(monitor.id)}" aria-label="${monitor.enabled ? 'Mettre en pause' : 'Reprendre'}" title="${monitor.enabled ? 'Mettre en pause' : 'Reprendre'}">
                  ${ICON(monitor.enabled ? 'pause' : 'play')}
                </button>
                <button class="icon-btn mini" type="button" data-action="delete-monitor" data-id="${esc(monitor.id)}" aria-label="Supprimer la recherche" title="Supprimer">
                  ${ICON('trash')}
                </button>`
              : ''
          }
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
        ${
          canManage
            ? `<button class="btn btn-quiet${scanBlocked ? ' is-vip-locked' : ''}" type="button" data-action="scan-monitor" data-id="${esc(monitor.id)}" ${scanBlocked ? `disabled title="${featureLockText('manual_scan')}"` : ''}>${ICON('scan')}<span>Scanner</span></button>
              <button class="btn btn-ghost${testDisabled ? ' is-unavailable' : ''}" type="button" data-action="test-monitor" data-id="${esc(monitor.id)}" ${testDisabled ? `disabled title="${testTitle}"` : ''}>
                ${ICON('send')}<span>Tester</span>
              </button>
              <span class="monitor-foot-spacer"></span>
              <button class="btn btn-ghost" type="button" data-action="duplicate-monitor" data-id="${esc(monitor.id)}" title="${t('Dupliquer cette recherche')}">${ICON('copy')}<span>${t('Dupliquer')}</span></button>
              <button class="btn btn-ghost" type="button" data-action="edit-monitor" data-id="${esc(monitor.id)}">${ICON('edit')}<span>Modifier</span></button>`
            : `<span class="monitor-public-note">${ICON('eye')}<span>Recherche publique — lecture seule</span></span>`
        }
      </div>
    </article>
  `;
}

export function renderMonitorsPage() {
  const monitors = (state.overview?.monitors || []).filter((monitor) => !monitor.isPublic);
  const active = monitors.filter((monitor) => monitor.enabled).length;
  const paused = monitors.filter((monitor) => !monitor.enabled).length;
  const errors = monitors.filter((monitor) => monitor.status === 'error').length;
  const pending = state.overview?.stats?.pendingDeliveries || 0;
  const maxMonitors = Number(state.access?.limits?.maxMonitors) || 0;
  const atLimit = maxMonitors > 0 && monitors.length >= maxMonitors;

  main.innerHTML = `
    <div class="page-head">
      <div>
        ${pageEyebrow('04', 'Recherches')}
        <h1>Vos recherches, <em>sous contrôle.</em></h1>
        <p>Recherches, dressings, marques : chaque recherche est analysée à son propre rythme. Les nouveautés sont mémorisées, puis poussées sur Discord.</p>
        <p class="page-share-hint">${ICON('download')}<span>${esc(t('Partagez une recherche : téléchargez ses réglages, puis importez le fichier chez l’autre personne.'))}</span></p>
      </div>
      ${pageActions({
        className: 'monitor-page-actions',
        secondary: `<button class="btn btn-ghost" type="button" data-action="import-monitors">${ICON('upload')}<span>${t('Importer des réglages')}</span></button>
          <button class="btn btn-ghost" type="button" data-action="export-monitors">${ICON('download')}<span>${t('Télécharger les réglages')}</span></button>`,
      })}
    </div>
    ${
      monitors.length
        ? `<div class="page-summary">
            <span class="summary-item">${ICON('radar')}<strong>${formatNumber(active)}</strong> ${t(active === 1 ? 'active' : 'actives')}</span>
            <span class="summary-divider"></span>
            <span class="summary-item">${ICON('pause-circle')}<strong>${formatNumber(paused)}</strong> ${t('en pause')}</span>
            <span class="summary-divider"></span>
            <span class="summary-item">${ICON('alert')}<strong>${formatNumber(errors)}</strong> ${t(errors === 1 ? 'erreur' : 'erreurs')}</span>
            <span class="summary-divider"></span>
            <span class="summary-item">${ICON('send')}<strong>${formatNumber(pending)}</strong> ${t(pending === 1 ? 'notification' : 'notifications')} ${t('en file')}</span>
            <span class="summary-divider"></span>
            <span class="summary-item">${ICON('layers')}<strong>${formatNumber(monitors.length)}</strong> / ${formatNumber(maxMonitors)} ${t('recherches')}</span>
            <span class="summary-spacer"></span>
            <span class="summary-hint">Dernière analyse ${esc(relativeTime(state.overview?.stats?.lastSuccess))}</span>
          </div>
          <div class="monitor-grid">
            ${monitors.map(monitorCard).join('')}
            <button class="add-source-card${atLimit ? ' is-limit' : ''}" type="button" data-action="add-monitor" ${atLimit ? 'disabled' : ''}>
              <span class="add-source-plus">${ICON(atLimit ? 'lock' : 'plus')}</span>
              <strong>${t(atLimit ? 'Limite de recherches atteinte' : 'Ajouter une recherche')}</strong>
              <span>${t(atLimit ? 'Votre niveau autorise {max} recherches.' : 'Recherche, dressing ou marque Vinted').replace('{max}', formatNumber(maxMonitors))}</span>
            </button>
          </div>`
        : `<section class="panel">
            ${emptyState({
              icon: 'radar',
              title: 'Ajoutez votre première recherche.',
              copy: "Ajoutez une URL de recherche, de dressing ou de marque Vinted. Le premier scan établit la référence, puis chaque nouveauté est captée en continu.",
              action: `<button class="btn btn-primary" type="button" data-action="add-monitor">${ICON('plus')}<span>Ajouter une recherche</span></button>`,
              secondary: `<button class="btn btn-ghost" type="button" data-action="open-guide">${ICON('help')}<span>Voir le guide</span></button>`,
            })}
          </section>`
    }
  `;
}

function publicSearchCard(monitor) {
  const summary = filtersSummary(monitor.filters);
  const copied = Boolean(monitor.copyId);
  const action = monitor.canManage
    ? `<button class="btn btn-ghost btn-sm" type="button" data-action="edit-monitor" data-id="${esc(monitor.id)}">${ICON('edit')}<span>${t('Modifier')}</span></button>`
    : copied
      ? `<button class="btn btn-primary btn-sm" type="button" data-action="edit-monitor" data-id="${esc(monitor.copyId)}">${ICON('heart')}<span>${t('Modifier')}</span></button>`
      : `<button class="btn btn-primary btn-sm" type="button" data-action="copy-public-monitor" data-id="${esc(monitor.id)}">${ICON('plus')}<span>${t('Ajouter')}</span></button>`;
  return `
    <article class="public-search-card${copied ? ' is-favorite' : ''}">
      <button class="public-search-main" type="button" data-action="open-public-listings" data-id="${esc(monitor.id)}">
        <span class="public-search-head">
          <span class="public-search-icon">${ICON('eye')}</span>
          <span class="public-search-badges">
            <span class="pill pill-accent">Publique</span>
            ${copied ? `<span class="pill pill-green">${ICON('heart')} Dans mes recherches</span>` : ''}
          </span>
        </span>
        <strong class="public-search-title" data-i18n-skip>${esc(monitor.name)}</strong>
        <span class="public-search-url" data-i18n-skip>${ICON('link')} ${esc(monitorPath(monitor.url))}</span>
        <span class="public-search-meta">
          <span>${ICON('clock')} ${esc(formatInterval(monitor.intervalSeconds))}</span>
          <span>${ICON('tag')} ${formatNumber(monitor.itemCount || 0)} ${t('annonces')}</span>
          ${monitor.todayCount ? `<span class="public-search-today">${ICON('zap')} +${formatNumber(monitor.todayCount)} ${t("aujourd’hui")}</span>` : ''}
        </span>
        ${summary ? `<span class="public-search-filters">${ICON('sliders')} ${esc(summary)}</span>` : ''}
        <span class="public-search-foot">
          <span class="public-search-owner">${ICON('shield')} ${esc(monitor.ownerName || 'Administrateur')}</span>
          <span class="public-search-open">${t('Voir les annonces')} ${ICON('arrow-right')}</span>
        </span>
      </button>
      <div class="public-search-actions">
        <button class="btn btn-ghost btn-sm" type="button" data-action="open-public-monitor" data-id="${esc(monitor.id)}">${ICON('eye')}<span>${t('Détails')}</span></button>
        ${action}
      </div>
    </article>
  `;
}

export function renderPublicPage() {
  const monitors = state.overview?.publicMonitors || [];
  const isAdmin = Boolean(state.auth.user?.isAdmin || state.access?.isAdmin);
  const copiedCount = monitors.filter((monitor) => monitor.copyId).length;
  const adminActions = isAdmin
    ? `<div class="page-actions">
        <button class="btn btn-ghost" type="button" data-action="open-admin">${ICON('sliders')}<span>${t('Gérer les publications')}</span></button>
        <button class="btn btn-primary public-create-btn" type="button" data-action="add-public-monitor">${ICON('plus')}<span>${t('Nouvelle recherche publique')}</span></button>
      </div>`
    : '';

  main.innerHTML = `
    <div class="page-head">
      <div>
        ${pageEyebrow('05', esc(t('Catalogue partagé')))}
        <h1>Recherches publiques, <em>ouvertes à tous.</em></h1>
        <p>${t('Les recherches publiées par l’administrateur sont visibles par tous. Cliquez sur une recherche pour voir ses annonces, sur + pour l’ajouter à vos recherches, puis sur le cœur pour modifier votre copie.')}</p>
        ${isAdmin ? `<p class="page-share-hint">${ICON('eye')}<span>${esc(t('Créez une recherche publique directement ici : elle sera visible par tous les membres.'))}</span></p>` : ''}
      </div>
      ${adminActions}
    </div>
    ${
      monitors.length
        ? `<div class="page-summary">
            <span class="summary-item">${ICON('eye')}<strong>${formatNumber(monitors.length)}</strong> ${t(monitors.length === 1 ? 'recherche publique' : 'recherches publiques')}</span>
            <span class="summary-divider"></span>
            <span class="summary-item">${ICON('heart')}<strong>${formatNumber(copiedCount)}</strong> ${t('déjà dans vos recherches')}</span>
            <span class="summary-spacer"></span>
            <span class="summary-hint">${t('Cliquez sur une recherche pour voir ses annonces.')}</span>
          </div>
          <div class="public-search-grid">
            ${monitors.map(publicSearchCard).join('')}
          </div>`
        : `<section class="panel">
            ${emptyState({
              icon: 'eye',
              title: t('Aucune recherche publique pour le moment.'),
              copy: isAdmin
                ? t('Créez une recherche publique directement depuis cette page. Elle apparaîtra ici pour tous les membres.')
                : t('Les recherches publiées par l’administrateur apparaîtront ici pour tous les membres.'),
              action: isAdmin
                ? `<button class="btn btn-primary public-create-btn" type="button" data-action="add-public-monitor">${ICON('plus')}<span>${t('Nouvelle recherche publique')}</span></button>`
                : '',
            })}
          </section>`
    }
  `;
}

export function renderPublicDetail(monitor) {
  const links = monitor.links?.length ? monitor.links : [{ url: monitor.url }];
  const summary = filtersSummary(monitor.filters);
  const copied = Boolean(monitor.copyId);
  return `
    <div class="public-detail-hero">
      <span class="public-detail-icon">${ICON('eye')}</span>
      <div class="public-detail-hero-copy">
        <div class="public-detail-badges">
          ${statusPill(monitor)}
          <span class="pill pill-accent">${t('Publique')}</span>
          ${copied ? `<span class="pill pill-green">${ICON('heart')} ${t('Dans mes recherches')}</span>` : ''}
        </div>
        <strong data-i18n-skip>${esc(monitor.name)}</strong>
        <span>${t('Publiée par')} ${esc(monitor.ownerName || t('Administrateur'))}</span>
      </div>
    </div>
    <div class="public-detail-stats">
      <div class="public-detail-stat">
        <span>${ICON('clock')}</span>
        <strong>${esc(formatInterval(monitor.intervalSeconds))}</strong>
        <small>${t('Fréquence')}</small>
      </div>
      <div class="public-detail-stat">
        <span>${ICON('tag')}</span>
        <strong>${formatNumber(monitor.itemCount || 0)}</strong>
        <small>${t('Annonces suivies')}</small>
      </div>
      <div class="public-detail-stat">
        <span>${ICON('zap')}</span>
        <strong>+${formatNumber(monitor.todayCount || 0)}</strong>
        <small>${t("Aujourd’hui")}</small>
      </div>
      <div class="public-detail-stat">
        <span>${ICON('layers')}</span>
        <strong>${formatNumber(monitor.linkCount || links.length)}</strong>
        <small>${t(links.length === 1 ? 'lien Vinted' : 'liens Vinted')}</small>
      </div>
    </div>
    <div class="public-detail-section">
      <h3>${t('Liens analysés')}</h3>
      <div class="public-detail-links">
        ${links
          .map(
            (link) => `<a class="public-detail-link" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer" data-i18n-skip>
              ${ICON('link')}
              <span>${esc(monitorPath(link.url))}</span>
              ${ICON('external')}
            </a>`,
          )
          .join('')}
      </div>
    </div>
    <div class="public-detail-section public-detail-two">
      <div>
        <h3>${t('Filtres')}</h3>
        <p>${summary ? esc(summary) : t('Aucun filtre')}</p>
      </div>
      <div>
        <h3>${t('Âge maximum')}</h3>
        <p>${esc(ageLimitLabel(monitor.maxAgeHours) || t('Toutes les annonces'))}</p>
      </div>
    </div>
    <p class="field-hint public-detail-note">
      ${t('En ajoutant cette recherche, vous obtenez votre propre copie modifiable. Pensez à configurer votre webhook Discord pour recevoir les alertes.')}
    </p>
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
      title: 'Aucune notification envoyée.',
      copy: "Les notifications Discord apparaîtront ici dès qu'une nouvelle annonce sera captée. La synchronisation initiale ne déclenche volontairement aucune notification.",
      action: `<button class="btn btn-quiet" type="button" data-action="add-monitor">${ICON('plus')}<span>Ajouter une recherche</span></button>`,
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
              <strong data-i18n-skip>${esc(delivery.itemTitle || 'Annonce supprimée')}</strong>
              <span>${esc(delivery.monitorName || 'Recherche')} · ${esc(delivery.destinationType === 'webhook' ? 'Webhook Discord' : 'Salon Discord')}${delivery.priceCents !== null ? ` · ${formatPrice(delivery.priceCents, delivery.currency)}` : ''}</span>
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
        ${pageEyebrow('06', 'Notifications')}
        <h1>Chaque trouvaille, <em>au bon endroit.</em></h1>
        <p>Quand une annonce apparaît, ZNK COP l'envoie sur Discord avec sa photo, son prix et un lien direct — sans jamais noyer le salon.</p>
      </div>
      <div class="page-actions">
        <a class="btn btn-quiet" href="/application" data-nav="app">
          ${ICON('sliders')}
          <span>Réglages des alertes</span>
        </a>
        <button class="btn btn-primary" type="button" data-action="add-monitor">
          ${ICON('plus')}
          <span>Nouvelle recherche</span>
        </button>
      </div>
    </div>
    <div class="alerts-grid">
      <aside class="alerts-side">
        <section class="alert-info-card">
          <h3>Une notification, pas un spam.</h3>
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
              <p class="panel-subtitle">${destinations.length} ${plural(destinations.length, 'recherche')} reliée${destinations.length > 1 ? 's' : ''} à Discord</p>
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
                          <strong data-i18n-skip>${esc(monitor.name)}</strong>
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
              : `<div class="activity-empty">Ajoutez une recherche pour configurer une destination.</div>`
          }
        </section>

        ${
          errors.length
            ? `<section class="alert-info-card">
                <h3>${ICON('alert')} ${errors.length} ${plural(errors.length, 'recherche')} en erreur</h3>
                <p>${esc(errors.map((monitor) => monitor.name).join(', '))} — Vinted a peut-être limité la requête. La recherche réessaiera automatiquement.</p>
              </section>`
            : ''
        }
      </aside>

      <section class="panel">
        <div class="panel-head">
          <div>
            <h2 class="panel-title">${ICON('bell')}Journal des notifications</h2>
            <p class="panel-subtitle">Les ${Math.min(state.deliveries.length, 40)} dernières notifications traitées</p>
          </div>
          <span class="pill ${stats?.failedDeliveries ? 'pill-red' : 'pill-green'}">${stats?.failedDeliveries ? `${stats.failedDeliveries} ÉCHEC${stats.failedDeliveries > 1 ? 'S' : ''}` : 'OPÉRATIONNEL'}</span>
        </div>
        ${renderDeliveries()}
      </section>
    </div>
  `;
}

function formatBytes(value) {
  const bytes = Number(value) || 0;
  const english = getLanguage() === 'en';
  if (bytes < 1024) return english ? `${bytes} B` : `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ${english ? 'KB' : 'Ko'}`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} ${english ? 'MB' : 'Mo'}`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ${english ? 'GB' : 'Go'}`;
}

function formatUptime(seconds) {
  const value = Math.max(0, Number(seconds) || 0);
  const unit = getLanguage() === 'en' ? 'd' : 'j';
  const days = Math.floor(value / 86400);
  const hours = Math.floor((value % 86400) / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  if (days) return `${days} ${unit} ${hours} h`;
  if (hours) return `${hours} h ${minutes} min`;
  return `${minutes} min`;
}

function adminUserRow(user) {
  const name = user.globalName || user.username || user.id;
  const avatar = user.avatarUrl
    ? `<img src="${esc(user.avatarUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
    : esc((name || '?').slice(0, 1).toUpperCase());
  const vipSource = user.vipSource || null;
  const vipManual = user.vipManual ?? (vipSource === 'manual' || vipSource === 'manual+discord');
  const vipDiscord = user.vipDiscord ?? (vipSource === 'discord' || vipSource === 'manual+discord');
  const vipButtonLabel = vipManual ? t('Retirer VIP manuel') : vipDiscord ? t('VIP manuel') : t('Passer VIP');
  const vipButtonTitle = vipDiscord && !vipManual
    ? t('Ce compte est déjà VIP via son rôle Discord. Ajouter un VIP manuel.')
    : vipManual
      ? t('Retirer uniquement le VIP accordé manuellement.')
      : t('Accorder manuellement le statut VIP.');
  return `
    <div class="admin-user-row">
      <div class="admin-user-avatar">${avatar}</div>
      <div class="admin-user-copy">
        <div class="admin-user-name">
          <strong data-i18n-skip>${esc(name)}</strong>
          ${user.isAdmin ? '<span class="admin-badge">ADMIN</span>' : ''}
          ${user.isVip ? `<span class="vip-badge">${ICON('crown')} VIP</span>` : ''}
          ${vipDiscord ? `<span class="pill pill-cyan vip-source-badge" title="${esc(t('Rôle Discord'))}">${ICON('discord')} ${esc(t('Rôle Discord'))}</span>` : ''}
          ${vipManual ? `<span class="pill vip-source-badge" title="${esc(t('Attribution manuelle'))}">${ICON('key')} ${esc(t('Manuel'))}</span>` : ''}
        </div>
        <span data-i18n-skip>@${esc(user.username || user.id)} <span class="meta-separator"></span> ${esc(user.id)}</span>
      </div>
      <div class="admin-user-meta">
        <span><strong>${formatNumber(user.monitorCount)}</strong> ${user.monitorCount > 1 ? (getLanguage() === 'en' ? 'searches' : 'recherches') : (getLanguage() === 'en' ? 'search' : 'recherche')}</span>
        <span title="${esc(formatDateTime(user.createdAt))}">${getLanguage() === 'en' ? 'Joined' : 'Inscrit'} ${esc(relativeTime(user.createdAt))}</span>
      </div>
      <button class="btn ${vipManual ? 'btn-ghost' : vipDiscord ? 'btn-quiet' : 'btn-primary'} btn-sm admin-vip-btn" type="button" data-action="toggle-vip" data-id="${esc(user.id)}" data-vip="${vipManual ? 'true' : 'false'}" title="${esc(vipButtonTitle)}">
        ${ICON('crown')}
        <span>${esc(vipButtonLabel)}</span>
      </button>
    </div>
  `;
}

export function renderAdminUsers() {
  const root = $('#admin-user-list');
  if (!root) return;
  if (state.adminUsersLoading) {
    root.innerHTML = `<div class="admin-users-loading"><span class="loader-ring"></span><span>Recherche des comptes…</span></div>`;
    return;
  }
  if (!state.adminUsers.length) {
    root.innerHTML = `<div class="activity-empty">${
      state.adminSearch ? 'Aucun compte ne correspond à cette recherche.' : 'Aucun compte Discord enregistré pour le moment.'
    }</div>`;
    return;
  }
  root.innerHTML = state.adminUsers.map(adminUserRow).join('');
}

function featureLevel(feature) {
  if (feature.level === 'admin' || feature.adminOnly) return 'admin';
  if (feature.level === 'vip' || feature.vipOnly) return 'vip';
  return 'free';
}

function featureGroupList(features = []) {
  const groups = new Map();
  for (const feature of features) {
    if (!groups.has(feature.group)) groups.set(feature.group, []);
    groups.get(feature.group).push(feature);
  }
  return [...groups.entries()]
    .map(
      ([group, items]) => `
        <div class="feature-group">
          <p class="feature-group-title">${esc(group)}</p>
          ${items
            .map((feature) => {
              const level = featureLevel(feature);
              const levels = [
                ['free', 'Libre'],
                ['vip', 'VIP'],
                ['admin', 'Admin'],
              ];
              return `
              <div class="feature-row">
                <span class="feature-copy">
                  <strong>${esc(feature.label)}</strong>
                  <span>${esc(feature.description)}</span>
                </span>
                <span class="feature-access" role="group" aria-label="Niveau d’accès">
                  ${levels
                    .map(
                      ([value, label]) => `
                      <button
                        class="feature-access-btn${value === level ? ' is-active' : ''}"
                        type="button"
                        data-action="set-feature-level"
                        data-feature-key="${esc(feature.key)}"
                        data-level="${value}"
                        aria-pressed="${value === level}"
                      >${label}</button>`,
                    )
                    .join('')}
                </span>
              </div>
            `;
            })
            .join('')}
        </div>
      `,
    )
    .join('');
}

function variableChips(variables = []) {
  return variables
    .map(
      (variable) =>
        `<button class="variable-chip" type="button" data-action="insert-variable" data-variable="{${esc(variable.key)}}" title="${esc(variable.label)}">{${esc(variable.key)}}</button>`,
    )
    .join('');
}

function vipGuildInitial(name) {
  return (
    String(name || '?')
      .replace(/[^\p{L}\p{N}]/gu, '')
      .slice(0, 2)
      .toUpperCase() || '?'
  );
}

function adminVipHeaderState() {
  const describe = state.admin?.vipSync || {};
  const vip = state.adminVip || {};
  const hasToken = vip.loaded ? Boolean(vip.configured) : Boolean(describe.hasToken);
  const roleId = vip.loaded ? vip.roleId : describe.roleId;
  const guildId = vip.loaded
    ? vip.selectedGuildId
    : describe.storedGuildId || describe.envGuildId || describe.guildId;
  if (roleId && hasToken) return { tone: 'pill-green', label: 'ACTIF' };
  if (roleId && !hasToken) return { tone: 'pill-amber', label: 'TOKEN MANQUANT' };
  if (guildId && !roleId) return { tone: 'pill-amber', label: 'RÔLE À CHOISIR' };
  if (!hasToken) return { tone: 'pill-amber', label: 'TOKEN MANQUANT' };
  return { tone: 'pill-amber', label: 'NON CONFIGURÉ' };
}

function vipGuildOption(guild, selected, busy) {
  return `
    <button class="vip-guild-option${selected ? ' is-selected' : ''}" type="button" data-action="vip-select-guild" data-guild-id="${esc(guild.id)}" aria-pressed="${selected ? 'true' : 'false'}" ${busy ? 'disabled' : ''}>
      <span class="vip-guild-icon">${
        guild.iconUrl
          ? `<img src="${esc(guild.iconUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
          : `<span aria-hidden="true">${esc(vipGuildInitial(guild.name))}</span>`
      }</span>
      <span class="vip-guild-copy">
        <strong data-i18n-skip>${esc(guild.name)}</strong>
        <span>${
          guild.memberCount
            ? `${formatNumber(guild.memberCount)} ${esc(t('membres'))}`
            : esc(t('Serveur Discord'))
        }</span>
      </span>
      <span class="vip-option-check">${ICON('check')}</span>
    </button>
  `;
}

function vipRoleOption(role, selected, busy) {
  const dotStyle = role.colorHex ? ` style="--role-color:${esc(role.colorHex)}"` : '';
  const meta = role.managed ? t('Rôle géré par Discord') : t('Rôle du serveur');
  return `
    <button class="vip-role-option${selected ? ' is-selected' : ''}" type="button" data-action="vip-select-role" data-role-id="${esc(role.id)}" data-role-name="${esc(role.name)}" aria-pressed="${selected ? 'true' : 'false'}" ${busy ? 'disabled' : ''}>
      <span class="vip-role-dot"${dotStyle} aria-hidden="true"></span>
      <span class="vip-role-copy">
        <strong data-i18n-skip>${esc(role.name)}</strong>
        <span>${esc(meta)}</span>
      </span>
      <span class="vip-role-state">${selected ? `${ICON('check')}<span>${esc(t('Rôle VIP'))}</span>` : ''}</span>
    </button>
  `;
}

function adminVipPanelBody() {
  const vip = state.adminVip || {};
  const describe = state.admin?.vipSync || {};

  if (vip.loading && !vip.loaded) {
    return `
      <div class="vip-config-loading" aria-busy="true" aria-live="polite">
        <div class="vip-config-loading-card">
          <div class="skeleton skeleton-line tiny"></div>
          <div class="skeleton skeleton-line medium"></div>
          <div class="skeleton skeleton-block"></div>
        </div>
        <div class="vip-config-loading-card">
          <div class="skeleton skeleton-line tiny"></div>
          <div class="skeleton skeleton-line medium"></div>
          <div class="skeleton skeleton-block"></div>
        </div>
        <span class="sr-only">${esc(t('Chargement de la configuration VIP…'))}</span>
      </div>
    `;
  }

  const bot = vip.bot;
  const configured = Boolean(vip.configured);
  const guilds = Array.isArray(vip.guilds) ? vip.guilds : [];
  const roles = Array.isArray(vip.roles) ? vip.roles : [];
  const selectedGuild = guilds.find((guild) => String(guild.id) === String(vip.selectedGuildId)) || null;
  const selectedRole = roles.find((role) => String(role.id) === String(vip.roleId)) || null;
  const inviteUrl = vip.inviteUrl || state.admin?.discord?.inviteUrl || '';
  const botName = bot ? bot.globalName || bot.username || 'ZNK COP' : 'ZNK COP';
  const syncMinutes = Math.max(1, Math.round((Number(describe.syncSeconds) || 300) / 60));
  const hasToken = vip.loaded ? Boolean(vip.configured) : Boolean(describe.hasToken);
  const memberIntent = Boolean(vip.memberIntent ?? describe.memberIntent);
  const memberIntentBlocked = Boolean(vip.memberIntentBlocked ?? describe.memberIntentBlocked);
  const syncActive = Boolean(vip.roleId && hasToken && vip.selectedGuildId);

  const guildBlock = guilds.length
    ? `<div class="vip-guild-grid">${guilds
        .map((guild) => vipGuildOption(guild, String(guild.id) === String(vip.selectedGuildId), Boolean(vip.savingGuild)))
        .join('')}</div>`
    : configured
      ? `<div class="vip-empty">${ICON('server')}<p>${esc(t('Le bot n’est invité sur aucun serveur pour le moment. Cliquez sur « Inviter le bot », puis sur « Actualiser ».'))}</p></div>`
      : `<div class="vip-empty">${ICON('alert')}<p>${esc(t('Le bot Discord n’est pas configuré : ajoutez DISCORD_TOKEN dans les variables d’environnement, puis redémarrez le serveur.'))}</p></div>`;

  let rolesBlock = '';
  if (!vip.selectedGuildId) {
    rolesBlock = `<div class="vip-empty">${ICON('pointer')}<p>${esc(t('Choisissez d’abord un serveur ci-dessus : les rôles disponibles s’afficheront ici.'))}</p></div>`;
  } else if (vip.rolesLoading) {
    rolesBlock = `
      <div class="vip-role-skeleton" aria-busy="true">
        ${Array.from({ length: 3 })
          .map(
            () => `
          <div class="vip-role-skeleton-row">
            <div class="skeleton skeleton-dot"></div>
            <div class="skeleton skeleton-line"></div>
          </div>
        `,
          )
          .join('')}
      </div>
    `;
  } else if (vip.rolesError) {
    rolesBlock = `
      <div class="vip-empty is-error">
        ${ICON('alert')}
        <p>${esc(vip.rolesError)}</p>
        <button class="btn btn-quiet btn-sm" type="button" data-action="vip-reload-roles">${ICON('refresh')}<span>${esc(t('Réessayer'))}</span></button>
      </div>
    `;
  } else if (!roles.length) {
    rolesBlock = `<div class="vip-empty">${ICON('crown')}<p>${esc(t('Aucun rôle trouvé sur ce serveur.'))}</p></div>`;
  } else {
    rolesBlock = `
      <div class="vip-role-toolbar">
        <div class="vip-role-search">
          ${ICON('search')}
          <input id="vip-role-search" name="vip-role-search" type="search" autocomplete="off" value="${esc(vip.roleSearch || '')}" placeholder="${esc(t('Filtrer les rôles…'))}" aria-label="${esc(t('Filtrer les rôles…'))}" />
        </div>
        <span class="pill pill-accent">${formatNumber(roles.length)} ${esc(t('rôles'))}</span>
      </div>
      <div class="vip-role-grid" role="group" aria-label="${esc(t('Rôles du serveur'))}">
        ${roles.map((role) => vipRoleOption(role, String(role.id) === String(vip.roleId), Boolean(vip.savingRole))).join('')}
      </div>
      <p class="vip-role-no-match" id="vip-role-empty" hidden>${esc(t('Aucun rôle ne correspond à cette recherche.'))}</p>
    `;
  }

  const selectedGuildLabel = selectedGuild
    ? selectedGuild.name
    : vip.selectedGuildId
      ? `#${vip.selectedGuildId}`
      : t('Aucun serveur sélectionné');
  const selectedRoleLabel = selectedRole
    ? selectedRole.name
    : vip.roleId
      ? `#${vip.roleId}`
      : t('Aucun rôle sélectionné');

  return `
    <div class="vip-config-steps">
      <section class="vip-config-step">
        <div class="vip-step-head">
          <span class="vip-step-num mono">01</span>
          <div>
            <h3>${esc(t('Inviter le bot'))}</h3>
            <p>${esc(t('Ajoutez le bot sur le ou les serveurs où vérifier le rôle VIP. Aucune permission d’administration n’est demandée.'))}</p>
          </div>
        </div>
        <div class="vip-bot-card">
          <span class="vip-bot-avatar">${
            bot?.avatarUrl
              ? `<img src="${esc(bot.avatarUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
              : ICON('discord')
          }</span>
          <span class="vip-bot-copy">
            <strong data-i18n-skip>${esc(botName)}</strong>
            <span class="vip-bot-status ${vip.ready ? 'is-online' : configured ? 'is-offline' : 'is-missing'}">
              <span class="status-dot ${vip.ready ? 'is-online' : configured ? 'is-warning' : 'is-idle'}"></span>
              ${esc(
                vip.ready
                  ? t('Bot connecté')
                  : configured
                    ? t('Bot configuré · hors ligne')
                    : t('Bot non configuré'),
              )}
            </span>
          </span>
        </div>
        <div class="vip-invite-actions">
          ${
            inviteUrl
              ? `<a class="btn btn-primary vip-invite-btn" href="${esc(inviteUrl)}" target="_blank" rel="noopener noreferrer">${ICON('discord')}<span>${esc(t('Inviter le bot'))}</span>${ICON('external')}</a>`
              : `<button class="btn btn-primary vip-invite-btn" type="button" disabled>${ICON('discord')}<span>${esc(t('Inviter le bot'))}</span></button>`
          }
          ${inviteUrl ? copyButton(inviteUrl, t('Copier le lien d’invitation'), { className: 'icon-btn vip-copy-invite' }) : ''}
          <button class="btn btn-quiet" type="button" data-action="vip-refresh-guilds" ${vip.loading ? 'disabled' : ''}>
            ${ICON('refresh')}<span>${esc(t('Actualiser'))}</span>
          </button>
        </div>
        ${
          inviteUrl
            ? `<p class="vip-config-hint">${esc(t('Le lien d’invitation ouvre Discord : choisissez le serveur et autorisez l’ajout du bot.'))}</p>`
            : ''
        }
        ${!hasToken ? `<p class="vip-config-note is-warning">${ICON('alert')}<span>${esc(t('DISCORD_TOKEN manquant : ajoutez le jeton du bot dans les variables d’environnement puis redémarrez le serveur.'))}</span></p>` : ''}
        ${vip.error ? `<p class="vip-config-note is-error">${ICON('alert')}<span>${esc(vip.error)}</span></p>` : ''}
      </section>

      <section class="vip-config-step">
        <div class="vip-step-head">
          <span class="vip-step-num mono">02</span>
          <div>
            <h3>${esc(t('Choisir le serveur à surveiller'))}</h3>
            <p>${esc(t('Cliquez sur le serveur où le rôle VIP doit être vérifié.'))}</p>
          </div>
        </div>
        ${guildBlock}
      </section>

      <section class="vip-config-step vip-config-step-roles">
        <div class="vip-step-head">
          <span class="vip-step-num mono">03</span>
          <div>
            <h3>${esc(t('Cliquer sur le rôle VIP'))}</h3>
            <p>${esc(t('Les membres qui possèdent ce rôle deviennent VIP automatiquement. Cliquez sur un rôle pour l’enregistrer.'))}</p>
          </div>
        </div>
        ${rolesBlock}
      </section>
    </div>
    <div class="vip-config-foot">
      <div class="vip-config-summary">
        <span class="vip-summary-item${vip.selectedGuildId ? ' is-set' : ''}" title="${esc(t('Serveur surveillé'))}">${ICON('server')}<span data-i18n-skip>${esc(selectedGuildLabel)}</span></span>
        <span class="vip-summary-item${vip.roleId ? ' is-set' : ''}" title="${esc(t('Rôle VIP'))}">${ICON('crown')}<span data-i18n-skip>${esc(selectedRoleLabel)}</span></span>
        <span class="vip-summary-item">${ICON('clock')}<span>${esc(t('Toutes les'))} ${syncMinutes} min</span></span>
      </div>
      <div class="vip-config-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="vip-sync" ${syncActive ? '' : 'disabled'} title="${syncActive ? esc(t('Synchroniser les VIP')) : esc(t('Choisissez un serveur et un rôle VIP pour activer la synchronisation.'))}">
          ${ICON('refresh')}<span>${esc(t('Synchroniser les VIP'))}</span>
        </button>
        <p class="field-hint">${esc(
          memberIntent
            ? t('Mise à jour instantanée active : le VIP est accordé ou retiré dès que le rôle change.')
            : memberIntentBlocked
              ? `${t('Mise à jour instantanée inactive : activez « Server Members Intent » dans le portail développeur Discord (Applications → Bot → Privileged Gateway Intents), puis reconnectez le bot.')} ${t('Vérification à chaque connexion et toutes les')} ${syncMinutes} min.`
              : `${t('Vérification à chaque connexion et toutes les')} ${syncMinutes} min. ${t('Activez DISCORD_MEMBER_INTENT pour une mise à jour instantanée.')}`,
        )}</p>
        ${
          memberIntentBlocked && !memberIntent
            ? `<button class="btn btn-quiet btn-sm" type="button" data-action="vip-retry-intent">${ICON('refresh')}<span>${esc(t('Réessayer l’instantané'))}</span></button>`
            : ''
        }
        <p class="field-hint">${esc(t('Les VIP manuels restent VIP même sans le rôle. Retirer le rôle ne retire que le VIP Discord.'))}</p>
      </div>
    </div>
  `;
}

export function renderAdminVipPanel() {
  const body = $('#admin-vip-body');
  if (!body) return;
  body.innerHTML = adminVipPanelBody();
  const header = adminVipHeaderState();
  const pill = $('#vip-config-pill');
  if (pill) {
    pill.className = `pill ${header.tone}`;
    pill.textContent = t(header.label);
  }
  const subtitle = $('#vip-config-subtitle');
  if (subtitle) {
    const describe = state.admin?.vipSync || {};
    const vip = state.adminVip || {};
    const roleConfigured = Boolean(vip.roleId || describe.roleId);
    const guildSelected = Boolean(vip.selectedGuildId || describe.storedGuildId || describe.envGuildId);
    subtitle.textContent = roleConfigured
      ? t('Synchronisation automatique avec le rôle configuré.')
      : guildSelected
        ? t('Serveur choisi : cliquez sur le rôle VIP ci-dessous.')
        : t('Invitez le bot, choisissez le serveur puis cliquez sur le rôle qui donne le VIP.');
  }
}

export function renderAdminPage() {
  if (!state.auth.user?.isAdmin && !state.access?.isAdmin) {
    main.innerHTML = `<section class="panel">${emptyState({
      icon: 'lock',
      title: 'Accès administrateur requis.',
      copy: 'Ce panel est réservé au compte Discord défini dans ADMIN_DISCORD.',
      action: `<a class="btn btn-primary" href="/" data-nav="overview">${ICON('arrow-right')}<span>Retour aux recherches</span></a>`,
    })}</section>`;
    return;
  }
  if (!state.admin) {
    main.innerHTML = `
      <div class="page-loading-skeleton page-loading-admin" aria-busy="true" aria-live="polite">
        <div class="skeleton skeleton-eyebrow"></div>
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-subtitle"></div>
        <div class="kpi-grid admin-kpi-grid">${Array.from({ length: 4 }).map(statSkeleton).join('')}</div>
        <div class="admin-grid">
          ${cardSkeleton(5)}
          <div class="admin-side">${cardSkeleton(3)}${cardSkeleton(2)}</div>
        </div>
        <span class="sr-only">Chargement du panel admin…</span>
      </div>
    `;
    return;
  }

  const admin = state.admin;
  const stats = admin.stats || {};
  const guild = admin.discord?.guild;
  const persistence = admin.persistence || {};
  const template = admin.webhookTemplate || {};
  const defaultTemplate = admin.defaultWebhookTemplate || {};
  const features = admin.features || [];
  const vipSync = admin.vipSync || {};
  const vipHeader = adminVipHeaderState();
  const vipOnlyCount = features.filter((feature) => featureLevel(feature) === 'vip').length;
  const adminOnlyCount = features.filter((feature) => featureLevel(feature) === 'admin').length;
  const persistenceTone = persistence.configured ? (persistence.ready ? 'pill-green' : 'pill-red') : 'pill-amber';
  const persistenceLabel = persistence.configured
    ? persistence.ready
      ? 'SUPABASE ACTIF'
      : 'SUPABASE EN ERREUR'
    : 'LOCAL UNIQUEMENT';

  main.innerHTML = `
    <div class="page-head">
      <div>
        ${pageEyebrow('08', 'Administration')}
        <h1>Le serveur, <em>sous contrôle.</em></h1>
        <p>Comptes Discord, statut VIP, fonctionnalités et message des webhooks. Tout se pilote ici.</p>
      </div>
      <div class="page-actions">
        <span class="pill ${persistenceTone}">${ICON('database')} ${persistenceLabel}</span>
        <button class="btn btn-primary btn-hold" type="button" data-action="admin-rescan-all" data-hold-confirm title="${esc(t('Maintenez pour confirmer'))} · Relancer toutes les recherches actives" aria-label="Relancer toutes les recherches actives">${ICON('scan')}<span>Tout relancer</span></button>
        <button class="btn btn-quiet" type="button" data-action="refresh-admin">${ICON('refresh')}<span>Actualiser</span></button>
      </div>
    </div>

    ${anchorNav([
      ['01', '#admin-accounts', t('Comptes')],
      ['02', '#admin-vip-sync', t('VIP par rôle Discord')],
      ['03', '#admin-limits', t('Quotas par grade')],
      ['04', '#admin-server', t('Serveur & Discord')],
    ])}

    <div class="kpi-grid admin-kpi-grid">
      ${kpiCard({ label: 'Comptes Discord', value: stats.users, icon: 'users', detail: `${formatNumber(stats.admins)} admin${stats.admins > 1 ? 's' : ''} · ${formatNumber(stats.vipUsers)} VIP` })}
      ${kpiCard({ label: 'Recherches', value: stats.activeMonitors, unit: `/ ${formatNumber(stats.totalMonitors)}`, icon: 'radar', detail: `${formatNumber(stats.links)} lien${stats.links > 1 ? 's' : ''} suivi${stats.links > 1 ? 's' : ''}` })}
      ${kpiCard({ label: 'Annonces', value: stats.totalItems, icon: 'tag', detail: `+${formatNumber(stats.todayItems)} depuis minuit`, accent: true })}
      ${kpiCard({ label: 'Notifications envoyées', value: stats.sentTotal, icon: 'send', detail: `${formatNumber(stats.pendingDeliveries)} en file · ${formatNumber(stats.failedDeliveries)} échec${stats.failedDeliveries > 1 ? 's' : ''}` })}
    </div>

    <section class="panel admin-vip-panel" id="admin-vip-sync">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">${ICON('crown')}${esc(t('VIP par rôle Discord'))}</h2>
          <p class="panel-subtitle" id="vip-config-subtitle">${
            vipSync.configured
              ? esc(t('Synchronisation automatique avec le rôle configuré.'))
              : esc(t('Invitez le bot, choisissez le serveur puis cliquez sur le rôle qui donne le VIP.'))
          }</p>
        </div>
        <span class="pill ${vipHeader.tone}" id="vip-config-pill">${esc(t(vipHeader.label))}</span>
      </div>
      <div class="admin-vip-body" id="admin-vip-body">${adminVipPanelBody()}</div>
    </section>

    <div class="admin-grid">
      <section class="panel admin-accounts-panel" id="admin-accounts">
        <div class="panel-head admin-panel-head">
          <div>
            <h2 class="panel-title">${ICON('users')}Comptes</h2>
            <p class="panel-subtitle">${formatNumber(state.adminUsersTotal)} compte${state.adminUsersTotal > 1 ? 's' : ''} enregistré${state.adminUsersTotal > 1 ? 's' : ''}</p>
          </div>
          <div class="admin-search">
            ${ICON('search')}
            <input id="admin-user-search" name="admin-user-search" type="search" autocomplete="off" placeholder="${esc(t('Rechercher un pseudo ou un ID…'))}" aria-label="${esc(t('Rechercher un pseudo ou un ID…'))}" value="${esc(state.adminSearch)}" />
          </div>
        </div>
        <div class="admin-user-list" id="admin-user-list">${state.adminUsers.map(adminUserRow).join('')}</div>
      </section>

      <aside class="admin-side">
        <section class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">${ICON('crown')}Niveaux d’accès</h2>
              <p class="panel-subtitle">${formatNumber(adminOnlyCount)} admin · ${formatNumber(vipOnlyCount)} VIP</p>
            </div>
            <span class="pill pill-accent">${formatNumber(features.length)} RÉGLAGES</span>
          </div>
          <div class="feature-list">${featureGroupList(features)}</div>
        </section>

        <section class="panel admin-public-panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">${ICON('eye')}Recherches publiques</h2>
              <p class="panel-subtitle">Visibles par tous les membres connectés</p>
            </div>
            <span class="pill pill-accent">${formatNumber((state.overview?.monitors || []).filter((monitor) => monitor.isPublic).length)} PUBLIQUES</span>
          </div>
          ${
            (state.overview?.monitors || []).length
              ? `<div class="public-monitor-list">
                  ${(state.overview?.monitors || [])
                    .map(
                      (monitor) => `
                      <div class="public-monitor-row">
                        <span class="public-monitor-icon">${ICON('radar')}</span>
                        <span class="public-monitor-copy">
                          <strong data-i18n-skip>${esc(monitor.name)}</strong>
                          <span>${esc(monitorPath(monitor.url))}</span>
                        </span>
                        <label class="switch">
                          <input type="checkbox" data-public-monitor="${esc(monitor.id)}" ${monitor.isPublic ? 'checked' : ''} />
                          <span class="switch-track"><span></span></span>
                        </label>
                      </div>
                    `,
                    )
                    .join('')}
                </div>`
              : `<div class="activity-empty">Aucune recherche à publier pour le moment.</div>`
          }
        </section>
      </aside>

      <section class="panel admin-limits-panel" id="admin-limits">
        <div class="panel-head">
          <div>
            <h2 class="panel-title">${ICON('sliders')}${t('Quotas par grade')}</h2>
            <p class="panel-subtitle">${t('Nombre de recherches et d’URLs autorisées pour chaque niveau.')}</p>
          </div>
          <span class="pill pill-accent">${ICON('lock')} ACCÈS</span>
        </div>
        <form id="rank-limits-form" class="rank-limits-form" novalidate>
          <div class="rank-limits-grid">
            ${[
              ['free', 'Libre'],
              ['vip', 'VIP'],
              ['admin', 'Admin'],
            ]
              .map(([rank, label]) => {
                const limits = (admin.rankLimits || {})[rank] || {};
                return `
                  <div class="rank-limit-row">
                    <span class="rank-limit-name">${esc(t(label))}</span>
                    <label class="rank-limit-field">
                      <span>${t('Recherches')}</span>
                      <input type="number" min="1" max="${esc(String(admin.rankLimitsBounds?.maxMonitors || 10000))}" step="1" inputmode="numeric" data-rank="${rank}" data-field="monitors" value="${esc(String(limits.monitors ?? ''))}" />
                    </label>
                    <label class="rank-limit-field">
                      <span>${t('URLs / recherche')}</span>
                      <input type="number" min="1" max="${esc(String(admin.rankLimitsBounds?.maxLinks || 100))}" step="1" inputmode="numeric" data-rank="${rank}" data-field="links" value="${esc(String(limits.links ?? ''))}" />
                    </label>
                  </div>
                `;
              })
              .join('')}
          </div>
          <div class="rank-limits-foot">
            <p class="field-hint">${t('Le nombre d’URLs s’applique à chaque recherche.')}</p>
            <button class="btn btn-primary" type="submit" id="rank-limits-save">${ICON('check')}<span>${t('Enregistrer les quotas')}</span></button>
          </div>
        </form>
      </section>

      <section class="panel admin-template-panel">
        <div class="panel-head">
          <div>
            <h2 class="panel-title">${ICON('message')}Message des webhooks</h2>
            <p class="panel-subtitle">Personnalisez chaque notification avec des variables entre accolades.</p>
          </div>
          <span class="pill pill-accent">GLOBAL</span>
        </div>
        <form id="webhook-template-form" class="admin-template-form" novalidate>
          <div class="template-fields">
            <div class="form-field">
              <div class="field-label-row">
                <label class="field-label" for="template-content">Texte au-dessus de l’embed <span class="optional">(facultatif)</span></label>
                <button class="text-button" type="button" data-action="insert-site-link">Insérer le lien du site</button>
              </div>
              <textarea id="template-content" data-template-field="content" rows="2" maxlength="500" placeholder="🔥 Nouvelle annonce">${esc(template.content || '')}</textarea>
              <p class="field-hint">Utilisez {site} pour afficher l’URL du site ou {site_cliquable} pour un lien cliquable dans ce message.</p>
            </div>
            <div class="form-grid-2">
              <div class="form-field">
                <label class="field-label" for="template-author">Auteur</label>
                <input id="template-author" data-template-field="author" type="text" maxlength="256" value="${esc(template.author || '')}" />
              </div>
              <div class="form-field">
                <label class="field-label" for="template-title">Titre</label>
                <input id="template-title" data-template-field="title" type="text" maxlength="256" value="${esc(template.title || '')}" />
              </div>
            </div>
            <div class="form-field">
              <label class="field-label" for="template-description">Description</label>
              <textarea id="template-description" data-template-field="description" rows="6" maxlength="3900">${esc(template.description || '')}</textarea>
            </div>
            <div class="form-grid-2">
              <div class="form-field">
                <label class="field-label" for="template-footer">Pied de page</label>
                <input id="template-footer" data-template-field="footer" type="text" maxlength="2048" value="${esc(template.footer || '')}" />
              </div>
              <div class="form-field">
                <label class="field-label" for="template-button">Bouton (ouvre l’annonce)</label>
                <input id="template-button" data-template-field="button" type="text" maxlength="80" value="${esc(template.button || '')}" />
              </div>
            </div>
            <div class="form-field">
              <label class="field-label" for="template-site-button">Bouton ZNK COP <span class="optional">(ouvre le site)</span></label>
              <input id="template-site-button" data-template-field="siteButton" type="text" maxlength="80" value="${esc(template.siteButton ?? 'Ouvrir ZNK COP')}" />
            </div>
            <div class="template-options">
              <label class="form-field template-color-field">
                <span class="field-label">Couleur de l’embed</span>
                <span class="color-field"><input id="template-color" data-template-field="color" type="color" value="${esc(template.color || '#ff994f')}" /><span>${esc(template.color || '#ff994f')}</span></span>
              </label>
              <div class="template-toggle-group">
                <label class="switch template-image-switch">
                  <input type="checkbox" id="template-show-image" ${template.showImage !== false ? 'checked' : ''} />
                  <span class="switch-track"><span></span></span>
                  <span class="switch-label">Afficher la photo</span>
                </label>
                <label class="switch template-image-switch">
                  <input type="checkbox" id="template-show-button" ${template.showButton !== false ? 'checked' : ''} />
                  <span class="switch-track"><span></span></span>
                  <span class="switch-label">Bouton Vinted</span>
                </label>
                <label class="switch template-image-switch">
                  <input type="checkbox" id="template-show-site-button" ${template.showSiteButton !== false ? 'checked' : ''} />
                  <span class="switch-track"><span></span></span>
                  <span class="switch-label">Bouton ZNK COP</span>
                </label>
              </div>
            </div>
            <p class="field-hint">Les boutons sont ajoutés sous l’embed Discord. Les webhooks ne peuvent ouvrir que des liens ; les actions passent par les commandes du bot.</p>
            <div class="template-variables">
              <p class="field-label">Variables disponibles <span class="optional">— cliquez pour insérer</span></p>
              <div class="variable-chips">${variableChips(admin.variables || [])}</div>
              <p class="field-hint">Astuce : <strong>{lien_cliquable}</strong> ouvre l’annonce Vinted, <strong>{site_cliquable}</strong> ouvre ZNK COP. <strong>{site}</strong> affiche simplement l’URL du site.</p>
            </div>
            <p class="form-error form-error-block" id="template-error" role="alert"></p>
            <div class="template-actions">
              <button class="btn btn-ghost" type="button" data-action="reset-webhook-template">Réinitialiser</button>
              <button class="btn btn-primary" type="submit" id="template-submit">
                ${ICON('check')}
                <span>Enregistrer le message</span>
              </button>
            </div>
          </div>
          <aside class="template-preview-wrap">
            <p class="field-label">Aperçu</p>
            <div class="discord-preview admin-template-preview" id="template-preview">
              ${renderTemplatePreview(template)}
            </div>
            <div class="template-vars-note">
              ${ICON('sparkles')}
              <p>Chaque notification utilise ce modèle. Les variables vides sont retirées automatiquement des lignes de détail.</p>
            </div>
          </aside>
        </form>
      </section>

      <section class="panel" id="admin-server">
        <div class="panel-head">
          <div>
            <h2 class="panel-title">${ICON('server')}Serveur & Discord</h2>
            <p class="panel-subtitle">État technique en temps réel</p>
          </div>
          <span class="pill ${admin.discord?.ready ? 'pill-green' : 'pill-amber'}">${admin.discord?.ready ? 'BOT CONNECTÉ' : admin.discord?.configured ? 'BOT HORS LIGNE' : 'BOT DÉSACTIVÉ'}</span>
        </div>
        <div class="admin-server-grid">
          <div class="admin-server-card">
            <span class="admin-server-label">Adresse publique</span>
            <strong data-i18n-skip>${esc(admin.siteUrl || 'https://znkvintedcop.up.railway.app')}</strong>
            <div class="admin-server-copy-row">
              <span>Tableau de bord ZNK COP</span>
              ${copyButton(admin.siteUrl || 'https://znkvintedcop.up.railway.app', t('Copier l’adresse du site'), { className: 'icon-btn mini copy-confirm' })}
            </div>
          </div>
          <div class="admin-server-card">
            <span class="admin-server-label">Discord</span>
            ${
              guild
                ? `<strong>${esc(guild.name || 'Serveur Discord')}</strong>
                   <span>${formatNumber(guild.memberCount)} membres · ${formatNumber(guild.boostCount)} boost${guild.boostCount > 1 ? 's' : ''} · ${formatNumber(guild.channelCount)} salons</span>`
                : `<strong>Aucun serveur détecté</strong><span>Ajoutez le bot Discord avec DISCORD_TOKEN et DISCORD_GUILD_ID.</span>`
            }
          </div>
          <div class="admin-server-card">
            <span class="admin-server-label">Sauvegarde Supabase</span>
            <strong>${persistence.configured ? (persistence.ready ? 'Synchronisation active' : 'Synchronisation en erreur') : 'Stockage local uniquement'}</strong>
            <span>${persistence.lastSavedAt ? `Dernière sauvegarde ${relativeTime(persistence.lastSavedAt)}` : persistence.restoredAt ? `Restauré ${relativeTime(persistence.restoredAt)}` : 'Aucune sauvegarde distante'}</span>
            ${persistence.lastError ? `<span class="admin-error">${esc(persistence.lastError)}</span>` : ''}
            ${
              persistence.configured
                ? `<div class="admin-server-copy-row">
                    <span data-i18n-skip>${esc(persistence.table || 'znk_state')}${persistence.keyKind ? ` · ${esc(persistence.keyKind)}` : ''}</span>
                    <button class="btn btn-quiet btn-sm" type="button" data-action="persistence-retry">${ICON('refresh')}<span>${esc(t('Réessayer'))}</span></button>
                  </div>`
                : ''
            }
          </div>
          <div class="admin-server-card">
            <span class="admin-server-label">Base locale</span>
            <strong>${formatBytes(stats.databaseBytes)}</strong>
            <span>${formatNumber(stats.links)} liens · ${formatNumber(stats.totalMonitors)} recherches</span>
          </div>
          <div class="admin-server-card">
            <span class="admin-server-label">Processus</span>
            <strong>${esc(stats.node || 'Node.js')}</strong>
            <span>${formatUptime(stats.uptime)} · ${formatBytes(stats.memoryBytes)} RAM · ${esc(stats.platform || '')}</span>
          </div>
        </div>
      </section>

      <div class="admin-chart-panel">
        ${renderChart(admin.days || [], { id: 'admin-volume' })}
      </div>
    </div>
  `;
  renderAdminUsers();
  updateTemplatePreview();
}

export function renderTemplatePreview(template = {}) {
  const siteUrl = state.admin?.siteUrl || 'https://znkvintedcop.up.railway.app';
  const defaults = state.admin?.defaultWebhookTemplate || {};
  const sample = {
    titre: 'Nike Air Max 95 Essential',
    marque: 'Nike',
    taille: 'M',
    etat: 'Très bon état',
    prix: '45,00 €',
    prix_total: '49,89 €',
    devise: 'EUR',
    lien: '#',
    lien_cliquable: '[Voir l’annonce](https://www.vinted.fr/items/123456)',
    site: siteUrl,
    site_cliquable: `[Ouvrir ZNK COP](${siteUrl})`,
    image: '',
    recherche: 'Nike — taille M',
    surveillance: 'Nike — taille M',
    domaine: 'www.vinted.fr',
    id: '123456',
    date: new Intl.DateTimeFormat(locale(), { dateStyle: 'short', timeStyle: 'short' }).format(new Date()),
  };
  const replace = (value) =>
    String(value || '').replace(/\{([a-z_]+)\}/g, (match, key) => (key in sample ? sample[key] : match));
  const dropEmpty = (value) =>
    String(value || '')
      .split('\n')
      .filter((line) => !/^\s*[^·\n]{1,48}\s*·\s*$/.test(line))
      .join('\n')
      .trim();
  const previewColor = /^#[0-9a-f]{3,8}$/i.test(String(template.color || '')) ? template.color : '#ff994f';
  const content = replace(template.content || '').trim();
  const author = replace(template.author || 'Nouvelle annonce · {recherche}');
  const title = replace(template.title || '{titre}');
  const description = dropEmpty(replace(template.description || ''));
  const footer = replace(template.footer || 'ZNK COP · Recherche Vinted');
  const button = replace(template.button || '').trim() || defaults.button || '';
  const siteButton = replace(template.siteButton || '').trim() || defaults.siteButton || '';
  const linkify = (value) =>
    esc(value).replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
    );
  return `
    ${content ? `<p class="preview-content">${linkify(content)}</p>` : ''}
    <div class="discord-preview-embed" style="--preview-color: ${previewColor}">
      <span class="preview-author">${esc(author)}</span>
      <strong>${esc(title)}</strong>
      <p>${linkify(description).replace(/\n/g, '<br />')}</p>
      ${template.showImage !== false ? '<div class="preview-image-placeholder">Photo de l’annonce</div>' : ''}
      <div class="preview-buttons">
        ${template.showButton !== false && button ? `<span class="preview-button">${esc(button)} ${ICON('arrow-up-right')}</span>` : ''}
        ${template.showSiteButton !== false && siteButton ? `<span class="preview-button preview-button-site">${esc(siteButton)} ${ICON('arrow-up-right')}</span>` : ''}
      </div>
      ${footer ? `<span class="preview-footer">${esc(footer)}</span>` : ''}
    </div>
  `;
}

function updateTemplatePreview() {
  const preview = $('#template-preview');
  if (!preview) return;
  preview.innerHTML = renderTemplatePreview(serializeTemplateForm());
}

export function serializeTemplateForm() {
  const get = (field) => $(`[data-template-field="${field}"]`)?.value ?? '';
  const defaults = state.admin?.defaultWebhookTemplate || {};
  const showButton = $('#template-show-button')?.checked !== false;
  const showSiteButton = $('#template-show-site-button')?.checked !== false;
  const button = get('button');
  const siteButton = get('siteButton');
  return {
    content: get('content'),
    author: get('author'),
    title: get('title'),
    description: get('description'),
    footer: get('footer'),
    button: button.trim() ? button : showButton ? defaults.button || "Voir l'annonce" : '',
    siteButton: siteButton.trim() ? siteButton : showSiteButton ? defaults.siteButton || 'Ouvrir ZNK COP' : '',
    showButton,
    showSiteButton,
    color: $('#template-color')?.value || '#ff994f',
    showImage: $('#template-show-image')?.checked !== false,
  };
}

function appStatusCard({ icon, label, value, detail, tone = '' }) {
  return `
    <article class="app-status-card${tone ? ` ${tone}` : ''}">
      <span class="app-status-icon">${ICON(icon)}</span>
      <span class="app-status-label">${esc(label)}</span>
      <strong>${esc(value)}</strong>
      <span class="app-status-detail">${esc(detail)}</span>
    </article>
  `;
}

function prefSwitch({ pref, label, hint, checked, disabled = false, icon = '' }) {
  return `
    <label class="settings-row${disabled ? ' is-disabled' : ''}">
      <span class="settings-row-icon">${icon ? ICON(icon) : ''}</span>
      <span class="settings-row-copy">
        <strong>${esc(label)}</strong>
        ${hint ? `<span>${esc(hint)}</span>` : ''}
      </span>
      <span class="switch">
        <input type="checkbox" data-pref="${esc(pref)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} />
        <span class="switch-track"><span></span></span>
      </span>
    </label>
  `;
}

function prefCheck({ pref, label, checked }) {
  return `
    <label class="settings-check">
      <span class="switch">
        <input type="checkbox" data-pref="${esc(pref)}" ${checked ? 'checked' : ''} />
        <span class="switch-track"><span></span></span>
      </span>
      <span>${esc(label)}</span>
    </label>
  `;
}

export function renderApplicationPage() {
  const prefs = state.notificationPrefs || {};
  const push = state.pushConfig || { subscriptions: 0, devices: [], monitors: [], publicKey: '' };
  const desktop = Boolean(window.znkDesktop?.isDesktop);
  const installed = state.installed;
  const permission = state.pushPermission;
  const supported =
    desktop ||
    (typeof Notification !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      window.isSecureContext !== false);
  const devices = Array.isArray(push.devices) ? push.devices : [];
  const monitors = Array.isArray(push.monitors) ? push.monitors : [];
  const selected = new Set(prefs.monitorIds || []);
  const soundNames = {
    chime: t('Carillon'),
    ping: t('Ping'),
    pop: t('Pop'),
    arcade: t('Arcade'),
    triple: t('Triple note'),
    none: t('Silencieux'),
  };
  const pushValue = desktop
    ? t('Notifications de bureau')
    : devices.length
      ? `${devices.length} ${plural(devices.length, 'appareil')}`
      : supported
        ? t('Désactivées')
        : t('Non prises en charge');
  const permissionValue = desktop
    ? t('Autorisées')
    : permission === 'granted'
      ? t('Autorisées')
      : permission === 'denied'
        ? t('Refusées')
        : permission === 'unsupported'
          ? t('Non prises en charge')
          : t('À demander');
  const installValue = desktop
    ? t('Installée')
    : installed
      ? t('Installée')
      : state.installPrompt
        ? t('Prête à installer')
        : t('Navigateur');
  const installDetail = desktop
    ? t('Application de bureau installée.')
    : installed
      ? t('Ouvrez-la depuis votre écran d’accueil.')
      : t('Installez-la pour un accès en plein écran.');
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  main.innerHTML = `
    <div class="page-head app-page-head">
      <div class="page-head-copy">
        ${pageEyebrow('07', esc(t('Réglages des notifications')))}
        <h1>Vos alertes, <em>exactement comme vous voulez.</em></h1>
        <p class="page-subtitle">${esc(
          desktop
            ? t('Votre application de bureau est installée. Choisissez comment le bot vous prévient sur ce PC.')
            : t('Installez ZNK COP comme une vraie application et choisissez exactement comment le bot vous prévient.'),
        )}</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" type="button" data-action="test-notification">
          ${ICON('play')}
          <span>${esc(t('Tester une notification'))}</span>
        </button>
      </div>
    </div>

    ${anchorNav([
      ['01', '#settings-notifications', t('Notifications')],
      ['02', '#settings-sound', t('Son et durée')],
      ['03', '#settings-display', t('Affichage et contenu')],
      ['04', '#settings-monitors', t('Recherches et filtres')],
      ['05', '#settings-hero', t('Application')],
    ])}

    <section class="app-hero" id="settings-hero">
      <div class="app-hero-copy">
        <span class="pill pill-accent">${ICON('smartphone')} ${esc(t('SUR MESURE'))}</span>
        <h2>${esc(t('Votre bot ne dort jamais.'))}</h2>
        <p>${esc(
          desktop
            ? t('Alertes par-dessus vos fenêtres, sonorités, position, contenu et recherches : tout se règle ici.')
            : t('Notifications système même application fermée, alertes dans la page, sonorités, position, contenu et recherches : tout se règle ici.'),
        )}</p>
        <div class="app-hero-actions">
          ${
            desktop
              ? ''
              : `<button class="btn btn-primary" type="button" data-action="enable-push">
            ${ICON('bell')}<span>${devices.length ? esc(t('Ajouter cet appareil')) : esc(t('Activer les notifications'))}</span>
          </button>`
          }
          <button class="btn btn-quiet" type="button" data-action="test-notification">
            ${ICON('play')}<span>${esc(t('Tester maintenant'))}</span>
          </button>
        </div>
        <div class="app-benefits">
          <span>${ICON('check')} ${esc(desktop ? t('Au-dessus de vos fenêtres') : t('Même application fermée'))}</span>
          <span>${ICON('check')} ${esc(t('Filtres par recherche'))}</span>
          <span>${ICON('check')} ${esc(t('Heures calmes'))}</span>
        </div>
      </div>
      <div class="app-phone" aria-hidden="true">
        <span class="app-phone-speaker"></span>
        <div class="app-phone-screen">
          <div class="app-phone-top">
            <span class="wordmark"><span class="brand-mark" aria-hidden="true"><img src="/logo-mark.png" alt="" width="21" height="15" /></span><span>ZNK</span><span class="wordmark-accent">COP</span></span>
            <span class="live-dot"></span>
          </div>
          <div class="app-phone-notification">
            <span class="app-phone-appicon">${ICON('radar')}</span>
            <div>
              <strong>${esc(t('Nouvelle annonce'))} · Nike</strong>
              <span>Veste Nike · 18,00 €</span>
              <em>${esc(t('il y a 12 secondes'))}</em>
            </div>
          </div>
          <div class="app-phone-list">
            <span></span><span></span><span></span>
          </div>
          <div class="app-phone-nav">
            <span>${ICON('grid')}</span><span class="is-active">${ICON('bell')}</span><span>${ICON('heart')}</span>
          </div>
        </div>
      </div>
    </section>

    <div class="app-status-grid${state.pushLoading && !state.pushConfig ? ' is-loading' : ''}">
      ${
        state.pushLoading && !state.pushConfig
          ? Array.from({ length: 4 })
              .map(
                () => `<article class="app-status-card app-status-skeleton" aria-hidden="true">
                  <div class="skeleton skeleton-icon"></div>
                  <div class="skeleton skeleton-line tiny"></div>
                  <div class="skeleton skeleton-line medium"></div>
                  <div class="skeleton skeleton-line short"></div>
                </article>`,
              )
              .join('')
          : ''
      }
      ${appStatusCard({
        icon: 'smartphone',
        label: t('Installation'),
        value: installValue,
        detail: installDetail,
        tone: installed ? 'is-ok' : '',
      })}
      ${appStatusCard({
        icon: 'bell',
        label: desktop ? t('Alertes à l’écran') : t('Notifications système'),
        value: desktop
          ? t(prefs.system ? 'Surcouche active' : 'Surcouche en pause')
          : pushValue,
        detail: desktop
          ? t('Par-dessus toutes les fenêtres, à la position choisie.')
          : devices.length
            ? t('Le bot peut vous réveiller.')
            : t('Activez-les pour être prévenu.'),
        tone: desktop ? (prefs.system ? 'is-ok' : '') : devices.length ? 'is-ok' : '',
      })}
      ${appStatusCard({
        icon: 'shield',
        label: t('Autorisation'),
        value: permissionValue,
        detail: desktop
          ? t('Gérée par l’application Windows.')
          : permission === 'denied'
            ? t('À réautoriser dans les réglages du navigateur.')
            : t('Contrôlée par votre navigateur.'),
        tone: permission === 'granted' || desktop ? 'is-ok' : permission === 'denied' ? 'is-error' : '',
      })}
      ${appStatusCard({
        icon: 'volume',
        label: t('Son des alertes'),
        value: prefs.sound
          ? prefs.customSoundUrl
            ? t('Son MyInstants')
            : soundNames[prefs.soundStyle] || t('Carillon')
          : t('Silencieux'),
        detail: prefs.sound
          ? t('Volume réglé sur {volume} %.').replace('{volume}', String(Math.round((Number(prefs.volume) || 0) * 100)))
          : t('Aucune sonnerie dans l’application.'),
        tone: prefs.sound ? 'is-ok' : '',
      })}
    </div>

    <div class="settings-grid">
      <section class="panel settings-panel" id="settings-notifications">
        <div class="panel-head">
          <div>
            <h2 class="panel-title">${ICON('bell')}${esc(t('Notifications'))}</h2>
            <p class="panel-subtitle">${esc(t('Choisissez où et quand le bot vous prévient.'))}</p>
          </div>
          <span class="pill">${esc(prefs.enabled ? t('Actif') : t('En pause'))}</span>
        </div>
        <div class="settings-list">
          ${prefSwitch({
            pref: 'enabled',
            label: t('Notifications activées'),
            hint: t('Coupe ou relance toutes les alertes d’un seul geste.'),
            checked: prefs.enabled,
            icon: 'bell',
          })}
          ${
            desktop
              ? ''
              : prefSwitch({
                  pref: 'inApp',
                  label: t('Alertes dans l’application'),
                  hint: t('Une carte animée s’affiche dans la page quand elle est ouverte.'),
                  checked: prefs.inApp,
                  icon: 'layers',
                })
          }
          ${prefSwitch({
            pref: 'system',
            label: desktop ? t('Alertes par-dessus les fenêtres') : t('Notifications système'),
            hint: desktop
              ? t('Les cartes apparaissent au-dessus de vos applications, à la position choisie, sans passer par le centre de notifications Windows.')
              : t('Même application fermée, sur cet appareil et vos autres écrans.'),
            checked: prefs.system,
            icon: desktop ? 'layers' : 'smartphone',
          })}
        </div>
        ${
          desktop
            ? `<div class="push-device-box">
          <div class="push-device-head">
            <span class="status-dot ${prefs.system ? 'is-online' : 'is-idle'}"></span>
            <strong>${esc(t('Surcouche ZNK COP'))}</strong>
            <span class="pill">PC</span>
          </div>
          <p class="field-hint">${esc(t('Les alertes s’affichent à la position choisie, par-dessus toutes vos fenêtres, même quand ZNK COP est réduite.'))}</p>
          <div class="push-device-actions">
            <button class="btn btn-primary btn-sm" type="button" data-action="test-notification">
              ${ICON('play')}<span>${esc(t('Tester maintenant'))}</span>
            </button>
          </div>
        </div>`
            : `<div class="push-device-box">
          <div class="push-device-head">
            <span class="status-dot ${devices.length ? 'is-online' : 'is-idle'}"></span>
            <strong>${esc(devices.length ? t('Notifications système actives') : t('Aucun appareil abonné'))}</strong>
            <span class="pill">${devices.length} ${esc(plural(devices.length, 'appareil'))}</span>
          </div>
          <p class="field-hint">${
            supported
              ? esc(t('Le navigateur demandera l’autorisation. Sur iPhone, ajoutez d’abord le site à l’écran d’accueil.'))
              : esc(t('Ce navigateur ne prend pas en charge les notifications push. Utilisez Chrome, Edge ou Safari récent.'))
          }</p>
          <div class="push-device-actions">
            <button class="btn btn-primary btn-sm" type="button" data-action="enable-push" ${supported ? '' : 'disabled'}>
              ${ICON('bell')}<span>${devices.length ? esc(t('Ajouter cet appareil')) : esc(t('Activer sur cet appareil'))}</span>
            </button>
            <button class="btn btn-quiet btn-sm" type="button" data-action="disable-push" ${devices.length ? '' : 'disabled'}>
              ${ICON('x')}<span>${esc(t('Désactiver cet appareil'))}</span>
            </button>
            <button class="btn btn-ghost btn-sm btn-hold" type="button" data-action="disable-all-push" data-hold-confirm ${devices.length ? '' : 'disabled'} title="${esc(t('Maintenez pour confirmer'))}">
              ${esc(t('Retirer tous les appareils'))}
            </button>
          </div>
          ${
            devices.length
              ? `<div class="push-device-list">${devices
                  .map(
                    (device) => `
                      <div class="push-device">
                        ${ICON('smartphone')}
                        <span class="push-device-copy">
                          <strong>${esc(t('Appareil abonné'))}</strong>
                          <span>${esc(device.lastSuccessAt ? `${t('Dernière alerte')} ${relativeTime(device.lastSuccessAt)}` : t('En attente de la première alerte'))}</span>
                        </span>
                        <span class="pill">${esc(device.lastSuccessAt ? t('Actif') : t('Prêt'))}</span>
                      </div>
                    `,
                  )
                  .join('')}</div>`
              : ''
          }
        </div>`
        }
      </section>

      <section class="panel settings-panel" id="settings-sound">
        <div class="panel-head">
          <div>
            <h2 class="panel-title">${ICON('volume')}${esc(t('Son et durée'))}</h2>
            <p class="panel-subtitle">${esc(
              desktop
                ? t('Le son joue avec la surcouche ZNK COP, au volume choisi.')
                : t('Le son joue quand l’application est ouverte. Les notifications système gardent le son du téléphone.'),
            )}</p>
          </div>
        </div>
        <div class="settings-list">
          ${prefSwitch({
            pref: 'sound',
            label: t('Son des notifications'),
            hint: t('Une sonnerie courte à chaque nouvelle annonce.'),
            checked: prefs.sound,
            icon: 'volume',
          })}
        </div>
        <div class="form-field">
          <label class="field-label" for="pref-sound-style">${esc(t('Sonorité'))}</label>
          <div class="text-field">
            <select id="pref-sound-style" data-pref="soundStyle">
              ${Object.entries(soundNames)
                .map(
                  ([value, label]) =>
                    `<option value="${value}" ${prefs.soundStyle === value ? 'selected' : ''}>${esc(label)}</option>`,
                )
                .join('')}
            </select>
          </div>
        </div>
        <div class="form-field">
          <div class="field-label-row">
            <label class="field-label" for="pref-custom-sound">${esc(t('Son personnalisé MyInstants'))}</label>
            <button class="text-button" type="button" data-action="open-myinstants">${esc(t('Parcourir MyInstants'))}</button>
          </div>
          <div class="custom-sound-row">
            <input
              class="text-input"
              type="url"
              id="pref-custom-sound"
              data-pref="customSoundUrl"
              value="${esc(prefs.customSoundUrl || '')}"
              placeholder="https://www.myinstants.com/..."
              autocomplete="off"
              spellcheck="false"
            />
            <button class="btn btn-quiet btn-sm" type="button" data-action="use-myinstants-sound">
              ${ICON('check')}<span>${esc(t('Utiliser'))}</span>
            </button>
          </div>
          <p class="field-hint" id="custom-sound-hint">${esc(t('Collez un lien MyInstants : le son MP3 est récupéré automatiquement. Laissez vide pour garder la sonorité ci-dessus.'))}</p>
        </div>
        <div class="form-field">
          <div class="field-label-row">
            <label class="field-label" for="pref-volume">${esc(t('Volume'))}</label>
            <span class="field-value" id="pref-volume-value">${Math.round((Number(prefs.volume) || 0) * 100)} %</span>
          </div>
          <input class="range-input" type="range" id="pref-volume" data-pref="volume" min="0" max="100" step="5" value="${Math.round((Number(prefs.volume) || 0) * 100)}" />
        </div>
        <div class="form-field">
          <div class="field-label-row">
            <label class="field-label" for="pref-duration">${esc(t('Durée d’affichage'))}</label>
            <span class="field-value" id="pref-duration-value">${Number(prefs.duration) || 8} s</span>
          </div>
          <input class="range-input" type="range" id="pref-duration" data-pref="duration" min="3" max="30" step="1" value="${Number(prefs.duration) || 8}" />
        </div>
        <div class="settings-test-row">
          <button class="btn btn-quiet btn-sm" type="button" data-action="test-sound">${ICON('play')}<span>${esc(t('Écouter ce son'))}</span></button>
          <button class="btn btn-quiet btn-sm" type="button" data-action="test-notification">${ICON('bell')}<span>${esc(t('Aperçu de la notification'))}</span></button>
        </div>
      </section>
    </div>

    <section class="panel settings-panel" id="settings-display">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">${ICON('sliders')}${esc(t('Affichage et contenu'))}</h2>
          <p class="panel-subtitle">${esc(t('Décidez exactement ce que chaque notification montre.'))}</p>
        </div>
      </div>
      <div class="settings-columns">
        <div class="settings-column">
          <span class="settings-group-label">${esc(t('Position à l’écran'))}</span>
          <div class="segmented pref-position" data-pref-choice="position" role="radiogroup" aria-label="${esc(t('Position des notifications'))}">
            ${[
              ['top-right', t('En haut à droite')],
              ['top-left', t('En haut à gauche')],
              ['bottom-right', t('En bas à droite')],
              ['bottom-left', t('En bas à gauche')],
            ]
              .map(
                ([value, label]) =>
                  `<button type="button" role="radio" data-value="${value}" aria-checked="${prefs.position === value ? 'true' : 'false'}">${esc(label)}</button>`,
              )
              .join('')}
          </div>
          <span class="settings-group-label">${esc(t('Contenu affiché'))}</span>
          <div class="settings-checks">
            ${prefCheck({ pref: 'showImage', label: t('Photo de l’annonce'), checked: prefs.showImage })}
            ${prefCheck({ pref: 'showPrice', label: t('Prix'), checked: prefs.showPrice })}
            ${prefCheck({ pref: 'showBrand', label: t('Marque, taille et état'), checked: prefs.showBrand })}
            ${prefCheck({ pref: 'showMonitor', label: t('Nom de la recherche'), checked: prefs.showMonitor })}
            ${prefCheck({ pref: 'showTime', label: t('Temps écoulé'), checked: prefs.showTime })}
          </div>
        </div>
        <div class="settings-column">
          <span class="settings-group-label">${esc(t('Comportement'))}</span>
          <div class="settings-checks settings-checks-wide">
            ${prefCheck({ pref: 'clickOpensVinted', label: t('Un clic ouvre directement Vinted'), checked: prefs.clickOpensVinted })}
            ${prefCheck({ pref: 'requireInteraction', label: t('Garder la notification jusqu’à interaction'), checked: prefs.requireInteraction })}
          </div>
          <span class="settings-group-label">${esc(t('Heures calmes'))}</span>
          ${prefSwitch({
            pref: 'quietEnabled',
            label: t('Ne pas notifier la nuit'),
            hint: t('Les alertes sont mises en pause pendant cette plage.'),
            checked: prefs.quietEnabled,
            icon: 'clock',
          })}
          <div class="settings-inline-fields">
            <div class="form-field">
              <label class="field-label" for="pref-quiet-start">${esc(t('De'))}</label>
              <input class="time-input" type="time" id="pref-quiet-start" data-pref="quietStart" value="${esc(prefs.quietStart)}" />
            </div>
            <div class="form-field">
              <label class="field-label" for="pref-quiet-end">${esc(t('À'))}</label>
              <input class="time-input" type="time" id="pref-quiet-end" data-pref="quietEnd" value="${esc(prefs.quietEnd)}" />
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="panel settings-panel" id="settings-monitors">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">${ICON('radar')}${esc(t('Recherches et filtres'))}</h2>
          <p class="panel-subtitle">${esc(t('Seules les annonces qui passent ces filtres déclenchent une alerte.'))}</p>
        </div>
        <span class="pill">${selected.size ? `${selected.size} ${esc(t('choisies'))}` : esc(t('Toutes'))}</span>
      </div>
      ${prefSwitch({
        pref: 'allMonitors',
        label: t('Toutes mes recherches'),
        hint: t('Désactivez pour choisir les recherches qui peuvent vous notifier.'),
        checked: prefs.allMonitors,
        icon: 'radar',
      })}
      <div class="monitor-choice-grid${prefs.allMonitors ? ' is-disabled' : ''}">
        ${
          monitors.length
            ? monitors
                .map(
                  (monitor) => `
                    <label class="monitor-choice">
                      <input type="checkbox" data-monitor-choice="${esc(monitor.id)}" ${selected.has(monitor.id) ? 'checked' : ''} ${prefs.allMonitors ? 'disabled' : ''} />
                      <span class="monitor-choice-copy">
                        <strong data-i18n-skip>${esc(monitor.name)}</strong>
                        <span>${monitor.enabled ? esc(t('Active')) : esc(t('En pause'))}</span>
                      </span>
                      <span class="monitor-choice-check">${ICON('check')}</span>
                    </label>
                  `,
                )
                .join('')
            : `<p class="field-hint">${esc(t('Ajoutez une recherche pour pouvoir la sélectionner.'))}</p>`
        }
      </div>
      <div class="settings-columns filters-columns">
        <div class="settings-column">
          <span class="settings-group-label">${esc(t('Fourchette de prix'))}</span>
          <div class="settings-inline-fields">
            <div class="form-field">
              <label class="field-label" for="pref-min-price">${esc(t('Prix minimum'))}</label>
              <input class="text-input" type="number" min="0" step="1" id="pref-min-price" data-pref="minPrice" value="${prefs.minPrice ?? ''}" placeholder="—" />
            </div>
            <div class="form-field">
              <label class="field-label" for="pref-max-price">${esc(t('Prix maximum'))}</label>
              <input class="text-input" type="number" min="0" step="1" id="pref-max-price" data-pref="maxPrice" value="${prefs.maxPrice ?? ''}" placeholder="—" />
            </div>
          </div>
        </div>
        <div class="settings-column">
          <div class="form-field">
            <label class="field-label" for="pref-include">${esc(t('Mots-clés à inclure'))}</label>
            <input class="text-input" type="text" id="pref-include" data-pref="includeKeywords" value="${esc(prefs.includeKeywords)}" placeholder="${esc(t('nike, vintage, cuir'))}" />
            <p class="field-hint">${esc(t('Séparez les mots par des virgules. Au moins un mot doit correspondre.'))}</p>
          </div>
          <div class="form-field">
            <label class="field-label" for="pref-exclude">${esc(t('Mots-clés à exclure'))}</label>
            <input class="text-input" type="text" id="pref-exclude" data-pref="excludeKeywords" value="${esc(prefs.excludeKeywords)}" placeholder="${esc(t('enfant, lot, réplique'))}" />
            <p class="field-hint">${esc(t('Une annonce contenant un de ces mots est ignorée.'))}</p>
          </div>
        </div>
      </div>
    </section>

    ${
      desktop
        ? ''
        : `<section class="panel settings-panel install-panel" id="settings-install">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">${ICON('download')}${esc(t('Installer l’application'))}</h2>
          <p class="panel-subtitle">${esc(t('Un accès plein écran, plus rapide, avec son icône sur votre écran d’accueil.'))}</p>
        </div>
        <span class="pill ${installed ? 'pill-green' : ''}">${esc(installed ? t('Installée') : t('Disponible'))}</span>
      </div>
      <div class="install-steps">
        ${
          isIos
            ? `
              <div class="install-step"><span>1</span><p>${esc(t('Ouvrez ce site dans Safari.'))}</p></div>
              <div class="install-step"><span>2</span><p>${esc(t('Touchez le bouton Partager en bas de l’écran.'))}</p></div>
              <div class="install-step"><span>3</span><p>${esc(t('Choisissez « Sur l’écran d’accueil » puis « Ajouter ».'))}</p></div>
            `
            : `
              <div class="install-step"><span>1</span><p>${esc(t('Appuyez sur « Installer l’application ».'))}</p></div>
              <div class="install-step"><span>2</span><p>${esc(t('Confirmez l’installation dans votre navigateur.'))}</p></div>
              <div class="install-step"><span>3</span><p>${esc(t('Retrouvez ZNK COP sur votre bureau ou votre écran d’accueil.'))}</p></div>
            `
        }
      </div>
      <div class="install-actions">
        <button class="btn btn-primary" type="button" data-action="install-app">
          ${ICON('download')}<span>${esc(installed ? t('Ouvrir les instructions') : t('Installer maintenant'))}</span>
        </button>
        <p class="field-hint">${esc(t('Aucune boutique d’applications : le site s’installe directement depuis votre navigateur.'))}</p>
      </div>
    </section>`
    }
  `;
}

let lastRenderedRoute = '';

export function renderRoute() {
  const route = routeInfo();
  state.route = route.path;
  if (!state.overview) {
    renderInitialLoader();
    return;
  }
  if (route.key === 'overview') renderOverviewPage();
  else if (route.key === 'listings') renderListingsPage();
  else if (route.key === 'favorites') renderFavoritesPage();
  else if (route.key === 'monitors') renderMonitorsPage();
  else if (route.key === 'public') renderPublicPage();
  else if (route.key === 'notifications') renderAlertsPage();
  else if (route.key === 'app') renderApplicationPage();
  else if (route.key === 'admin') renderAdminPage();
  updateChrome();
  main.setAttribute('aria-busy', 'false');
  const changed = lastRenderedRoute !== state.route;
  lastRenderedRoute = state.route;
  if (changed) {
    main.classList.remove('page-enter');
    void main.offsetWidth;
    main.classList.add('page-enter');
  }
  document.dispatchEvent(new CustomEvent('znk:route-rendered', { detail: { route: state.route, changed } }));
}

export function updateChrome() {
  const route = ROUTES[state.route] ? { path: state.route, ...ROUTES[state.route] } : ROUTES['/'];
  const routeLabel = t(route.label);
  const routeTitle = t(route.title);
  const overview = state.overview;
  const stats = overview?.stats;
  const monitors = overview?.monitors || state.monitors || [];
  const active = stats?.activeMonitors ?? monitors.filter((monitor) => monitor.enabled).length;
  const errors = stats?.errorMonitors ?? monitors.filter((monitor) => monitor.status === 'error').length;

  document.title = `${routeTitle} · ZNK COP`;
  const current = $('#breadcrumb-current');
  if (current) current.textContent = routeLabel;
  $$('.nav-item[data-nav]').forEach((item) => {
    const target = item.getAttribute('data-nav');
    item.classList.toggle(
      'active',
      (target === 'overview' && route.key === 'overview') ||
        (target === 'listings' && route.key === 'listings') ||
        (target === 'favorites' && route.key === 'favorites') ||
        (target === 'monitors' && route.key === 'monitors') ||
        (target === 'public' && route.key === 'public') ||
        (target === 'alerts' && route.key === 'notifications') ||
        (target === 'app' && route.key === 'app') ||
        (target === 'admin' && route.key === 'admin'),
    );
  });
  const adminNav = $('#nav-admin');
  if (adminNav) adminNav.hidden = !state.auth.user?.isAdmin && !state.access?.isAdmin;

  const listCount = $('#nav-listings-count');
  if (listCount) listCount.textContent = formatCompact(stats?.totalItems || 0);
  const favoriteCount = $('#nav-favorites-count');
  if (favoriteCount) favoriteCount.textContent = formatCompact(state.favoriteCount || 0);
  const monitorCount = $('#nav-monitors-count');
  if (monitorCount) monitorCount.textContent = formatCompact(monitors.length);
  const publicCount = $('#nav-public-count');
  if (publicCount) publicCount.textContent = formatCompact(overview?.publicMonitors?.length || 0);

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
      systemCopy.textContent = `${errors} ${plural(errors, 'recherche')} en erreur. La recherche réessaiera automatiquement.`;
    } else if (active > 0) {
      systemLabel.textContent = 'Recherche opérationnelle';
      systemCopy.textContent = `${active} ${plural(active, 'recherche')} analyse${active > 1 ? 'nt' : ''} Vinted en continu.`;
    } else if (monitors.length) {
      systemDot.classList.add('is-idle');
      systemLabel.textContent = 'Recherche en pause';
      systemCopy.textContent = 'Reprenez une recherche pour relancer la détection.';
    } else {
      systemDot.classList.add('is-idle');
      systemLabel.textContent = 'Aucune recherche active';
      systemCopy.textContent = 'Ajoutez une première recherche pour commencer.';
    }
    if (systemPulse) systemPulse.hidden = active === 0;
  }
  if (lastScan) lastScan.textContent = relativeTime(stats?.lastSuccess);
  const version = $('#app-version');
  if (version) version.textContent = `v${state.auth.version || '1.0.0'}`;

  const globalScan = $('#global-scan-btn');
  if (globalScan) {
    const scanBlocked = state.access?.manualScan === false;
    globalScan.disabled = active === 0 || scanBlocked;
    globalScan.title = scanBlocked
      ? featureLockText('manual_scan')
      : active
        ? 'Lancer un scan sur toutes les recherches'
        : 'Aucune recherche active';
    globalScan.classList.toggle('is-vip-locked', scanBlocked);
  }

  const user = state.auth.user;
  const rawName = user?.globalName || user?.username;
  const displayName = rawName && rawName !== 'Administrateur' ? rawName : t('Administrateur');
  const role = user?.isAdmin
    ? user?.isVip
      ? t('Administrateur · VIP')
      : t('Administrateur')
    : user?.isVip
      ? user.vipSource === 'discord'
        ? t('VIP · rôle Discord')
        : user.vipSource === 'manual+discord'
          ? t('VIP · manuel + rôle')
          : user.vipSource === 'manual'
            ? t('VIP · manuel')
            : t('Compte VIP')
      : user?.mode === 'open'
        ? t('Accès libre')
        : t('Compte Discord');
  const avatarHtml = user?.avatarUrl
    ? `<img src="${esc(user.avatarUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
    : esc((displayName || 'Z').slice(0, 1).toUpperCase());
  const topbarAvatar = $('#topbar-avatar');
  if (topbarAvatar) topbarAvatar.innerHTML = avatarHtml;
  const sidebarAvatar = $('#sidebar-user-avatar');
  if (sidebarAvatar) sidebarAvatar.innerHTML = avatarHtml;
  const sidebarName = $('#sidebar-user-name');
  if (sidebarName) sidebarName.textContent = displayName;
  const sidebarRole = $('#sidebar-user-role');
  if (sidebarRole) sidebarRole.textContent = role;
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
