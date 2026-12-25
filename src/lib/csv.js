function escapeCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCsv(columns, rows) {
  const header = columns.map((c) => escapeCell(c.label)).join(',');
  const lines = rows.map((row) => columns.map((c) => escapeCell(row[c.key])).join(','));
  return [header, ...lines].join('\r\n');
}

// Char-by-char scan rather than splitting on ','/'\n' — a naive split breaks
// on quoted fields containing commas or embedded newlines, which escapeCell
// above produces and which real-world exports (Excel, Sheets) also produce.
function parseCsvRecords(text) {
  const records = [];
  let record = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') { inQuotes = true; continue; }
    if (char === ',') { record.push(field); field = ''; continue; }
    if (char === '\r') continue;
    if (char === '\n') { record.push(field); records.push(record); record = []; field = ''; continue; }
    field += char;
  }
  if (field !== '' || record.length > 0) { record.push(field); records.push(record); }
  return records;
}

export function fromCsv(text) {
  const records = parseCsvRecords(String(text || '').replace(/^﻿/, ''))
    .filter((r) => !(r.length === 1 && r[0] === ''));
  if (records.length === 0) return { headers: [], rows: [] };
  const headers = records[0];
  const rows = records.slice(1).map((cells) => {
    const row = {};
    headers.forEach((h, i) => { row[h] = cells[i] ?? ''; });
    return row;
  });
  return { headers, rows };
}
