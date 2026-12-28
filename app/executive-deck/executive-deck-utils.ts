import pptxgen from 'pptxgenjs';
import JSZip from 'jszip';
import { CreditMetrics, formatNum, parseDate, repairEncoding } from '@/app/credit-report/credit-utils';
import { getApiEndpoint, getLlmModel, INJECTION_GUARD, USER_DATA_DELIMITER, USER_DATA_END_DELIMITER } from '@/lib/ai/ai-config';
import { normalizePhone } from '@/lib/data-pipeline';

export interface SignalItem {
  label: string;
  count: number;
}

export interface RecommendationItem {
  title: string;
  detail: string;
}

export interface DataReportMetrics {
  totalAttempts: number;
  uniqueLeads: number;
  connectedSessions: number;
  uniqueConnected: number;
  conversions: number;
  conversionLabel: string;
  warmOrPositive: number;
  callbacksRequested: number;
  followUpRequired: number;
  notConnected: number;
  voicemail: number;
  autoRetriggers: number;
  attemptsPerLead: number;
  topSignals: SignalItem[];
  voiceLeads: number;
  voiceAttempts: number;
  voiceConnected: number;
  voiceConversions: number;
  whatsAppLeads: number;
  whatsAppAttempts: number;
  whatsAppConnected: number;
  whatsAppConversions: number;
  sampleNotes: string[];
  detectedCampaignType: 'pre-sales' | 'post-sales' | 'mixed';
}

export interface ExecutiveAiCopy {
  slide1Subtitle: string;
  slide2CalloutTitle: string;
  slide2CalloutBody: string;
  slide4Headline: string;
  recommendations: RecommendationItem[];
  source: 'ai' | 'deterministic';
}

export interface ExecutiveDeckPayload {
  clientName: string;
  periodStr: string;
  credits: CreditMetrics;
  data: DataReportMetrics;
  creditsPerConversion: number | null;
  activeDays: number;
  dailyBurnRate: number;
  discrepancies: string[];
  copy: ExecutiveAiCopy;
}

const DAVEAI_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="108" viewBox="0 0 120 108">
  <defs>
    <linearGradient id="dGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#EA431F"/>
      <stop offset="52%" stop-color="#8E1667"/>
      <stop offset="100%" stop-color="#2B0A6B"/>
    </linearGradient>
  </defs>
  <path fill="url(#dGrad)" d="M12,0 H62 C95,0 120,23 120,54 C120,85 95,108 62,108 H12 V20 L28,36 C25,41 28,46 33,44 C37,42 40,46 38,50 C34,58 43,66 51,61 C56,58 63,62 63,68 C63,76 74,79 79,72 C84,65 80,55 72,54 C65,53 62,45 66,39 C71,33 65,24 57,27 C50,30 43,25 44,18 C45,11 36,6 30,11 L16,0 Z"/>
</svg>`;

const DAVEAI_DOT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
  <defs>
    <linearGradient id="dotGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#EA431F"/>
      <stop offset="100%" stop-color="#4A0E78"/>
    </linearGradient>
  </defs>
  <path fill="url(#dotGrad)" d="M2,2 H13 C19.5,2 23,6.5 23,12 C23,17.5 19.5,22 13,22 H2 V2 Z"/>
</svg>`;

function svgToDataUri(svg: string): string {
  const b64 = typeof btoa === 'function'
    ? btoa(unescape(encodeURIComponent(svg)))
    : Buffer.from(svg, 'utf-8').toString('base64');
  return `data:image/svg+xml;base64,${b64}`;
}

const COVER_GRAPHIC_SVG = `<svg width="390" height="390" viewBox="0 0 390 390" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="layerTop" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#C82832"/>
      <stop offset="48%" stop-color="#6B1484"/>
      <stop offset="100%" stop-color="#2D0C6B"/>
    </linearGradient>
    <linearGradient id="layerBottom" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F6E5E5"/>
      <stop offset="55%" stop-color="#ECE7F2"/>
      <stop offset="100%" stop-color="#DEDAEF"/>
    </linearGradient>
  </defs>
  <polygon points="195,220 365,300 195,380 25,300" fill="url(#layerBottom)" stroke="#C5BDD6" stroke-width="1.5"/>
  <circle cx="132" cy="300" r="14" fill="#6B1484"/>
  <circle cx="258" cy="300" r="14" fill="#05855B"/>
  <polygon points="195,142 365,222 195,302 25,222" fill="none" stroke="#6B1484" stroke-width="2"/>
  <line x1="195" y1="248" x2="195" y2="298" stroke="#EA431F" stroke-width="2.5" stroke-dasharray="5,5"/>
  <circle cx="195" cy="222" r="28" fill="#FFFFFF" stroke="#EA431F" stroke-width="2.5"/>
  <circle cx="195" cy="222" r="11" fill="#6B1484"/>
  <polygon points="195,62 365,142 195,222 25,142" fill="url(#layerTop)"/>
  <text x="195" y="149" text-anchor="middle" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="23" font-weight="700">AutoNgage</text>
</svg>`;

const CONNECTED_STATUS_RE = /\b(connected|answered|completed|contacted|delivered|engaged|read|replied|picked|booked|converted|feedback|interested|callback|follow[- ]?up|warm|positive|negative|neutral|wrong number|not interested)\b/i;
const NOT_CONNECTED_STATUS_RE = /\b(not connected|no answer|no response|busy|voicemail|switched off|unreachable|failed|rejected|ringing|dropped|disconnected|invalid|undelivered|unanswered|missed)\b/i;
const CONVERSION_RE = /\b(booked|booking|converted|won|sold|psf collected|feedback provided|feedback completed|service booked|showroom visit booked|appointment fixed|full journey)\b/i;
const WARM_RE = /\b(interested|curious|warm|positive|willing|ready to visit|showroom visit planned|considering|enquiry|inquiry)\b/i;
const CALLBACK_RE = /\b(callback|call back|call later|requested callback)\b/i;
const FOLLOWUP_RE = /\b(follow[- ]?up|followup)\b/i;
const VOICEMAIL_RE = /\b(voicemail|voice mail)\b/i;
const WHATSAPP_RE = /\b(whatsapp|wa\b|chat|message)\b/i;

function pickField(row: Record<string, any>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const c of candidates) {
    const exact = keys.find(k => k.trim().toLowerCase() === c);
    if (exact && row[exact] != null && String(row[exact]).trim() !== '') {
      return String(row[exact]).trim();
    }
  }
  for (const c of candidates) {
    const partial = keys.find(k => k.trim().toLowerCase().includes(c));
    if (partial && row[partial] != null && String(row[partial]).trim() !== '') {
      return String(row[partial]).trim();
    }
  }
  return '';
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Flexible parser for calling / session / campaign CSV or XLSX exports.
 * Works across standard AutoNgage, Gryd, Pre-Sales, and Post-Sales sheets.
 */
