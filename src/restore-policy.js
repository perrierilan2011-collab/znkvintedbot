export function countStateMonitors(state) {
  if (!state || state.format !== 'znk-cop-state' || !state.tables) return 0;
  return Array.isArray(state.tables.monitors) ? state.tables.monitors.length : 0;
}

export function chooseRestoreSource({ localHasData, localMonitors, remoteState }) {
  const remoteMonitors = countStateMonitors(remoteState);

  // A user account can exist locally after a fresh login even though the
  // searches only live in Supabase. Never let that empty local database
  // overwrite a remote snapshot that still contains searches.
  if (remoteMonitors > 0 && localMonitors === 0) return 'remote';
  if (localHasData) return 'local';
  if (remoteState?.format === 'znk-cop-state') return 'remote';
  return 'empty';
}
