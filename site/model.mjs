export const weights = { field: 25, affinity: 20, proximity: 20, association: 15, organize: 10, science: 10 };

export function score(evidence = {}) {
  let total = 0;
  let coverage = 0;
  const criteria = Object.entries(weights).map(([key, weight]) => {
    const entry = evidence[key];
    const known = typeof entry?.value === 'number' && entry.value >= 0 && entry.value <= 100 && /^https:\/\//.test(entry.source || '') && !!entry.note;
    if (known) {
      coverage += weight;
      total += weight * entry.value / 100;
    }
    return { key, weight, ...(known ? entry : { value: null }) };
  });
  return { total: coverage ? Math.round(total * 10) / 10 : null, coverage, criteria };
}

export const normalize = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
export function filterRecords(records, { query = '', city = '', date = '', today = '' } = {}) {
  const tokens = normalize(query).trim().split(/\s+/);
  return records.filter(record => {
    const text = normalize(JSON.stringify([record.title, record.city, record.description, record.role, record.specialty, record.institution]));
    return tokens.every(token => text.includes(token)) && (!city || record.city === city)
      && (!date || (date === 'upcoming' ? record.end >= today : record.end < today));
  });
}
export function localDate(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(date);
}

export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
export function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}
export function sourcesHtml(sources = []) {
  return sources.map(safeUrl).filter(Boolean).map(url => '<li><a target="_blank" rel="noopener noreferrer" href="' + escape(url) + '">' + escape(new URL(url).hostname + new URL(url).pathname) + '</a></li>').join('');
}