export function parseDataReportRows(rawRows: Record<string, any>[]): DataReportMetrics {
  const normalized = rawRows.map(r => {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(r)) {
      clean[k.trim().toLowerCase()] = v;
    }
    return clean;
  });

  const leadSet = new Set<string>();
  const connectedLeadSet = new Set<string>();
  const voiceLeadSet = new Set<string>();
  const waLeadSet = new Set<string>();

  let connectedSessions = 0;
  let conversions = 0;
  let warmOrPositive = 0;
  let callbacksRequested = 0;
  let followUpRequired = 0;
  let notConnected = 0;
  let voicemail = 0;

  let voiceAttempts = 0;
  let voiceConnected = 0;
  let voiceConversions = 0;
  let waAttempts = 0;
  let waConnected = 0;
  let waConversions = 0;

  let preSalesHits = 0;
  let postSalesHits = 0;

  const signalCounts = new Map<string, number>();
  const sampleNotes: string[] = [];

  for (let i = 0; i < normalized.length; i++) {
    const r = normalized[i];
    const rawPhone = pickField(r, ['phone', 'mobile', 'customer phone', 'customer_phone', 'contact', 'number', 'phone_number', 'phone number']);
    const leadId = pickField(r, ['lead id', 'lead_id', 'customer id', 'customer_id', 'session id', 'unique id']);
    const phoneKey = rawPhone ? normalizePhone(rawPhone) : '';
    const entityKey = phoneKey || leadId || `row_${i}`;
    leadSet.add(entityKey);

    const channelRaw = pickField(r, ['channel', 'mode', 'medium', 'source']);
    const isWA = WHATSAPP_RE.test(channelRaw);

    const outcome = pickField(r, ['disposition', 'final disposition', 'call outcome', 'outcome', 'status', 'call status', 'call_status', 'lead status', 'stage', 'result', 'psf status']);
    const summary = repairEncoding(pickField(r, ['summary', 'call summary', 'notes', 'remarks', 'reason', 'tag', 'tags', 'complaint', 'issue', 'intent', 'feedback']));
    const campaign = pickField(r, ['campaign', 'objective', 'campaign name', 'campaign_name']);
    const combined = `${outcome} ${summary}`.trim();

    if (/post[- ]?sales|service|psf|feedback|workshop/i.test(`${campaign} ${outcome}`)) postSalesHits++;
    if (/pre[- ]?sales|test drive|showroom|exchange|booking|sales/i.test(`${campaign} ${outcome}`)) preSalesHits++;

    const isVoicemail = VOICEMAIL_RE.test(combined);
    if (isVoicemail) voicemail++;

    const isConv = CONVERSION_RE.test(outcome) || /\b(service booked|booking confirmed|psf collected|full journey)\b/i.test(summary);
    const isCallback = CALLBACK_RE.test(combined);
    const isFollowUp = FOLLOWUP_RE.test(combined);
    const isWarm = WARM_RE.test(combined);

    const explicitlyNotConnected = NOT_CONNECTED_STATUS_RE.test(outcome) && !isConv && !isCallback && !isWarm;
    const isConn = !explicitlyNotConnected && (CONNECTED_STATUS_RE.test(outcome) || isConv || isCallback || isWarm || isFollowUp);

    if (isWA) {
      waAttempts++;
      waLeadSet.add(entityKey);
      if (isConn) waConnected++;
      if (isConv) waConversions++;
    } else {
      voiceAttempts++;
      voiceLeadSet.add(entityKey);
      if (isConn) voiceConnected++;
      if (isConv) voiceConversions++;
    }

    if (isConn) {
      connectedSessions++;
      connectedLeadSet.add(entityKey);
    } else {
      notConnected++;
    }

    if (isConv) conversions++;
    else if (isWarm) warmOrPositive++;

    if (isCallback) callbacksRequested++;
    if (isFollowUp) followUpRequired++;

    // Build top signals from disposition/tag (skip generic empty/busy noise)
    const rawTag = (outcome || '').trim();
    if (rawTag && !/^(connected|not connected|contacted|completed|none|null|-|na|n\/a)$/i.test(rawTag)) {
      const normalizedTag = rawTag.length > 34 ? `${rawTag.slice(0, 32)}…` : rawTag;
      signalCounts.set(normalizedTag, (signalCounts.get(normalizedTag) || 0) + 1);
    }

    if (summary && sampleNotes.length < 25) {
      sampleNotes.push(summary.slice(0, 180));
    }
  }

  const totalAttempts = normalized.length;
  const uniqueLeads = leadSet.size;
  const autoRetriggers = Math.max(0, totalAttempts - uniqueLeads);
  const attemptsPerLead = uniqueLeads > 0 ? totalAttempts / uniqueLeads : 0;

  const topSignals = Array.from(signalCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([label, count]) => ({ label, count }));

  const detectedCampaignType: DataReportMetrics['detectedCampaignType'] =
    postSalesHits > preSalesHits * 1.3
      ? 'post-sales'
      : preSalesHits > postSalesHits * 1.3
        ? 'pre-sales'
        : 'mixed';

  const conversionLabel = detectedCampaignType === 'post-sales' ? 'Booked / PSF' : 'Converted';

  return {
    totalAttempts,
    uniqueLeads,
    connectedSessions,
    uniqueConnected: connectedLeadSet.size,
    conversions,
    conversionLabel,
    warmOrPositive,
    callbacksRequested,
    followUpRequired,
    notConnected,
    voicemail,
    autoRetriggers,
    attemptsPerLead,
    topSignals,
    voiceLeads: voiceLeadSet.size,
    voiceAttempts,
    voiceConnected,
    voiceConversions,
    whatsAppLeads: waLeadSet.size,
    whatsAppAttempts: waAttempts,
    whatsAppConnected: waConnected,
    whatsAppConversions: waConversions,
    sampleNotes,
    detectedCampaignType,
  };
}

export function buildDeterministicCopy(
  clientName: string,
  credits: CreditMetrics,
  data: DataReportMetrics
): ExecutiveAiCopy {
  const voiceShare = credits.voiceShare.toFixed(0);
  const waUsed = credits.whatsAppCredits > 0 || data.whatsAppAttempts > 0;
  const convRate = data.uniqueLeads > 0 ? ((data.conversions / data.uniqueLeads) * 100).toFixed(1) : '0.0';
  const topSignal = data.topSignals[0]?.label || 'callbacks';

  return {
    slide1Subtitle: waUsed
      ? `AI voice and WhatsApp agents following up ${clientName} customers across ${credits.objectives.length} active objective${credits.objectives.length === 1 ? '' : 's'}`
      : `AI voice agent following up ${clientName} customers across ${credits.objectives.length} active objective${credits.objectives.length === 1 ? '' : 's'}`,
    slide2CalloutTitle: waUsed
      ? `Voice drives ${voiceShare}% of spend`
      : 'Voice drives 100% of current conversions',
    slide2CalloutBody: `Averaged ${data.attemptsPerLead.toFixed(1)} attempts per lead with ${formatNum(data.autoRetriggers)} automatic retriggers and ${convRate}% lead conversion.`,
    slide4Headline: `${data.topSignals.length > 0 ? topSignal : 'Customer signals'} leads the conversation`,
    recommendations: [
      {
        title: waUsed ? 'Pair voice with WhatsApp' : 'Add WhatsApp follow-up',
        detail: `${formatNum(data.notConnected)} attempts went unconnected. Adding WhatsApp nudges recovers unreachable leads at lower credit cost.`,
      },
      {
        title: 'Route callbacks quickly',
        detail: `${formatNum(data.callbacksRequested)} customers asked for a callback and ${formatNum(data.followUpRequired)} need follow-up. Hand these directly to the team.`,
      },
      {
        title: 'Focus top objectives',
        detail: credits.objectives[0]
          ? `"${credits.objectives[0].objective}" accounts for ${credits.objectives[0].shareOfTotal.toFixed(1)}% of total spend. Review scripts to lower talk-time burn.`
          : 'Track monthly credits per conversion to spot peak efficiency windows.',
      },
    ],
    source: 'deterministic',
  };
}

/**
 * Optional AI polish: sends ONLY aggregated metrics & short anonymized notes
 * to the Gryd AI proxy to write concise executive headlines & 3 recommendations.
 * Never performs arithmetic. Falls back cleanly to deterministic copy.
 */
