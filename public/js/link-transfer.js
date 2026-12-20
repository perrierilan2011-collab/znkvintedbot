export function linksToText(links = []) {
  const lines = [];
  const seen = new Set();
  for (const value of Array.isArray(links) ? links : []) {
    const line = String(value ?? '')
      .replace(/^\uFEFF/, '')
      .trim();
    if (!line || seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines.length ? `${lines.join('\n')}\n` : '';
}

export function parseLinksText(text = '') {
  const lines = [];
  const seen = new Set();
  const source = String(text ?? '').replace(/^\uFEFF/, '');
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines;
}
