import { normalizeHeader } from '@/app/formatter/templates';

export type MappingStatus = 'matched' | 'ai' | 'missing';

export interface MappingRow {
  target: string;
  label: string;
  required?: boolean;
  source: string;
  status: MappingStatus;
  enabled: boolean;
}

const SESSION_PREFIX = 'autonage-map-v1:';

export function buildHeaderSignature(headers: string[]): string {
  return [...headers].map(normalizeHeader).filter(Boolean).sort().join('|');
}

export function loadSessionMapping(key: string): MappingRow[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SESSION_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSessionMapping(key: string, rows: MappingRow[]): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(SESSION_PREFIX + key, JSON.stringify(rows));
  } catch {}
}

export function clearSessionMapping(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(SESSION_PREFIX + key);
  } catch {}
}

export function collectSamples(
  rawHeaders: string[],
  dataRows: Record<string, string>[],
  maxPerCol = 2
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const h of rawHeaders) {
    const ck = normalizeHeader(h);
    const vals: string[] = [];
    for (const row of dataRows) {
      const v = (row[ck] || '').trim();
      if (v && !vals.includes(v)) {
        vals.push(v);
        if (vals.length >= maxPerCol) break;
      }
    }
    out[h] = vals;
  }
  return out;
}

function sniffSourceByData(
  target: string,
  unusedHeaders: string[],
  samples: Record<string, string[]>
): string {
  const isPhoneTarget = target.includes('phone');
  const isRegTarget = target === 'reg_number';
  const isDateTarget = target.includes('date') || target === 'next_service_due';
  const isOdometerTarget = target === 'odometer_reading';

  for (const h of unusedHeaders) {
    const vals = samples[h] || [];
    if (!vals.length) continue;

    if (isPhoneTarget) {
      const hits = vals.filter(v => {
        const d = v.replace(/\D/g, '');
        return d.length >= 10 && d.length <= 13 && /^[6-9]/.test(d.slice(-10));
      }).length;
      if (hits === vals.length) return h;
    }

    if (isRegTarget) {
      const hits = vals.filter(v => /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{3,4}$/i.test(v.replace(/\s+/g, ''))).length;
      if (hits === vals.length) return h;
    }

    if (isDateTarget) {
      const hits = vals.filter(v =>
        /^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}$/.test(v) ||
        /^\d{1,2}-[A-Za-z]{3}-\d{2,4}$/.test(v)
      ).length;
      if (hits === vals.length) return h;
    }

    if (isOdometerTarget) {
      const hits = vals.filter(v => /^\d{3,6}$/.test(v.replace(/,/g, ''))).length;
      if (hits === vals.length) return h;
    }
  }
  return '';
}

export function formatFieldLabel(key: string): string {
  const clean = key.replace(/_/g, ' ');
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function autoMapHeaders(
  targetOrder: string[],
  targetSources: Record<string, string[]>,
  rawHeaders: string[],
  samples: Record<string, string[]>,
  requiredTargets: string[] = ['person_name', 'phone_number']
): MappingRow[] {
  const normToRaw = new Map<string, string>();
  for (const h of rawHeaders) {
    const ck = normalizeHeader(h);
    if (ck && !normToRaw.has(ck)) normToRaw.set(ck, h);
  }

  const usedRaw = new Set<string>();
  const rows: MappingRow[] = [];

  for (const target of targetOrder) {
    const candidates = targetSources[target] || [];
    let matchedRaw = '';
    for (const ck of candidates) {
      const raw = normToRaw.get(ck);
      if (raw) {
        matchedRaw = raw;
        usedRaw.add(raw);
        break;
      }
    }
    rows.push({
      target,
      label: formatFieldLabel(target),
      required: requiredTargets.includes(target),
      source: matchedRaw,
      status: matchedRaw ? 'matched' : 'missing',
      enabled: true,
    });
  }

  // Second pass: data-pattern sniffer for any still-missing targets
  const unused = rawHeaders.filter(h => !usedRaw.has(h));
  for (const row of rows) {
    if (row.source) continue;
    const guess = sniffSourceByData(row.target, unused, samples);
    if (guess) {
      row.source = guess;
      row.status = 'ai';
      usedRaw.add(guess);
      const idx = unused.indexOf(guess);
      if (idx !== -1) unused.splice(idx, 1);
    }
  }

  return rows;
}
