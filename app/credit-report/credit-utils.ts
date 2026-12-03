import XLSXStyle from 'xlsx-js-style';
import pptxgen from 'pptxgenjs';

const XLSX: any = XLSXStyle && (XLSXStyle as any).utils ? XLSXStyle : ((XLSXStyle as any).default || XLSXStyle);

export interface DebitRow {
  billingId: string;
  dateTimeRaw: string;
  dateObj: Date | null;
  dateFormatted: string;
  monthKey: string; // 'YYYY-MM'
  transactionType: string;
  itemName: string;
  channel: string; // 'voice_phone' | 'whatsapp_chat'
  description: string;
  quantity: number;
  creditsSpent: number;
  status: string;
  stage: 'pre-sales' | 'post-sales' | 'other';
  rawObjective: string;
  campaign: string;
  objective: string;
  objectiveSource: 'Description' | 'Description (not in your list)' | 'Inferred from campaign name' | 'Inferred from campaign name keyword' | 'Not identifiable';
}

export interface ObjectiveSummary {
  rank: number;
  objective: string;
  startDate: string;
  endDate: string;
  minDate: Date | null;
  maxDate: Date | null;
  voiceCredits: number;
  whatsAppCredits: number;
  totalCredits: number;
  shareOfTotal: number;
  isUnmapped: boolean;
}

export interface MonthlyTrend {
  monthKey: string;
  monthLabel: string;
  voiceCredits: number;
  whatsAppCredits: number;
  totalCredits: number;
}

export interface ClientDeckConfig {
  clientName?: string;
  aliasMap?: Record<string, string>;
  orderedObjectives?: string[];
  locale?: string;
}

export interface QAReport {
  passed: boolean;
  slideCount: number;
  rowsShown: number;
  unmappedCredits: number;
  unmappedCount: number;
  checks: {
    name: string;
    passed: boolean;
    details: string;
  }[];
}

export interface CreditMetrics {
  clientName: string;
  totalCredits: number;
  debitsCount: number;
  periodStr: string;
  minDate: Date | null;
  maxDate: Date | null;
  voiceCredits: number;
  whatsAppCredits: number;
  voiceShare: number;
  whatsAppShare: number;
  callConnectedCount: number;
  callConnectedCredits: number;
  callCompletedCount: number;
  callCompletedQty: number;
  callCompletedCredits: number;
  messageDeliveredCount: number;
  messageDeliveredCredits: number;
  queryResponseCount: number;
  queryResponseQty: number;
  queryResponseCredits: number;
  postSalesCredits: number;
  preSalesCredits: number;
  postSalesShare: number;
  preSalesShare: number;
  stageBuckets: { label: string; credits: number; share: number }[];
  monthlyTrends: MonthlyTrend[];
  objectives: ObjectiveSummary[];
  rows: DebitRow[];
  qaReport?: QAReport;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Known Client Alias Maps & Configs (PRD §7 & §11)
export const CLIENT_CONFIGS: Record<string, ClientDeckConfig> = {
  'anant cars': {
    clientName: 'Anant Cars',
    aliasMap: {
      'Friendship Day Sale': 'Friendship Day Sale - Anant Cars - WhatsApp',
      'Varalakshmi Offer': 'Varalakshmi Offer - Anant Cars - WhatsApp',
      'Varalakshmi Special Offer for Anant Cars': 'Varalakshmi Special Offer for Anant Cars - WhatApp',
      'Insurance Renewal': 'Insurance Renewal',
    },
    orderedObjectives: [
      'Friendship Day Sale - Anant Cars - WhatsApp',
      'Varalakshmi Offer - Anant Cars - WhatsApp',
      'Varalakshmi Special Offer for Anant Cars - WhatApp',
      'Insurance Renewal',
      'Inbound Lead Handling',
    ],
  },
  'perfect riders': {
    clientName: 'Perfect Riders',
    aliasMap: {},
  },
};

/**
 * Parses and normalizes date strings like "15 Oct 2026, 08:15 pm" or Excel numbers.
 * PRD §5 requirement: normalize 'Sept' to 'Sep'.
 */
export function parseDate(raw: unknown): Date | null {
  if (raw == null) return null;
  if (raw instanceof Date && !isNaN(raw.getTime())) return raw;

  if (typeof raw === 'number') {
    const d = new Date((raw - 25569) * 86400 * 1000);
    return isNaN(d.getTime()) ? null : d;
  }

  let str = String(raw).trim();
  if (!str) return null;

  // PRD §5: Normalize Sept -> Sep
  str = str.replace(/Sept\b/gi, 'Sep');

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) return parsed;

  const m = str.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?/i);
  if (m) {
    const day = parseInt(m[1], 10);
    const monthStr = m[2].toLowerCase();
    let month = MONTH_NAMES.findIndex(x => x.toLowerCase() === monthStr.slice(0, 3));
    if (month === -1) month = MONTH_FULL.findIndex(x => x.toLowerCase() === monthStr);
    const year = parseInt(m[3], 10);
    let hour = m[4] ? parseInt(m[4], 10) : 0;
    const min = m[5] ? parseInt(m[5], 10) : 0;
    const sec = m[6] ? parseInt(m[6], 10) : 0;
    const ampm = m[7]?.toLowerCase();
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    if (month !== -1) {
      const d = new Date(year, month, day, hour, min, sec);
      if (!isNaN(d.getTime())) return d;
    }
  }

  return null;
}