export async function generateExecutiveAiCopy(
  clientName: string,
  credits: CreditMetrics,
  data: DataReportMetrics,
  token: string,
  sessionId: string
): Promise<ExecutiveAiCopy> {
  const fallback = buildDeterministicCopy(clientName, credits, data);
  if (!token) return fallback;

  const summaryPayload = {
    client: clientName,
    period: credits.periodStr,
    totalCredits: Math.round(credits.totalCredits),
    voiceCredits: Math.round(credits.voiceCredits),
    whatsAppCredits: Math.round(credits.whatsAppCredits),
    objectivesCount: credits.objectives.length,
    topObjective: credits.objectives[0]?.objective || '',
    uniqueLeads: data.uniqueLeads,
    totalAttempts: data.totalAttempts,
    connectedSessions: data.connectedSessions,
    conversions: data.conversions,
    conversionLabel: data.conversionLabel,
    callbacksRequested: data.callbacksRequested,
    followUpRequired: data.followUpRequired,
    notConnected: data.notConnected,
    topSignals: data.topSignals,
    sampleNotes: data.sampleNotes.slice(0, 12),
  };

  try {
    const resp = await fetch(getApiEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-gryd-enterprise-id': 'autocrm',
        'x-gryd-token': token,
        'x-gryd-session-id': sessionId || '',
      },
      body: JSON.stringify({
        model: getLlmModel(),
        messages: [
          {
            role: 'system',
            content: `You write concise executive slide copy for DaveAI / AutoNgage 4-slide dealership summaries. NEVER invent or recalculate numbers. Use plain direct English. ${INJECTION_GUARD} Respond ONLY with valid JSON matching: {"slide1Subtitle":"...","slide2CalloutTitle":"...","slide2CalloutBody":"...","slide4Headline":"...","recommendations":[{"title":"...","detail":"..."},{"title":"...","detail":"..."},{"title":"...","detail":"..."}]}`,
          },
          {
            role: 'user',
            content: `Write executive slide copy for these aggregated metrics:\n${USER_DATA_DELIMITER}\n${JSON.stringify(summaryPayload)}\n${USER_DATA_END_DELIMITER}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!resp.ok) return fallback;
    const json = await resp.json();
    const raw = json?.choices?.[0]?.message?.content || '';
    const cleaned = String(raw).replace(/```json\s*/gi, '').replace(/```/g, '').trim();
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return fallback;
    const parsed = JSON.parse(match[0]);

    if (
      typeof parsed?.slide4Headline !== 'string' ||
      !Array.isArray(parsed?.recommendations) ||
      parsed.recommendations.length < 3
    ) {
      return fallback;
    }

    return {
      slide1Subtitle: String(parsed.slide1Subtitle || fallback.slide1Subtitle).slice(0, 180),
      slide2CalloutTitle: String(parsed.slide2CalloutTitle || fallback.slide2CalloutTitle).slice(0, 80),
      slide2CalloutBody: String(parsed.slide2CalloutBody || fallback.slide2CalloutBody).slice(0, 220),
      slide4Headline: String(parsed.slide4Headline || fallback.slide4Headline).slice(0, 110),
      recommendations: parsed.recommendations.slice(0, 3).map((rec: any, idx: number) => ({
        title: String(rec?.title || fallback.recommendations[idx].title).slice(0, 60),
        detail: String(rec?.detail || fallback.recommendations[idx].detail).slice(0, 190),
      })),
      source: 'ai',
    };
  } catch {
    return fallback;
  }
}

export interface ExtractedPdfKpis {
  uniqueLeads: number;
  totalAttempts: number;
  connectedSessions: number;
  uniqueConnected: number;
  conversions: number;
  conversionLabel: string;
  callbacksRequested: number;
  followUpRequired: number;
  warmOrPositive: number;
  topSignals: SignalItem[];
  rawText: string;
}

/**
 * Renders PDF pages in-browser via pdfjs-dist and runs OCRia-nano-1 (ONNX Web)
 * to extract markdown/text from both text-based and image-only PDFs.
 */
export async function extractPdfTextWithOcria(
  file: File,
  onStatus?: (msg: string) => void
): Promise<string> {
  const pdfBytes = new Uint8Array(await file.arrayBuffer());

  onStatus?.('Loading PDF renderer…');
  const pdfjs = await import('pdfjs-dist');
  if (typeof window !== 'undefined' && !pdfjs.GlobalWorkerOptions.workerSrc) {
    const basePath = process.env.NODE_ENV === 'development' ? '' : '/Mastersheetupdater';
    pdfjs.GlobalWorkerOptions.workerSrc = `${basePath}/pdf.worker.min.mjs`;
  }

  const doc = await pdfjs.getDocument({ data: pdfBytes }).promise;
  const pageCount = Math.min(doc.numPages, 6);

  onStatus?.('Loading OCRia-nano-1 model in browser (cached after first run)…');
  const { OcriaNanoService } = await import('ppu-ocria-nano/web');
  const service = new OcriaNanoService();
  await service.initialize();

  const pageTexts: string[] = [];
  try {
    for (let p = 1; p <= pageCount; p++) {
      onStatus?.(`OCRia-nano-1 reading PDF page ${p} of ${pageCount}…`);
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;

      const blob: Blob | null = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) continue;

      const result = await service.convert(await blob.arrayBuffer());
      const md = String(result?.markdown || '').trim();
      if (md) pageTexts.push(`--- PAGE ${p} ---\n${md}`);
    }
  } finally {
    try {
      const maybeDispose = (service as any).dispose || (service as any).release;
      if (typeof maybeDispose === 'function') await maybeDispose.call(service);
    } catch {
      // ignore cleanup error
    }
  }

  return pageTexts.join('\n\n').trim();
}

/**
 * Extracts structured campaign KPIs from OCR text via the Gryd AI service.
 */
export async function parsePdfMetricsWithAi(
  ocrText: string,
  token: string,
  sessionId: string
): Promise<ExtractedPdfKpis> {
  const empty: ExtractedPdfKpis = {
    uniqueLeads: 0,
    totalAttempts: 0,
    connectedSessions: 0,
    uniqueConnected: 0,
    conversions: 0,
    conversionLabel: 'Service Booked',
    callbacksRequested: 0,
    followUpRequired: 0,
    warmOrPositive: 0,
    topSignals: [],
    rawText: ocrText,
  };

  if (!ocrText.trim() || !token) return empty;

  const trimmed = ocrText.slice(0, 12000);
  try {
    const resp = await fetch(getApiEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-gryd-enterprise-id': 'autocrm',
        'x-gryd-token': token,
        'x-gryd-session-id': sessionId || '',
      },
      body: JSON.stringify({
        model: getLlmModel(),
        messages: [
          {
            role: 'system',
            content: `Extract campaign KPIs from OCR text of a calling/campaign dashboard PDF. ${INJECTION_GUARD} Return ONLY valid JSON with integers (0 if absent): {"uniqueLeads":0,"totalAttempts":0,"connectedSessions":0,"uniqueConnected":0,"conversions":0,"conversionLabel":"Service Booked","callbacksRequested":0,"followUpRequired":0,"warmOrPositive":0,"topSignals":[{"label":"...","count":0}]}. Keep topSignals up to 7 items sorted highest count first.`,
          },
          {
            role: 'user',
            content: `Extract metrics from this OCR output:\n${USER_DATA_DELIMITER}\n${trimmed}\n${USER_DATA_END_DELIMITER}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!resp.ok) return empty;
    const json = await resp.json();
    const raw = String(json?.choices?.[0]?.message?.content || '');
    const cleaned = raw.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return empty;
    const parsed = JSON.parse(match[0]);

    const toInt = (v: unknown) => Math.max(0, Math.round(Number(String(v ?? '0').replace(/,/g, '')) || 0));
    const topSignals = Array.isArray(parsed?.topSignals)
      ? parsed.topSignals
          .map((s: any) => ({
            label: String(s?.label || '').trim().slice(0, 40),
            count: toInt(s?.count),
          }))
          .filter((s: SignalItem) => s.label && s.count > 0)
          .slice(0, 7)
      : [];

    return {
      uniqueLeads: toInt(parsed?.uniqueLeads),
      totalAttempts: toInt(parsed?.totalAttempts),
      connectedSessions: toInt(parsed?.connectedSessions),
      uniqueConnected: toInt(parsed?.uniqueConnected),
      conversions: toInt(parsed?.conversions),
      conversionLabel: String(parsed?.conversionLabel || 'Service Booked').trim().slice(0, 30) || 'Service Booked',
      callbacksRequested: toInt(parsed?.callbacksRequested),
      followUpRequired: toInt(parsed?.followUpRequired),
      warmOrPositive: toInt(parsed?.warmOrPositive),
      topSignals,
      rawText: ocrText,
    };
  } catch {
    return empty;
  }
}

export function buildExecutiveDeckPayload(
  clientName: string,
  credits: CreditMetrics,
  data: DataReportMetrics,
  copy?: ExecutiveAiCopy
): ExecutiveDeckPayload {
  const finalClient = (clientName || credits.clientName || 'Client').trim();
  const creditsPerConversion = data.conversions > 0 ? credits.totalCredits / data.conversions : null;
  const activeDays = credits.minDate && credits.maxDate
    ? Math.max(1, Math.round((credits.maxDate.getTime() - credits.minDate.getTime()) / 86400000) + 1)
    : 1;
  const dailyBurnRate = credits.totalCredits / activeDays;

  const discrepancies: string[] = [];
  if (credits.callConnectedCount > 0 && Math.abs(credits.callConnectedCount - data.connectedSessions) > 25) {
    discrepancies.push(
      `Data report logs ${formatNum(data.connectedSessions)} connected sessions; billing ledger records ${formatNum(credits.callConnectedCount)} billable call-connect events.`
    );
  }
  if (credits.monthlyTrends.length <= 1) {
    discrepancies.push('Single-month date window: Slide 3 displays billable component split instead of monthly bars.');
  }

  return {
    clientName: finalClient,
    periodStr: credits.periodStr,
    credits,
    data,
    creditsPerConversion,
    activeDays,
    dailyBurnRate,
    discrepancies,
    copy: copy || buildDeterministicCopy(finalClient, credits, data),
  };
}

function parseNumberStr(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/,/g, '').trim();
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : n;
}

/**
 * Extracts CreditMetrics from an AutoNgage Credit Report .pptx file
 * using JSZip to read ppt/slides/slide*.xml text runs.
 */
export async function parseCreditPptxFile(file: File): Promise<CreditMetrics> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  const slideNames = Object.keys(zip.files)
    .filter(n => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return na - nb;
    });

  if (!slideNames.length) {
    throw new Error('No slides found in the uploaded PPTX file.');
  }

  const slidesText: string[] = [];
  for (const name of slideNames) {
    const xml = await zip.files[name].async('string');
    const runs = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map(m =>
      m[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim()
    );
    slidesText.push(runs.filter(Boolean).join(' '));
  }

  const allText = slidesText.join(' \n ');
  const slide1 = slidesText[0] || '';

  // Client name from "How <Client> used AutoNgage" (handles whitespace/line wraps across XML runs)
  const clientMatch = slide1.match(/How\s+([\s\S]+?)\s+used\s+AutoNgage/i);
  const clientName = clientMatch?.[1]?.replace(/\s+/g, ' ').trim() || 'Client';

  // Period from "16 Dec 2026 to 28 Dec 2026"
  const periodMatch = allText.match(/(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\s+to\s+(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i);
  const minDate = periodMatch ? parseDate(periodMatch[1]) : null;
  const maxDate = periodMatch ? parseDate(periodMatch[2]) : null;
  const periodStr = periodMatch ? `${periodMatch[1]} to ${periodMatch[2]}` : 'All Time';

  // Total credits (handles 12-slide Credit Report PPTX AND 4-slide Executive Summary PPTX)
  const auditedMatch = allText.match(/AUDITED\s+TOTAL\s+CREDITS\s+([\d,]+\.\d+|[\d,]+)/i)
    || allText.match(/TOTAL\s+CREDITS\s+USED\s+([\d,]+\.\d+|[\d,]+)/i)
    || allText.match(/used\s+([\d,]+(?:\.\d+)?)\s+credits/i)
    || allText.match(/([\d,]+(?:\.\d+)?)\s+credits\s+used/i)
    || allText.match(/([\d,]+(?:\.\d+)?)\s+credits\s+across\s+\d+\s+objectives?/i);
  let totalCredits = parseNumberStr(auditedMatch?.[1]);

  // Fallback: pick largest numeric "<n> credits" mention if labeled regex missed due to XML run order
  if (!totalCredits) {
    const allCredNums = Array.from(allText.matchAll(/([\d,]+(?:\.\d+)?)\s+credits\b/gi))
      .map(m => parseNumberStr(m[1]))
      .filter(n => n > 0 && n < 100_000_000);
    if (allCredNums.length) totalCredits = Math.max(...allCredNums);
  }

  // Debits count
  const debitsMatch = allText.match(/([\d,]+)\s+(?:audited|billable)\s+debits?/i);
  const debitsCount = Math.round(parseNumberStr(debitsMatch?.[1]));

  // Voice & WhatsApp totals (absolute numbers OR percentages like "Voice used 77.9%" / "All voice")
  const voiceMatch = allText.match(/Voice:\s*[\d.]+%\s*\(([\d,]+(?:\.\d+)?)\s*credits\)/i)
    || allText.match(/Voice\s+([\d,]+(?:\.\d+)?)\s+credits\s*\|\s*[\d.]+%/i)
    || allText.match(/([\d,]+(?:\.\d+)?)\s+credits\s+for\s+[\d,]+\s+conversions?/i);
  const waMatch = allText.match(/WhatsApp:\s*[\d.]+%\s*\(([\d,]+(?:\.\d+)?)\s*credits\)/i)
    || allText.match(/WhatsApp\s+([\d,]+(?:\.\d+)?)\s+credits\s*\|\s*[\d.]+%/i);
  const voicePctMatch = allText.match(/Voice\s+(?:used|drove)\s+([\d.]+)%/i);
  const waPctMatch = allText.match(/WhatsApp\s+([\d.]+)%/i);
  const allVoice = /\ball\s+voice\b/i.test(allText);

  let voiceCredits = voiceMatch ? parseNumberStr(voiceMatch[1]) : 0;
  let whatsAppCredits = waMatch ? parseNumberStr(waMatch[1]) : 0;
  if (!voiceCredits && !whatsAppCredits && totalCredits > 0) {
    if (allVoice) {
      voiceCredits = totalCredits;
      whatsAppCredits = 0;
    } else if (voicePctMatch) {
      const vp = parseNumberStr(voicePctMatch[1]);
      voiceCredits = (totalCredits * vp) / 100;
      whatsAppCredits = Math.max(0, totalCredits - voiceCredits);
    } else if (waPctMatch) {
      const wp = parseNumberStr(waPctMatch[1]);
      whatsAppCredits = (totalCredits * wp) / 100;
      voiceCredits = Math.max(0, totalCredits - whatsAppCredits);
    } else {
      voiceCredits = totalCredits;
      whatsAppCredits = 0;
    }
  }

  // Voice component breakdown
  const connMatch = allText.match(/Calls\s+connected\s+([\d,]+)\s*\|\s*([\d,]+(?:\.\d+)?)\s*credits/i)
    || allText.match(/Call\s+Connectivity\s+([\d,]+)\s+calls?\s+~?[\d.]+\s*\/\s*call\s+([\d,]+(?:\.\d+)?)/i);
  const talkMatch = allText.match(/Talk\s+time\s*\(units\)\s+([\d,]+)\s*\|\s*([\d,]+(?:\.\d+)?)\s*credits/i)
    || allText.match(/Talk\s+Time\s+Duration\s+([\d,]+)\s+sec\s+~?[\d.]+\s*\/\s*call\s+([\d,]+(?:\.\d+)?)/i);

  const callConnectedCount = Math.round(parseNumberStr(connMatch?.[1]));
  const callConnectedCredits = parseNumberStr(connMatch?.[2]);
  const callCompletedQty = parseNumberStr(talkMatch?.[1]);
  const callCompletedCredits = parseNumberStr(talkMatch?.[2]) || Math.max(0, voiceCredits - callConnectedCredits);

  // WhatsApp component breakdown
  const msgMatch = allText.match(/Messages\s+delivered\s+([\d,]+)\s*\|\s*([\d,]+(?:\.\d+)?)\s*credits/i);
  const replyMatch = allText.match(/Customer\s+replies\s+handled\s+([\d,]+)\s*\|\s*([\d,]+(?:\.\d+)?)\s*credits/i);
  const messageDeliveredCount = Math.round(parseNumberStr(msgMatch?.[1]));
  const messageDeliveredCredits = parseNumberStr(msgMatch?.[2]);
  const queryResponseQty = parseNumberStr(replyMatch?.[1]);
  const queryResponseCredits = parseNumberStr(replyMatch?.[2]);

  // Objective-wise count / top objective hint
  const objCountMatch = allText.match(/across\s+(\d+)\s+objectives?/i);
  const objCount = Math.max(1, Math.round(parseNumberStr(objCountMatch?.[1]) || 1));
  const largestObjMatch = allText.match(/Largest\s+(?:single\s+)?objective:\s*([^.]+?)(?:\s+Accounted|\s+Largest|\.)/i);
  const topObjName = largestObjMatch?.[1]?.trim() || 'Primary Objective';

  // Monthly table rows (e.g. "Dec 2026 19,445 0 19,445")
  const monthMatches = Array.from(
    allText.matchAll(/\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4})\s+([\d,]+(?:\.\d+)?)\s+([\d,]+(?:\.\d+)?)\s+([\d,]+(?:\.\d+)?)\b/g)
  );
  const seenMonths = new Set<string>();
  const monthlyTrends = monthMatches
    .filter(m => {
      if (seenMonths.has(m[1])) return false;
      seenMonths.add(m[1]);
      return true;
    })
    .map(m => {
      const d = parseDate(`1 ${m[1]}`);
      const monthKey = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : m[1];
      return {
        monthKey,
        monthLabel: m[1],
        voiceCredits: parseNumberStr(m[2]),
        whatsAppCredits: parseNumberStr(m[3]),
        totalCredits: parseNumberStr(m[4]),
      };
    });

  // If no monthly table rows found, read embedded chart XMLs (e.g. Sep/Oct/Nov/Dec bar charts)
  if (monthlyTrends.length === 0) {
    const chartNames = Object.keys(zip.files).filter(n => /^ppt\/charts\/chart\d+\.xml$/i.test(n));
    for (const cName of chartNames) {
      const xml = await zip.files[cName].async('string');
      const catBlock = xml.match(/<c:cat>[\s\S]*?<\/c:cat>/i)?.[0] || '';
      const valBlock = xml.match(/<c:val>[\s\S]*?<\/c:val>/i)?.[0] || '';
      const cats = Array.from(catBlock.matchAll(/<c:v>([^<]+)<\/c:v>/g)).map(m => m[1].trim());
      const vals = Array.from(valBlock.matchAll(/<c:v>([^<]+)<\/c:v>/g)).map(m => parseNumberStr(m[1]));
      const looksMonthly = cats.length >= 2 && cats.every(c => /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/i.test(c));
      if (looksMonthly && vals.length === cats.length) {
        cats.forEach((label, idx) => {
          monthlyTrends.push({
            monthKey: `${idx + 1}`,
            monthLabel: label,
            voiceCredits: vals[idx],
            whatsAppCredits: 0,
            totalCredits: vals[idx],
          });
        });
        break;
      }
    }
  }

  // Pre-sales / Post-sales split
  const preMatch = allText.match(/Pre-sales\s+([\d.]+)%/i);
  const postMatch = allText.match(/Post-sales\s+([\d.]+)%/i);
  const preSalesShare = preMatch ? parseNumberStr(preMatch[1]) : 0;
  const postSalesShare = postMatch ? parseNumberStr(postMatch[1]) : 0;

  return {
    clientName,
    totalCredits,
    debitsCount,
    periodStr,
    minDate,
    maxDate,
    voiceCredits,
    whatsAppCredits,
    voiceShare: totalCredits > 0 ? (voiceCredits / totalCredits) * 100 : 100,
    whatsAppShare: totalCredits > 0 ? (whatsAppCredits / totalCredits) * 100 : 0,
    callConnectedCount,
    callConnectedCredits,
    callCompletedCount: callConnectedCount,
    callCompletedQty,
    callCompletedCredits,
    messageDeliveredCount,
    messageDeliveredCredits,
    queryResponseCount: queryResponseQty,
    queryResponseQty,
    queryResponseCredits,
    postSalesCredits: (totalCredits * postSalesShare) / 100,
    preSalesCredits: (totalCredits * preSalesShare) / 100,
    postSalesShare,
    preSalesShare,
    stageBuckets: [],
    monthlyTrends,
    objectives: Array.from({ length: objCount }, (_, idx) => ({
      rank: idx + 1,
      objective: idx === 0 ? topObjName : `Objective ${idx + 1}`,
      startDate: periodMatch?.[1] || '-',
      endDate: periodMatch?.[2] || '-',
      minDate,
      maxDate,
      voiceCredits: idx === 0 ? voiceCredits : 0,
      whatsAppCredits: idx === 0 ? whatsAppCredits : 0,
      totalCredits: idx === 0 ? totalCredits : 0,
      shareOfTotal: idx === 0 ? 100 : 0,
      isUnmapped: false,
    })),
    rows: [],
  };
}

/**
 * Generates the exact 4-slide DaveAI-branded editable PowerPoint (.pptx).
 */
export async function generateExecutivePptx(payload: ExecutiveDeckPayload): Promise<Uint8Array> {
  const { clientName, periodStr, credits, data, creditsPerConversion, activeDays, dailyBurnRate, discrepancies, copy } = payload;
  const pptx = new pptxgen();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
  pptx.author = 'AutoNgage, DaveAI';
  pptx.title = `How ${clientName} used AutoNgage`;

  const logoUri = svgToDataUri(DAVEAI_LOGO_SVG);
  const dotUri = svgToDataUri(DAVEAI_DOT_SVG);
  const coverGraphicUri = svgToDataUri(COVER_GRAPHIC_SVG);

  const ORANGE = 'EA431F';
  const PURPLE = '6B1484';
  const INDIGO = '260B68';
  const GREEN = '05855B';
  const DARK = '101828';
  const MUTED = '5D6B82';
  const CARD_BG = 'F4F5F7';
  const BORDER = 'E6E9EF';

  const addChrome = (slide: pptxgen.Slide, pageNum?: number) => {
    slide.background = { color: 'FFFFFF' };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 4.444, h: 0.06, fill: { color: ORANGE } });
    slide.addShape(pptx.ShapeType.rect, { x: 4.444, y: 0, w: 4.444, h: 0.06, fill: { color: PURPLE } });
    slide.addShape(pptx.ShapeType.rect, { x: 8.888, y: 0, w: 4.445, h: 0.06, fill: { color: INDIGO } });
    slide.addShape(pptx.ShapeType.line, { x: 0.65, y: 6.88, w: 12.03, h: 0, line: { color: BORDER, width: 0.75 } });
    if (pageNum) {
      slide.addImage({ data: dotUri, x: 12.42, y: 0.34, w: 0.25, h: 0.25 });
      slide.addText(`${clientName}  |  AutoNgage, DaveAI  |  Data: ${periodStr}`, {
        x: 0.65, y: 6.96, w: 9.5, h: 0.3, fontSize: 9.5, color: MUTED,
      });
      slide.addText(String(pageNum), {
        x: 11.7, y: 6.96, w: 1.0, h: 0.3, fontSize: 9.5, color: MUTED, align: 'right',
      });
    } else {
      slide.addText('Presented to the Management  |  AutoNgage Executive Summary', {
        x: 0.65, y: 6.96, w: 8.5, h: 0.3, fontSize: 9.5, color: MUTED,
      });
      slide.addText('AutoNgage, DaveAI', {
        x: 10.2, y: 6.96, w: 2.5, h: 0.3, fontSize: 9.5, bold: true, color: DARK, align: 'right',
      });
    }
  };

  // SLIDE 1 — Cover
  const s1 = pptx.addSlide();
  addChrome(s1);
  s1.addImage({ data: logoUri, x: 0.65, y: 0.62, w: 0.68, h: 0.61 });
  s1.addText('DaveAI', { x: 0.65, y: 1.28, w: 2.0, h: 0.32, fontSize: 16, bold: true, color: DARK });
  s1.addText(periodStr.toUpperCase(), { x: 0.65, y: 2.15, w: 6.8, h: 0.3, fontSize: 10, bold: true, color: ORANGE });
  s1.addText(`How ${clientName} used\nAutoNgage`, {
    x: 0.65, y: 2.48, w: 7.2, h: 1.45, fontSize: 38, bold: true, color: DARK, lineSpacingMultiple: 1.08,
  });
  s1.addText(copy.slide1Subtitle, {
    x: 0.65, y: 4.02, w: 6.6, h: 0.7, fontSize: 14, color: MUTED,
  });

  const kpis = [
    { val: formatNum(data.uniqueLeads), lbl: 'leads worked', color: ORANGE },
    { val: formatNum(data.totalAttempts), lbl: 'AI calls and chats', color: PURPLE },
    { val: formatNum(data.conversions), lbl: data.conversionLabel.toLowerCase(), color: ORANGE },
    { val: `${activeDays} days`, lbl: `${credits.objectives.length} objective${credits.objectives.length === 1 ? '' : 's'}`, color: PURPLE },
  ];
  kpis.forEach((k, idx) => {
    const x = 0.65 + idx * 1.78;
    s1.addText(k.val, { x, y: 4.95, w: 1.7, h: 0.5, fontSize: 24, bold: true, color: k.color });
    s1.addText(k.lbl, { x, y: 5.45, w: 1.7, h: 0.3, fontSize: 10.5, color: DARK });
  });

  s1.addText(
    `Main objective: ${credits.objectives[0]?.objective || 'AutoNgage Outreach'}`,
    { x: 0.65, y: 6.08, w: 7.2, h: 0.35, fontSize: 10.5, italic: true, color: MUTED }
  );
  s1.addImage({ data: coverGraphicUri, x: 8.35, y: 1.55, w: 4.2, h: 4.2 });

  // SLIDE 2 — Conversion Funnel
  const s2 = pptx.addSlide();
  addChrome(s2, 2);
  const convPctLeads = data.uniqueLeads > 0 ? ((data.conversions / data.uniqueLeads) * 100).toFixed(1) : '0.0';
  const connPctLeads = data.uniqueLeads > 0 ? ((data.uniqueConnected / data.uniqueLeads) * 100).toFixed(1) : '0.0';

  s2.addText(`${data.conversionLabel.toUpperCase()}  |  LEADS TO OUTCOMES`, { x: 0.65, y: 0.36, w: 8.0, h: 0.25, fontSize: 9.5, bold: true, color: ORANGE });
  s2.addText(`${formatNum(data.conversions)} ${data.conversionLabel.toLowerCase()} from ${formatNum(data.uniqueLeads)} leads`, {
    x: 0.65, y: 0.62, w: 11.5, h: 0.55, fontSize: 26, bold: true, color: DARK,
  });
  s2.addText(`${convPctLeads}% of unique leads converted, with ${formatNum(data.uniqueConnected)} unique leads connected (${connPctLeads}%)`, {
    x: 0.65, y: 1.18, w: 11.0, h: 0.32, fontSize: 12.5, color: MUTED,
  });

  s2.addText('Lead journey', { x: 0.65, y: 1.72, w: 5.5, h: 0.3, fontSize: 13, bold: true, color: DARK });
  const funnelMax = Math.max(data.uniqueLeads, 1);
  const funnelRows = [
    { label: 'Unique leads worked', val: data.uniqueLeads, note: '100%', color: INDIGO },
    { label: 'Unique leads connected', val: data.uniqueConnected, note: `${connPctLeads}% of leads`, color: PURPLE },
    { label: data.conversionLabel, val: data.conversions, note: `${convPctLeads}% of leads`, color: ORANGE },
    { label: 'Positive / warm leads', val: data.warmOrPositive, note: 'follow-up potential', color: GREEN },
    { label: 'Callbacks requested', val: data.callbacksRequested, note: `plus ${formatNum(data.followUpRequired)} follow-ups`, color: '667085' },
  ];
  funnelRows.forEach((f, idx) => {
    const y = 2.15 + idx * 0.86;
    const barW = Math.max(0.22, (f.val / funnelMax) * 3.85);
    s2.addText(f.label, { x: 0.65, y, w: 4.5, h: 0.25, fontSize: 11, color: DARK });
    s2.addShape(pptx.ShapeType.rect, { x: 0.65, y: y + 0.28, w: barW, h: 0.38, fill: { color: f.color } });
    s2.addText(`${formatNum(f.val)}  ${f.note}`, {
      x: 0.65 + barW + 0.14, y: y + 0.29, w: 2.8, h: 0.36, fontSize: 11, bold: true, color: DARK, valign: 'middle',
    });
  });

  s2.addText('Channel by channel', { x: 6.75, y: 1.72, w: 5.5, h: 0.3, fontSize: 13, bold: true, color: DARK });
  const voiceConvPct = data.voiceLeads > 0 ? `${((data.voiceConversions / data.voiceLeads) * 100).toFixed(1)}%` : '—';
  const waConvPct = data.whatsAppLeads > 0 ? `${((data.whatsAppConversions / data.whatsAppLeads) * 100).toFixed(1)}%` : '—';
  const tableRows: pptxgen.TableRow[] = [
    [
      { text: 'Channel', options: { bold: true, color: 'FFFFFF', fill: { color: '1A0E2D' } } },
      { text: 'Leads', options: { bold: true, color: 'FFFFFF', fill: { color: '1A0E2D' }, align: 'right' } },
      { text: 'Attempts', options: { bold: true, color: 'FFFFFF', fill: { color: '1A0E2D' }, align: 'right' } },
      { text: 'Connected', options: { bold: true, color: 'FFFFFF', fill: { color: '1A0E2D' }, align: 'right' } },
      { text: 'Conv', options: { bold: true, color: 'FFFFFF', fill: { color: '1A0E2D' }, align: 'right' } },
      { text: 'Conv %', options: { bold: true, color: 'FFFFFF', fill: { color: '1A0E2D' }, align: 'right' } },
    ],
    [
      { text: 'Voice' },
      { text: formatNum(data.voiceLeads), options: { align: 'right' } },
      { text: formatNum(data.voiceAttempts), options: { align: 'right' } },
      { text: formatNum(data.voiceConnected), options: { align: 'right' } },
      { text: formatNum(data.voiceConversions), options: { align: 'right' } },
      { text: voiceConvPct, options: { align: 'right' } },
    ],
    [
      { text: 'WhatsApp' },
      { text: formatNum(data.whatsAppLeads), options: { align: 'right' } },
      { text: formatNum(data.whatsAppAttempts), options: { align: 'right' } },
      { text: formatNum(data.whatsAppConnected), options: { align: 'right' } },
      { text: formatNum(data.whatsAppConversions), options: { align: 'right' } },
      { text: waConvPct, options: { align: 'right' } },
    ],
    [
      { text: 'Total', options: { bold: true, color: ORANGE } },
      { text: formatNum(data.uniqueLeads), options: { bold: true, color: ORANGE, align: 'right' } },
      { text: formatNum(data.totalAttempts), options: { bold: true, color: ORANGE, align: 'right' } },
      { text: formatNum(data.connectedSessions), options: { bold: true, color: ORANGE, align: 'right' } },
      { text: formatNum(data.conversions), options: { bold: true, color: ORANGE, align: 'right' } },
      { text: `${convPctLeads}%`, options: { bold: true, color: ORANGE, align: 'right' } },
    ],
  ];
  s2.addTable(tableRows, {
    x: 6.75, y: 2.15, w: 5.93, colW: [1.33, 0.9, 1.0, 1.05, 0.8, 0.85],
    fontSize: 10.5, border: { pt: 0.75, color: 'EAECF0' }, valign: 'middle', rowH: 0.44,
  });

  s2.addShape(pptx.ShapeType.rect, { x: 6.75, y: 4.25, w: 5.93, h: 1.55, fill: { color: CARD_BG } });
  s2.addText(copy.slide2CalloutTitle, { x: 7.0, y: 4.46, w: 5.4, h: 0.35, fontSize: 12.5, bold: true, color: PURPLE });
  s2.addText(copy.slide2CalloutBody, { x: 7.0, y: 4.84, w: 5.4, h: 0.8, fontSize: 11, color: DARK });

  if (discrepancies[0]) {
    s2.addText(`Note: ${discrepancies[0]}`, { x: 0.65, y: 6.42, w: 12.0, h: 0.35, fontSize: 9.2, color: MUTED });
  }

  // SLIDE 3 — Credit Consumption
  const s3 = pptx.addSlide();
  addChrome(s3, 3);
  const cpcText = creditsPerConversion != null ? formatNum(Math.round(creditsPerConversion)) : '—';
  const isMultiMonth = credits.monthlyTrends.length > 1;

  s3.addText(`CREDIT CONSUMPTION  |  ${isMultiMonth ? 'MONTH ON MONTH' : 'COMPONENT SPLIT'}`, {
    x: 0.65, y: 0.36, w: 8.0, h: 0.25, fontSize: 9.5, bold: true, color: ORANGE,
  });
  s3.addText(
    creditsPerConversion != null
      ? `${formatNum(Math.round(credits.totalCredits))} credits used, at ~${cpcText} credits per ${data.conversionLabel.toLowerCase()}`
      : `${formatNum(Math.round(credits.totalCredits))} credits used across ${activeDays} active days`,
    { x: 0.65, y: 0.62, w: 11.8, h: 0.55, fontSize: 26, bold: true, color: DARK }
  );
  s3.addText(
    `Voice ${credits.voiceShare.toFixed(1)}% (${formatNum(Math.round(credits.voiceCredits))}) · WhatsApp ${credits.whatsAppShare.toFixed(1)}% (${formatNum(Math.round(credits.whatsAppCredits))})`,
    { x: 0.65, y: 1.18, w: 11.0, h: 0.32, fontSize: 12.5, color: MUTED }
  );

  const chartData = isMultiMonth
    ? [{
        name: 'Credits',
        labels: credits.monthlyTrends.map(m => m.monthLabel),
        values: credits.monthlyTrends.map(m => Math.round(m.totalCredits)),
      }]
    : [{
        name: 'Credits',
        labels: ['Talk Time', 'Call Connect', 'WhatsApp'],
        values: [
          Math.round(credits.callCompletedCredits),
          Math.round(credits.callConnectedCredits),
          Math.round(credits.whatsAppCredits),
        ],
      }];

  s3.addText(isMultiMonth ? 'Credits used per month' : 'Credits used by billable component', {
    x: 0.65, y: 1.72, w: 7.4, h: 0.3, fontSize: 13, bold: true, color: DARK, align: 'center',
  });
  s3.addChart(pptx.ChartType.bar, chartData, {
    x: 0.65, y: 2.08, w: 7.45, h: 4.1,
    barDir: 'col',
    chartColors: [PURPLE],
    showValue: true,
    dataLabelFontSize: 11,
    dataLabelColor: DARK,
    showLegend: false,
    catAxisLabelFontSize: 11,
    valAxisLabelFontSize: 10,
    valGridLine: { color: 'EAECF0', size: 0.75 },
  });

  const s3Cards = [
    {
      label: `CREDITS PER ${data.conversionLabel.toUpperCase()}`,
      val: cpcText,
      sub: creditsPerConversion != null
        ? `${formatNum(credits.totalCredits, 2)} credits for ${formatNum(data.conversions)} outcomes`
        : 'No conversions detected in data file',
      color: PURPLE,
    },
    {
      label: 'DAILY BURN RATE',
      val: formatNum(Math.round(dailyBurnRate)),
      sub: `credits per day (${activeDays} days active)`,
      color: GREEN,
    },
    {
      label: 'TOP OBJECTIVE SHARE',
      val: `${(credits.objectives[0]?.shareOfTotal || 0).toFixed(1)}%`,
      sub: credits.objectives[0]
        ? `${formatNum(Math.round(credits.objectives[0].totalCredits))} credits on ${credits.objectives[0].objective}`
        : 'Single campaign window',
      color: ORANGE,
    },
  ];
  s3Cards.forEach((c, idx) => {
    const y = 1.78 + idx * 1.56;
    s3.addShape(pptx.ShapeType.rect, { x: 8.48, y, w: 4.2, h: 1.38, fill: { color: CARD_BG } });
    s3.addText(c.label, { x: 8.72, y: y + 0.16, w: 3.7, h: 0.25, fontSize: 9.2, bold: true, color: c.color });
    s3.addText(c.val, { x: 8.72, y: y + 0.42, w: 3.7, h: 0.52, fontSize: 28, bold: true, color: DARK });
    s3.addText(c.sub, { x: 8.72, y: y + 0.96, w: 3.7, h: 0.34, fontSize: 9.5, color: MUTED });
  });

  // SLIDE 4 — Signals & Recommendations
  const s4 = pptx.addSlide();
  addChrome(s4, 4);
  s4.addText('INSIDE THE CALLS  |  WHAT CUSTOMERS TOLD US', { x: 0.65, y: 0.36, w: 8.0, h: 0.25, fontSize: 9.5, bold: true, color: ORANGE });
  s4.addText(copy.slide4Headline, { x: 0.65, y: 0.62, w: 11.8, h: 0.55, fontSize: 26, bold: true, color: DARK });
  s4.addText(`Outcome signals from ${formatNum(data.connectedSessions)} connected sessions, ${periodStr}`, {
    x: 0.65, y: 1.18, w: 11.0, h: 0.32, fontSize: 12.5, color: MUTED,
  });

  const s4Cards = [
    { label: data.conversionLabel.toUpperCase(), val: formatNum(data.conversions), sub: `${convPctLeads}% of unique leads`, color: GREEN },
    { label: 'CALLBACKS REQUESTED', val: formatNum(data.callbacksRequested), sub: `plus ${formatNum(data.followUpRequired)} follow-ups`, color: PURPLE },
    { label: 'AUTOMATIC RETRIGGERS', val: formatNum(data.autoRetriggers), sub: 'repeat attempts without manual effort', color: ORANGE },
  ];
  s4Cards.forEach((c, idx) => {
    const y = 1.78 + idx * 1.56;
    s4.addShape(pptx.ShapeType.rect, { x: 0.65, y, w: 2.9, h: 1.38, fill: { color: CARD_BG } });
    s4.addText(c.label, { x: 0.88, y: y + 0.16, w: 2.45, h: 0.25, fontSize: 9, bold: true, color: c.color });
    s4.addText(c.val, { x: 0.88, y: y + 0.42, w: 2.45, h: 0.52, fontSize: 27, bold: true, color: DARK });
    s4.addText(c.sub, { x: 0.88, y: y + 0.96, w: 2.45, h: 0.34, fontSize: 9.5, color: MUTED });
  });

  const sigLabels = data.topSignals.length > 0 ? data.topSignals.map(s => s.label).reverse() : ['No specific tags'];
  const sigValues = data.topSignals.length > 0 ? data.topSignals.map(s => s.count).reverse() : [0];
  s4.addText('Top outcome tags & signals', { x: 3.85, y: 1.72, w: 4.5, h: 0.3, fontSize: 13, bold: true, color: DARK, align: 'center' });
  s4.addChart(pptx.ChartType.bar, [{ name: 'Count', labels: sigLabels, values: sigValues }], {
    x: 3.78, y: 2.08, w: 4.65, h: 4.2,
    barDir: 'bar',
    chartColors: [ORANGE],
    showValue: true,
    dataLabelFontSize: 10,
    dataLabelColor: DARK,
    showLegend: false,
    catAxisLabelFontSize: 9.5,
    valAxisLabelFontSize: 9,
    valGridLine: { color: 'EAECF0', size: 0.5 },
  });

  s4.addText('What we recommend', { x: 8.75, y: 1.72, w: 3.9, h: 0.3, fontSize: 13, bold: true, color: DARK });
  const recColors = [ORANGE, PURPLE, INDIGO];
  copy.recommendations.slice(0, 3).forEach((rec, idx) => {
    const y = 2.22 + idx * 1.42;
    s4.addShape(pptx.ShapeType.ellipse, { x: 8.75, y: y + 0.04, w: 0.44, h: 0.44, fill: { color: recColors[idx] || ORANGE } });
    s4.addText(String(idx + 1), { x: 8.75, y: y + 0.04, w: 0.44, h: 0.44, fontSize: 13, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' });
    s4.addText(rec.title, { x: 9.34, y, w: 3.35, h: 0.3, fontSize: 12, bold: true, color: DARK });
    s4.addText(rec.detail, { x: 9.34, y: y + 0.32, w: 3.35, h: 0.9, fontSize: 10, color: MUTED });
  });

  const buffer = await pptx.write({ outputType: 'arraybuffer' });
  return new Uint8Array(buffer as ArrayBuffer);
}

/**
 * Generates printable 4-slide HTML matching the exact DaveAI PDF design.
 * Users can click "Print / Save as PDF" in the browser preview window.
 */
export function generateExecutivePrintHtml(payload: ExecutiveDeckPayload): string {
  const { clientName, periodStr, credits, data, creditsPerConversion, activeDays, dailyBurnRate, discrepancies, copy } = payload;
  const convPct = data.uniqueLeads > 0 ? ((data.conversions / data.uniqueLeads) * 100).toFixed(1) : '0.0';
  const connPct = data.uniqueLeads > 0 ? ((data.uniqueConnected / data.uniqueLeads) * 100).toFixed(1) : '0.0';
  const cpcText = creditsPerConversion != null ? formatNum(Math.round(creditsPerConversion)) : '—';
  const funnelMax = Math.max(data.uniqueLeads, 1);

  const isMultiMonth = credits.monthlyTrends.length > 1;
  const chartItems = isMultiMonth
    ? credits.monthlyTrends.map(m => ({ label: m.monthLabel, value: Math.round(m.totalCredits) }))
    : [
        { label: 'Talk Time', value: Math.round(credits.callCompletedCredits) },
        { label: 'Call Connect', value: Math.round(credits.callConnectedCredits) },
        { label: 'WhatsApp', value: Math.round(credits.whatsAppCredits) },
      ];
  const chartMax = Math.max(...chartItems.map(i => i.value), 1);

  const barStep = 540 / Math.max(chartItems.length, 1);
  const barW = Math.min(120, barStep * 0.62);
  const barsSvg = chartItems.map((item, idx) => {
    const h = Math.max(2, (item.value / chartMax) * 280);
    const x = 90 + idx * barStep + (barStep - barW) / 2;
    const y = 330 - h;
    return `
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" fill="${item.label === 'WhatsApp' ? '#05855B' : '#6B1484'}"/>
      <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 10).toFixed(1)}" text-anchor="middle" fill="#101828" font-size="14" font-weight="700">${formatNum(item.value)}</text>
      <text x="${(x + barW / 2).toFixed(1)}" y="356" text-anchor="middle" fill="#344054" font-size="12.5" font-weight="600">${escapeHtml(item.label)}</text>
    `;
  }).join('');

  const signals = data.topSignals.length > 0 ? data.topSignals : [{ label: 'No tags found', count: 0 }];
  const sigMax = Math.max(...signals.map(s => s.count), 1);
  const sigSvg = signals.map((s, idx) => {
    const y = 26 + idx * 49;
    const w = Math.max(4, (s.count / sigMax) * 235);
    return `
      <text x="165" y="${y + 21}" font-size="12" fill="#344054" text-anchor="end">${escapeHtml(s.label)}</text>
      <rect x="175" y="${y}" width="${w.toFixed(1)}" height="32" fill="#EA431F"/>
      <text x="${(182 + w).toFixed(1)}" y="${y + 21}" font-size="12.5" font-weight="700" fill="#101828">${formatNum(s.count)}</text>
    `;
  }).join('');

  const recsHtml = copy.recommendations.slice(0, 3).map((rec, idx) => {
    const bg = ['#EA431F', '#6B1484', '#260B68'][idx] || '#EA431F';
    return `
      <div class="rec-item">
        <div class="rec-badge" style="background:${bg}">${idx + 1}</div>
        <div>
          <div class="rec-title">${escapeHtml(rec.title)}</div>
          <div class="rec-desc">${escapeHtml(rec.detail)}</div>
        </div>
      </div>
    `;
  }).join('');

  const voiceConvPct = data.voiceLeads > 0 ? `${((data.voiceConversions / data.voiceLeads) * 100).toFixed(1)}%` : '—';
  const waConvPct = data.whatsAppLeads > 0 ? `${((data.whatsAppConversions / data.whatsAppLeads) * 100).toFixed(1)}%` : '—';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>How ${escapeHtml(clientName)} used AutoNgage</title>
<style>
  @page { size: 13.333in 7.5in; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1280px; background: #fff; color: #101828; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .slide { width: 1280px; height: 720px; position: relative; background: #fff; overflow: hidden; page-break-after: always; }
  .slide:last-child { page-break-after: auto; }
  .top-bar { position: absolute; top: 0; left: 0; right: 0; height: 5px; display: flex; }
  .top-bar span:nth-child(1) { flex: 1; background: #EA431F; }
  .top-bar span:nth-child(2) { flex: 1; background: #6B1484; }
  .top-bar span:nth-child(3) { flex: 1; background: #260B68; }
  .body { padding: 38px 64px 0; height: 100%; position: relative; }
  .eyebrow { font-size: 12px; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; color: #EA431F; }
  .title { font-size: 34px; font-weight: 700; line-height: 1.15; margin-top: 10px; letter-spacing: -.02em; }
  .sub { font-size: 15.5px; color: #5D6B82; margin-top: 8px; }
  .corner { position: absolute; top: 34px; right: 64px; width: 22px; height: 22px; }
  .footer { position: absolute; left: 64px; right: 64px; bottom: 20px; border-top: 1px solid #E6E9EF; padding-top: 10px; display: flex; justify-content: space-between; font-size: 12px; color: #667085; }
  .footnote { position: absolute; left: 64px; right: 64px; bottom: 54px; font-size: 11.5px; color: #5D6B82; }
  .cover-grid { display: flex; justify-content: space-between; align-items: center; padding: 68px 64px 0; height: 640px; }
  .cover-kpis { display: grid; grid-template-columns: repeat(4, max-content); gap: 40px; margin-top: 44px; }
  .k-val { font-size: 32px; font-weight: 800; }
  .k-lbl { font-size: 13px; color: #344054; margin-top: 4px; }
  .s2-grid { display: grid; grid-template-columns: 1.05fr 1fr; gap: 46px; margin-top: 28px; }
  .s3-grid { display: grid; grid-template-columns: 1.55fr 1fr; gap: 40px; margin-top: 26px; }
  .s4-grid { display: grid; grid-template-columns: 270px 1.25fr 1fr; gap: 34px; margin-top: 26px; }
  .f-row { margin-bottom: 14px; }
  .f-lbl { font-size: 13.5px; color: #344054; margin-bottom: 5px; }
  .f-line { display: flex; align-items: center; gap: 12px; }
  .f-bar { height: 34px; }
  table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  th { background: #1A0E2D; color: #fff; text-align: right; padding: 10px 12px; }
  th:first-child, td:first-child { text-align: left; }
  td { padding: 11px 12px; text-align: right; border-bottom: 1px solid #EAECF0; }
  tr.tot td { font-weight: 700; color: #EA431F; }
  .stat-stack { display: flex; flex-direction: column; gap: 12px; }
  .card { background: #F4F5F7; padding: 15px 20px; border-radius: 2px; }
  .c-eye { font-size: 11.5px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; margin-bottom: 6px; }
  .c-num { font-size: 36px; font-weight: 800; line-height: 1.05; }
  .c-sub { font-size: 12.5px; color: #5D6B82; margin-top: 5px; }
  .rec-item { display: flex; gap: 12px; align-items: flex-start; margin-bottom: 22px; }
  .rec-badge { width: 32px; height: 32px; border-radius: 50%; color: #fff; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .rec-title { font-size: 14.5px; font-weight: 700; margin-bottom: 4px; }
  .rec-desc { font-size: 13px; color: #5D6B82; line-height: 1.42; }
  @media print { .print-hint { display: none !important; } }
  .print-hint { position: fixed; top: 14px; right: 14px; z-index: 99; background: #101828; color: #fff; border: 0; padding: 10px 18px; border-radius: 8px; cursor: pointer; font-weight: 600; }
</style>
</head>
<body>
<button class="print-hint" onclick="window.print()">Print / Save as PDF</button>

<section class="slide">
  <div class="top-bar"><span></span><span></span><span></span></div>
  <div class="cover-grid">
    <div style="width:650px">
      <div style="margin-bottom:54px">${DAVEAI_LOGO_SVG.replace('width="120" height="108"', 'width="62" height="56"')}<div style="font-size:20px;font-weight:700;margin-top:6px">DaveAI</div></div>
      <div class="eyebrow">${escapeHtml(periodStr)}</div>
      <h1 style="font-size:48px;font-weight:800;line-height:1.09;margin-top:12px">How ${escapeHtml(clientName)} used AutoNgage</h1>
      <p style="font-size:18px;color:#5D6B82;line-height:1.45;margin-top:16px">${escapeHtml(copy.slide1Subtitle)}</p>
      <div class="cover-kpis">
        <div><div class="k-val" style="color:#EA431F">${formatNum(data.uniqueLeads)}</div><div class="k-lbl">leads worked</div></div>
        <div><div class="k-val" style="color:#6B1484">${formatNum(data.totalAttempts)}</div><div class="k-lbl">AI calls and chats</div></div>
        <div><div class="k-val" style="color:#EA431F">${formatNum(data.conversions)}</div><div class="k-lbl">${escapeHtml(data.conversionLabel.toLowerCase())}</div></div>
        <div><div class="k-val" style="color:#6B1484">${activeDays} days</div><div class="k-lbl">${credits.objectives.length} objective${credits.objectives.length === 1 ? '' : 's'}</div></div>
      </div>
    </div>
    <div>${COVER_GRAPHIC_SVG}</div>
  </div>
  <div class="footer"><span>Presented to the Management | AutoNgage Executive Summary</span><span style="color:#101828;font-weight:700">AutoNgage, DaveAI</span></div>
</section>

<section class="slide">
  <div class="top-bar"><span></span><span></span><span></span></div>
  <div class="corner">${DAVEAI_DOT_SVG}</div>
  <div class="body">
    <div class="eyebrow">${escapeHtml(data.conversionLabel)} | Leads to outcomes</div>
    <h2 class="title">${formatNum(data.conversions)} ${escapeHtml(data.conversionLabel.toLowerCase())} from ${formatNum(data.uniqueLeads)} unique leads</h2>
    <p class="sub">${convPct}% of unique leads converted, with ${formatNum(data.uniqueConnected)} unique leads connected (${connPct}%)</p>
    <div class="s2-grid">
      <div>
        <div style="font-weight:700;margin-bottom:14px">Lead journey</div>
        ${[
          ['Unique leads worked', data.uniqueLeads, '100%', '#260B68'],
          ['Unique leads connected', data.uniqueConnected, `${connPct}% of leads`, '#6B1484'],
          [data.conversionLabel, data.conversions, `${convPct}% of leads`, '#EA431F'],
          ['Positive / warm leads', data.warmOrPositive, 'follow-up potential', '#05855B'],
          ['Callbacks requested', data.callbacksRequested, `plus ${formatNum(data.followUpRequired)} follow-ups`, '#667085'],
        ].map(([l, v, n, c]) => `
          <div class="f-row">
            <div class="f-lbl">${escapeHtml(String(l))}</div>
            <div class="f-line">
              <div class="f-bar" style="width:${Math.max(18, (Number(v) / funnelMax) * 380).toFixed(0)}px;background:${c}"></div>
              <div><strong>${formatNum(Number(v))}</strong> <span style="color:#5D6B82;font-size:13px">${escapeHtml(String(n))}</span></div>
            </div>
          </div>`).join('')}
      </div>
      <div>
        <div style="font-weight:700;margin-bottom:14px">Channel by channel</div>
        <table>
          <thead><tr><th>Channel</th><th>Leads</th><th>Attempts</th><th>Connected</th><th>Conv</th><th>Conv %</th></tr></thead>
          <tbody>
            <tr><td>Voice</td><td>${formatNum(data.voiceLeads)}</td><td>${formatNum(data.voiceAttempts)}</td><td>${formatNum(data.voiceConnected)}</td><td>${formatNum(data.voiceConversions)}</td><td>${voiceConvPct}</td></tr>
            <tr><td>WhatsApp</td><td>${formatNum(data.whatsAppLeads)}</td><td>${formatNum(data.whatsAppAttempts)}</td><td>${formatNum(data.whatsAppConnected)}</td><td>${formatNum(data.whatsAppConversions)}</td><td>${waConvPct}</td></tr>
            <tr class="tot"><td>Total</td><td>${formatNum(data.uniqueLeads)}</td><td>${formatNum(data.totalAttempts)}</td><td>${formatNum(data.connectedSessions)}</td><td>${formatNum(data.conversions)}</td><td>${convPct}%</td></tr>
          </tbody>
        </table>
        <div class="card" style="margin-top:20px">
          <div style="font-weight:700;color:#6B1484;margin-bottom:6px">${escapeHtml(copy.slide2CalloutTitle)}</div>
          <div style="font-size:13.5px;line-height:1.45">${escapeHtml(copy.slide2CalloutBody)}</div>
        </div>
      </div>
    </div>
    ${discrepancies[0] ? `<p class="footnote">Note: ${escapeHtml(discrepancies[0])}</p>` : ''}
  </div>
  <div class="footer"><span>${escapeHtml(clientName)} | AutoNgage, DaveAI | Data: ${escapeHtml(periodStr)}</span><span>2</span></div>
</section>

<section class="slide">
  <div class="top-bar"><span></span><span></span><span></span></div>
  <div class="corner">${DAVEAI_DOT_SVG}</div>
  <div class="body">
    <div class="eyebrow">Credit consumption | ${isMultiMonth ? 'Month on month' : 'Component split'}</div>
    <h2 class="title">${formatNum(Math.round(credits.totalCredits))} credits used${creditsPerConversion != null ? `, at ~${cpcText} credits per ${escapeHtml(data.conversionLabel.toLowerCase())}` : ''}</h2>
    <p class="sub">Voice ${credits.voiceShare.toFixed(1)}% (${formatNum(Math.round(credits.voiceCredits))}) · WhatsApp ${credits.whatsAppShare.toFixed(1)}% (${formatNum(Math.round(credits.whatsAppCredits))})</p>
    <div class="s3-grid">
      <div>
        <div style="text-align:center;font-weight:600;margin-bottom:8px">${isMultiMonth ? 'Credits used per month' : 'Credits used by billable component'}</div>
        <svg width="690" height="390" viewBox="0 0 690 390">
          <line x1="78" y1="330" x2="650" y2="330" stroke="#98A2B3"/>
          <line x1="78" y1="50" x2="78" y2="330" stroke="#98A2B3"/>
          ${barsSvg}
        </svg>
      </div>
      <div class="stat-stack">
        <div class="card"><div class="c-eye" style="color:#6B1484">Credits per ${escapeHtml(data.conversionLabel)}</div><div class="c-num">${cpcText}</div><div class="c-sub">${formatNum(credits.totalCredits, 2)} credits for ${formatNum(data.conversions)} outcomes</div></div>
        <div class="card"><div class="c-eye" style="color:#05855B">Daily burn rate</div><div class="c-num">${formatNum(Math.round(dailyBurnRate))}</div><div class="c-sub">credits per active day (${activeDays} days)</div></div>
        <div class="card"><div class="c-eye" style="color:#EA431F">Top objective share</div><div class="c-num">${(credits.objectives[0]?.shareOfTotal || 0).toFixed(1)}%</div><div class="c-sub">${escapeHtml(credits.objectives[0]?.objective || 'N/A')}</div></div>
      </div>
    </div>
    ${discrepancies[1] ? `<p class="footnote">${escapeHtml(discrepancies[1])}</p>` : ''}
  </div>
  <div class="footer"><span>${escapeHtml(clientName)} | AutoNgage, DaveAI | Data: ${escapeHtml(periodStr)}</span><span>3</span></div>
</section>

<section class="slide">
  <div class="top-bar"><span></span><span></span><span></span></div>
  <div class="corner">${DAVEAI_DOT_SVG}</div>
  <div class="body">
    <div class="eyebrow">Inside the calls | What customers told us</div>
    <h2 class="title">${escapeHtml(copy.slide4Headline)}</h2>
    <p class="sub">Outcome signals from ${formatNum(data.connectedSessions)} connected sessions, ${escapeHtml(periodStr)}</p>
    <div class="s4-grid">
      <div class="stat-stack">
        <div class="card"><div class="c-eye" style="color:#05855B">${escapeHtml(data.conversionLabel)}</div><div class="c-num">${formatNum(data.conversions)}</div><div class="c-sub">${convPct}% of unique leads</div></div>
        <div class="card"><div class="c-eye" style="color:#6B1484">Callbacks requested</div><div class="c-num">${formatNum(data.callbacksRequested)}</div><div class="c-sub">plus ${formatNum(data.followUpRequired)} follow-ups</div></div>
        <div class="card"><div class="c-eye" style="color:#EA431F">Automatic retriggers</div><div class="c-num">${formatNum(data.autoRetriggers)}</div><div class="c-sub">repeat attempts without manual effort</div></div>
      </div>
      <div>
        <div style="text-align:center;font-weight:600;margin-bottom:8px">Top outcome tags &amp; signals</div>
        <svg width="460" height="390" viewBox="0 0 460 390">
          <line x1="175" y1="20" x2="175" y2="370" stroke="#98A2B3"/>
          ${sigSvg}
        </svg>
      </div>
      <div>
        <div style="font-weight:700;margin-bottom:16px">What we recommend</div>
        ${recsHtml}
      </div>
    </div>
  </div>
  <div class="footer"><span>${escapeHtml(clientName)} | AutoNgage, DaveAI | Data: ${escapeHtml(periodStr)}</span><span>4</span></div>
</section>
</body>
</html>`;
}