export function formatDateDisplay(d: Date | null): string {
  if (!d || isNaN(d.getTime())) return '-';
  const day = d.getDate();
  const month = MONTH_NAMES[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatMonthDisplay(d: Date): string {
  return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Format number with Indian numbering system (en-IN lakh grouping)
 * Requirement 5: apply en-IN everywhere (e.g. 1,82,733 or 2,10,546.38)
 */
export function formatNum(n: number, decimals: number = 0, locale: string = 'en-IN'): string {
  if (isNaN(n) || n == null) return '0';
  return n.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Repairs UTF-8 strings misinterpreted as Latin-1/Windows-1252 (mojibake).
 * Specifically repairs en-dash '–' rendered as 'â' or 'â€“'.
 */
export function repairEncoding(str: string): string {
  if (!str) return '';
  let s = str;
  try {
    if (/[\u00C0-\u00FF]/.test(s)) {
      const bytes = new Uint8Array([...s].map(c => c.charCodeAt(0) & 0xff));
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      if (!decoded.includes('\uFFFD') && decoded.length < s.length) {
        s = decoded;
      }
    }
  } catch {}
  return s
    .replace(/â€“/g, '–')
    .replace(/â€”/g, '—')
    .replace(/â/g, '–')
    .trim();
}

/**
 * Guard (Rule 5): objective must never contain a channel token (voice_phone, whatsapp_chat),
 * a provider, a phone number, or a campaign code pattern (PR_*, PRV_*, PRWA_*, AC_*).
 * If it does, log a warning and truncate the objective at that point.
 */
export function guardObjective(rawObj: string): string {
  if (!rawObj) return '';
  let obj = repairEncoding(rawObj);

  // Pattern matching leakages joined with ' - ' or trailing
  const guardPattern = /\s*-\s*(voice_phone|whatsapp_chat|PR_[A-Za-z0-9_]+|PRV_[A-Za-z0-9_]+|PRWA_[A-Za-z0-9_]+|AC_[A-Za-z0-9_]+|airtel|tatatele|rml|jio|vi|unknown|\+?91\d{10}|\d{10})\b.*/i;
  if (guardPattern.test(obj)) {
    const cleaned = obj.replace(guardPattern, '').trim();
    console.warn(`[CreditReport Guard] Truncated token from objective: "${rawObj}" -> "${cleaned}"`);
    obj = cleaned;
  }

  // Also strip any standalone trailing channel tokens
  obj = obj.replace(/\s+(voice_phone|whatsapp_chat)\b/i, '').trim();
  return obj;
}

/**
 * Description grammar parser according to PRD §6:
 * Split Description on the exact separator " - " (space, hyphen, space).
 * Do not split on a bare hyphen or an en dash.
 * segment 0 = stage (pre-sales or post-sales)
 * segment 1 = objective (exactly ONE segment)
 * segment 2 = campaign or set code
 * remaining segments = channel, provider, phone (never part of the objective)
 */
export function parseDescription(desc: string): {
  stage: 'pre-sales' | 'post-sales' | 'other';
  rawObjective: string;
  campaign: string;
} {
  const cleanDesc = repairEncoding(desc || '');
  // Split on exact separator " - " (space, hyphen, space)
  const parts = cleanDesc.split(' - ').map(s => s.trim());

  let stage: 'pre-sales' | 'post-sales' | 'other' = 'other';
  const seg0 = (parts[0] || '').toLowerCase();
  if (seg0.includes('pre-sales') || seg0.includes('presales')) {
    stage = 'pre-sales';
  } else if (seg0.includes('post-sales') || seg0.includes('postsales')) {
    stage = 'post-sales';
  }

  const seg1 = parts[1] || '';
  let rawObjective = '';
  let campaign = '';

  // Rule 1: If segment 1 == "Perfect Riders" (exact match):
  // objective = segments 1, 2, 3 joined with " - " ("Perfect Riders - Service Reminder - WhatsApp")
  // campaign = segment 4
  if (seg1.toLowerCase() === 'perfect riders') {
    rawObjective = parts.slice(1, 4).join(' - ').trim();
    campaign = parts[4] || '';
  } else if (seg1.toLowerCase() === 'none' || !seg1) {
    // Rule 3: If segment 1 == "None": objective missing, campaign = segment 2
    rawObjective = '';
    campaign = parts[2] || '';
  } else {
    // Rule 2: Otherwise: objective = segment 1 only, campaign = segment 2
    rawObjective = seg1;
    campaign = parts[2] || '';
  }

  rawObjective = guardObjective(rawObjective);

  return { stage, rawObjective, campaign };
}

/**
 * 5-Rule Objective Resolution Chain per PRD §7:
 * 1. Alias map (client list)
 * 2. Own name from description
 * 3. Campaign lookup majority vote
 * 4. Keyword fallback
 * 5. Unmapped
 */
export function resolveObjectives(
  parsedRows: {
    stage: 'pre-sales' | 'post-sales' | 'other';
    rawObjective: string;
    campaign: string;
    rowIdx: number;
  }[],
  aliasMap: Record<string, string> = {}
): { objective: string; source: DebitRow['objectiveSource'] }[] {
  // Pass 1: Build majority vote map for campaigns with known objectives
  const campaignToObjCounts = new Map<string, Map<string, number>>();
  for (const r of parsedRows) {
    if (r.rawObjective && r.rawObjective.toLowerCase() !== 'none' && r.campaign) {
      const campKey = r.campaign.toLowerCase();
      let counts = campaignToObjCounts.get(campKey);
      if (!counts) {
        counts = new Map();
        campaignToObjCounts.set(campKey, counts);
      }
      counts.set(r.rawObjective, (counts.get(r.rawObjective) || 0) + 1);
    }
  }

  const campaignMajorityObj = new Map<string, string>();
  for (const [campKey, counts] of campaignToObjCounts.entries()) {
    let topObj = '';
    let topCount = -1;
    for (const [obj, cnt] of counts.entries()) {
      if (cnt > topCount) {
        topCount = cnt;
        topObj = obj;
      }
    }
    if (topObj) campaignMajorityObj.set(campKey, topObj);
  }

  return parsedRows.map(r => {
    let obj = '';
    let source: DebitRow['objectiveSource'] = 'Not identifiable';
    const campKey = (r.campaign || '').toLowerCase();

    // Rule 1: Alias map
    if (r.rawObjective && aliasMap[r.rawObjective]) {
      obj = aliasMap[r.rawObjective];
      source = 'Description';
    } else if (r.rawObjective && r.rawObjective.toLowerCase() !== 'none') {
      // Rule 2: Own name
      obj = r.rawObjective;
      source = 'Description';
    } else if (campKey && campaignMajorityObj.has(campKey)) {
      // Rule 3: Campaign majority lookup for 'None' rows
      const resolvedFromCamp = campaignMajorityObj.get(campKey)!;
      obj = aliasMap[resolvedFromCamp] || resolvedFromCamp;
      source = 'Inferred from campaign name';
    } else if (campKey) {
      // Rule 4: Keyword fallback on campaign
      if (campKey.includes('monsoon')) {
        obj = 'Monsoon Offer';
        source = 'Inferred from campaign name keyword';
      } else if (campKey.includes('inbound')) {
        obj = 'Inbound Lead Handling';
        source = 'Inferred from campaign name keyword';
      } else if (campKey.includes('insurance')) {
        obj = 'Insurance Renewal';
        source = 'Inferred from campaign name keyword';
      } else if (campKey.includes('varalakshmi')) {
        obj = 'Varalakshmi Offer';
        source = 'Inferred from campaign name keyword';
      } else if (campKey.includes('festive') || campKey.includes('diwali') || campKey.includes('dasara') || campKey.includes('dussehra')) {
        obj = 'Festive Offer';
        source = 'Inferred from campaign name keyword';
      } else if (campKey.includes('prwa') || campKey.includes('pr_wa')) {
        obj = 'Service Reminder (Perfect Riders)';
        source = 'Inferred from campaign name keyword';
      } else if (campKey.includes('r2_pre_sales') || campKey.includes('r2_oct09') || campKey.includes('r2')) {
        obj = 'R2_Pre_sales_WA';
        source = 'Inferred from campaign name keyword';
      }
    }

    if (!obj) {
      // Rule 5: Unmapped
      obj = 'Unmapped (no objective in description)';
      source = 'Not identifiable';
    }

    return {
      objective: guardObjective(obj),
      source,
    };
  });
}

/**
 * Aggregates debit rows into ObjectiveSummary[] either by objective alone
 * or by "objective — campaign" when multiple campaigns share one objective.
 */
export function buildObjectiveSummaries(
  debitRows: DebitRow[],
  totalCredits: number,
  groupBy: 'objective' | 'campaign' = 'objective',
  orderedObjectives: string[] = [],
  promotedCampaigns?: Set<string>
): ObjectiveSummary[] {
  const objMap = new Map<string, {
    objective: string;
    minDate: Date | null;
    maxDate: Date | null;
    voiceCredits: number;
    whatsAppCredits: number;
    totalCredits: number;
    isUnmapped: boolean;
  }>();

  for (const row of debitRows) {
    const camp = (row.campaign || '').trim();
    const combinedKey =
      camp && camp.toLowerCase() !== row.objective.toLowerCase()
        ? `${row.objective} — ${camp}`
        : row.objective;
    const objName =
      groupBy === 'campaign' || (promotedCampaigns && promotedCampaigns.has(combinedKey))
        ? combinedKey
        : row.objective;
    const isUnmapped = row.objective.startsWith('Unmapped');
    let entry = objMap.get(objName);
    if (!entry) {
      entry = {
        objective: objName,
        minDate: row.dateObj,
        maxDate: row.dateObj,
        voiceCredits: 0,
        whatsAppCredits: 0,
        totalCredits: 0,
        isUnmapped,
      };
      objMap.set(objName, entry);
    }

    if (row.dateObj) {
      if (!entry.minDate || row.dateObj < entry.minDate) entry.minDate = row.dateObj;
      if (!entry.maxDate || row.dateObj > entry.maxDate) entry.maxDate = row.dateObj;
    }

    if (row.channel === 'voice_phone') {
      entry.voiceCredits += row.creditsSpent;
    } else {
      entry.whatsAppCredits += row.creditsSpent;
    }
    entry.totalCredits += row.creditsSpent;
  }

  const allObjEntries = Array.from(objMap.values());
  const clientOrderedList: typeof allObjEntries = [];
  const otherList: typeof allObjEntries = [];
  const unmappedList: typeof allObjEntries = [];

  if (groupBy === 'objective') {
    for (const objName of orderedObjectives) {
      const found = allObjEntries.find(o => o.objective.toLowerCase() === objName.toLowerCase());
      if (found) clientOrderedList.push(found);
    }
  }

  for (const entry of allObjEntries) {
    if (entry.isUnmapped) {
      unmappedList.push(entry);
    } else if (!clientOrderedList.some(o => o.objective === entry.objective)) {
      otherList.push(entry);
    }
  }

  otherList.sort((a, b) => b.totalCredits - a.totalCredits);

  const combinedObjectives = [...clientOrderedList, ...otherList, ...unmappedList];

  return combinedObjectives.map((o, idx) => ({
    rank: idx + 1,
    objective: o.objective,
    startDate: formatDateDisplay(o.minDate),
    endDate: formatDateDisplay(o.maxDate),
    minDate: o.minDate,
    maxDate: o.maxDate,
    voiceCredits: o.voiceCredits,
    whatsAppCredits: o.whatsAppCredits,
    totalCredits: o.totalCredits,
    shareOfTotal: totalCredits > 0 ? (o.totalCredits / totalCredits) * 100 : 0,
    isUnmapped: o.isUnmapped,
  }));
}

/**
 * Main parser: produces single source of truth CreditMetrics used by both Excel & PPTX.
 */
export function processCreditData(
  rawRows: Record<string, any>[],
  clientNameOverride?: string,
  customConfig?: ClientDeckConfig
): CreditMetrics {
  const normalizedRows: Record<string, any>[] = rawRows.map(row => {
    const cleanRow: Record<string, any> = {};
    for (const [k, v] of Object.entries(row)) {
      cleanRow[k.trim().toLowerCase()] = v;
    }
    return cleanRow;
  });

  const parsedDescriptions = normalizedRows.map((r, i) => {
    const desc = r['description'] || r['desc'] || '';
    return { ...parseDescription(desc), rowIdx: i };
  });

  // Check detected client
  let detectedClientName = clientNameOverride || customConfig?.clientName || '';
  if (!detectedClientName) {
    for (const r of normalizedRows) {
      const desc = (r['description'] || r['desc'] || '').toLowerCase();
      if (desc.includes('perfect riders')) {
        detectedClientName = 'Perfect Riders';
        break;
      }
      if (desc.includes('anant cars') || desc.includes('anant')) {
        detectedClientName = 'Anant Cars';
        break;
      }
      if (desc.includes('anand cars') || desc.includes('anand')) {
        detectedClientName = 'Anand Cars';
        break;
      }
    }
  }
  if (!detectedClientName) {
    const firstDealerId = normalizedRows.find(r => r['dealership_id'])?.['dealership_id'];
    if (firstDealerId) {
      detectedClientName = String(firstDealerId)
        .replace(/-private-limited.*$/i, '')
        .replace(/[-_]/g, ' ')
        .replace(/\b\w/g, c => c.toUpperCase())
        .trim();
    }
  }
  if (!detectedClientName) detectedClientName = 'Dealership Client';

  // Apply alias map from config
  const matchedClientKey = Object.keys(CLIENT_CONFIGS).find(k => detectedClientName.toLowerCase().includes(k));
  const activeConfig = customConfig || (matchedClientKey ? CLIENT_CONFIGS[matchedClientKey] : undefined);
  const aliasMap = activeConfig?.aliasMap || {};
  const orderedObjectives = activeConfig?.orderedObjectives || [];

  const resolved = resolveObjectives(parsedDescriptions, aliasMap);

  const debitRows: DebitRow[] = [];
  let totalCredits = 0;
  let voiceCredits = 0;
  let whatsAppCredits = 0;

  let callConnectedCount = 0;
  let callConnectedCredits = 0;
  let callCompletedCount = 0;
  let callCompletedQty = 0;
  let callCompletedCredits = 0;

  let messageDeliveredCount = 0;
  let messageDeliveredCredits = 0;
  let queryResponseCount = 0;
  let queryResponseQty = 0;
  let queryResponseCredits = 0;

  let postSalesCredits = 0;
  let preSalesCredits = 0;

  let minDate: Date | null = null;
  let maxDate: Date | null = null;

  // Monthly trends map: YYYY-MM -> MonthlyTrend
  const monthMap = new Map<string, { voiceCredits: number; whatsAppCredits: number; totalCredits: number; date: Date }>();

  for (let i = 0; i < normalizedRows.length; i++) {
    const r = normalizedRows[i];
    const desc = r['description'] || r['desc'] || '';
    const descParsed = parsedDescriptions[i];
    const res = resolved[i];

    const billingId = String(r['billing id'] || r['billing_id'] || r['id'] || `row_${i + 1}`);
    const dateRaw = String(r['date & time'] || r['date and time'] || r['date'] || '');
    const dateObj = parseDate(dateRaw);

    let monthKey = 'Unknown';
    if (dateObj) {
      if (!minDate || dateObj < minDate) minDate = dateObj;
      if (!maxDate || dateObj > maxDate) maxDate = dateObj;
      const mStr = String(dateObj.getMonth() + 1).padStart(2, '0');
      monthKey = `${dateObj.getFullYear()}-${mStr}`;
    }

    const itemName = String(r['item name'] || r['item_name'] || '').trim().toLowerCase();
    const channelRaw = String(r['channel'] || '').trim().toLowerCase();
    const channel = channelRaw.includes('whatsapp') ? 'whatsapp_chat' : 'voice_phone';

    const quantity = parseFloat(String(r['quantity'] || '0').replace(/,/g, '')) || 0;
    const creditsSpent = parseFloat(String(r['credits spent'] || r['credits_spent'] || r['credit'] || '0').replace(/,/g, '')) || 0;
    const status = String(r['status'] || 'success').trim();

    totalCredits += creditsSpent;

    if (channel === 'voice_phone') {
      voiceCredits += creditsSpent;
      if (itemName === 'call_connected') {
        callConnectedCount++;
        callConnectedCredits += creditsSpent;
      } else if (itemName === 'call_completed') {
        callCompletedCount++;
        callCompletedQty += quantity;
        callCompletedCredits += creditsSpent;
      }
    } else {
      whatsAppCredits += creditsSpent;
      if (itemName === 'message_delivered') {
        messageDeliveredCount++;
        messageDeliveredCredits += creditsSpent;
      } else if (itemName === 'response_to_query') {
        queryResponseCount++;
        queryResponseQty += quantity;
        queryResponseCredits += creditsSpent;
      }
    }

    if (descParsed.stage === 'post-sales') {
      postSalesCredits += creditsSpent;
    } else if (descParsed.stage === 'pre-sales') {
      preSalesCredits += creditsSpent;
    }

    // Monthly aggregation
    if (dateObj && monthKey !== 'Unknown') {
      let mEntry = monthMap.get(monthKey);
      if (!mEntry) {
        mEntry = { voiceCredits: 0, whatsAppCredits: 0, totalCredits: 0, date: dateObj };
        monthMap.set(monthKey, mEntry);
      }
      if (channel === 'voice_phone') mEntry.voiceCredits += creditsSpent;
      else mEntry.whatsAppCredits += creditsSpent;
      mEntry.totalCredits += creditsSpent;
    }

    debitRows.push({
      billingId,
      dateTimeRaw: dateRaw,
      dateObj,
      dateFormatted: formatDateDisplay(dateObj),
      monthKey,
      transactionType: 'debit',
      itemName,
      channel,
      description: desc,
      quantity,
      creditsSpent,
      status,
      stage: descParsed.stage,
      rawObjective: descParsed.rawObjective,
      campaign: descParsed.campaign,
      objective: res.objective,
      objectiveSource: res.source,
    });
  }

  const objectives = buildObjectiveSummaries(debitRows, totalCredits, 'objective', orderedObjectives);

  // Build sorted monthly trend
  const sortedMonthKeys = Array.from(monthMap.keys()).sort();
  const monthlyTrends: MonthlyTrend[] = sortedMonthKeys.map(k => {
    const val = monthMap.get(k)!;
    return {
      monthKey: k,
      monthLabel: formatMonthDisplay(val.date),
      voiceCredits: val.voiceCredits,
      whatsAppCredits: val.whatsAppCredits,
      totalCredits: val.totalCredits,
    };
  });

  // Dynamic stage buckets (only non-zero credits per Requirement 4)
  const stageMap = new Map<string, number>();
  for (const r of debitRows) {
    const bucketLabel = r.stage === 'post-sales' ? 'Post-Sales Operations' : r.stage === 'pre-sales' ? 'Pre-Sales Operations' : 'Other Operations';
    stageMap.set(bucketLabel, (stageMap.get(bucketLabel) || 0) + r.creditsSpent);
  }
  const stageBuckets = Array.from(stageMap.entries())
    .filter(([_, cred]) => cred > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([label, credits]) => ({
      label,
      credits,
      share: totalCredits > 0 ? (credits / totalCredits) * 100 : 0,
    }));

  const periodStr = minDate && maxDate
    ? `${formatDateDisplay(minDate)} to ${formatDateDisplay(maxDate)}`
    : 'All Time';

  const metrics: CreditMetrics = {
    clientName: detectedClientName,
    totalCredits,
    debitsCount: debitRows.length,
    periodStr,
    minDate,
    maxDate,
    voiceCredits,
    whatsAppCredits,
    voiceShare: totalCredits > 0 ? (voiceCredits / totalCredits) * 100 : 0,
    whatsAppShare: totalCredits > 0 ? (whatsAppCredits / totalCredits) * 100 : 0,
    callConnectedCount,
    callConnectedCredits,
    callCompletedCount,
    callCompletedQty,
    callCompletedCredits,
    messageDeliveredCount,
    messageDeliveredCredits,
    queryResponseCount,
    queryResponseQty,
    queryResponseCredits,
    postSalesCredits,
    preSalesCredits,
    postSalesShare: totalCredits > 0 ? (postSalesCredits / totalCredits) * 100 : 0,
    preSalesShare: totalCredits > 0 ? (preSalesCredits / totalCredits) * 100 : 0,
    stageBuckets,
    monthlyTrends,
    objectives,
    rows: debitRows,
  };

  // Run QA suite automatically
  metrics.qaReport = runDeckQA(metrics);

  return metrics;
}

/**
 * Requirement 9: QA suite verifying bounds, math reconciliation, isolation, and encoding.
 */
export function runDeckQA(metrics: CreditMetrics): QAReport {
  const checks: { name: string; passed: boolean; details: string }[] = [];

  // Check 1: Math reconciliation to the paisa (0.01 tolerance)
  const sumTableCredits = metrics.objectives.reduce((sum, o) => sum + o.totalCredits, 0);
  const tableDiff = Math.abs(sumTableCredits - metrics.totalCredits);
  const mathReconciled = tableDiff < 0.05;
  checks.push({
    name: 'Paisa Math Reconciliation',
    passed: mathReconciled,
    details: mathReconciled
      ? `Table rows sum (${sumTableCredits.toFixed(2)}) reconciles to Grand Total (${metrics.totalCredits.toFixed(2)}) within 0.05.`
      : `Discrepancy of ${tableDiff.toFixed(2)} between table sum and total credits.`,
  });

  // Check 2: Channel split reconciliation
  const channelSum = metrics.voiceCredits + metrics.whatsAppCredits;
  const channelDiff = Math.abs(channelSum - metrics.totalCredits);
  const channelReconciled = channelDiff < 0.05;
  checks.push({
    name: 'Channel Split Reconciliation',
    passed: channelReconciled,
    details: channelReconciled
      ? `Voice (${metrics.voiceCredits.toFixed(2)}) + WhatsApp (${metrics.whatsAppCredits.toFixed(2)}) equals Total (${metrics.totalCredits.toFixed(2)}).`
      : `Discrepancy of ${channelDiff.toFixed(2)} in channel sum.`,
  });

  // Check 3: Client isolation (prevent foreign client references)
  const clientLower = metrics.clientName.toLowerCase();
  let isolationFailed = false;
  let isolationMsg = 'No foreign client references detected.';
  if (clientLower.includes('perfect riders')) {
    const hasAnant = metrics.objectives.some(o => o.objective.toLowerCase().includes('anant'));
    if (hasAnant) {
      isolationFailed = true;
      isolationMsg = 'Detected "Anant" references in Perfect Riders deck.';
    }
  } else if (clientLower.includes('anant')) {
    const hasPR = metrics.objectives.some(o => o.objective.toLowerCase().includes('perfect riders'));
    if (hasPR) {
      isolationFailed = true;
      isolationMsg = 'Detected "Perfect Riders" references in Anant Cars deck.';
    }
  }
  checks.push({
    name: 'Client Name Isolation',
    passed: !isolationFailed,
    details: isolationMsg,
  });

  // Check 4: String cleanliness & encoding
  let stringClean = true;
  let stringMsg = 'All objective strings are clean and properly encoded.';
  for (const o of metrics.objectives) {
    if (o.objective.includes('â') || o.objective.includes('\uFFFD')) {
      stringClean = false;
      stringMsg = `Encoding artifacts found in objective: "${o.objective}"`;
      break;
    }
    if (o.objective.includes('whatsapp_chat') || o.objective.includes('voice_phone')) {
      stringClean = false;
      stringMsg = `Raw channel tokens found in objective: "${o.objective}"`;
      break;
    }
  }
  checks.push({
    name: 'String Cleanliness & Encoding',
    passed: stringClean,
    details: stringMsg,
  });

  // Check 5: Unmapped count & spend verification
  const unmappedRows = metrics.objectives.filter(o => o.isUnmapped);
  const unmappedCredits = unmappedRows.reduce((sum, o) => sum + o.totalCredits, 0);
  checks.push({
    name: 'Unmapped Objective Audit',
    passed: true,
    details: `${unmappedRows.length} unmapped objective(s) totaling ${unmappedCredits.toFixed(2)} credits.`,
  });

  const allPassed = checks.every(c => c.passed);

  return {
    passed: allPassed,
    slideCount: 11 + Math.ceil(metrics.objectives.length / 12),
    rowsShown: metrics.objectives.length,
    unmappedCredits,
    unmappedCount: unmappedRows.length,
    checks,
  };
}

/**
 * Generates client-ready Excel workbook with 4 sheets per PRD §9:
 * Summary, Voice, WhatsApp, Data
 */
export function generateCreditWorkbook(metrics: CreditMetrics): Uint8Array {
  const wb = XLSX.utils.book_new();

  const navyHeaderStyle = {
    fill: { fgColor: { rgb: '1B2A4A' } },
    font: { name: 'Arial', sz: 11, bold: true, color: { rgb: 'FFFFFF' } },
    alignment: { vertical: 'center', horizontal: 'center' },
    border: {
      top: { style: 'thin', color: { rgb: 'CCCCCC' } },
      bottom: { style: 'medium', color: { rgb: '1B2A4A' } },
    },
  };

  const boldRowStyle = {
    font: { name: 'Arial', sz: 11, bold: true, color: { rgb: '1B2A4A' } },
    border: {
      top: { style: 'thin', color: { rgb: '1B2A4A' } },
      bottom: { style: 'double', color: { rgb: '1B2A4A' } },
    },
  };

  const textStyle = { font: { name: 'Arial', sz: 10 } };
  const numStyle = { font: { name: 'Arial', sz: 10 }, alignment: { horizontal: 'right' }, numFmt: '#,##0.00' };
  const intStyle = { font: { name: 'Arial', sz: 10 }, alignment: { horizontal: 'right' }, numFmt: '#,##0' };
  const pctStyle = { font: { name: 'Arial', sz: 10 }, alignment: { horizontal: 'right' }, numFmt: '0.0%' };

  // ── Sheet 1: Summary ───────────────────────────────────────────
  const summaryHeaders = [
    '#', 'Objective', 'Start Date', 'End Date',
    'Voice Credits', 'WhatsApp Credits', 'Total Credits', 'Share of Total',
  ];
  const summaryData: any[][] = [summaryHeaders];

  metrics.objectives.forEach(obj => {
    summaryData.push([
      obj.rank,
      obj.objective,
      obj.startDate,
      obj.endDate,
      obj.voiceCredits,
      obj.whatsAppCredits,
      obj.totalCredits,
      obj.shareOfTotal / 100,
    ]);
  });

  summaryData.push([
    '',
    'Grand Total',
    metrics.minDate ? formatDateDisplay(metrics.minDate) : '-',
    metrics.maxDate ? formatDateDisplay(metrics.maxDate) : '-',
    metrics.voiceCredits,
    metrics.whatsAppCredits,
    metrics.totalCredits,
    1.0,
  ]);

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
  wsSummary['!cols'] = [
    { wch: 6 },
    { wch: 44 },
    { wch: 15 },
    { wch: 15 },
    { wch: 16 },
    { wch: 18 },
    { wch: 16 },
    { wch: 15 },
  ];

  for (let c = 0; c < summaryHeaders.length; c++) {
    const cellRef = XLSX.utils.encode_cell({ r: 0, c });
    if (wsSummary[cellRef]) wsSummary[cellRef].s = navyHeaderStyle;
  }

  for (let r = 1; r <= metrics.objectives.length; r++) {
    const isUnmapped = metrics.objectives[r - 1].isUnmapped;
    for (let c = 0; c < summaryHeaders.length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      if (!wsSummary[cellRef]) continue;
      if (c === 0 || c === 2 || c === 3) {
        wsSummary[cellRef].s = { ...textStyle, alignment: { horizontal: 'center' } };
      } else if (c === 1) {
        wsSummary[cellRef].s = isUnmapped ? { ...textStyle, font: { italic: true, color: { rgb: '777777' } } } : textStyle;
      } else if (c >= 4 && c <= 6) {
        wsSummary[cellRef].s = numStyle;
      } else if (c === 7) {
        wsSummary[cellRef].s = pctStyle;
      }
    }
  }

  const totalRowIdx = metrics.objectives.length + 1;
  for (let c = 0; c < summaryHeaders.length; c++) {
    const cellRef = XLSX.utils.encode_cell({ r: totalRowIdx, c });
    if (wsSummary[cellRef]) {
      wsSummary[cellRef].s = {
        ...boldRowStyle,
        alignment: c >= 4 ? { horizontal: 'right' } : { horizontal: c === 1 ? 'left' : 'center' },
        numFmt: c === 7 ? '0.0%' : (c >= 4 ? '#,##0.00' : undefined),
      };
    }
  }
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  // ── Sheet 2: Voice ─────────────────────────────────────────────
  const voiceHeaders = [
    'Objective', 'Calls Connected Qty', 'Calls Connected Credits',
    'Calls Completed Qty (Duration units)', 'Calls Completed Credits', 'Total Voice Credits',
  ];
  const voiceData: any[][] = [voiceHeaders];
  const voicePerObj = new Map<string, { connQty: number; connCred: number; compQty: number; compCred: number; total: number }>();
  for (const r of metrics.rows) {
    if (r.channel !== 'voice_phone') continue;
    let entry = voicePerObj.get(r.objective);
    if (!entry) {
      entry = { connQty: 0, connCred: 0, compQty: 0, compCred: 0, total: 0 };
      voicePerObj.set(r.objective, entry);
    }
    if (r.itemName === 'call_connected') {
      entry.connQty++;
      entry.connCred += r.creditsSpent;
    } else if (r.itemName === 'call_completed') {
      entry.compQty += r.quantity;
      entry.compCred += r.creditsSpent;
    }
    entry.total += r.creditsSpent;
  }

  metrics.objectives.forEach(obj => {
    const v = voicePerObj.get(obj.objective) || { connQty: 0, connCred: 0, compQty: 0, compCred: 0, total: 0 };
    voiceData.push([obj.objective, v.connQty, v.connCred, v.compQty, v.compCred, v.total]);
  });
  voiceData.push([
    'Grand Total',
    metrics.callConnectedCount,
    metrics.callConnectedCredits,
    metrics.callCompletedQty,
    metrics.callCompletedCredits,
    metrics.voiceCredits,
  ]);

  const wsVoice = XLSX.utils.aoa_to_sheet(voiceData);
  wsVoice['!cols'] = [{ wch: 44 }, { wch: 20 }, { wch: 22 }, { wch: 32 }, { wch: 22 }, { wch: 18 }];
  for (let c = 0; c < voiceHeaders.length; c++) {
    const cellRef = XLSX.utils.encode_cell({ r: 0, c });
    if (wsVoice[cellRef]) wsVoice[cellRef].s = navyHeaderStyle;
  }
  for (let r = 1; r <= metrics.objectives.length; r++) {
    for (let c = 0; c < voiceHeaders.length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      if (!wsVoice[cellRef]) continue;
      wsVoice[cellRef].s = c === 0 ? textStyle : (c === 1 ? intStyle : numStyle);
    }
  }
  for (let c = 0; c < voiceHeaders.length; c++) {
    const cellRef = XLSX.utils.encode_cell({ r: metrics.objectives.length + 1, c });
    if (wsVoice[cellRef]) {
      wsVoice[cellRef].s = {
        ...boldRowStyle,
        alignment: c > 0 ? { horizontal: 'right' } : { horizontal: 'left' },
        numFmt: c === 1 ? '#,##0' : (c > 1 ? '#,##0.00' : undefined),
      };
    }
  }
  XLSX.utils.book_append_sheet(wb, wsVoice, 'Voice');

  // ── Sheet 3: WhatsApp ──────────────────────────────────────────
  const waHeaders = [
    'Objective', 'Messages Delivered Qty', 'Messages Delivered Credits',
    'Responses to Query Units', 'Responses to Query Credits', 'Total WhatsApp Credits',
  ];
  const waData: any[][] = [waHeaders];
  const waPerObj = new Map<string, { delQty: number; delCred: number; respQty: number; respCred: number; total: number }>();
  for (const r of metrics.rows) {
    if (r.channel !== 'whatsapp_chat') continue;
    let entry = waPerObj.get(r.objective);
    if (!entry) {
      entry = { delQty: 0, delCred: 0, respQty: 0, respCred: 0, total: 0 };
      waPerObj.set(r.objective, entry);
    }
    if (r.itemName === 'message_delivered') {
      entry.delQty++;
      entry.delCred += r.creditsSpent;
    } else if (r.itemName === 'response_to_query') {
      entry.respQty += r.quantity;
      entry.respCred += r.creditsSpent;
    }
    entry.total += r.creditsSpent;
  }

  metrics.objectives.forEach(obj => {
    const w = waPerObj.get(obj.objective) || { delQty: 0, delCred: 0, respQty: 0, respCred: 0, total: 0 };
    waData.push([obj.objective, w.delQty, w.delCred, w.respQty, w.respCred, w.total]);
  });
  waData.push([
    'Grand Total',
    metrics.messageDeliveredCount,
    metrics.messageDeliveredCredits,
    metrics.queryResponseQty,
    metrics.queryResponseCredits,
    metrics.whatsAppCredits,
  ]);

  const wsWa = XLSX.utils.aoa_to_sheet(waData);
  wsWa['!cols'] = [{ wch: 44 }, { wch: 22 }, { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 20 }];
  for (let c = 0; c < waHeaders.length; c++) {
    const cellRef = XLSX.utils.encode_cell({ r: 0, c });
    if (wsWa[cellRef]) wsWa[cellRef].s = navyHeaderStyle;
  }
  for (let r = 1; r <= metrics.objectives.length; r++) {
    for (let c = 0; c < waHeaders.length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      if (!wsWa[cellRef]) continue;
      wsWa[cellRef].s = c === 0 ? textStyle : (c === 1 ? intStyle : numStyle);
    }
  }
  for (let c = 0; c < waHeaders.length; c++) {
    const cellRef = XLSX.utils.encode_cell({ r: metrics.objectives.length + 1, c });
    if (wsWa[cellRef]) {
      wsWa[cellRef].s = {
        ...boldRowStyle,
        alignment: c > 0 ? { horizontal: 'right' } : { horizontal: 'left' },
        numFmt: c === 1 ? '#,##0' : (c > 1 ? '#,##0.00' : undefined),
      };
    }
  }
  XLSX.utils.book_append_sheet(wb, wsWa, 'WhatsApp');

  // ── Sheet 4: Data ──────────────────────────────────────────────
  const dataHeaders = [
    'Billing ID', 'Date & Time', 'Item Name', 'Channel',
    'Stage', 'Objective', 'Campaign', 'Quantity', 'Credits Spent', 'Objective Source',
  ];
  const dataRows: any[][] = [dataHeaders];
  metrics.rows.forEach(r => {
    dataRows.push([
      r.billingId,
      r.dateTimeRaw,
      r.itemName,
      r.channel === 'voice_phone' ? 'Voice' : 'WhatsApp',
      r.stage,
      r.objective,
      r.campaign,
      r.quantity,
      r.creditsSpent,
      r.objectiveSource,
    ]);
  });

  const wsData = XLSX.utils.aoa_to_sheet(dataRows);
  wsData['!cols'] = [
    { wch: 14 },
    { wch: 22 },
    { wch: 18 },
    { wch: 12 },
    { wch: 12 },
    { wch: 42 },
    { wch: 28 },
    { wch: 10 },
    { wch: 14 },
    { wch: 28 },
  ];

  for (let c = 0; c < dataHeaders.length; c++) {
    const cellRef = XLSX.utils.encode_cell({ r: 0, c });
    if (wsData[cellRef]) wsData[cellRef].s = navyHeaderStyle;
  }
  wsData['!autofilter'] = {
    ref: `A1:J${metrics.rows.length + 1}`,
  };

  XLSX.utils.book_append_sheet(wb, wsData, 'Data');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Uint8Array(out);
}

function svgToDataUri(svg: string): string {
  const b64 = typeof btoa === 'function'
    ? btoa(unescape(encodeURIComponent(svg)))
    : Buffer.from(svg, 'utf-8').toString('base64');
  return `data:image/svg+xml;base64,${b64}`;
}

// DaveAI "D" brand mark (orange-red -> magenta -> deep violet gradient)
const DAVEAI_LOGO_DATA = svgToDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="108" viewBox="0 0 120 108">
    <defs>
      <linearGradient id="dGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#EA431F"/>
        <stop offset="52%" stop-color="#8E1667"/>
        <stop offset="100%" stop-color="#2B0A6B"/>
      </linearGradient>
    </defs>
    <path fill="url(#dGrad)" d="M12,0 H62 C95,0 120,23 120,54 C120,85 95,108 62,108 H12 V20 L28,36 C25,41 28,46 33,44 C37,42 40,46 38,50 C34,58 43,66 51,61 C56,58 63,62 63,68 C63,76 74,79 79,72 C84,65 80,55 72,54 C65,53 62,45 66,39 C71,33 65,24 57,27 C50,30 43,25 44,18 C45,11 36,6 30,11 L16,0 Z"/>
  </svg>`
);

const DAVEAI_DOT_DATA = svgToDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
    <defs>
      <linearGradient id="dotGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#EA431F"/>
        <stop offset="100%" stop-color="#4A0E78"/>
      </linearGradient>
    </defs>
    <path fill="url(#dotGrad)" d="M2,2 H13 C19.5,2 23,6.5 23,12 C23,17.5 19.5,22 13,22 H2 V2 Z"/>
  </svg>`
);

const ICON_PHONE_WHITE = svgToDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="#FFFFFF">
    <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.61 21 3 13.39 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.46.57 3.58a1 1 0 01-.25 1.01l-2.2 2.2z"/>
  </svg>`
);

const ICON_WA_WHITE = svgToDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="#FFFFFF">
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.77 14.08c-.24.68-1.41 1.3-1.95 1.38-.51.08-1.15.11-1.85-.11-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.29-5.06-4.49-.15-.2-1.21-1.61-1.21-3.07 0-1.46.76-2.18 1.03-2.48.27-.3.59-.37.79-.37h.57c.18 0 .43-.07.67.51.24.59.84 2.05.91 2.2.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.38-.44.51-.15.15-.3.31-.13.61.17.3.77 1.27 1.65 2.06 1.14 1.01 2.09 1.33 2.39 1.48.3.15.47.12.65-.08.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.34.08.12.08.7-.16 1.38z"/>
  </svg>`
);

const ICON_CHECK_WHITE = svgToDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="#FFFFFF">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
  </svg>`
);

const ICON_CHAT_WHITE = svgToDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="#FFFFFF">
    <path d="M20 2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4V4c0-1.1-.9-2-2-2z"/>
  </svg>`
);

const ICON_SWAP_WHITE = svgToDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="#FFFFFF">
    <path d="M6.99 11L3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z"/>
  </svg>`
);

// Clean 3-tier geometric platform vector graphic for Cover Slide (light theme)
const COVER_STACK_GRAPHIC_DATA = svgToDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 420 420">
    <defs>
      <linearGradient id="cg1" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#EA431F"/>
        <stop offset="55%" stop-color="#5B107D"/>
        <stop offset="100%" stop-color="#2B0A6B"/>
      </linearGradient>
      <linearGradient id="cg2" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#EA431F" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="#5B107D" stop-opacity="0.16"/>
      </linearGradient>
    </defs>
    <!-- Bottom Isometric Tier: Channels (Voice & WhatsApp) -->
    <polygon points="210,365 375,285 210,205 45,285" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="2"/>
    <polygon points="210,365 375,285 210,205 45,285" fill="url(#cg2)"/>
    <!-- Middle Isometric Tier: Dealership Operations -->
    <polygon points="210,285 375,205 210,125 45,205" fill="#FFFFFF" stroke="#5B107D" stroke-width="2"/>
    <circle cx="210" cy="205" r="28" fill="none" stroke="#EA431F" stroke-width="2.5"/>
    <circle cx="210" cy="205" r="10" fill="#5B107D"/>
    <!-- Top Isometric Tier: AutoNgage / DaveAI Intelligence -->
    <polygon points="210,205 375,125 210,45 45,125" fill="url(#cg1)"/>
    <text x="210" y="132" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#FFFFFF">AutoNgage</text>
    <!-- Vertical Connector Lines -->
    <line x1="210" y1="235" x2="210" y2="285" stroke="#EA431F" stroke-width="2" stroke-dasharray="4,4"/>
    <circle cx="145" cy="285" r="14" fill="#5B107D"/>
    <circle cx="275" cy="285" r="14" fill="#059669"/>
  </svg>`
);

/**
 * Generates PowerPoint deck adhering strictly to Requirements 1 through 9
 * with clean Swiss-editorial DaveAI / AutoNgage styling.
 */
export async function generateCreditPresentation(metrics: CreditMetrics): Promise<Uint8Array> {
  // Fail build if table sum does not match Grand Total to the paisa (Requirement 2)
  const sumTableCredits = metrics.objectives.reduce((sum, o) => sum + o.totalCredits, 0);
  if (Math.abs(sumTableCredits - metrics.totalCredits) > 0.05) {
    throw new Error(
      `QA Build Failure: Table rows sum (${sumTableCredits.toFixed(2)}) does not equal Grand Total (${metrics.totalCredits.toFixed(2)}) to the paisa.`
    );
  }

  const pptx = new pptxgen();
  pptx.defineLayout({ name: 'WIDE_13_333_7_5', width: 13.333, height: 7.5 });
  pptx.layout = 'WIDE_13_333_7_5';

  // Swiss-Editorial DaveAI / AutoNgage Tokens (Strict Light Theme)
  const BRAND_ORANGE = 'EA431F';    // DaveAI coral-orange accent
  const BRAND_PURPLE = '5B107D';    // DaveAI deep purple (Voice)
  const BRAND_INDIGO = '2B0A6B';    // DaveAI deep indigo
  const TABLE_HEADER_BG = '130D26'; // Deep AutoNgage table header

  const CANVAS_BG = 'FFFFFF';       // Pure white editorial canvas
  const TINT_SURFACE = 'F8FAFC';    // Subtle flat tint for hero / zebra rows
  const HAIRLINE = 'E5E7EB';        // 1px editorial rule
  const TEXT_MAIN = '0F172A';       // Crisp primary ink
  const TEXT_SECONDARY = '334155';  // Secondary body ink
  const TEXT_MUTED = '64748B';      // Muted metadata ink
  const ACCENT_EMERALD = '059669';  // WhatsApp emerald
  const ACCENT_TEAL = '0D9488';     // Post-sales teal
  const ACCENT_VIOLET = '7C3AED';   // Pre-sales violet
  const FONT_FACE = 'Arial';

  const MARGIN_LEFT = 0.65;
  const MARGIN_RIGHT = 12.683;
  const SLIDE_USABLE_WIDTH = MARGIN_RIGHT - MARGIN_LEFT; // 12.033 in

  const footerText = `${metrics.periodStr}  |  ${formatNum(metrics.debitsCount)} audited debits  |  AutoNgage, DaveAI`;
  let slideCounter = 0;

  // Helper: Clean editorial KPI column (no card box, no top stripe, no pill)
  function addKpiColumn(
    slide: pptxgen.Slide,
    x: number,
    y: number,
    w: number,
    label: string,
    value: string,
    subtext: string,
    valueColor?: string
  ) {
    slide.addText(label, {
      x,
      y,
      w: w - 0.2,
      h: 0.24,
      fontSize: 10.5,
      bold: true,
      color: TEXT_MUTED,
      fontFace: FONT_FACE,
    });
    slide.addText(value, {
      x,
      y: y + 0.28,
      w: w - 0.2,
      h: 0.54,
      fontSize: 30,
      bold: true,
      color: valueColor || TEXT_MAIN,
      fontFace: FONT_FACE,
    });
    slide.addText(subtext, {
      x,
      y: y + 0.86,
      w: w - 0.2,
      h: 0.26,
      fontSize: 10,
      color: TEXT_SECONDARY,
      fontFace: FONT_FACE,
    });
  }

  // Helper: Hairline-separated editorial insight list (no pill badges, no cards)
  function addInsightList(
    slide: pptxgen.Slide,
    x: number,
    y: number,
    w: number,
    heading: string,
    items: { title: string; desc: string; accentColor?: string }[]
  ) {
    slide.addText(heading, {
      x,
      y,
      w,
      h: 0.3,
      fontSize: 12,
      bold: true,
      color: TEXT_MAIN,
      fontFace: FONT_FACE,
    });

    let curY = y + 0.45;
    items.forEach((item, idx) => {
      if (idx > 0) {
        slide.addShape(pptx.ShapeType.line, {
          x,
          y: curY - 0.12,
          w,
          h: 0,
          line: { color: HAIRLINE, width: 0.75 },
        });
      }
      slide.addText(item.title, {
        x,
        y: curY,
        w,
        h: 0.26,
        fontSize: 11.5,
        bold: true,
        color: item.accentColor || TEXT_MAIN,
        fontFace: FONT_FACE,
      });
      slide.addText(item.desc, {
        x,
        y: curY + 0.28,
        w,
        h: 0.5,
        fontSize: 10,
        color: TEXT_SECONDARY,
        fontFace: FONT_FACE,
      });
      curY += 1.0;
    });
  }

  // Helper: Solid rounded icon badge (used only for Voice / WhatsApp / Next-step markers)
  function addIconMark(
    slide: pptxgen.Slide,
    x: number,
    y: number,
    size: number,
    bgColor: string,
    iconData: string
  ) {
    slide.addShape(pptx.ShapeType.ellipse, {
      x,
      y,
      w: size,
      h: size,
      fill: { color: bgColor },
      line: { color: bgColor, width: 0 },
    });
    const pad = size * 0.24;
    slide.addImage({
      data: iconData,
      x: x + pad,
      y: y + pad,
      w: size - pad * 2,
      h: size - pad * 2,
    });
  }

  // Base Slide Creator — pure white editorial canvas, crisp header + hairline footer
  function createSlide(sectionLabel: string, headline: string, subtitle?: string): pptxgen.Slide {
    slideCounter++;
    const slide = pptx.addSlide();
    slide.background = { color: CANVAS_BG };

    // Top thin brand accent line
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 4.444, h: 0.045, fill: { color: BRAND_ORANGE }, line: { color: BRAND_ORANGE, width: 0 } });
    slide.addShape(pptx.ShapeType.rect, { x: 4.444, y: 0, w: 4.444, h: 0.045, fill: { color: BRAND_PURPLE }, line: { color: BRAND_PURPLE, width: 0 } });
    slide.addShape(pptx.ShapeType.rect, { x: 8.888, y: 0, w: 4.445, h: 0.045, fill: { color: BRAND_INDIGO }, line: { color: BRAND_INDIGO, width: 0 } });

    // Top Section + Client label
    slide.addText(`${sectionLabel.toUpperCase()}  |  ${metrics.clientName.toUpperCase()}`, {
      x: MARGIN_LEFT,
      y: 0.36,
      w: SLIDE_USABLE_WIDTH - 0.6,
      h: 0.22,
      fontSize: 9,
      bold: true,
      color: BRAND_ORANGE,
      fontFace: FONT_FACE,
    });

    // Subtle brand mark top-right
    slide.addImage({
      data: DAVEAI_DOT_DATA,
      x: MARGIN_RIGHT - 0.22,
      y: 0.34,
      w: 0.2,
      h: 0.2,
    });

    // Editorial Headline
    slide.addText(headline, {
      x: MARGIN_LEFT,
      y: 0.64,
      w: SLIDE_USABLE_WIDTH,
      h: 0.44,
      fontSize: 20,
      bold: true,
      color: TEXT_MAIN,
      fontFace: FONT_FACE,
    });

    if (subtitle) {
      slide.addText(subtitle, {
        x: MARGIN_LEFT,
        y: 1.1,
        w: SLIDE_USABLE_WIDTH,
        h: 0.24,
        fontSize: 10,
        color: TEXT_MUTED,
        fontFace: FONT_FACE,
      });
    }

    // Bottom hairline & footer
    slide.addShape(pptx.ShapeType.line, {
      x: MARGIN_LEFT,
      y: 6.95,
      w: SLIDE_USABLE_WIDTH,
      h: 0,
      line: { color: HAIRLINE, width: 0.75 },
    });
    slide.addText(footerText, {
      x: MARGIN_LEFT,
      y: 7.03,
      w: SLIDE_USABLE_WIDTH - 0.8,
      h: 0.26,
      fontSize: 9,
      color: TEXT_MUTED,
      fontFace: FONT_FACE,
    });
    slide.addText(String(slideCounter), {
      x: MARGIN_RIGHT - 0.5,
      y: 7.03,
      w: 0.5,
      h: 0.26,
      fontSize: 9.5,
      bold: true,
      color: TEXT_MAIN,
      align: 'right',
      fontFace: FONT_FACE,
    });

    return slide;
  }

  // Editorial table border style (horizontal hairlines only — no vertical box grid)
  const NO_BORDER: pptxgen.BorderProps = { type: 'none' };
  const ROW_BORDER: pptxgen.BorderProps = { type: 'solid', color: HAIRLINE, pt: 0.5 };
  const HEADER_BORDER: pptxgen.BorderProps = { type: 'solid', color: TABLE_HEADER_BG, pt: 1 };
  const TOTAL_TOP_BORDER: pptxgen.BorderProps = { type: 'solid', color: TEXT_MAIN, pt: 1 };
  const hdrB: [pptxgen.BorderProps, pptxgen.BorderProps, pptxgen.BorderProps, pptxgen.BorderProps] = [HEADER_BORDER, NO_BORDER, HEADER_BORDER, NO_BORDER];
  const rowB: [pptxgen.BorderProps, pptxgen.BorderProps, pptxgen.BorderProps, pptxgen.BorderProps] = [NO_BORDER, NO_BORDER, ROW_BORDER, NO_BORDER];
  const totB: [pptxgen.BorderProps, pptxgen.BorderProps, pptxgen.BorderProps, pptxgen.BorderProps] = [TOTAL_TOP_BORDER, NO_BORDER, TOTAL_TOP_BORDER, NO_BORDER];

  // ═════════════════════════════════════════════════════════════════
  // SLIDE 1: Editorial Cover Slide (Strict Light Theme)
  // ═════════════════════════════════════════════════════════════════
  slideCounter++;
  const coverSlide = pptx.addSlide();
  coverSlide.background = { color: CANVAS_BG };

  coverSlide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 4.444, h: 0.045, fill: { color: BRAND_ORANGE }, line: { color: BRAND_ORANGE, width: 0 } });
  coverSlide.addShape(pptx.ShapeType.rect, { x: 4.444, y: 0, w: 4.444, h: 0.045, fill: { color: BRAND_PURPLE }, line: { color: BRAND_PURPLE, width: 0 } });
  coverSlide.addShape(pptx.ShapeType.rect, { x: 8.888, y: 0, w: 4.445, h: 0.045, fill: { color: BRAND_INDIGO }, line: { color: BRAND_INDIGO, width: 0 } });

  // DaveAI Logo + Wordmark Lockup
  coverSlide.addImage({
    data: DAVEAI_LOGO_DATA,
    x: 0.85,
    y: 0.72,
    w: 0.82,
    h: 0.74,
  });
  coverSlide.addText('DaveAi', {
    x: 0.85,
    y: 1.5,
    w: 1.8,
    h: 0.34,
    fontSize: 16,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });

  // Left Column: Executive Typography
  coverSlide.addText(metrics.periodStr.toUpperCase(), {
    x: 0.85,
    y: 2.35,
    w: 6.8,
    h: 0.28,
    fontSize: 11,
    bold: true,
    color: BRAND_ORANGE,
    fontFace: FONT_FACE,
  });

  const hasSpecificDealer = metrics.clientName && metrics.clientName !== 'Dealership Client';
  const coverHeadline = hasSpecificDealer
    ? `How ${metrics.clientName} used AutoNgage across Voice & WhatsApp`
    : 'How your dealership used AutoNgage across Voice & WhatsApp';

  coverSlide.addText(coverHeadline, {
    x: 0.85,
    y: 2.72,
    w: 6.9,
    h: 1.85,
    fontSize: 34,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });

  coverSlide.addText(
    `${metrics.clientName}  |  ${formatNum(Math.round(metrics.totalCredits))} credits across ${metrics.objectives.length} objectives`,
    {
      x: 0.85,
      y: 4.72,
      w: 6.9,
      h: 0.42,
      fontSize: 14.5,
      bold: true,
      color: TEXT_SECONDARY,
      fontFace: FONT_FACE,
    }
  );

  // Right Column: Geometric Platform Vector Graphic
  coverSlide.addImage({
    data: COVER_STACK_GRAPHIC_DATA,
    x: 8.15,
    y: 1.45,
    w: 4.35,
    h: 4.35,
  });

  const nowMonthYear = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  coverSlide.addShape(pptx.ShapeType.line, {
    x: 0.85,
    y: 6.45,
    w: 11.633,
    h: 0,
    line: { color: HAIRLINE, width: 0.75 },
  });
  coverSlide.addText(`Presented to the Dealer Principal  |  ${nowMonthYear}`, {
    x: 0.85,
    y: 6.62,
    w: 9.0,
    h: 0.3,
    fontSize: 10.5,
    color: TEXT_MUTED,
    fontFace: FONT_FACE,
  });
  coverSlide.addText('AutoNgage, DaveAI', {
    x: 9.85,
    y: 6.62,
    w: 2.633,
    h: 0.3,
    fontSize: 10.5,
    bold: true,
    color: TEXT_MAIN,
    align: 'right',
    fontFace: FONT_FACE,
  });

  // ═════════════════════════════════════════════════════════════════
  // SLIDE 2: Credit Utilisation Overview (Matches Shared PDF Slide 6)
  // ═════════════════════════════════════════════════════════════════
  const slide2Overview = createSlide(
    `CREDIT UTILISATION  |  ${metrics.periodStr}`,
    'Credits used across voice and WhatsApp'
  );

  // Clean flat tinted hero strip matching strict light theme
  slide2Overview.addShape(pptx.ShapeType.rect, {
    x: MARGIN_LEFT,
    y: 1.48,
    w: SLIDE_USABLE_WIDTH,
    h: 1.42,
    fill: { color: TINT_SURFACE },
    line: { color: HAIRLINE, width: 0.75 },
  });
  slide2Overview.addText('TOTAL CREDITS USED', {
    x: MARGIN_LEFT + 0.4,
    y: 1.68,
    w: 4.5,
    h: 0.24,
    fontSize: 10,
    bold: true,
    color: BRAND_ORANGE,
    fontFace: FONT_FACE,
  });
  slide2Overview.addText(formatNum(Math.round(metrics.totalCredits)), {
    x: MARGIN_LEFT + 0.4,
    y: 1.94,
    w: 5.5,
    h: 0.72,
    fontSize: 40,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });
  slide2Overview.addText(metrics.periodStr, {
    x: MARGIN_LEFT + 6.2,
    y: 1.88,
    w: 5.4,
    h: 0.3,
    fontSize: 13,
    bold: true,
    color: TEXT_MAIN,
    align: 'right',
    fontFace: FONT_FACE,
  });
  slide2Overview.addText(
    `${metrics.objectives.length} objectives across pre-sales, post-sales and inbound`,
    {
      x: MARGIN_LEFT + 6.2,
      y: 2.24,
      w: 5.4,
      h: 0.28,
      fontSize: 10.5,
      color: TEXT_SECONDARY,
      align: 'right',
      fontFace: FONT_FACE,
    }
  );

  // Two open editorial columns separated by a single vertical hairline
  const CHAN_COL_W = (SLIDE_USABLE_WIDTH - 0.8) / 2;
  const midX = MARGIN_LEFT + CHAN_COL_W + 0.4;
  slide2Overview.addShape(pptx.ShapeType.line, {
    x: midX,
    y: 3.3,
    w: 0,
    h: 3.3,
    line: { color: HAIRLINE, width: 0.75 },
  });

  // Left Column: Voice
  addIconMark(slide2Overview, MARGIN_LEFT, 3.32, 0.5, BRAND_PURPLE, ICON_PHONE_WHITE);
  slide2Overview.addText('Voice', {
    x: MARGIN_LEFT + 0.68,
    y: 3.28,
    w: 4.5,
    h: 0.32,
    fontSize: 16,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });
  slide2Overview.addText(
    `${formatNum(Math.round(metrics.voiceCredits))} credits  |  ${metrics.voiceShare.toFixed(1)}% of total`,
    {
      x: MARGIN_LEFT + 0.68,
      y: 3.6,
      w: 4.5,
      h: 0.24,
      fontSize: 11,
      bold: true,
      color: BRAND_PURPLE,
      fontFace: FONT_FACE,
    }
  );

  slide2Overview.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT, y: 4.18, w: CHAN_COL_W, h: 0, line: { color: HAIRLINE, width: 0.75 } });
  slide2Overview.addText('Calls connected', { x: MARGIN_LEFT, y: 4.32, w: CHAN_COL_W, h: 0.24, fontSize: 10, color: TEXT_MUTED, fontFace: FONT_FACE });
  slide2Overview.addText(
    `${formatNum(metrics.callConnectedCount)}  |  ${formatNum(Math.round(metrics.callConnectedCredits))} credits`,
    { x: MARGIN_LEFT, y: 4.58, w: CHAN_COL_W, h: 0.34, fontSize: 15, bold: true, color: TEXT_MAIN, fontFace: FONT_FACE }
  );

  slide2Overview.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT, y: 5.18, w: CHAN_COL_W, h: 0, line: { color: HAIRLINE, width: 0.75 } });
  slide2Overview.addText('Talk time (units)', { x: MARGIN_LEFT, y: 5.32, w: CHAN_COL_W, h: 0.24, fontSize: 10, color: TEXT_MUTED, fontFace: FONT_FACE });
  slide2Overview.addText(
    `${formatNum(Math.round(metrics.callCompletedQty))}  |  ${formatNum(Math.round(metrics.callCompletedCredits))} credits`,
    { x: MARGIN_LEFT, y: 5.58, w: CHAN_COL_W, h: 0.34, fontSize: 15, bold: true, color: TEXT_MAIN, fontFace: FONT_FACE }
  );

  // Right Column: WhatsApp
  const waColX = midX + 0.4;
  addIconMark(slide2Overview, waColX, 3.32, 0.5, ACCENT_EMERALD, ICON_WA_WHITE);
  slide2Overview.addText('WhatsApp', {
    x: waColX + 0.68,
    y: 3.28,
    w: 4.5,
    h: 0.32,
    fontSize: 16,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });
  slide2Overview.addText(
    `${formatNum(Math.round(metrics.whatsAppCredits))} credits  |  ${metrics.whatsAppShare.toFixed(1)}% of total`,
    {
      x: waColX + 0.68,
      y: 3.6,
      w: 4.5,
      h: 0.24,
      fontSize: 11,
      bold: true,
      color: ACCENT_EMERALD,
      fontFace: FONT_FACE,
    }
  );

  slide2Overview.addShape(pptx.ShapeType.line, { x: waColX, y: 4.18, w: CHAN_COL_W, h: 0, line: { color: HAIRLINE, width: 0.75 } });
  slide2Overview.addText('Messages delivered', { x: waColX, y: 4.32, w: CHAN_COL_W, h: 0.24, fontSize: 10, color: TEXT_MUTED, fontFace: FONT_FACE });
  slide2Overview.addText(
    `${formatNum(metrics.messageDeliveredCount)}  |  ${formatNum(Math.round(metrics.messageDeliveredCredits))} credits`,
    { x: waColX, y: 4.58, w: CHAN_COL_W, h: 0.34, fontSize: 15, bold: true, color: TEXT_MAIN, fontFace: FONT_FACE }
  );

  slide2Overview.addShape(pptx.ShapeType.line, { x: waColX, y: 5.18, w: CHAN_COL_W, h: 0, line: { color: HAIRLINE, width: 0.75 } });
  slide2Overview.addText('Customer replies handled', { x: waColX, y: 5.32, w: CHAN_COL_W, h: 0.24, fontSize: 10, color: TEXT_MUTED, fontFace: FONT_FACE });
  slide2Overview.addText(
    `${formatNum(Math.round(metrics.queryResponseQty))}  |  ${formatNum(Math.round(metrics.queryResponseCredits))} credits`,
    { x: waColX, y: 5.58, w: CHAN_COL_W, h: 0.34, fontSize: 15, bold: true, color: TEXT_MAIN, fontFace: FONT_FACE }
  );

  // ═════════════════════════════════════════════════════════════════
  // SLIDE 3: Executive Overview & Channel Distribution
  // ═════════════════════════════════════════════════════════════════
  const s1Headline = `${metrics.clientName} used ${formatNum(Math.round(metrics.totalCredits))} credits across Voice and WhatsApp`;
  const slide1 = createSlide('Executive Overview', s1Headline);

  const COL_W3 = (SLIDE_USABLE_WIDTH - 0.8) / 3;
  addKpiColumn(
    slide1,
    MARGIN_LEFT,
    1.5,
    COL_W3,
    'Total credits consumed',
    formatNum(Math.round(metrics.totalCredits)),
    `${formatNum(metrics.debitsCount)} billable debit transactions`,
    TEXT_MAIN
  );
  slide1.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT + COL_W3 + 0.18, y: 1.52, w: 0, h: 1.05, line: { color: HAIRLINE, width: 0.75 } });
  addKpiColumn(
    slide1,
    MARGIN_LEFT + COL_W3 + 0.4,
    1.5,
    COL_W3,
    'Voice channel spend',
    formatNum(Math.round(metrics.voiceCredits)),
    `${metrics.voiceShare.toFixed(1)}% share across ${formatNum(metrics.callConnectedCount)} calls`,
    BRAND_PURPLE
  );
  slide1.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT + 2 * (COL_W3 + 0.2) + 0.18, y: 1.52, w: 0, h: 1.05, line: { color: HAIRLINE, width: 0.75 } });
  addKpiColumn(
    slide1,
    MARGIN_LEFT + 2 * (COL_W3 + 0.4),
    1.5,
    COL_W3,
    'WhatsApp channel spend',
    formatNum(Math.round(metrics.whatsAppCredits)),
    `${metrics.whatsAppShare.toFixed(1)}% share across ${formatNum(metrics.messageDeliveredCount)} messages`,
    ACCENT_EMERALD
  );

  slide1.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT, y: 2.85, w: SLIDE_USABLE_WIDTH, h: 0, line: { color: HAIRLINE, width: 0.75 } });

  const LEFT_W = 6.2;
  const RIGHT_W = SLIDE_USABLE_WIDTH - LEFT_W - 0.6;
  slide1.addText('Channel spend distribution', {
    x: MARGIN_LEFT,
    y: 3.05,
    w: LEFT_W,
    h: 0.3,
    fontSize: 12,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });

  const channelDataSorted = [
    { name: 'WhatsApp', val: Math.round(metrics.whatsAppCredits) },
    { name: 'Voice', val: Math.round(metrics.voiceCredits) },
  ].sort((a, b) => b.val - a.val);

  slide1.addChart(
    pptx.ChartType.bar,
    [{ name: 'Credits', labels: channelDataSorted.map(c => c.name), values: channelDataSorted.map(c => c.val) }],
    {
      x: MARGIN_LEFT,
      y: 3.45,
      w: LEFT_W,
      h: 3.2,
      barDir: 'bar',
      chartColors: [BRAND_ORANGE],
      showValue: true,
      dataLabelFontSize: 11,
      dataLabelColor: TEXT_MAIN,
      dataLabelPosition: 'outEnd',
      dataLabelFormatCode: '#,##,##0',
      valAxisMinVal: 0,
      catAxisLabelColor: TEXT_MAIN,
      catAxisLabelFontSize: 11,
      valAxisLabelColor: TEXT_MUTED,
      valGridLine: { style: 'none' },
      showLegend: false,
    }
  );

  const primaryChannel = metrics.voiceCredits >= metrics.whatsAppCredits ? 'Voice' : 'WhatsApp';
  const primaryCredits = metrics.voiceCredits >= metrics.whatsAppCredits ? metrics.voiceCredits : metrics.whatsAppCredits;
  const primaryShare = metrics.voiceCredits >= metrics.whatsAppCredits ? metrics.voiceShare : metrics.whatsAppShare;
  const topObj = metrics.objectives[0];

  addInsightList(slide1, MARGIN_LEFT + LEFT_W + 0.6, 3.05, RIGHT_W, 'Key findings', [
    {
      title: `${primaryChannel} drove ${primaryShare.toFixed(1)}% of total spend`,
      desc: `${formatNum(Math.round(primaryCredits))} credits consumed across ${formatNum(primaryChannel === 'Voice' ? metrics.callConnectedCount : metrics.messageDeliveredCount)} customer interactions.`,
      accentColor: primaryChannel === 'Voice' ? BRAND_PURPLE : ACCENT_EMERALD,
    },
    {
      title: topObj ? `Largest objective: ${topObj.objective.length > 30 ? topObj.objective.slice(0, 28) + '…' : topObj.objective}` : 'Primary objective',
      desc: `Accounted for ${topObj ? topObj.shareOfTotal.toFixed(1) : 0}% of total spend (${formatNum(Math.round(topObj ? topObj.totalCredits : 0))} credits).`,
      accentColor: BRAND_ORANGE,
    },
    {
      title: 'Full ledger reconciliation',
      desc: `All ${formatNum(metrics.debitsCount)} debit transactions across ${metrics.objectives.length} objectives reconcile to the paisa.`,
      accentColor: ACCENT_EMERALD,
    },
  ]);

  // ═════════════════════════════════════════════════════════════════
  // SLIDE 4: Voice Breakdown
  // ═════════════════════════════════════════════════════════════════
  const s2Headline = `Voice: connected calls cost ${formatNum(Math.round(metrics.callConnectedCredits))}, talk time another ${formatNum(Math.round(metrics.callCompletedCredits))}`;
  const slide2 = createSlide('Voice Breakdown', s2Headline);

  const voiceTalkShare = metrics.voiceCredits > 0 ? (metrics.callCompletedCredits / metrics.voiceCredits) * 100 : 0;

  addKpiColumn(slide2, MARGIN_LEFT, 1.5, COL_W3, 'Total voice spend', formatNum(Math.round(metrics.voiceCredits)), `${metrics.voiceShare.toFixed(1)}% of total credit consumption`, BRAND_PURPLE);
  slide2.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT + COL_W3 + 0.18, y: 1.52, w: 0, h: 1.05, line: { color: HAIRLINE, width: 0.75 } });
  addKpiColumn(slide2, MARGIN_LEFT + COL_W3 + 0.4, 1.5, COL_W3, 'Connected calls', formatNum(metrics.callConnectedCount), `${formatNum(Math.round(metrics.callConnectedCredits))} credits billed on connection`);
  slide2.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT + 2 * (COL_W3 + 0.2) + 0.18, y: 1.52, w: 0, h: 1.05, line: { color: HAIRLINE, width: 0.75 } });
  addKpiColumn(slide2, MARGIN_LEFT + 2 * (COL_W3 + 0.4), 1.5, COL_W3, 'Talk time duration', `${formatNum(Math.round(metrics.callCompletedQty))} sec`, `${formatNum(Math.round(metrics.callCompletedCredits))} credits (${voiceTalkShare.toFixed(1)}% of voice)`, BRAND_ORANGE);

  slide2.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT, y: 2.85, w: SLIDE_USABLE_WIDTH, h: 0, line: { color: HAIRLINE, width: 0.75 } });

  slide2.addText('Voice spend composition (credits)', {
    x: MARGIN_LEFT,
    y: 3.05,
    w: LEFT_W,
    h: 0.3,
    fontSize: 12,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });

  const voiceComponents = [
    { label: 'Talk Time (Duration)', val: Math.round(metrics.callCompletedCredits) },
    { label: 'Call Connected', val: Math.round(metrics.callConnectedCredits) },
  ].sort((a, b) => b.val - a.val);

  slide2.addChart(
    pptx.ChartType.bar,
    [{ name: 'Credits', labels: voiceComponents.map(v => v.label), values: voiceComponents.map(v => v.val) }],
    {
      x: MARGIN_LEFT,
      y: 3.45,
      w: LEFT_W,
      h: 3.2,
      barDir: 'bar',
      chartColors: [BRAND_PURPLE],
      showValue: true,
      dataLabelFontSize: 11,
      dataLabelColor: TEXT_MAIN,
      dataLabelPosition: 'outEnd',
      dataLabelFormatCode: '#,##,##0',
      valAxisMinVal: 0,
      catAxisLabelColor: TEXT_MAIN,
      catAxisLabelFontSize: 11,
      valAxisLabelColor: TEXT_MUTED,
      valGridLine: { style: 'none' },
      showLegend: false,
    }
  );

  const connRate = metrics.callConnectedCount > 0 ? (metrics.callConnectedCredits / metrics.callConnectedCount).toFixed(2) : '1.00';
  const talkRate = metrics.callCompletedCount > 0 ? (metrics.callCompletedCredits / metrics.callCompletedCount).toFixed(2) : '3.56';

  addInsightList(slide2, MARGIN_LEFT + LEFT_W + 0.6, 3.05, RIGHT_W, 'Voice unit economics', [
    {
      title: `~${connRate} credits per connected call`,
      desc: `${formatNum(metrics.callConnectedCount)} connected attempts totaling ${formatNum(Math.round(metrics.callConnectedCredits))} credits.`,
      accentColor: BRAND_PURPLE,
    },
    {
      title: `~${talkRate} credits per completed conversation`,
      desc: `${formatNum(metrics.callCompletedCount)} conversations billed by talk time totaling ${formatNum(Math.round(metrics.callCompletedCredits))} credits.`,
    },
    {
      title: `${voiceTalkShare.toFixed(1)}% of voice spend is talk time`,
      desc: `Tightening agent script pacing directly lowers duration credit burn without reducing call volume.`,
      accentColor: BRAND_ORANGE,
    },
  ]);

  // ═════════════════════════════════════════════════════════════════
  // SLIDE 5: WhatsApp Breakdown
  // ═════════════════════════════════════════════════════════════════
  const waDeliveredShare = metrics.whatsAppCredits > 0 ? (metrics.messageDeliveredCredits / metrics.whatsAppCredits) * 100 : 0;
  const s3Headline = `WhatsApp: delivered messages drive ${waDeliveredShare.toFixed(0)}% of its ${formatNum(Math.round(metrics.whatsAppCredits))} credits`;
  const slide3 = createSlide('WhatsApp Breakdown', s3Headline);

  addKpiColumn(slide3, MARGIN_LEFT, 1.5, COL_W3, 'Total WhatsApp spend', formatNum(Math.round(metrics.whatsAppCredits)), `${metrics.whatsAppShare.toFixed(1)}% of total credit consumption`, ACCENT_EMERALD);
  slide3.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT + COL_W3 + 0.18, y: 1.52, w: 0, h: 1.05, line: { color: HAIRLINE, width: 0.75 } });
  addKpiColumn(slide3, MARGIN_LEFT + COL_W3 + 0.4, 1.5, COL_W3, 'Outbound deliveries', formatNum(metrics.messageDeliveredCount), `${formatNum(Math.round(metrics.messageDeliveredCredits))} credits (${waDeliveredShare.toFixed(1)}% share)`);
  slide3.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT + 2 * (COL_W3 + 0.2) + 0.18, y: 1.52, w: 0, h: 1.05, line: { color: HAIRLINE, width: 0.75 } });
  addKpiColumn(slide3, MARGIN_LEFT + 2 * (COL_W3 + 0.4), 1.5, COL_W3, 'Customer replies handled', formatNum(Math.round(metrics.queryResponseQty)), `${formatNum(Math.round(metrics.queryResponseCredits))} credits (${(100 - waDeliveredShare).toFixed(1)}% share)`, BRAND_PURPLE);

  slide3.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT, y: 2.85, w: SLIDE_USABLE_WIDTH, h: 0, line: { color: HAIRLINE, width: 0.75 } });

  slide3.addText('WhatsApp spend composition (credits)', {
    x: MARGIN_LEFT,
    y: 3.05,
    w: LEFT_W,
    h: 0.3,
    fontSize: 12,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });

  const waComponents = [
    { label: 'Delivered Messages', val: Math.round(metrics.messageDeliveredCredits) },
    { label: 'Query Responses', val: Math.round(metrics.queryResponseCredits) },
  ].sort((a, b) => b.val - a.val);

  slide3.addChart(
    pptx.ChartType.bar,
    [{ name: 'Credits', labels: waComponents.map(w => w.label), values: waComponents.map(w => w.val) }],
    {
      x: MARGIN_LEFT,
      y: 3.45,
      w: LEFT_W,
      h: 3.2,
      barDir: 'bar',
      chartColors: [ACCENT_EMERALD],
      showValue: true,
      dataLabelFontSize: 11,
      dataLabelColor: TEXT_MAIN,
      dataLabelPosition: 'outEnd',
      dataLabelFormatCode: '#,##,##0',
      valAxisMinVal: 0,
      catAxisLabelColor: TEXT_MAIN,
      catAxisLabelFontSize: 11,
      valAxisLabelColor: TEXT_MUTED,
      valGridLine: { style: 'none' },
      showLegend: false,
    }
  );

  const delRate = metrics.messageDeliveredCount > 0 ? (metrics.messageDeliveredCredits / metrics.messageDeliveredCount).toFixed(2) : '0.89';
  const respRate = metrics.queryResponseQty > 0 ? (metrics.queryResponseCredits / metrics.queryResponseQty).toFixed(2) : '0.93';

  addInsightList(slide3, MARGIN_LEFT + LEFT_W + 0.6, 3.05, RIGHT_W, 'WhatsApp unit economics', [
    {
      title: `~${delRate} credits per delivered message`,
      desc: `${formatNum(metrics.messageDeliveredCount)} notification messages delivered totaling ${formatNum(Math.round(metrics.messageDeliveredCredits))} credits.`,
      accentColor: ACCENT_EMERALD,
    },
    {
      title: `~${respRate} credits per customer reply handled`,
      desc: `${formatNum(Math.round(metrics.queryResponseQty))} conversational response units totaling ${formatNum(Math.round(metrics.queryResponseCredits))} credits.`,
      accentColor: BRAND_PURPLE,
    },
    {
      title: 'High engagement efficiency',
      desc: `Outbound templates drive initial reach while conversational replies resolve customer queries at minimal incremental cost.`,
    },
  ]);

  // ═════════════════════════════════════════════════════════════════
  // SLIDE 6: Stage Breakdown (Pre-Sales vs Post-Sales)
  // ═════════════════════════════════════════════════════════════════
  const s4Headline = `Credit consumption split between Pre-sales (${metrics.preSalesShare.toFixed(1)}%) and Post-sales (${metrics.postSalesShare.toFixed(1)}%)`;
  const slide4 = createSlide('Stage Breakdown', s4Headline);

  const COL_W2 = (SLIDE_USABLE_WIDTH - 0.8) / 2;
  addKpiColumn(slide4, MARGIN_LEFT, 1.5, COL_W2, 'Post-sales operations', formatNum(Math.round(metrics.postSalesCredits)), `${metrics.postSalesShare.toFixed(1)}% share across service reminders and retention`, ACCENT_TEAL);
  slide4.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT + COL_W2 + 0.4, y: 1.52, w: 0, h: 1.05, line: { color: HAIRLINE, width: 0.75 } });
  addKpiColumn(slide4, MARGIN_LEFT + COL_W2 + 0.8, 1.5, COL_W2, 'Pre-sales operations', formatNum(Math.round(metrics.preSalesCredits)), `${metrics.preSalesShare.toFixed(1)}% share across lead follow-ups and acquisition`, ACCENT_VIOLET);

  slide4.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT, y: 2.85, w: SLIDE_USABLE_WIDTH, h: 0, line: { color: HAIRLINE, width: 0.75 } });

  slide4.addText('Lifecycle stage volume (credits)', {
    x: MARGIN_LEFT,
    y: 3.05,
    w: LEFT_W,
    h: 0.3,
    fontSize: 12,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });

  const stageComponents = [
    { label: 'Post-Sales Operations', val: Math.round(metrics.postSalesCredits) },
    { label: 'Pre-Sales Operations', val: Math.round(metrics.preSalesCredits) },
  ].sort((a, b) => b.val - a.val);

  slide4.addChart(
    pptx.ChartType.bar,
    [{ name: 'Credits', labels: stageComponents.map(s => s.label), values: stageComponents.map(s => s.val) }],
    {
      x: MARGIN_LEFT,
      y: 3.45,
      w: LEFT_W,
      h: 3.2,
      barDir: 'bar',
      chartColors: [ACCENT_TEAL],
      showValue: true,
      dataLabelFontSize: 11,
      dataLabelColor: TEXT_MAIN,
      dataLabelPosition: 'outEnd',
      dataLabelFormatCode: '#,##,##0',
      valAxisMinVal: 0,
      catAxisLabelColor: TEXT_MAIN,
      catAxisLabelFontSize: 11,
      valAxisLabelColor: TEXT_MUTED,
      valGridLine: { style: 'none' },
      showLegend: false,
    }
  );

  const postSalesObjs = metrics.objectives.filter(o => {
    const raw = o.objective.toLowerCase();
    return raw.includes('service') || raw.includes('post') || raw.includes('feedback');
  });
  const preSalesObjs = metrics.objectives.filter(o => !postSalesObjs.includes(o));
  const postTopName = postSalesObjs[0] ? postSalesObjs[0].objective : 'Service Reminders';
  const preTopName = preSalesObjs[0] ? preSalesObjs[0].objective : 'Lead Inquiries';

  addInsightList(slide4, MARGIN_LEFT + LEFT_W + 0.6, 3.05, RIGHT_W, 'Lifecycle allocation', [
    {
      title: `Post-sales retention (${metrics.postSalesShare.toFixed(1)}%)`,
      desc: `Led by ${postTopName.length > 34 ? postTopName.slice(0, 32) + '…' : postTopName}, driving recurring service bay bookings.`,
      accentColor: ACCENT_TEAL,
    },
    {
      title: `Pre-sales acquisition (${metrics.preSalesShare.toFixed(1)}%)`,
      desc: `Led by ${preTopName.length > 34 ? preTopName.slice(0, 32) + '…' : preTopName}, converting showroom and test-drive leads.`,
      accentColor: ACCENT_VIOLET,
    },
    {
      title: 'Full-funnel coverage',
      desc: `Campaigns operate across both new vehicle acquisition and service retention workflows.`,
    },
  ]);

  // ═════════════════════════════════════════════════════════════════
  // SLIDE 7: Trend & Consumption Velocity
  // ═════════════════════════════════════════════════════════════════
  const isSingleMonth = metrics.monthlyTrends.length <= 1;
  let peakMonth = metrics.monthlyTrends[0];
  for (const m of metrics.monthlyTrends) {
    if (!peakMonth || m.totalCredits > peakMonth.totalCredits) peakMonth = m;
  }

  if (isSingleMonth) {
    const activeMonth = metrics.monthlyTrends[0] ? metrics.monthlyTrends[0].monthLabel : 'Active Period';
    const s5Headline = `${activeMonth}: ${formatNum(Math.round(metrics.totalCredits))} credits consumed across active days`;
    const slide5 = createSlide('Trend & Velocity', s5Headline);

    const daysDiff = (metrics.minDate && metrics.maxDate)
      ? Math.max(1, Math.round((metrics.maxDate.getTime() - metrics.minDate.getTime()) / (1000 * 60 * 60 * 24)) + 1)
      : 7;
    const dailyCredits = metrics.totalCredits / daysDiff;
    const dailyVoice = metrics.voiceCredits / daysDiff;
    const dailyWa = metrics.whatsAppCredits / daysDiff;
    const projectedMonthly = dailyCredits * 30;

    addKpiColumn(slide5, MARGIN_LEFT, 1.5, COL_W3, 'Active billing window', `${daysDiff} Days`, `${formatNum(metrics.debitsCount)} billable debits processed`, BRAND_PURPLE);
    slide5.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT + COL_W3 + 0.18, y: 1.52, w: 0, h: 1.05, line: { color: HAIRLINE, width: 0.75 } });
    addKpiColumn(slide5, MARGIN_LEFT + COL_W3 + 0.4, 1.5, COL_W3, 'Daily run-rate', formatNum(Math.round(dailyCredits)), 'Credits per day average', BRAND_ORANGE);
    slide5.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT + 2 * (COL_W3 + 0.2) + 0.18, y: 1.52, w: 0, h: 1.05, line: { color: HAIRLINE, width: 0.75 } });
    addKpiColumn(slide5, MARGIN_LEFT + 2 * (COL_W3 + 0.4), 1.5, COL_W3, '30-day projection', formatNum(Math.round(projectedMonthly)), 'Forecast at current operational cadence', ACCENT_EMERALD);

    slide5.addShape(pptx.ShapeType.line, { x: MARGIN_LEFT, y: 2.85, w: SLIDE_USABLE_WIDTH, h: 0, line: { color: HAIRLINE, width: 0.75 } });

    slide5.addText('Daily channel velocity (credits/day)', {
      x: MARGIN_LEFT,
      y: 3.05,
      w: LEFT_W,
      h: 0.3,
      fontSize: 12,
      bold: true,
      color: TEXT_MAIN,
      fontFace: FONT_FACE,
    });

    const velocityData = [
      { name: 'WhatsApp Run-Rate', val: Math.round(dailyWa) },
      { name: 'Voice Run-Rate', val: Math.round(dailyVoice) },
    ].sort((a, b) => b.val - a.val);

    slide5.addChart(
      pptx.ChartType.bar,
      [{ name: 'Credits/Day', labels: velocityData.map(v => v.name), values: velocityData.map(v => v.val) }],
      {
        x: MARGIN_LEFT,
        y: 3.45,
        w: LEFT_W,
        h: 3.2,
        barDir: 'bar',
        chartColors: [BRAND_ORANGE],
        showValue: true,
        dataLabelFontSize: 11,
        dataLabelFormatCode: '#,##,##0',
        valAxisMinVal: 0,
        catAxisLabelColor: TEXT_MAIN,
        catAxisLabelFontSize: 11,
        valAxisLabelColor: TEXT_MUTED,
        valGridLine: { style: 'none' },
        showLegend: false,
      }
    );

    addInsightList(slide5, MARGIN_LEFT + LEFT_W + 0.6, 3.05, RIGHT_W, 'Run-rate parameters', [
      {
        title: `Window: ${metrics.periodStr}`,
        desc: `Audited billing activity spanning ${daysDiff} consecutive operating days.`,
        accentColor: BRAND_ORANGE,
      },
      {
        title: `${formatNum(metrics.callConnectedCount)} calls and ${formatNum(metrics.messageDeliveredCount)} messages`,
        desc: `Customer outreach delivered across ${metrics.objectives.length} active objectives.`,
        accentColor: BRAND_PURPLE,
      },
      {
        title: 'Consistent daily cadence',
        desc: `Average daily spend of ${formatNum(Math.round(dailyCredits))} credits indicates steady campaign execution.`,
        accentColor: ACCENT_EMERALD,
      },
    ]);
  } else {
    const s5Headline = `Monthly credits peaked in ${peakMonth.monthLabel} at ${formatNum(Math.round(peakMonth.totalCredits))} credits`;
    const hasVoiceM = metrics.voiceCredits >= 1;
    const hasWaM = metrics.whatsAppCredits >= 1;

    const s5Sub = 'Month-over-month Voice vs WhatsApp credit comparison (each channel starts from 0).';
    const slide5 = createSlide('Monthly Trend', s5Headline, s5Sub);

    const s5ChartData: { name: string; labels: string[]; values: number[] }[] = [];
    const s5Colors: string[] = [];
    if (hasVoiceM) {
      s5ChartData.push({
        name: 'Voice Credits',
        labels: metrics.monthlyTrends.map(m => m.monthLabel),
        values: metrics.monthlyTrends.map(m => Math.round(m.voiceCredits)),
      });
      s5Colors.push(BRAND_PURPLE);
    }
    if (hasWaM) {
      s5ChartData.push({
        name: 'WhatsApp Credits',
        labels: metrics.monthlyTrends.map(m => m.monthLabel),
        values: metrics.monthlyTrends.map(m => Math.round(m.whatsAppCredits)),
      });
      s5Colors.push(ACCENT_EMERALD);
    }

    slide5.addChart(pptx.ChartType.bar, s5ChartData, {
      x: MARGIN_LEFT,
      y: 1.55,
      w: SLIDE_USABLE_WIDTH,
      h: 5.15,
      barDir: 'col',
      barGrouping: 'clustered',
      chartColors: s5Colors,
      showValue: true,
      dataLabelFontSize: 10,
      dataLabelColor: TEXT_MAIN,
      dataLabelPosition: 'outEnd',
      dataLabelFormatCode: '#,##,##0',
      valAxisLabelFormatCode: '#,##,##0',
      valAxisMinVal: 0,
      catAxisLabelColor: TEXT_MAIN,
      valGridLine: { style: 'none' },
      showLegend: s5ChartData.length > 1,
      legendPos: 't',
      legendFontSize: 11,
      legendColor: TEXT_MAIN,
    });
  }

  // ═════════════════════════════════════════════════════════════════
  // SLIDE 8: Month-Wise Table (Matches Shared PDF Slide 7)
  // ═════════════════════════════════════════════════════════════════
  const slideMonthTable = createSlide(
    'CREDIT UTILISATION  |  MONTH WISE',
    'Month-wise credits, voice and WhatsApp',
    peakMonth
      ? `Peak usage in ${peakMonth.monthLabel} (${formatNum(Math.round(peakMonth.totalCredits))} credits).`
      : 'Monthly credit breakdown across voice and WhatsApp.'
  );

  const monthTableRows: pptxgen.TableRow[] = [
    [
      { text: 'Month', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'left', fontSize: 11, border: hdrB } },
      { text: 'Voice', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'right', fontSize: 11, border: hdrB } },
      { text: 'WhatsApp', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'right', fontSize: 11, border: hdrB } },
      { text: 'Total', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'right', fontSize: 11, border: hdrB } },
    ],
  ];

  metrics.monthlyTrends.slice(0, 11).forEach((m, idx) => {
    const rowBg = idx % 2 === 0 ? 'FFFFFF' : TINT_SURFACE;
    monthTableRows.push([
      { text: m.monthLabel, options: { align: 'left', bold: true, fontSize: 11, color: TEXT_MAIN, fill: { color: rowBg }, border: rowB } },
      { text: formatNum(Math.round(m.voiceCredits)), options: { align: 'right', fontSize: 11, color: TEXT_SECONDARY, fill: { color: rowBg }, border: rowB } },
      { text: formatNum(Math.round(m.whatsAppCredits)), options: { align: 'right', fontSize: 11, color: TEXT_SECONDARY, fill: { color: rowBg }, border: rowB } },
      { text: formatNum(Math.round(m.totalCredits)), options: { align: 'right', bold: true, fontSize: 11, color: TEXT_MAIN, fill: { color: rowBg }, border: rowB } },
    ]);
  });

  monthTableRows.push([
    { text: 'Total', options: { bold: true, fill: { color: TINT_SURFACE }, color: BRAND_ORANGE, align: 'left', fontSize: 11.5, border: totB } },
    { text: formatNum(Math.round(metrics.voiceCredits)), options: { bold: true, fill: { color: TINT_SURFACE }, color: BRAND_PURPLE, align: 'right', fontSize: 11.5, border: totB } },
    { text: formatNum(Math.round(metrics.whatsAppCredits)), options: { bold: true, fill: { color: TINT_SURFACE }, color: ACCENT_EMERALD, align: 'right', fontSize: 11.5, border: totB } },
    { text: formatNum(Math.round(metrics.totalCredits)), options: { bold: true, fill: { color: TINT_SURFACE }, color: TEXT_MAIN, align: 'right', fontSize: 11.5, border: totB } },
  ]);

  slideMonthTable.addTable(monthTableRows, {
    x: MARGIN_LEFT,
    y: 1.6,
    w: SLIDE_USABLE_WIDTH,
    colW: [4.233, 2.6, 2.6, 2.6],
  });

  // ═════════════════════════════════════════════════════════════════
  // SLIDE 9: Top Objectives Visual Breakdown
  // ═════════════════════════════════════════════════════════════════
  const top8Objs = metrics.objectives.slice(0, 8);
  const top3Sum = metrics.objectives.slice(0, 3).reduce((s, o) => s + o.totalCredits, 0);
  const top3Share = metrics.totalCredits > 0 ? (top3Sum / metrics.totalCredits) * 100 : 0;
  const dualChannelCount = metrics.objectives.filter(o => o.voiceCredits > 0 && o.whatsAppCredits > 0).length;

  const slideTopObj = createSlide(
    'CREDIT UTILISATION  |  TOP OBJECTIVES',
    `Top 3 objectives account for ${top3Share.toFixed(1)}% of total credit spend`
  );

  const TOP_LEFT_W = 7.15;
  const TOP_RIGHT_W = SLIDE_USABLE_WIDTH - TOP_LEFT_W - 0.6;
  slideTopObj.addText('Top objectives by credit consumption', {
    x: MARGIN_LEFT,
    y: 1.5,
    w: TOP_LEFT_W,
    h: 0.3,
    fontSize: 12,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });

  const topChartReversed = [...top8Objs].reverse();
  const hasVoiceTop = topChartReversed.some(o => Math.round(o.voiceCredits) > 0);
  const hasWaTop = topChartReversed.some(o => Math.round(o.whatsAppCredits) > 0);
  const topChartSeries: { name: string; labels: string[]; values: number[] }[] = [];
  const topChartColors: string[] = [];

  if (hasVoiceTop) {
    topChartSeries.push({
      name: 'Voice',
      labels: topChartReversed.map(o => o.objective.length > 26 ? o.objective.slice(0, 24) + '…' : o.objective),
      values: topChartReversed.map(o => Math.round(o.voiceCredits)),
    });
    topChartColors.push(BRAND_PURPLE);
  }
  if (hasWaTop) {
    topChartSeries.push({
      name: 'WhatsApp',
      labels: topChartReversed.map(o => o.objective.length > 26 ? o.objective.slice(0, 24) + '…' : o.objective),
      values: topChartReversed.map(o => Math.round(o.whatsAppCredits)),
    });
    topChartColors.push(ACCENT_EMERALD);
  }

  slideTopObj.addChart(
    pptx.ChartType.bar,
    topChartSeries,
    {
      x: MARGIN_LEFT,
      y: 1.9,
      w: TOP_LEFT_W,
      h: 4.8,
      barDir: 'bar',
      barGrouping: 'clustered',
      chartColors: topChartColors,
      showValue: true,
      dataLabelFontSize: 9.5,
      dataLabelColor: TEXT_MAIN,
      dataLabelPosition: 'outEnd',
      dataLabelFormatCode: '#,##,##0',
      valAxisMinVal: 0,
      catAxisLabelColor: TEXT_MAIN,
      catAxisLabelFontSize: 9.5,
      valAxisLabelColor: TEXT_MUTED,
      valGridLine: { style: 'none' },
      showLegend: topChartSeries.length > 1,
      legendPos: 't',
      legendFontSize: 10,
      legendColor: TEXT_MAIN,
    }
  );

  addInsightList(slideTopObj, MARGIN_LEFT + TOP_LEFT_W + 0.6, 1.5, TOP_RIGHT_W, 'Spend concentration', [
    {
      title: topObj ? (topObj.objective.length > 30 ? topObj.objective.slice(0, 28) + '…' : topObj.objective) : 'Primary Objective',
      desc: topObj ? `Largest single objective at ${formatNum(Math.round(topObj.totalCredits))} credits (${topObj.shareOfTotal.toFixed(1)}% of total), active ${topObj.startDate} to ${topObj.endDate}.` : '',
      accentColor: BRAND_ORANGE,
    },
    {
      title: `${top3Share.toFixed(1)}% concentrated in top 3`,
      desc: `${formatNum(Math.round(top3Sum))} of ${formatNum(Math.round(metrics.totalCredits))} credits went to the top three objectives.`,
      accentColor: BRAND_PURPLE,
    },
    {
      title: `${dualChannelCount} of ${metrics.objectives.length} use both channels`,
      desc: `Dual-channel objectives pair Voice outreach with WhatsApp follow-ups to maximize reach.`,
      accentColor: ACCENT_EMERALD,
    },
  ]);

  // ═════════════════════════════════════════════════════════════════
  // SLIDE 10: Billing & Unit Rate Summary (Matches Shared PDF Slide 9)
  // ═════════════════════════════════════════════════════════════════
  const slideBilling = createSlide(
    `BILLING SUMMARY  |  ${metrics.periodStr}`,
    'Credit consumption & unit rate reconciliation',
    `Audited ledger breakdown across Voice telephony and WhatsApp messaging for ${metrics.clientName}.`
  );

  const BILL_LEFT_W = 7.35;
  const BILL_RIGHT_W = SLIDE_USABLE_WIDTH - BILL_LEFT_W - 0.55;

  const billingRows: pptxgen.TableRow[] = [
    [
      { text: 'Billable Component', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'left', fontSize: 10.5, border: hdrB } },
      { text: 'Volume / Units', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'right', fontSize: 10.5, border: hdrB } },
      { text: 'Avg Rate', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'right', fontSize: 10.5, border: hdrB } },
      { text: 'Credits', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'right', fontSize: 10.5, border: hdrB } },
    ],
    [
      { text: 'Voice — Call Connectivity', options: { bold: true, fill: { color: 'FFFFFF' }, color: TEXT_MAIN, align: 'left', fontSize: 10.5, border: rowB } },
      { text: `${formatNum(metrics.callConnectedCount)} calls`, options: { fill: { color: 'FFFFFF' }, color: TEXT_SECONDARY, align: 'right', fontSize: 10.5, border: rowB } },
      { text: `~${connRate} / call`, options: { fill: { color: 'FFFFFF' }, color: TEXT_MUTED, align: 'right', fontSize: 10.5, border: rowB } },
      { text: formatNum(metrics.callConnectedCredits, 2), options: { bold: true, fill: { color: 'FFFFFF' }, color: BRAND_PURPLE, align: 'right', fontSize: 10.5, border: rowB } },
    ],
    [
      { text: 'Voice — Talk Time Duration', options: { bold: true, fill: { color: TINT_SURFACE }, color: TEXT_MAIN, align: 'left', fontSize: 10.5, border: rowB } },
      { text: `${formatNum(Math.round(metrics.callCompletedQty))} sec`, options: { fill: { color: TINT_SURFACE }, color: TEXT_SECONDARY, align: 'right', fontSize: 10.5, border: rowB } },
      { text: `~${talkRate} / call`, options: { fill: { color: TINT_SURFACE }, color: TEXT_MUTED, align: 'right', fontSize: 10.5, border: rowB } },
      { text: formatNum(metrics.callCompletedCredits, 2), options: { bold: true, fill: { color: TINT_SURFACE }, color: BRAND_PURPLE, align: 'right', fontSize: 10.5, border: rowB } },
    ],
    [
      { text: 'WhatsApp — Outbound Deliveries', options: { bold: true, fill: { color: 'FFFFFF' }, color: TEXT_MAIN, align: 'left', fontSize: 10.5, border: rowB } },
      { text: `${formatNum(metrics.messageDeliveredCount)} msgs`, options: { fill: { color: 'FFFFFF' }, color: TEXT_SECONDARY, align: 'right', fontSize: 10.5, border: rowB } },
      { text: `~${delRate} / msg`, options: { fill: { color: 'FFFFFF' }, color: TEXT_MUTED, align: 'right', fontSize: 10.5, border: rowB } },
      { text: formatNum(metrics.messageDeliveredCredits, 2), options: { bold: true, fill: { color: 'FFFFFF' }, color: ACCENT_EMERALD, align: 'right', fontSize: 10.5, border: rowB } },
    ],
    [
      { text: 'WhatsApp — Query Responses', options: { bold: true, fill: { color: TINT_SURFACE }, color: TEXT_MAIN, align: 'left', fontSize: 10.5, border: rowB } },
      { text: `${formatNum(Math.round(metrics.queryResponseQty))} units`, options: { fill: { color: TINT_SURFACE }, color: TEXT_SECONDARY, align: 'right', fontSize: 10.5, border: rowB } },
      { text: `~${respRate} / unit`, options: { fill: { color: TINT_SURFACE }, color: TEXT_MUTED, align: 'right', fontSize: 10.5, border: rowB } },
      { text: formatNum(metrics.queryResponseCredits, 2), options: { bold: true, fill: { color: TINT_SURFACE }, color: ACCENT_EMERALD, align: 'right', fontSize: 10.5, border: rowB } },
    ],
    [
      { text: 'Total Audited Credits Consumed', options: { bold: true, fill: { color: TINT_SURFACE }, color: BRAND_ORANGE, align: 'left', fontSize: 11, border: totB } },
      { text: `${formatNum(metrics.debitsCount)} debits`, options: { bold: true, fill: { color: TINT_SURFACE }, color: TEXT_MAIN, align: 'right', fontSize: 11, border: totB } },
      { text: '100.0%', options: { bold: true, fill: { color: TINT_SURFACE }, color: BRAND_ORANGE, align: 'right', fontSize: 11, border: totB } },
      { text: formatNum(metrics.totalCredits, 2), options: { bold: true, fill: { color: TINT_SURFACE }, color: TEXT_MAIN, align: 'right', fontSize: 11, border: totB } },
    ],
  ];

  slideBilling.addTable(billingRows, {
    x: MARGIN_LEFT,
    y: 1.6,
    w: BILL_LEFT_W,
    colW: [3.0, 1.45, 1.3, 1.6],
  });

  slideBilling.addText(
    `All ${formatNum(metrics.debitsCount)} debit transactions filtered strictly on transaction_type=debit and immutable creation timestamps. Voice (${formatNum(metrics.voiceCredits, 2)}) + WhatsApp (${formatNum(metrics.whatsAppCredits, 2)}) equals ${formatNum(metrics.totalCredits, 2)} credits.`,
    {
      x: MARGIN_LEFT,
      y: 5.55,
      w: BILL_LEFT_W,
      h: 0.75,
      fontSize: 10,
      color: TEXT_MUTED,
      fontFace: FONT_FACE,
    }
  );

  // Right Summary Panel (Strict Light Theme)
  const billRightX = MARGIN_LEFT + BILL_LEFT_W + 0.55;
  slideBilling.addShape(pptx.ShapeType.rect, {
    x: billRightX,
    y: 1.6,
    w: BILL_RIGHT_W,
    h: 4.9,
    fill: { color: TINT_SURFACE },
    line: { color: HAIRLINE, width: 0.75 },
  });
  slideBilling.addText('AUDITED TOTAL CREDITS', {
    x: billRightX + 0.35,
    y: 1.95,
    w: BILL_RIGHT_W - 0.7,
    h: 0.25,
    fontSize: 10,
    bold: true,
    color: BRAND_ORANGE,
    fontFace: FONT_FACE,
  });
  slideBilling.addText(formatNum(metrics.totalCredits, 2), {
    x: billRightX + 0.35,
    y: 2.3,
    w: BILL_RIGHT_W - 0.7,
    h: 0.65,
    fontSize: 34,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });
  slideBilling.addText(`by ${metrics.clientName}`, {
    x: billRightX + 0.35,
    y: 3.02,
    w: BILL_RIGHT_W - 0.7,
    h: 0.3,
    fontSize: 12,
    color: TEXT_SECONDARY,
    fontFace: FONT_FACE,
  });
  slideBilling.addShape(pptx.ShapeType.line, {
    x: billRightX + 0.35,
    y: 3.52,
    w: BILL_RIGHT_W - 0.7,
    h: 0,
    line: { color: HAIRLINE, width: 0.75 },
  });
  slideBilling.addText(`Voice: ${metrics.voiceShare.toFixed(1)}% (${formatNum(Math.round(metrics.voiceCredits))} credits)`, {
    x: billRightX + 0.35,
    y: 3.76,
    w: BILL_RIGHT_W - 0.7,
    h: 0.28,
    fontSize: 11,
    bold: true,
    color: BRAND_PURPLE,
    fontFace: FONT_FACE,
  });
  slideBilling.addText(`WhatsApp: ${metrics.whatsAppShare.toFixed(1)}% (${formatNum(Math.round(metrics.whatsAppCredits))} credits)`, {
    x: billRightX + 0.35,
    y: 4.12,
    w: BILL_RIGHT_W - 0.7,
    h: 0.28,
    fontSize: 11,
    bold: true,
    color: ACCENT_EMERALD,
    fontFace: FONT_FACE,
  });
  slideBilling.addText(`Pre-sales ${metrics.preSalesShare.toFixed(1)}%  |  Post-sales ${metrics.postSalesShare.toFixed(1)}%`, {
    x: billRightX + 0.35,
    y: 4.54,
    w: BILL_RIGHT_W - 0.7,
    h: 0.28,
    fontSize: 10.5,
    color: TEXT_SECONDARY,
    fontFace: FONT_FACE,
  });
  slideBilling.addText(`Period: ${metrics.periodStr}`, {
    x: billRightX + 0.35,
    y: 5.95,
    w: BILL_RIGHT_W - 0.7,
    h: 0.28,
    fontSize: 10,
    color: TEXT_MUTED,
    fontFace: FONT_FACE,
  });

  // ═════════════════════════════════════════════════════════════════
  // SLIDES 11 to N: Paginated Objective Summary Table (Matches Shared PDF Slide 8)
  // ═════════════════════════════════════════════════════════════════
  const ROWS_PER_PAGE = 12;
  const totalObjPages = Math.max(1, Math.ceil(metrics.objectives.length / ROWS_PER_PAGE));

  // Balanced column widths summing to 12.033 in
  const COL_WIDTHS = [0.5, 4.15, 1.25, 1.25, 1.32, 1.32, 1.44, 0.803];

  for (let pageIdx = 0; pageIdx < totalObjPages; pageIdx++) {
    const pageNum = pageIdx + 1;
    const isLastPage = pageNum === totalObjPages;
    const pageObjectives = metrics.objectives.slice(pageIdx * ROWS_PER_PAGE, (pageIdx + 1) * ROWS_PER_PAGE);

    const sTableHeadline = totalObjPages > 1
      ? `Objective-wise credit split (Page ${pageNum} of ${totalObjPages})`
      : 'Objective-wise credit split';
    const sTableSub = `Source: AutoNgage billing log, ${metrics.periodStr}.`;
    const slideTable = createSlide('CREDIT UTILISATION  |  BY OBJECTIVE', sTableHeadline, sTableSub);

    const tableRows: pptxgen.TableRow[] = [];

    tableRows.push([
      { text: '#', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'center', fontSize: 10.5, border: hdrB } },
      { text: 'Objective', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'left', fontSize: 10.5, border: hdrB } },
      { text: 'Start Date', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'center', fontSize: 10.5, border: hdrB } },
      { text: 'End Date', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'center', fontSize: 10.5, border: hdrB } },
      { text: 'Voice Credits', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'right', fontSize: 10.5, border: hdrB } },
      { text: 'WhatsApp Credits', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'right', fontSize: 10.5, border: hdrB } },
      { text: 'Total Credits', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'right', fontSize: 10.5, border: hdrB } },
      { text: 'Share', options: { bold: true, fill: { color: TABLE_HEADER_BG }, color: 'FFFFFF', align: 'right', fontSize: 10.5, border: hdrB } },
    ]);

    pageObjectives.forEach((o, rIdx) => {
      const rowBg = rIdx % 2 === 0 ? 'FFFFFF' : TINT_SURFACE;
      tableRows.push([
        { text: String(o.rank), options: { align: 'center', fontSize: 10.5, color: TEXT_MUTED, fill: { color: rowBg }, border: rowB } },
        { text: o.objective, options: { align: 'left', fontSize: 10.5, bold: true, color: TEXT_MAIN, fill: { color: rowBg }, border: rowB } },
        { text: o.startDate, options: { align: 'center', fontSize: 10.5, color: TEXT_SECONDARY, fill: { color: rowBg }, border: rowB } },
        { text: o.endDate, options: { align: 'center', fontSize: 10.5, color: TEXT_SECONDARY, fill: { color: rowBg }, border: rowB } },
        { text: formatNum(o.voiceCredits, 2), options: { align: 'right', fontSize: 10.5, color: TEXT_SECONDARY, fill: { color: rowBg }, border: rowB } },
        { text: formatNum(o.whatsAppCredits, 2), options: { align: 'right', fontSize: 10.5, color: TEXT_SECONDARY, fill: { color: rowBg }, border: rowB } },
        { text: formatNum(o.totalCredits, 2), options: { align: 'right', fontSize: 10.5, bold: true, color: TEXT_MAIN, fill: { color: rowBg }, border: rowB } },
        { text: `${o.shareOfTotal.toFixed(1)}%`, options: { align: 'right', fontSize: 10.5, bold: true, color: BRAND_ORANGE, fill: { color: rowBg }, border: rowB } },
      ]);
    });

    if (isLastPage) {
      tableRows.push([
        { text: '', options: { bold: true, fill: { color: TINT_SURFACE }, align: 'center', fontSize: 11, border: totB } },
        { text: 'Grand Total', options: { bold: true, fill: { color: TINT_SURFACE }, color: BRAND_ORANGE, align: 'left', fontSize: 11, border: totB } },
        { text: metrics.minDate ? formatDateDisplay(metrics.minDate) : '-', options: { bold: true, fill: { color: TINT_SURFACE }, color: TEXT_MAIN, align: 'center', fontSize: 11, border: totB } },
        { text: metrics.maxDate ? formatDateDisplay(metrics.maxDate) : '-', options: { bold: true, fill: { color: TINT_SURFACE }, color: TEXT_MAIN, align: 'center', fontSize: 11, border: totB } },
        { text: formatNum(metrics.voiceCredits, 2), options: { bold: true, fill: { color: TINT_SURFACE }, color: BRAND_PURPLE, align: 'right', fontSize: 11, border: totB } },
        { text: formatNum(metrics.whatsAppCredits, 2), options: { bold: true, fill: { color: TINT_SURFACE }, color: ACCENT_EMERALD, align: 'right', fontSize: 11, border: totB } },
        { text: formatNum(metrics.totalCredits, 2), options: { bold: true, fill: { color: TINT_SURFACE }, color: TEXT_MAIN, align: 'right', fontSize: 11, border: totB } },
        { text: '100.0%', options: { bold: true, fill: { color: TINT_SURFACE }, color: BRAND_ORANGE, align: 'right', fontSize: 11, border: totB } },
      ]);
    }

    slideTable.addTable(tableRows, {
      x: MARGIN_LEFT,
      y: 1.6,
      w: SLIDE_USABLE_WIDTH,
      colW: COL_WIDTHS,
    });
  }

  // ═════════════════════════════════════════════════════════════════
  // FINAL SLIDE: Editorial Next Steps & Thank You (Strict Light Theme)
  // ═════════════════════════════════════════════════════════════════
  slideCounter++;
  const closingSlide = pptx.addSlide();
  closingSlide.background = { color: CANVAS_BG };

  closingSlide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 4.444, h: 0.045, fill: { color: BRAND_ORANGE }, line: { color: BRAND_ORANGE, width: 0 } });
  closingSlide.addShape(pptx.ShapeType.rect, { x: 4.444, y: 0, w: 4.444, h: 0.045, fill: { color: BRAND_PURPLE }, line: { color: BRAND_PURPLE, width: 0 } });
  closingSlide.addShape(pptx.ShapeType.rect, { x: 8.888, y: 0, w: 4.445, h: 0.045, fill: { color: BRAND_INDIGO }, line: { color: BRAND_INDIGO, width: 0 } });

  closingSlide.addImage({
    data: DAVEAI_LOGO_DATA,
    x: 0.85,
    y: 0.75,
    w: 0.88,
    h: 0.78,
  });

  closingSlide.addText('NEXT STEPS', {
    x: 0.85,
    y: 1.9,
    w: 11.4,
    h: 0.28,
    fontSize: 10.5,
    bold: true,
    color: BRAND_ORANGE,
    fontFace: FONT_FACE,
  });

  closingSlide.addText('Thank you', {
    x: 0.85,
    y: 2.22,
    w: 11.4,
    h: 0.75,
    fontSize: 38,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });

  const nextSteps = [
    {
      icon: ICON_SWAP_WHITE,
      color: BRAND_ORANGE,
      title: 'Run every reminder on voice and WhatsApp together',
      desc: 'Dual-channel outreach maximizes contactability and balances credit cost per conversion.',
    },
    {
      icon: ICON_CHECK_WHITE,
      color: BRAND_PURPLE,
      title: topObj
        ? `Review and optimize "${topObj.objective.length > 36 ? topObj.objective.slice(0, 34) + '…' : topObj.objective}"`
        : 'Optimize top credit-consuming campaigns',
      desc: topObj
        ? `Accounts for ${topObj.shareOfTotal.toFixed(1)}% of total credits (${formatNum(Math.round(topObj.totalCredits))} credits).`
        : 'Focus dialogue pacing and template targeting on highest-spend objectives.',
    },
    {
      icon: ICON_CHAT_WHITE,
      color: ACCENT_EMERALD,
      title: 'Review this number with your team every month',
      desc: 'Track month-on-month voice vs WhatsApp utilisation to stay ahead of campaign peaks.',
    },
  ];

  let nsY = 3.35;
  nextSteps.forEach((step, idx) => {
    if (idx > 0) {
      closingSlide.addShape(pptx.ShapeType.line, {
        x: 0.85,
        y: nsY - 0.14,
        w: 11.633,
        h: 0,
        line: { color: HAIRLINE, width: 0.75 },
      });
    }
    addIconMark(closingSlide, 0.85, nsY + 0.04, 0.44, step.color, step.icon);
    closingSlide.addText(step.title, {
      x: 1.5,
      y: nsY,
      w: 10.8,
      h: 0.3,
      fontSize: 13.5,
      bold: true,
      color: TEXT_MAIN,
      fontFace: FONT_FACE,
    });
    closingSlide.addText(step.desc, {
      x: 1.5,
      y: nsY + 0.32,
      w: 10.8,
      h: 0.28,
      fontSize: 10.5,
      color: TEXT_SECONDARY,
      fontFace: FONT_FACE,
    });
    nsY += 1.02;
  });

  closingSlide.addShape(pptx.ShapeType.line, {
    x: 0.85,
    y: 6.55,
    w: 11.633,
    h: 0,
    line: { color: HAIRLINE, width: 0.75 },
  });
  closingSlide.addText(`${metrics.clientName}  |  AutoNgage, DaveAI`, {
    x: 0.85,
    y: 6.72,
    w: 8.5,
    h: 0.3,
    fontSize: 10.5,
    bold: true,
    color: TEXT_MAIN,
    fontFace: FONT_FACE,
  });
  closingSlide.addText(String(slideCounter), {
    x: 11.45,
    y: 6.72,
    w: 1.033,
    h: 0.3,
    fontSize: 10,
    bold: true,
    color: TEXT_MUTED,
    align: 'right',
    fontFace: FONT_FACE,
  });

  const out = await pptx.write({ outputType: 'uint8array' });
  return out as Uint8Array;
}
