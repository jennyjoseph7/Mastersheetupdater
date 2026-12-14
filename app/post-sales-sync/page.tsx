'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import Nav from '@/components/Nav';
import BrandLogo from '@/components/BrandLogo';
import ThemeToggle from '@/components/ThemeToggle';
import ProcessingOverlay from '@/components/ProcessingOverlay';
import BatchProgressBar from '@/components/BatchProgressBar';
import { useBatchProgress } from '@/hooks/useBatchProgress';
import { readFileAsArrayBuffer, clean, esc, normalizePhone, canonicalHeader, isPhoneLike, excelSafe, validateFileSync, colLetter, formatDispositionReport } from '@/lib/data-pipeline';
import * as XLSX from 'xlsx';
import XLSXStyle from 'xlsx-js-style';
import { $log } from '@/lib/logger';
import { classifyDisposition, isServiceBooked, isServiceCompleted, isNotInterested, isFeedbackOrEscalation, extractPerfectRidersLocation, extractPerfectRidersCRE } from './classify-utils';
import { getOutputColumnsForDealer, buildSessionMap, buildQualityReport, scoreFileRole, evaluateFileRoles, get, formatDate, convertEpochToIST, parseAutoEngageDate, extractSessionData, detectDate } from './quality-utils';
import { buildDispoValidationPrompt, parseLlmResponse, hashStr } from './prompt-builder';
import { runLlmBatches } from '@/lib/ai/llm-batch-runner';
import { verifyMismatchedSummaries } from '@/lib/ai/transcript-summary-verify';
import styles from './post-sales-sync.module.css';

const DEALERSHIPS: Record<string, { name: string; workflow: string; mode: string; leadColumns: string[]; sessionColumns: string[] }> = {
  ambal_service: { name: 'Ambal', workflow: 'Post-Sales Service Reminder', mode: 'post', leadColumns: ['reg_number', 'vin_number', 'campaign_id', 'person_name', 'phone_number', 'vehicle_model', 'customer_score', 'workshop_code', 'next_service_due', 'odometer_reading'], sessionColumns: ['status', 'duration', 'start_time', 'summary', 'call_recording', 'sentiment_score', 'disposition_detail'] },
  bullmen_service: { name: 'Bullmen', workflow: 'Post-Sales Service Reminder', mode: 'post', leadColumns: ['reg_number', 'campaign_id', 'person_name', 'phone_number', 'vehicle_model', 'workshop_code', 'next_service_due', 'vin_number'], sessionColumns: ['status', 'summary', 'duration', 'start_time', 'call_recording', 'sentiment_score', 'disposition_detail'] },
  fortune_service: { name: 'Fortune Toyota', workflow: 'Post-Sales Service Reminder', mode: 'post', leadColumns: ['campaign_id', 'person_name', 'phone_number', 'vehicle_model', 'reg_number', 'vin_number', 'next_service_due'], sessionColumns: ['status', 'duration', 'start_time', 'summary', 'call_recording', 'sentiment_score', 'disposition_detail', 'service_type'] },
  saisamarth: { name: 'Saisamarth', workflow: 'Post-Sales Service Reminder', mode: 'post', leadColumns: ['campaign_id', 'person_name', 'phone_number', 'vehicle_model', 'reg_number', 'vin_number', 'next_service_due'], sessionColumns: ['status', 'duration', 'start_time', 'summary', 'call_recording', 'sentiment_score', 'disposition_detail'] },
  icare_feedback: { name: 'Icare', workflow: 'Post-Sales Feedback Reminder', mode: 'post', leadColumns: ['campaign_id', 'person_name', 'phone_number', 'vehicle_model', 'reg_number', 'vin_number', 'showroom_code', 'lead_code_for_dealership'], sessionColumns: ['status', 'duration', 'start_time', 'summary', 'call_recording', 'sentiment_score', 'disposition_detail', 'id_salt'] },
  pressana_post_service_feedback: { name: 'Pressana Kia', workflow: 'Post Service Feedback', mode: 'post', leadColumns: ['campaign_id', 'phone_number', 'last_service_date'], sessionColumns: ['duration', 'status', 'start_time', 'sentiment_score', 'summary', 'call_recording', 'disposition_detail'] },
  perfect_riders_service: { name: 'Perfect Riders', workflow: 'Post-Sales Service Reminder', mode: 'post', leadColumns: ['campaign_id', 'phone_number', 'existing_vehicle_model', 'vin_number'], sessionColumns: ['duration', 'status', 'start_time', 'sentiment_score', 'summary', 'call_recording', 'disposition_detail'] },
  pressana_service_feedback: { name: 'Pressana', workflow: 'Post-Sales Service Reminder', mode: 'post', leadColumns: ['campaign_id', 'phone_number', 'existing_vehicle_model'], sessionColumns: ['duration', 'status', 'start_time', 'sentiment_score', 'summary', 'call_recording', 'disposition_detail'] },
  suryabala_service: { name: 'Suryabala Honda', workflow: 'Post-Sales Service Reminder', mode: 'post', leadColumns: ['reg_number', 'campaign_id', 'person_name', 'phone_number', 'vehicle_model', 'next_service_due', 'last_service_type', 'vin_number'], sessionColumns: ['status', 'summary', 'duration', 'start_time', 'call_recording', 'sentiment_score', 'disposition_detail'] },
  fortune_toyota_wa: { name: 'Fortune Toyota WA', workflow: 'WhatsApp Campaign', mode: 'post', leadColumns: ['lead_id', 'full_name', 'phone', 'city', 'pincode', 'language', 'cohort', 'campaign_id'], sessionColumns: ['call_triggered', 'status', 'summary', 'disposition_details', 'call_date', 'sentiment', 'duration', 'number_of_attempts'] },
  perfect_rider_wa: { name: 'Perfect Rider WA', workflow: 'WhatsApp Campaign', mode: 'post', leadColumns: ['lead_id', 'full_name', 'phone', 'city', 'pincode', 'language', 'cohort', 'campaign_id'], sessionColumns: ['call_triggered', 'status', 'summary', 'disposition_details', 'call_date', 'sentiment', 'duration', 'number_of_attempts'] },
  keerthi_triumph: { name: 'KT PSF (Keerthi Triumph)', workflow: 'Post Service Feedback', mode: 'post', leadColumns: ['workshop_code', 'person_name', 'phone_number', 'reg_number', 'vehicle_model', 'vin_number', 'campaign_id'], sessionColumns: ['status', 'duration', 'start_time', 'summary', 'call_recording', 'sentiment_score', 'disposition_detail'] },
  kt_due_overdue: { name: 'KT Due/Overdue', workflow: 'Post-Sales Service Reminder', mode: 'post', leadColumns: ['workshop_code', 'person_name', 'phone_number', 'reg_number', 'vehicle_model', 'vin_number', 'next_service_date', 'campaign_id'], sessionColumns: ['status', 'duration', 'start_time', 'summary', 'call_recording', 'sentiment_score', 'disposition_detail'] },
  kt_expiry_date: { name: 'KT Expiry Date', workflow: 'Post-Sales Service Reminder', mode: 'post', leadColumns: ['workshop_code', 'person_name', 'phone_number', 'reg_number', 'vehicle_model', 'vin_number', 'warranty_expiry_date', 'campaign_id'], sessionColumns: ['status', 'duration', 'start_time', 'summary', 'call_recording', 'sentiment_score', 'disposition_detail'] },
  kt_both: { name: 'Keerthi Both', workflow: 'Post-Sales Service Reminder', mode: 'post', leadColumns: ['workshop_code', 'person_name', 'phone_number', 'reg_number', 'vehicle_model', 'vin_number', 'next_service_date', 'warranty_expiry_date', 'campaign_id'], sessionColumns: ['status', 'duration', 'start_time', 'summary', 'call_recording', 'sentiment_score', 'disposition_detail'] },
};

export default function PostSalesSyncPage() {
  const log = (...args) => console.log('[PostSales]', ...args);
  log('Page mounted');
  const { isAuthenticated, loading } = useAuth();
  const router = useRouter();

  const [rawFile1, setRawFile1] = useState<File | null>(null);
  const [rawFile2, setRawFile2] = useState<File | null>(null);
  const [dealerKey, setDealerKey] = useState('ambal_service');
  const [leadIdStart, setLeadIdStart] = useState('');
  const [language, setLanguage] = useState('English');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [keerthiReportRows, setKeerthiReportRows] = useState<Record<string, string>[]>([]);
  const [aiValidated, setAiValidated] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processedData, setProcessedData] = useState<Record<string, string>[]>([]);
  const processedDataRef = useRef<Record<string, string>[]>([]);
  const [qualityReport, setQualityReport] = useState<any>(null);
  const [bookedRows, setBookedRows] = useState<Record<string, string>[]>([]);
  const [completedRows, setCompletedRows] = useState<Record<string, string>[]>([]);
  const [notInterestedRows, setNotInterestedRows] = useState<Record<string, string>[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [statusType, setStatusType] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [sessionCount, setSessionCount] = useState(0);
  const [file1Status, setFile1Status] = useState('Drag and drop or click to browse');
  const [file2Status, setFile2Status] = useState('Drag and drop or click to browse');
  const [hasFile1, setHasFile1] = useState(false);
  const [hasFile2, setHasFile2] = useState(false);
  const [dragOver1, setDragOver1] = useState(false);
  const [dragOver2, setDragOver2] = useState(false);

  // AI validation state
  const aiProgress = useBatchProgress();

  // Sort state
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc' | null>(null);

  const file1Ref = useRef<HTMLInputElement>(null);
  const file2Ref = useRef<HTMLInputElement>(null);

  const aiValidationRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const dealer = DEALERSHIPS[dealerKey];
  const previewLimit = 200;

  useEffect(() => {
    if (!loading && !isAuthenticated) router.push('/login');
  }, [loading, isAuthenticated, router]);
  if (!isAuthenticated && !loading) return null;

  function cellToString(val: unknown): string {
    if (val == null) return '';
    if (typeof val === 'number') {
      if (Number.isInteger(val)) return String(val);
      if (val > 999999 && Math.abs(val - Math.round(val)) < 0.01) return String(Math.round(val));
      return String(val);
    }
    let s = String(val).trim();
    if (/^\d[\d.]*[eE][+\-]?\d+$/.test(s)) { const n = parseFloat(s); if (isFinite(n) && n > 999999) return String(Math.round(n)); }
    return s;
  }

  function formatDateMMDDYYYY(input: string | undefined): string {
    if (!input) return '';
    const d = parseAutoEngageDate(input);
    if (!d) return input;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${month}/${day}/${year}`;
  }

  function determineLeadCategoryFromDisp(resolvedDisp: string): string {
    const text = resolvedDisp.toLowerCase();
    if (text.includes('converted')) return 'Hot - Converted';
    if (['test drive', 'showroom visit planned', 'vehicle booked for service', 'will decide tomorrow', 'will decide within 1 to 3 days', 'will decide within 4 to 7 days'].some(t => text.includes(t))) return 'Hot Lead';
    if (['requested callback', 'follow up required', 'price inquiry', 'talk to human', 'interested in another car', 'will decide within 8 to 14 days', 'will decide within 15 to 30 days'].some(t => text.includes(t))) return 'Warm Lead';
    return 'Cold Lead';
  }

  function extractServicePlan(leadRow: Record<string, string>, sessionRow: Record<string, string>): string {
    const planType = get(leadRow, ['service_plan_type', 'serviceplantype', 'service_plan', 'serviceplan', 'service_type', 'Service Plan']);
    if (planType) return planType;
    const sessionPlan = get(sessionRow, ['service_plan_type', 'service_plan', 'service_type']);
    if (sessionPlan) return sessionPlan;
    const combined = [
      get(leadRow, ['campaign_id', 'campaign', 'campaign_name', 'cohort', 'search_term']),
      get(sessionRow, ['campaign_id', 'campaign', 'campaign_name', 'search_term', 'service_type']),
    ].join(' ').toLowerCase();
    if (combined.includes('_s1') || combined.includes('first service') || combined.includes('1st service')) return 'First';
    if (combined.includes('_s2') || combined.includes('second service') || combined.includes('2nd service')) return 'Second';
    if (combined.includes('_s3') || combined.includes('third service') || combined.includes('3rd service')) return 'Third';
    if (combined.includes('_s4') || combined.includes('fourth service') || combined.includes('4th service')) return 'Fourth';
    if (combined.includes('_s5') || combined.includes('fifth service') || combined.includes('5th service')) return 'Fifth';
    if (combined.includes('_s6') || combined.includes('sixth service') || combined.includes('6th service')) return 'Sixth';
    return '';
  }

  function buildKeerthiReport(data: Record<string, string>[]): Record<string, string>[] {
    const filtered: Record<string, string>[] = [];
    for (const row of data) {
      const resolvedDisp = row.updated_disposition || row.disposition_detail || row.disposition || '';
      const category = determineLeadCategoryFromDisp(resolvedDisp);
      if (['Hot - Converted', 'Hot Lead', 'Warm Lead'].includes(category)) {
        filtered.push({
          'Name': cellToString(row.person_name),
          'Phone Number': cellToString(row.phone_number),
          'Campaign': cellToString(row.campaign_id),
          'Lead Category': category,
          'Service Booked?': resolvedDisp.toLowerCase().includes('converted') || resolvedDisp.toLowerCase().includes('vehicle booked for service') ? 'Yes' : 'No',
          'Vehicle Number': cellToString(row.reg_number),
          'Vehicle Model': cellToString(row.vehicle_model),
          'Showroom': cellToString(row.workshop_code),
          'Service Plan': cellToString(row.service_plan),
          'Service Due Date': cellToString(row.next_service_due || row.warranty_expiry_date),
          'Confirmed Date': formatDateMMDDYYYY(row.confirmed_date),
          'Disposition Detail': cellToString(resolvedDisp),
          'Call Date': formatDateMMDDYYYY(row.call_date),
          'Call Summary': cellToString(row.summary)
        });
      }
    }
    return filtered;
  }

  function parseSheet(ab: ArrayBuffer): Record<string, string>[] {
    $log('Data', 'parseSheet — parsing workbook...');
    const wb = XLSX.read(ab, { type: 'array', raw: true, cellText: false, cellDates: false });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true }) as unknown[][];
    if (rows.length < 2) return [];
    const headers = rows[0].map(h => canonicalHeader(h));
    const result: Record<string, string>[] = [];
    for (let i = 1; i < rows.length; i++) {
      const raw = rows[i] as unknown[];
      if (!raw.some(c => clean(c))) continue;
      const obj: Record<string, string> = {};
      headers.forEach((h, j) => { if (h) obj[h] = cellToString(raw[j]); });
      obj.__raw = JSON.stringify(raw.map(cellToString));
      result.push(obj);
    }
    return result;
  }

  function detectPhones(obj: Record<string, string>): string[] {
    const phones = new Set<string>();
    const exactNames = ['phone_number', 'phone', 'mobile', 'contact', 'contact_number', 'customer_phone', 'mobile_number'];
    for (const c of exactNames) { const n = normalizePhone(obj[c]); if (n) phones.add(n); }
    for (const val of Object.values(obj)) {
      const s = clean(val);
      if (!s) continue;
      if (isPhoneLike(s)) { const n = normalizePhone(s); if (n) phones.add(n); }
      const matches = s.match(/\+?(?:91|0)?[\s-]?\d{10,12}\b/g);
      if (matches) for (const m of matches) { const n = normalizePhone(m); if (n) phones.add(n); }
    }
    return Array.from(phones);
  }

  function safeRecordingHref(value: string): string | null {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    const lower = raw.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) return null;
    if (lower.startsWith('http://') || lower.startsWith('https://')) return raw;
    if (lower.startsWith('s3:')) return raw;
    if (/^[a-z0-9.-]+\.[a-z]{2,}(?:[/:?#].*)?$/i.test(raw)) return `https://${raw}`;
    return null;
  }

  function toggleSort(key: string) {
    if (sortKey === key) {
      if (sortDir === 'asc') setSortDir('desc');
      else if (sortDir === 'desc') { setSortKey(null); setSortDir(null); }
    } else { setSortKey(key); setSortDir('asc'); }
  }

  function getSortedData(data: Record<string, string>[]): Record<string, string>[] {
    if (!sortKey || !sortDir) return data;
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...data].sort((a, b) => {
      const va = String(a[sortKey!] ?? '').trim();
      const vb = String(b[sortKey!] ?? '').trim();
      if (va === '' && vb !== '') return 1;
      if (va !== '' && vb === '') return -1;
      const numA = Number(va);
      const numB = Number(vb);
      if (!isNaN(numA) && !isNaN(numB) && va !== '' && vb !== '') {
        if (numA !== numB) return (numA - numB) * dir;
      } else {
        const cmp = va.localeCompare(vb, undefined, { numeric: true, sensitivity: 'base' });
        if (cmp !== 0) return cmp * dir;
      }
      return String(a.lead_id || '').localeCompare(String(b.lead_id || ''), undefined, { numeric: true });
    });
  }

  function renderStats(output: Record<string, string>[], booked: Record<string, string>[], completed: Record<string, string>[], notInterested: Record<string, string>[], sessionsIn: number) {
    const matched = output.filter(r => r._matched === 'true').length;
    const notConnected = output.filter(r => r.outcome === 'Not Connected').length;
    const unknown = output.filter(r => r.outcome === 'Unknown').length;
    return { leads: output.length, sessionsIn, matched, booked: booked.length, completed: completed.length, notInterested: notInterested.length, notConnected, unknown };
  }

  function dedupeByPhone(rows: Record<string, string>[]): Record<string, string>[] {
    const seen = new Set<string>();
    return rows.filter(r => {
      const phone = r.phone_number || '';
      if (!phone || seen.has(phone)) return false;
      seen.add(phone);
      return true;
    });
  }

  function rowsToTsv(rows: Record<string, string>[], keys: string[]): string {
    return rows.map(r => keys.map(k => String(r[k] ?? '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ')).join('\t')).join('\n');
  }

  async function copyText(text: string, statusText: string) {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta); ta.focus(); ta.select();
      document.execCommand('copy'); document.body.removeChild(ta);
    }
    setStatusMsg(statusText); setStatusType('ok');
  }

  async function processFiles() {
    if (!rawFile1 || !rawFile2) return;
    log('Processing started, files:', rawFile1.name, rawFile2.name);
    setProcessing(true);
    setStatusMsg('Parsing files...'); setStatusType('');

    try {
      const startId = parseInt(leadIdStart, 10) || 0;
      const [ab1, ab2] = await Promise.all([readFileAsArrayBuffer(rawFile1), readFileAsArrayBuffer(rawFile2)]);
      const rows1 = parseSheet(ab1);
      const rows2 = parseSheet(ab2);
      const role1 = scoreFileRole(rows1);
      const role2 = scoreFileRole(rows2);
      const roleInfo = evaluateFileRoles(role1, role2);
      const filesSwapped = roleInfo.filesSwapped;
      const leadRows = filesSwapped ? rows2 : rows1;
      const sessionRows = filesSwapped ? rows1 : rows2;

      // Build leads array + lookup by phone
      const leads: { row: Record<string, string>; phone: string }[] = [];
      const leadsByPhone: Record<string, { row: Record<string, string>; phone: string }> = {};
      for (const row of leadRows) {
        const phone = normalizePhone(get(row, ['phone_number', 'phone', 'mobile', 'contact_number', 'mobile_number']));
        if (!phone) continue;
        leads.push({ row, phone });
        const leadDateCols = ['updated', 'updated_at', 'last_updated', 'updated_date', 'modified', 'modified_at', 'call_date', 'created', 'created_at'];
        const existing = leadsByPhone[phone];
        if (!existing) {
          leadsByPhone[phone] = { row, phone };
        } else {
          const newVal = leadDateCols.map(k => get(row, [k])).find(v => v && parseAutoEngageDate(v)) || '';
          const oldVal = leadDateCols.map(k => get(existing.row, [k])).find(v => v && parseAutoEngageDate(v)) || '';
          const newTs = parseAutoEngageDate(newVal)?.getTime() || 0;
          const oldTs = parseAutoEngageDate(oldVal)?.getTime() || 0;
          if (newTs >= oldTs) leadsByPhone[phone] = { row, phone };
        }
      }

      // Filter session rows by date range
      let filteredSessionRows = sessionRows;
      if (fromDate) {
        const from = new Date(fromDate + 'T00:00:00');
        filteredSessionRows = filteredSessionRows.filter(r => {
          const d = detectDate(r);
          if (!d) return false;
          const dt = parseAutoEngageDate(d);
          return dt && dt >= from;
        });
      }
      if (toDate) {
        const to = new Date(toDate + 'T23:59:59');
        filteredSessionRows = filteredSessionRows.filter(r => {
          const d = detectDate(r);
          if (!d) return false;
          const dt = parseAutoEngageDate(d);
          return dt && dt <= to;
        });
      }

      const { groups: sessionGroups } = buildSessionMap(filteredSessionRows);
      const output: Record<string, string>[] = [];
      const outputCols = getOutputColumnsForDealer(dealerKey);
      const phoneIdx = outputCols.findIndex(c => c.key === 'phone_number');
      const phoneCol = phoneIdx >= 0 ? colLetter(phoneIdx) : 'C';

      // Call Triggered text — use filtered session rows date range as fallback
      let minDate: Date | null = null, maxDate: Date | null = null;
      for (const r of filteredSessionRows) {
        const d = parseAutoEngageDate(detectDate(r));
        if (!d) continue;
        if (!minDate || d < minDate) minDate = d;
        if (!maxDate || d > maxDate) maxDate = d;
      }
      const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      const formatTime12 = (dt: Date) => {
        const h = dt.getHours() % 12 || 12;
        const m = String(dt.getMinutes()).padStart(2, '0');
        return `${h}:${m}${dt.getHours() >= 12 ? 'pm' : 'am'}`;
      };
      const formatTriggeredWindow = (startDt: Date, endDt: Date) => {
        const day = startDt.getDate();
        const s = ['th', 'st', 'nd', 'rd'];
        const v = day % 100;
        const suffix = s[(v - 20) % 10] || s[v] || s[0];
        return `${day}${suffix} ${monthNames[startDt.getMonth()]} Calls Triggered From ${formatTime12(startDt)} - ${formatTime12(endDt)}`;
      };
      const callTriggeredText = (minDate && maxDate) ? formatTriggeredWindow(minDate, maxDate) : '';

      // Session-driven join: iterate over ALL sessions, output ONE row per call attempt
      for (const [phone, sessions] of Object.entries(sessionGroups)) {
        const lead = leadsByPhone[phone];
        if (!lead) continue;
        const { row } = lead;
        const totalAttempts = sessions.length;

        for (const sessionRow of sessions) {
          const sd = extractSessionData(sessionRow);
          const classification = classifyDisposition(sd.disposition, sd.status, sd.summary);
          const vehicleModel = get(row, ['vehicle_model', 'existing_vehicle_model', 'interested_vehicle_model', 'interested_vehicle_name', 'model_preference', 'model', 'car_model']);
          const leadIdVal = startId > 0 ? `L-${startId + output.length}` : '';
          const interested = classification.outcome === 'Connected' ? 'YES' : '';
          const satisfied = (classification.outcome === 'Connected' && isFeedbackOrEscalation({ disposition_detail: sd.disposition, summary: sd.summary, session_status: sd.status })) ? 'YES' : '';

          const leadDateVal = ['updated', 'updated_at', 'last_updated', 'updated_date', 'modified', 'modified_at', 'call_date'].map(k => get(row, [k])).find(v => v && parseAutoEngageDate(v)) || '';
          const dateSrc = leadDateVal || sd.startTime || '';
          const rowDateObj = dateSrc ? parseAutoEngageDate(dateSrc) : null;
          const rowTriggered = rowDateObj ? formatTriggeredWindow(rowDateObj, rowDateObj) : '';

          output.push({
            lead_id: leadIdVal,
            dealership: dealer.name,
            workflow: dealer.workflow,
            campaign_id: get(row, ['campaign_id', 'campaign']),
            phone_number: phone,
            person_name: get(row, ['person_name', 'person_name1', 'customer_name', 'name', 'full_name']),
            showroom_code: get(row, ['showroom_code', 'show_room', 'dealer_code', 'store_code', 'location_code', 'lead_code_for_dealership']),
            reg_number: get(row, ['reg_number', 'registration_number', 'vehicle_registration_number']),
            vin_number: get(row, ['vin_number', 'vin', 'chassis_number', 'vin_chasis_number']),
            vehicle_model: vehicleModel,
            language,
            workshop_code: get(row, ['workshop_code', 'workshop', 'location_code', 'dealer_code', 'dealer']),
            dealer_code: get(row, ['workshop_code', 'workshop', 'location_code', 'dealer_code', 'dealer']),
            lead_tags: get(row, ['lead_tags', 'lead_tag', 'tags', 'tag', 'id', 'lead_id', 'leadid', 'customer_id']),
            full_name: get(row, ['full_name', 'person_name', 'customer_name', 'name', 'person_name1']),
            city: get(row, ['city', 'location', 'area', 'city_name']),
            pincode: get(row, ['pincode', 'pin_code', 'zip', 'zip_code', 'postal_code']),
            cohort: get(row, ['cohort', 'cohort_name', 'campaign_cohort']),
            model: get(row, ['model', 'car_model', 'model_name']),
            next_service_due: convertEpochToIST(get(row, ['next_service_due', 'next_service_date', 'service_due_date', 'next_due_date'])),
            warranty_expiry_date: convertEpochToIST(get(row, ['warranty_expiry_date', 'warranty_expiry', 'warranty_date', 'warranty_expiration_date', 'warranty_expiration', 'ew_expiry_date', 'ew_expiry', 'extended_warranty_expiry_date', 'expiry_date', 'expiration_date', 'warranty_end_date'])),
            last_service_date: convertEpochToIST(get(row, ['last_service_date', 'last_service_dt', 'last_service_done_date', 'last_service_done', 'last_service_on', 'last_service', 'service_date', 'service_done_date', 'service_completed_date'])),
            customer_score: get(row, ['customer_score', 'score']),
            odometer_reading: get(row, ['odometer_reading', 'odometer', 'kms']),
            last_service_type: get(row, ['last_service_type', 'service_type']),
            manual_disposition: get(row, ['manual_disposition', 'manual disposition', 'manual_disposition_detail', 'manual_disposition_details', 'manual_disposition_status', 'manual_dispo', 'manual_status']),
            origin: get(sessionRow, ['origin', 'channel']) || get(row, ['origin', 'lead_origin', 'source']),
            lead_timeline: get(row, ['lead_timeline']) || get(sessionRow, ['lead_timeline']),
            session_status: sd.status || '',
            disposition: sd.disposition || '',
            disposition_detail: sd.disposition || '',
            call_triggered: rowTriggered || get(sessionRow, ['call_triggered', 'triggered', 'trigger_type', 'call_trigger', 'is_triggered']) || callTriggeredText,
            outcome: classification.outcome,
            call_date: formatDate(dateSrc),
            duration: sd.duration || '',
            summary: sd.summary || '',
            session_summary: sd.summary || '',
            session_history: sd.history_text || '',
            sentiment_score: sd.sentiment || '',
            call_recording: sd.recording || '',
            recording_duration: sd.recordingDuration || '',
            last_session_id: sd.lastSessionId || get(row, ['last_session_id', 'session_id']),
            session_id: get(sessionRow, ['session_id', 'Session_ID', 'id', 'call_id', 'last_session_id']) || get(row, ['last_session_id', 'session_id']),
            purpose_of_visit: get(row, ['purpose_of_visit', 'visit_purpose', 'service_type', 'cohort']) || sd.serviceType || '',
            number_of_attempts: `=COUNTIF(${phoneCol}:${phoneCol};${phone})`,
            interested,
            satisfied,
            autongage_disposition: sd.disposition || '',
            service_location: dealerKey === 'perfect_riders_service' ? extractPerfectRidersLocation(sd.summary) : '',
            service_type: sd.serviceType || '',
            service_plan: extractServicePlan(row, sessionRow),
            lead_source: dealerKey === 'perfect_rider_wa' ? get(row, ['lead_source', 'source', 'lead source']) : '',
            conversion: dealerKey === 'perfect_rider_wa' ? (row['conversion'] || '') : '',
            channel: dealerKey === 'perfect_rider_wa' ? (sessionRow['channel'] || '') : '',
            seating: dealerKey === 'perfect_rider_wa' ? get(row, ['seating', 'seat', 'seats']) : '',
            lead_row_id: get(row, ['id', 'lead_id', 'leadid', 'customer_id']),
            exclusion_flag: classification.terminal ? 'YES' : '',
            _matched: 'true',
            _priority: String(classification.priority),
            _ai_status: '',
            updated_disposition: '',
            id_salt: (dealerKey === 'icare_feedback') ? (sessionRow['id_salt'] || '') : '',
            lead_code_for_dealership: (dealerKey === 'icare_feedback') ? (row['lead_code_for_dealership'] || get(row, ['showroom_code', 'show_room', 'dealer_code', 'store_code', 'location_code', 'lead_code_for_dealership'])) : '',
          });
        }
      }

      const qr = buildQualityReport({ leadRows, sessionRows, filteredSessionRows, leads, sessionGroups, output, dealer, dealerKey, roleInfo });
      processedDataRef.current = output;
      setProcessedData(output);
      setQualityReport(qr);
      setAiValidated(false);

      // Deduplicate preview tables by phone so each lead appears once per category
      const bRows = dedupeByPhone(output.filter(isServiceBooked));
      const cRows = dedupeByPhone(output.filter(r => !isServiceBooked(r) && isServiceCompleted(r)));
      const nRows = dedupeByPhone(output.filter(r => !isServiceBooked(r) && !isServiceCompleted(r) && isNotInterested(r)));
      setBookedRows(bRows);
      setCompletedRows(cRows);
      setNotInterestedRows(nRows);

      setSessionCount(filteredSessionRows.length);
      setShowResults(true);
      log(`Processing complete: ${output.length} leads (${bRows.length} booked, ${cRows.length} completed, ${nRows.length} not interested)`);

      const roleNote = filesSwapped ? ' Upload order was auto-swapped.' : '';
      const statusTypeOut = qr.canExport ? (qr.state === 'review' ? 'warn' : 'ok') : 'err';
      const statusText = qr.canExport
        ? `${output.length} post-sales lead(s) processed for ${dealer.name}.${roleNote}`
        : `${output.length} post-sales lead(s) processed, but export blocked.${roleNote}`;
      setStatusMsg(statusText);
      setStatusType(statusTypeOut);
    } catch (err: unknown) {
      setStatusMsg('Error processing request.');
      setStatusType('err');
    }
    setProcessing(false);
  }

  async function copyData() {
    log('Copying data to clipboard');
    if (!processedData.length) return;
    if (qualityReport && !qualityReport.canExport) {
      setStatusMsg('Copy is blocked. Fix validation issues first.'); setStatusType('err');
      return;
    }
    const OUTPUT_COLUMNS = getOutputColumnsForDealer(dealerKey);
    const sorted = getSortedData(processedData);
    const startIdNum = parseInt(leadIdStart, 10) || 0;
    const finalRows = startIdNum > 0
      ? sorted.map((r, i) => ({ ...r, lead_id: `L-${startIdNum + i}` }))
      : sorted;
    await copyText(rowsToTsv(finalRows, OUTPUT_COLUMNS.map(c => c.key)), 'Copied rows. Paste with Ctrl+V in Zoho.');
  }

  async function copyPreviewRows(type: string) {
    let rows: Record<string, string>[], keys: string[];
    if (type === 'booked') {
      rows = bookedRows;
      keys = ['phone_number', 'vehicle_model', 'vin_number', 'disposition_detail', 'service_location', 'call_date', 'cre_remarks', 'common_remarks'];
    } else if (type === 'completed') {
      rows = completedRows;
      keys = ['phone_number', 'vehicle_model', 'vin_number', 'disposition_detail', 'service_location', 'call_date', 'cre_remarks'];
    } else {
      rows = notInterestedRows;
      keys = ['phone_number', 'vehicle_model', 'vin_number', 'summary', 'call_date', 'cre_remarks'];
    }
    if (!rows?.length) { setStatusMsg('No rows to copy.'); setStatusType('warn'); return; }
    const sorted = getSortedData(rows);
    const isPR = dealerKey === 'perfect_riders_service';
    const data = sorted.map(r => keys.map(k => {
      if (k === 'service_location') return isPR ? extractPerfectRidersLocation(r.summary || r.updated_disposition || r.disposition_detail) : '';
      if (k === 'cre_remarks') return isPR ? extractPerfectRidersCRE(r.summary || r.updated_disposition || r.disposition_detail) : '';
      if (k === 'common_remarks') return '';
      if (k === 'disposition_detail') return r.updated_disposition || r.disposition_detail || r.disposition || '';
      if (k === 'summary') return r.summary || '';
      return String(r[k] || '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ');
    }).join('\t')).join('\n');
    await copyText(data, `Copied ${sorted.length} preview row(s).`);
  }

  async function copyKeerthiReport() {
    log('Copying Keerthi report to clipboard');
    if (!keerthiReportRows.length) return;
    const keys = ['Name', 'Phone Number', 'Campaign', 'Lead Category', 'Service Booked?', 'Vehicle Number', 'Vehicle Model', 'Showroom', 'Service Plan', 'Service Due Date', 'Confirmed Date', 'Disposition Detail', 'Call Date', 'Call Summary'];
    const data = keerthiReportRows.map(r => keys.map(k => String(r[k] || '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ')).join('\t')).join('\n');
    const header = keys.join('\t');
    await copyText(`${header}\n${data}`, `Copied ${keerthiReportRows.length} Keerthi report row(s).`);
  }

  function exportKeerthiReport() {
    if (!keerthiReportRows.length) return;
    const keys = [
      'Name',
      'Phone Number',
      'Campaign',
      'Lead Category',
      'Service Booked?',
      'Vehicle Number',
      'Vehicle Model',
      'Showroom',
      'Service Plan',
      'Service Due Date',
      'Confirmed Date',
      'Disposition Detail',
      'Call Date',
      'Call Summary'
    ];

    const wsData = [keys];
    for (const r of keerthiReportRows) {
      wsData.push(keys.map(k => excelSafe(r[k] || '')));
    }

    const wb = XLSXStyle.utils.book_new();
    const ws = XLSXStyle.utils.aoa_to_sheet(wsData);

    const numRows = wsData.length;
    const numCols = keys.length;

    // Header border style
    const headerBorder = {
      top: { style: 'thin', color: { rgb: '103554' } },
      bottom: { style: 'medium', color: { rgb: '103554' } },
      left: { style: 'thin', color: { rgb: '2B5B84' } },
      right: { style: 'thin', color: { rgb: '2B5B84' } }
    };

    // Data cell border style
    const cellBorder = {
      top: { style: 'thin', color: { rgb: 'D9D9D9' } },
      bottom: { style: 'thin', color: { rgb: 'D9D9D9' } },
      left: { style: 'thin', color: { rgb: 'D9D9D9' } },
      right: { style: 'thin', color: { rgb: 'D9D9D9' } }
    };

    // Apply header style (Navy Blue #1F4E78 with bold white text)
    for (let c = 0; c < numCols; c++) {
      const cellRef = XLSXStyle.utils.encode_cell({ r: 0, c });
      if (ws[cellRef]) {
        ws[cellRef].s = {
          fill: { fgColor: { rgb: '1F4E78' } },
          font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: 'FFFFFF' } },
          alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
          border: headerBorder
        };
      }
    }

    // Centered columns set
    const centerKeys = new Set(['Phone Number', 'Lead Category', 'Service Booked?', 'Vehicle Number', 'Service Plan', 'Service Due Date', 'Confirmed Date', 'Call Date']);

    // Apply data rows style
    for (let r = 1; r < numRows; r++) {
      for (let c = 0; c < numCols; c++) {
        const cellRef = XLSXStyle.utils.encode_cell({ r, c });
        if (!ws[cellRef]) continue;

        const key = keys[c];
        const isCenter = centerKeys.has(key);
        const isPhone = key === 'Phone Number';

        if (isPhone) {
          ws[cellRef].t = 's';
          ws[cellRef].z = '@';
        }

        ws[cellRef].s = {
          font: { name: 'Calibri', sz: 10, color: { rgb: '000000' } },
          alignment: {
            horizontal: isCenter ? 'center' : 'left',
            vertical: 'center',
            wrapText: key === 'Call Summary'
          },
          border: cellBorder
        };
      }
    }

    // Row heights (Header: 28pt, Data: 20pt)
    const rowsHeights = [{ hpt: 28 }];
    for (let r = 1; r < numRows; r++) {
      rowsHeights.push({ hpt: 20 });
    }
    ws['!rows'] = rowsHeights;

    // Column widths
    ws['!cols'] = [
      { wch: 22 }, // Name
      { wch: 16 }, // Phone Number
      { wch: 22 }, // Campaign
      { wch: 18 }, // Lead Category
      { wch: 16 }, // Service Booked?
      { wch: 18 }, // Vehicle Number
      { wch: 20 }, // Vehicle Model
      { wch: 22 }, // Showroom
      { wch: 16 }, // Service Plan
      { wch: 18 }, // Service Due Date
      { wch: 18 }, // Confirmed Date
      { wch: 26 }, // Disposition Detail
      { wch: 16 }, // Call Date
      { wch: 45 }, // Call Summary
    ];

    // Enable Excel auto-filter on header
    const lastColLetter = XLSXStyle.utils.encode_col(numCols - 1);
    ws['!autofilter'] = { ref: `A1:${lastColLetter}${numRows}` };

    XLSXStyle.utils.book_append_sheet(wb, ws, 'Keerthi Report');
    const iso = new Date().toISOString().slice(0, 10);
    XLSXStyle.writeFile(wb, `Keerthi_HotWarm_Report_${iso}.xlsx`);
    setStatusMsg(`Exported ${keerthiReportRows.length} Keerthi leads.`);
    setStatusType('ok');
  }

  async function copyQualityReport() {
    if (!qualityReport) return;
    const lines = [
      `Post-Sales Data Quality - ${qualityReport.title}`,
      `Copy/export: ${qualityReport.canExport ? 'READY' : 'BLOCKED'}`,
      ...(qualityReport.summary || []),
      '',
      ...qualityReport.warnings.map((w: any) => `${w.level.toUpperCase()}: ${w.text}`),
      '',
      ...qualityReport.samples.flatMap((s: any) => [s.title, ...s.rows.map((r: string) => `- ${r}`), '']),
    ];
    await copyText(lines.join('\n'), 'Copied quality report.');
  }

  function exportToExcel() {
    log('Exporting Excel, rows:', processedData.length);
    if (!processedData.length) return;
    if (qualityReport && !qualityReport.canExport) {
      setStatusMsg('Export is blocked.'); setStatusType('err');
      return;
    }
    const OUTPUT_COLUMNS = getOutputColumnsForDealer(dealerKey);
    const headers = OUTPUT_COLUMNS.map(c => c.header);
    const keys = OUTPUT_COLUMNS.map(c => c.key);
    const sorted = getSortedData(processedData);
    const startIdNum = parseInt(leadIdStart, 10) || 0;
    const finalRows = startIdNum > 0
      ? sorted.map((r, i) => ({ ...r, lead_id: `L-${startIdNum + i}` }))
      : sorted;
    const dataRows = [headers, ...finalRows.map(r => keys.map(k => excelSafe(r[k] ?? '')))];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dataRows), 'Output');

    const isPR = dealerKey === 'perfect_riders_service';
    if (bookedRows.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
        ['PHONE_NUMBER', 'VEHICLE_MODEL', 'VIN_NUMBER', 'DISPOSITION_DETAILS', 'LOCATION', 'CALL_DATE (MM/DD/YYYY)', 'Perfect Riders CRE Remarks', 'COMMON REMARKS'],
        ...bookedRows.map(r => [r.phone_number || '', r.vehicle_model || '', r.vin_number || '', r.updated_disposition || r.disposition_detail || r.disposition || '', isPR ? extractPerfectRidersLocation(r.summary || r.disposition_detail) : '', r.call_date || '', isPR ? extractPerfectRidersCRE(r.summary || r.updated_disposition || r.disposition_detail) : '', ''].map(excelSafe)),
      ]), 'Service Booked');
    }
    if (completedRows.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
        ['PHONE_NUMBER', 'VEHICLE_MODEL', 'VIN_NUMBER', 'DISPOSITION_DETAILS', 'LOCATION', 'CALL_DATE (MM/DD/YYYY)', 'Perfect Riders CRE Remarks'],
        ...completedRows.map(r => [r.phone_number || '', r.vehicle_model || '', r.vin_number || '', r.updated_disposition || r.disposition_detail || r.disposition || '', isPR ? extractPerfectRidersLocation(r.summary || r.disposition_detail) : '', r.call_date || '', isPR ? extractPerfectRidersCRE(r.summary || r.updated_disposition || r.disposition_detail) : ''].map(excelSafe)),
      ]), 'Service Completed');
    }
    if (notInterestedRows.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
        ['PHONE_NUMBER', 'VEHICLE_MODEL', 'VIN_NUMBER', 'SUMMARY', 'CALL_DATE (MM/DD/YYYY)', 'Perfect Riders CRE Remarks'],
        ...notInterestedRows.map(r => [r.phone_number || '', r.vehicle_model || '', r.vin_number || '', r.summary || '', r.call_date || '', isPR ? extractPerfectRidersCRE(r.summary || r.updated_disposition || r.disposition_detail) : ''].map(excelSafe)),
      ]), 'Not Interested');
    }

    const safeName = dealer.name.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '');
    XLSX.writeFile(wb, `AutoNage_Post_Sales_${safeName}.xlsx`);
  }

  function resetAll() {
    log('Reset'); setRawFile1(null); setRawFile2(null);
    setFromDate('');
    setToDate('');
    processedDataRef.current = [];
    setProcessedData([]); setQualityReport(null); setKeerthiReportRows([]);
    setBookedRows([]); setCompletedRows([]); setNotInterestedRows([]);
    setShowResults(false); setSessionCount(0); aiProgress.reset(); setAiValidated(false);
    setSortKey(null); setSortDir(null);
    setFile1Status('Drag and drop or click to browse');
    setFile2Status('Drag and drop or click to browse');
    setHasFile1(false); setHasFile2(false);
    setStatusMsg(''); setStatusType('');
    if (file1Ref.current) file1Ref.current.value = '';
    if (file2Ref.current) file2Ref.current.value = '';
  }

  function cancelAiValidation() {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    aiProgress.abort('AI validation cancelled.');
    aiValidationRef.current = false;
    abortRef.current = null;
  }

  function validateDispositionsWithLLM(force = false) {
    if (!processedData.length) return;
    if (aiValidationRef.current) return;
    log('AI validation started, candidates:', processedData.filter(r => r.session_status === 'completed').length);

    const isRerun = force || aiValidated;
    if (isRerun) {
      // ponytail: immediately remove 16-column table and reset AI fields for fresh run
      setKeerthiReportRows([]);
      setAiValidated(false);
      const currentRows = processedDataRef.current.length ? processedDataRef.current : processedData;
      const resetRows = currentRows.map(r => {
        const next: Record<string, string> = {
          ...r,
          ...(r._orig_disposition !== undefined ? { disposition: r._orig_disposition, disposition_detail: r._orig_disposition } : {}),
          updated_disposition: '',
          _ai_status: '',
          ai_reason: '',
          confirmed_date: '',
        };
        delete next._orig_disposition;
        return next;
      });
      processedDataRef.current = resetRows;
      setProcessedData(resetRows);
    }

    const dealerCfg = DEALERSHIPS[dealerKey];
    const dealerName = dealerCfg ? dealerCfg.name : 'Unknown Dealership';
    const DEALER_LANGUAGES: Record<string, string[]> = {
      perfect_riders_service: ['Kannada', 'English'],
      fortune_service: ['Telugu', 'English'],
      saisamarth: ['English'],
      ambal_service: ['Tamil', 'English'],
      bullmen_service: ['Tamil', 'English'],
      pressana_service_feedback: ['Tamil', 'English'],
      pressana_post_service_feedback: ['Tamil', 'English'],
      suryabala_service: ['Tamil', 'English'],
      icare_feedback: ['Tamil', 'English'],
      fortune_toyota_wa: ['English'],
      perfect_rider_wa: ['English'],
      keerthi_triumph: ['Kannada', 'English', 'Hindi'],
      kt_due_overdue: ['Kannada', 'English', 'Hindi'],
      kt_expiry_date: ['Kannada', 'English', 'Hindi'],
      kt_both: ['Kannada', 'English', 'Hindi'],
    };
    const supportedLangs = DEALER_LANGUAGES[dealerKey] || ['English'];

    const getAuth = (k: string) => (typeof window !== 'undefined' ? (sessionStorage.getItem(k) || localStorage.getItem(k)) : '') || '';
    if (!getAuth('gryd_token') || !getAuth('gryd_session_id')) {
      setStatusMsg('Not signed in or session expired. Please log in again.');
      setStatusType('warn');
      return;
    }

    // Filter rows with completed session_status (matching original HTML logic)
    const candidates: { index: number; summary: string; history: string; currentDisp: string; callDate: string; outcome: string; vehicleModel: string; campaignId: string; dealerName: string; supportedLanguages: string }[] = [];
    for (let i = 0; i < processedData.length; i++) {
      const r = processedData[i];
      const summ = (r.session_summary || '').trim();
      const hist = (r.session_history || '').trim();
      const disp = (r.disposition_detail || r.disposition || '').trim();
      if ((r.session_status || '').trim().toLowerCase() === 'completed') {
        candidates.push({
          index: i,
          summary: summ,
          history: hist,
          currentDisp: disp,
          callDate: r.call_date || '',
          outcome: r.outcome || '',
          vehicleModel: r.vehicle_model || '',
          campaignId: r.campaign_id || '',
          dealerName,
          supportedLanguages: supportedLangs.join(', '),
        });
      }
    }

    if (!candidates.length) {
      setStatusMsg('No rows with session summaries to validate.'); setStatusType('warn');
      return;
    }

    aiValidationRef.current = true;
    aiProgress.begin(candidates.length);
    aiProgress.setDone(0, 'AI validating dispositions…');

    abortRef.current = new AbortController();
    const abortController = abortRef.current;
    const BATCH_SIZE = 12;

    // Cache check
    const cacheInput = candidates.map(c => `${c.summary}||${c.history}||${c.currentDisp}||${c.callDate}||${c.outcome}||${c.vehicleModel}||${c.campaignId}||${c.dealerName}||${c.supportedLanguages}`).join('|');
    const cacheKey = 'ps-disp-validate-v19-history-' + hashStr(cacheInput);
    if (isRerun && typeof window !== 'undefined') {
      try { localStorage.removeItem(cacheKey); } catch { /* ignore */ }
    }
    const cached = isRerun ? null : (typeof window !== 'undefined' ? localStorage.getItem(cacheKey) : null);
    let cachedParsed: any[] | null = null;
    if (cached) {
      try { cachedParsed = JSON.parse(cached); } catch { /* ignore */ }
    }

    if (cachedParsed) {
      // Cache hit — apply directly
      const correctedResults: Record<number, string> = {};
      const confirmedDates: Record<number, string> = {};
      const aiReasons: Record<number, string> = {};
      const summaryOverrides: Record<number, string> = {};
      for (const item of cachedParsed) {
        if (item.isCorrect === false && item.correctedDisposition) {
          correctedResults[item.rowIndex] = item.correctedDisposition;
        }
        if (item.confirmedDate) {
          confirmedDates[item.rowIndex] = item.confirmedDate;
        }
        if (item.reason) {
          aiReasons[item.rowIndex] = item.reason;
        }
        if (item.updatedSummary) {
          summaryOverrides[item.rowIndex] = item.updatedSummary;
        }
      }
      applyCorrections(candidates, correctedResults, confirmedDates, aiReasons, summaryOverrides);
      if (Object.keys(correctedResults).length > 0) aiProgress.markCorrected(Object.keys(correctedResults).length);
      aiProgress.complete(Object.keys(correctedResults).length > 0
        ? `AI validation complete (from cache) — ${Object.keys(correctedResults).length} disposition(s) corrected.`
        : 'AI validation complete (from cache) — all dispositions appear correct.');
      aiValidationRef.current = false;
      return;
    }

    const correctedResults: Record<number, string> = {};
    const confirmedDates: Record<number, string> = {};
    const summaryOverrides: Record<number, string> = {};
    const buildGrydHeaders = () => {
      const cfg = (typeof window !== 'undefined' ? (window as any).JEJO_CONFIG : null) || {};
      return {
        'X-GRYD-TOKEN': getAuth('gryd_token'),
        'X-GRYD-SESSION-ID': getAuth('gryd_session_id'),
        'X-GRYD-ENTERPRISE-ID': getAuth('gryd_enterprise_id') || 'autocrm',
        'X-GRYD-SIGNUP-TOKEN': cfg.grydSignupToken || '',
        'X-GRYD-APPLICATION-ID': 'autocrm',
      };
    };

    runLlmBatches({
      items: candidates,
      batchSize: BATCH_SIZE,
      maxConcurrent: 4,
      minGapMs: 100,
      maxRetries: 2,
      requestTimeoutMs: 120000,
      buildPrompt: (batch, batchIndex) => {
        const prompt = buildDispoValidationPrompt(
          batch.map((c: any) => ({
            summary: c.summary,
            history: c.history,
            currentDisp: c.currentDisp,
            dealerName: c.dealerName,
            supportedLanguages: c.supportedLanguages,
            vehicleModel: c.vehicleModel,
            outcome: c.outcome,
            callDate: c.callDate,
            campaignId: c.campaignId,
            rowIndex: c.index,
          })),
          batchIndex,
          BATCH_SIZE
        );
        if (!prompt) return null;
        return { system: prompt.system, user: prompt.user, temperature: prompt.temperature, maxTokens: prompt.maxTokens };
      },
      buildHeaders: buildGrydHeaders,
      parseResponse: (text, batch, batchIndex) => {
        return parseLlmResponse(text, batchIndex, BATCH_SIZE, batch);
      },
      onProgress: (done, total, message, pct) => {
        aiProgress.setDone(done, message);
      },
      signal: abortController.signal,
    }).then(async (result) => {
      if (result.aborted || !aiValidationRef.current) {
        aiProgress.abort('AI validation cancelled.');
        aiValidationRef.current = false;
        abortRef.current = null;
        return;
      }

      // Collect corrections from runner results
      const aiReasons: Record<number, string> = {};
      const mismatchedForVerify: { rowIndex: number; summary: string; history: string }[] = [];
      for (let ri = 0; ri < candidates.length; ri++) {
        const dec = result.results.get(ri) as any;
        if (dec) {
          if (dec.isCorrect === false && dec.correctedDisposition) {
            correctedResults[candidates[ri].index] = dec.correctedDisposition;
          }
          if (dec.confirmedDate) {
            confirmedDates[candidates[ri].index] = dec.confirmedDate;
          }
          if (dec.reason) {
            aiReasons[candidates[ri].index] = dec.reason;
          }
          if (dec.summaryMatches === false && candidates[ri].history.trim().length >= 30) {
            mismatchedForVerify.push({ rowIndex: candidates[ri].index, summary: candidates[ri].summary, history: candidates[ri].history });
          }
        }
      }

      if (mismatchedForVerify.length > 0 && !abortController.signal.aborted) {
        const confirmedNew = await verifyMismatchedSummaries({
          items: mismatchedForVerify,
          buildHeaders: buildGrydHeaders,
          onProgress: (msg) => aiProgress.setDone(candidates.length, msg),
          signal: abortController.signal,
        });
        if (confirmedNew.size > 0 && !abortController.signal.aborted) {
          const revalCandidates = candidates
            .filter(c => confirmedNew.has(c.index))
            .map(c => {
              const newSumm = confirmedNew.get(c.index)!;
              summaryOverrides[c.index] = newSumm;
              return { ...c, summary: newSumm };
            });
          aiProgress.setDone(candidates.length, `Re-validating ${revalCandidates.length} row(s) with updated transcript summaries…`);
          const revalRes = await runLlmBatches({
            items: revalCandidates,
            batchSize: BATCH_SIZE,
            maxConcurrent: 4,
            minGapMs: 100,
            maxRetries: 2,
            requestTimeoutMs: 120000,
            buildPrompt: (batch, batchIndex) => {
              const prompt = buildDispoValidationPrompt(
                batch.map((c: any) => ({
                  summary: c.summary,
                  history: c.history,
                  currentDisp: c.currentDisp,
                  dealerName: c.dealerName,
                  supportedLanguages: c.supportedLanguages,
                  vehicleModel: c.vehicleModel,
                  outcome: c.outcome,
                  callDate: c.callDate,
                  campaignId: c.campaignId,
                  rowIndex: c.index,
                })),
                batchIndex,
                BATCH_SIZE
              );
              if (!prompt) return null;
              return { system: prompt.system, user: prompt.user, temperature: prompt.temperature, maxTokens: prompt.maxTokens };
            },
            buildHeaders: buildGrydHeaders,
            parseResponse: (text, batch, batchIndex) => parseLlmResponse(text, batchIndex, BATCH_SIZE, batch),
            signal: abortController.signal,
          });
          if (!revalRes.aborted) {
            revalCandidates.forEach((rc, idx) => {
              const dec = revalRes.results.get(idx) as any;
              if (!dec) return;
              if (dec.isCorrect === false && dec.correctedDisposition) {
                correctedResults[rc.index] = dec.correctedDisposition;
              } else {
                delete correctedResults[rc.index];
              }
              if (dec.confirmedDate) confirmedDates[rc.index] = dec.confirmedDate;
              if (dec.reason) aiReasons[rc.index] = dec.reason;
            });
          }
        }
      }

      if (abortController.signal.aborted || !aiValidationRef.current) {
        aiProgress.abort('AI validation cancelled.');
        aiValidationRef.current = false;
        abortRef.current = null;
        return;
      }

      // Save to cache
      const cacheArray = candidates.map((c, idx) => {
        const dec = result.results.get(idx) as any;
        const corrected = correctedResults[c.index] ?? null;
        const isCorrect = corrected === null;
        const confirmedDate = confirmedDates[c.index] || dec?.confirmedDate || null;
        const reason = aiReasons[c.index] || dec?.reason || '';
        const updatedSummary = summaryOverrides[c.index] || null;
        return { rowIndex: c.index, isCorrect, correctedDisposition: corrected, confirmedDate, reason, updatedSummary };
      });
      try { if (typeof window !== 'undefined') localStorage.setItem(cacheKey, JSON.stringify(cacheArray)); } catch { /* ignore */ }

      applyCorrections(candidates, correctedResults, confirmedDates, aiReasons, summaryOverrides);
      const correctedCount = Object.keys(correctedResults).length;
      const summaryCount = Object.keys(summaryOverrides).length;
      const isWaDealer = dealerKey === 'fortune_toyota_wa' || dealerKey === 'perfect_rider_wa';
      if (correctedCount > 0) aiProgress.markCorrected(correctedCount);
      const summaryNote = summaryCount > 0 ? ` ${summaryCount} summary(s) updated.` : '';
      aiProgress.complete(correctedCount > 0
        ? `AI validation complete — ${correctedCount} disposition(s) corrected.${summaryNote} Check the ${isWaDealer ? 'Disposition' : 'Updated Disposition'} column.`
        : `AI validation complete — all dispositions appear correct.${summaryNote}`);
      log('AI validation done, corrected:', correctedCount, 'summaries updated:', summaryCount);
      aiValidationRef.current = false;
      abortRef.current = null;
    }).catch((err) => {
      aiProgress.abort('AI validation failed.');
      aiValidationRef.current = false;
      abortRef.current = null;
    });
  }

  function applyCorrections(
    candidates: { index: number }[],
    correctedResults: Record<number, string>,
    confirmedDates: Record<number, string>,
    aiReasons: Record<number, string> = {},
    summaryOverrides: Record<number, string> = {}
  ) {
    const current = processedDataRef.current.length > 0 ? processedDataRef.current : processedData;
    const isWaDealer = dealerKey === 'fortune_toyota_wa' || dealerKey === 'perfect_rider_wa';
    const updated = current.map((r, idx) => {
      let newR = { ...r };
      let modified = false;

      if (summaryOverrides[idx] !== undefined) {
        newR.session_summary = summaryOverrides[idx];
        if ('summary' in newR) newR.summary = summaryOverrides[idx];
        modified = true;
      }

      if (correctedResults[idx] !== undefined) {
        if (isWaDealer) {
          if (newR._orig_disposition === undefined) newR._orig_disposition = newR.disposition || '';
          newR.disposition = correctedResults[idx];
          newR.disposition_detail = correctedResults[idx];
        }
        newR.updated_disposition = correctedResults[idx];
        newR._ai_status = 'corrected';
        modified = true;
      } else if (candidates.some(c => c.index === idx) && !newR._ai_status) {
        newR._ai_status = 'verified';
        modified = true;
      }

      if (confirmedDates[idx] !== undefined) {
        newR.confirmed_date = confirmedDates[idx];
        modified = true;
      }

      if (aiReasons[idx] !== undefined) {
        newR.ai_reason = aiReasons[idx];
        modified = true;
      }

      return modified ? newR : r;
    });

    processedDataRef.current = updated;
    setProcessedData(updated);

    // Re-classify preview rows after corrections (deduplicated by phone)
    setBookedRows(dedupeByPhone(updated.filter(isServiceBooked)));
    setCompletedRows(dedupeByPhone(updated.filter(r => !isServiceBooked(r) && isServiceCompleted(r))));
    setNotInterestedRows(dedupeByPhone(updated.filter(r => !isServiceBooked(r) && !isServiceCompleted(r) && isNotInterested(r))));

    if (['keerthi_triumph', 'kt_due_overdue', 'kt_expiry_date', 'kt_both'].includes(dealerKey)) {
      const kReport = buildKeerthiReport(updated);
      setKeerthiReportRows(kReport);
      log(`Generated Keerthi report: ${kReport.length} hot/warm rows`);
    } else {
      setKeerthiReportRows([]);
    }
    setAiValidated(true);
  }

  function handleFile1Change(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    const v = validateFileSync(f);
    if (!v.valid) { setFile1Status(v.error!); return; }
    setRawFile1(f); setFile1Status(`Loaded: ${f.name}`); setHasFile1(true);
    setShowResults(false);
    processedDataRef.current = [];
    setProcessedData([]);
    setKeerthiReportRows([]);
    setAiValidated(false);
    setQualityReport(null);
    setBookedRows([]);
    setCompletedRows([]);
    setNotInterestedRows([]);
    setStatusMsg('');
    setStatusType('');
    log('File 1 loaded:', f.name);
  }
  function handleFile2Change(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    const v = validateFileSync(f);
    if (!v.valid) { setFile2Status(v.error!); return; }
    setRawFile2(f); setFile2Status(`Loaded: ${f.name}`); setHasFile2(true);
    setShowResults(false);
    processedDataRef.current = [];
    setProcessedData([]);
    setKeerthiReportRows([]);
    setAiValidated(false);
    setQualityReport(null);
    setBookedRows([]);
    setCompletedRows([]);
    setNotInterestedRows([]);
    setStatusMsg('');
    setStatusType('');
    log('File 2 loaded:', f.name);
  }

  function handleDrop1(e: React.DragEvent) {
    e.preventDefault(); setDragOver1(false);
    const f = e.dataTransfer.files[0]; if (!f) return;
    const dt = new DataTransfer(); dt.items.add(f);
    if (file1Ref.current) { file1Ref.current.files = dt.files; file1Ref.current.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  function handleDrop2(e: React.DragEvent) {
    e.preventDefault(); setDragOver2(false);
    const f = e.dataTransfer.files[0]; if (!f) return;
    const dt = new DataTransfer(); dt.items.add(f);
    if (file2Ref.current) { file2Ref.current.files = dt.files; file2Ref.current.dispatchEvent(new Event('change', { bubbles: true })); }
  }

  const OUTPUT_COLUMNS = getOutputColumnsForDealer(dealerKey);
  const sortedData = getSortedData(processedData);
  const stats = showResults ? renderStats(processedData, bookedRows, completedRows, notInterestedRows, sessionCount) : null;
  const startIdNum = parseInt(leadIdStart, 10) || 0;
  const sortedInclude = sortedData.slice(0, previewLimit).map((r, i) => ({ ...r, lead_id: startIdNum > 0 ? `L-${startIdNum + i}` : '' })) as Record<string, string>[];
  const canExport = qualityReport?.canExport ?? false;

  return (
    <div className="sub-page">
      <header>
        <div className="header-inner">
          <div className="header-left">
            <BrandLogo />
            <div>
              <h1>Post-Sales Sync</h1>
              <div className="header-sub">AutoEngage → Zoho Master Sheet</div>
            </div>
          </div>
          <div className="header-right">
            <Nav />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main style={{ maxWidth: '1580px', width: '96%', margin: '0 auto', padding: '1.5rem 1rem' }}>
        <section className={styles.workflowPanel || styles['workflow-panel']}>
          <div className={styles['section-head']}>
            <div>
              <div className={styles.eyebrow}>Step 1</div>
              <div className={styles['section-title']}>Prepare the post-sales batch</div>
            </div>
            <div className={styles['section-note']}>Select dealership, upload Leads and Sessions exports, then process.</div>
          </div>

          <div className={styles['upload-grid']}>
            <div
              className={`${styles['drop-zone']} ${dragOver1 ? styles['drag-over'] : ''} ${hasFile1 ? styles['has-file'] : ''}`}
              onClick={() => file1Ref.current?.click()}
              onDragOver={e => { e.preventDefault(); setDragOver1(true); }}
              onDragLeave={() => setDragOver1(false)}
              onDrop={handleDrop1}
            >
              <div className={styles['dz-icon']}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg></div>
              <div className={styles['dz-label']}>File 1 — Leads</div>
              <div className={styles['dz-sublabel']}>Post-sales service reminder or feedback lead export</div>
              <div className={`${styles['dz-status']} ${hasFile1 ? styles.ok : ''}`}>{file1Status}</div>
              <input ref={file1Ref} type="file" aria-label="Upload Post-Sales Leads Export File" accept=".csv,.xlsx,.xls" onChange={handleFile1Change} style={{ display: 'none' }} />
            </div>
            <div
              className={`${styles['drop-zone']} ${dragOver2 ? styles['drag-over'] : ''} ${hasFile2 ? styles['has-file'] : ''}`}
              onClick={() => file2Ref.current?.click()}
              onDragOver={e => { e.preventDefault(); setDragOver2(true); }}
              onDragLeave={() => setDragOver2(false)}
              onDrop={handleDrop2}
            >
              <div className={styles['dz-icon']}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg></div>
              <div className={styles['dz-label']}>File 2 — Sessions</div>
              <div className={styles['dz-sublabel']}>AutoEngage sessions export for the same campaign batch</div>
              <div className={`${styles['dz-status']} ${hasFile2 ? styles.ok : ''}`}>{file2Status}</div>
              <input ref={file2Ref} type="file" aria-label="Upload Post-Sales Sessions Export File" accept=".csv,.xlsx,.xls" onChange={handleFile2Change} style={{ display: 'none' }} />
            </div>
          </div>

          <div className={styles['action-bar']}>
            <button className={`${styles.btn} ${styles['btn-primary']}`} onClick={processFiles} disabled={!rawFile1 || !rawFile2 || processing}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg> Process Files
            </button>
            <div className={styles['control-group']}>
              <span className={styles['control-label']}>Campaign Type</span>
              <div className={styles['select-wrapper']}>
                <select className="custom-select" value={dealerKey} onChange={e => {
                  const newKey = e.target.value;
                  setDealerKey(newKey);
                  if (['keerthi_triumph', 'kt_due_overdue', 'kt_expiry_date', 'kt_both'].includes(newKey)) {
                    if (aiValidated) {
                      const data = processedDataRef.current.length > 0 ? processedDataRef.current : processedData;
                      setKeerthiReportRows(buildKeerthiReport(data));
                    }
                  } else {
                    setKeerthiReportRows([]);
                  }
                }} style={{ padding: '0.5rem 1.8rem 0.5rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--bg)', color: 'var(--text)', fontSize: '0.85rem', cursor: 'pointer', appearance: 'none', fontFamily: 'var(--body)' }}>
                  <option value="ambal_service">Post-Sales Voice</option>
                  <option value="fortune_toyota_wa">Post-Sales WhatsApp</option>
                </select>
              </div>
            </div>
            <div className={styles['control-group']}>
              <span className={styles['control-label']}>Lead ID</span>
              <input type="number" className={styles['lead-id-input']} value={leadIdStart} onChange={e => setLeadIdStart(e.target.value)} placeholder="e.g. 8173" min={1} />
            </div>
            <div className={styles['control-group']}>
              <span className={styles['control-label']}>Language</span>
              <div className={styles['select-wrapper']}>
                <select className="custom-select" value={language} onChange={e => setLanguage(e.target.value)} style={{ padding: '0.5rem 1.8rem 0.5rem 0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--bg)', color: 'var(--text)', fontSize: '0.85rem', cursor: 'pointer', appearance: 'none', fontFamily: 'var(--body)' }}>
                  <option value="English">English</option>
                  <option value="Hindi">Hindi</option>
                  <option value="Kannada">Kannada</option>
                  <option value="Tamil">Tamil</option>
                  <option value="Malayalam">Malayalam</option>
                </select>
              </div>
            </div>
            <div className={styles['control-group']}>
              <span className={styles['control-label']}>From</span>
              <input type="date" className={styles['date-input']} value={fromDate} onChange={e => setFromDate(e.target.value)} />
            </div>
            <div className={styles['control-group']}>
              <span className={styles['control-label']}>To</span>
              <input type="date" className={styles['date-input']} value={toDate} onChange={e => setToDate(e.target.value)} />
            </div>
            {showResults && (
              <>
                <button className={`${styles.btn} ${styles['btn-success']}`} onClick={copyData} disabled={!canExport}>Copy Master Rows</button>
                <button className={`${styles.btn} ${styles['btn-success']}`} onClick={exportToExcel} disabled={!canExport}>Export Excel</button>
                <button className={`${styles.btn} ${styles['btn-secondary']}`} onClick={() => validateDispositionsWithLLM(aiValidated)} style={{ display: showResults ? '' : 'none' }}>{aiValidated ? 'Re-run AI' : 'Validate with AI'}</button>
                <button className={`${styles.btn} ${styles['btn-secondary']}`} onClick={resetAll}>Reset</button>
              </>
            )}
            <span className={`${styles['status-msg']} ${statusType ? styles[statusType] : ''}`}>{statusMsg}</span>
          </div>
        </section>

        {/* AI Status Bar */}
        <BatchProgressBar
          state={aiProgress.state}
          onDismiss={() => aiProgress.reset()}
          onRetry={() => validateDispositionsWithLLM(true)}
          onCancel={cancelAiValidation}
          retryLabel="↻ Re-run AI"
        />

        <section className={styles.resultsPanel || styles['results-panel']}>
          <div className={styles['section-head']}>
            <div>
              <div className={styles.eyebrow}>Step 2</div>
              <div className={styles['section-title']}>Review output</div>
            </div>
          </div>

          {showResults && stats && (
            <>
              <div className={styles['stats-bar']} style={{ display: 'flex' }}>
                <div className={styles['stat-card']}><div className={styles['stat-label']}>Sessions</div><div className={`${styles['stat-val']} ${styles.blue}`}>{stats.sessionsIn}</div></div>
                <div className={styles['stat-card']}><div className={styles['stat-label']}>Output</div><div className={`${styles['stat-val']} ${styles.blue}`}>{stats.leads}</div></div>
                <div className={styles['stat-card']}><div className={styles['stat-label']}>Matched</div><div className={`${styles['stat-val']} ${styles.green}`}>{stats.matched}</div></div>
                <div className={styles['stat-card']}><div className={styles['stat-label']}>Service Booked</div><div className={`${styles['stat-val']} ${styles.green}`}>{stats.booked}</div></div>
                <div className={styles['stat-card']}><div className={styles['stat-label']}>Service Completed</div><div className={`${styles['stat-val']} ${styles.green}`}>{stats.completed}</div></div>
                <div className={styles['stat-card']}><div className={styles['stat-label']}>Not Interested</div><div className={`${styles['stat-val']} ${styles.amber}`}>{stats.notInterested}</div></div>
                <div className={styles['stat-card']}><div className={styles['stat-label']}>Not Connected</div><div className={`${styles['stat-val']} ${styles.red}`}>{stats.notConnected}</div></div>
                <div className={styles['stat-card']}><div className={styles['stat-label']}>Unknown</div><div className={`${styles['stat-val']} ${styles.amber}`}>{stats.unknown}</div></div>
              </div>

              {/* Quality Card */}
              {qualityReport && (
                <details className={`${styles['quality-card']} ${styles[qualityReport.state] || ''}`} style={{ display: 'block' }}>
                  <summary style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', cursor: 'pointer', listStyle: 'none', padding: '0.25rem 0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <span className={styles.eyebrow} style={{ margin: 0 }}>Data quality</span>
                      <span style={{ fontSize: '0.84rem', fontWeight: 600, color: qualityReport.warnings.filter((w: any) => w.level !== 'info').length > 0 ? 'var(--warn)' : 'var(--success)' }}>
                        {qualityReport.warnings.filter((w: any) => w.level !== 'info').length > 0
                          ? `${qualityReport.warnings.filter((w: any) => w.level !== 'info').length} warning(s) — click to inspect`
                          : 'All checks passed'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles['btn-secondary']}`}
                      onClick={(e) => { e.preventDefault(); copyQualityReport(); }}
                      style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem', height: 'auto' }}
                    >
                      Copy Report
                    </button>
                  </summary>
                  <div className={styles['quality-body']} style={{ marginTop: '0.75rem' }}>
                    <div>
                      <div className={styles['quality-list-title']}>Warnings</div>
                      {qualityReport.warnings.filter((w: any) => w.level !== 'info').map((w: any, i: number) => (
                        <div key={i} className={`${styles['quality-item']} ${styles[w.level] || ''}`}>{w.text}</div>
                      ))}
                    </div>
                    <div>
                      <div className={styles['quality-list-title']}>Samples</div>
                      {qualityReport.samples.map((s: any, i: number) => (
                        <div key={i} className={`${styles['quality-item']} ${styles.info || ''}`}>
                          <strong style={{ display: 'block', marginBottom: '0.25rem' }}>{s.title}</strong>
                          {s.rows.map((rowText: string, j: number) => (
                            <div key={j} style={{ fontFamily: 'var(--mono)', fontSize: '0.76rem' }}>{rowText}</div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </details>
              )}

              {/* Main Output Table */}
              <div className={styles['table-wrapper']} style={{ display: 'block' }}>
                <div className={styles['table-header']} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div><div className={styles['table-title']}>Zoho Master Sheet Preview</div><div className={styles['table-caption']}>{processedData.length > previewLimit ? `Showing first ${previewLimit} of ${processedData.length} rows` : `${processedData.length} rows`}</div></div>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles['btn-secondary']}`}
                    onClick={() => {
                      const disps = processedData
                        .filter(r => String(r.exclusion_flag || '').toUpperCase() !== 'YES')
                        .map(r => r.updated_disposition || r.disposition_detail || r.disposition)
                        .filter(Boolean);
                      const dateVal = processedData.find(r => r.call_date)?.call_date || '';
                      const report = formatDispositionReport(disps, dateVal);
                      navigator.clipboard.writeText(report).then(() => {
                        setStatusMsg('Copied WhatsApp Disposition Report.');
                        setStatusType('ok');
                      }).catch(() => {});
                    }}
                    style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem', height: 'auto' }}
                  >
                    Copy WhatsApp Report
                  </button>
                </div>
                <div className={styles['table-scroll']}>
                  <table>
                    <thead><tr>
                      {OUTPUT_COLUMNS.map(col => {
                        const isCurrentSort = sortKey === col.key;
                        const sortArrow = isCurrentSort ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';
                        return (
                          <th
                            key={col.key}
                            className={styles['th-sortable']}
                            onClick={() => toggleSort(col.key!)}
                            title={`Click to sort by ${col.header}`}
                            style={{ cursor: 'pointer', userSelect: 'none' }}
                          >
                            {col.header}{sortArrow}
                          </th>
                        );
                      })}
                    </tr></thead>
                    <tbody>
                      {sortedInclude.map((r, i) => (
                        <tr key={i}>
                          {OUTPUT_COLUMNS.map(col => {
                            const val = r[col.key] || '';
                            if (col.key === 'phone_number') return <td key={col.key} className={styles['cell-phone']}>{esc(val)}</td>;
                            if (col.key === 'call_recording' && val) {
                              const href = safeRecordingHref(val);
                              return href ? <td key={col.key}><a className={styles['cell-url']} href={href} target="_blank" rel="noopener noreferrer">Recording</a></td> : <td key={col.key}>{esc(val)}</td>;
                            }
                            if (col.key === 'updated_disposition' || ((dealerKey === 'fortune_toyota_wa' || dealerKey === 'perfect_rider_wa') && col.key === 'disposition' && r._ai_status)) {
                              const st = r._ai_status || '';
                              let badge = '<span class="' + (styles['ai-badge'] || 'ai-badge') + ' ' + (styles.pending || 'pending') + '">—</span>';
                              if (st === 'corrected') badge = '<span class="' + (styles['ai-badge'] || 'ai-badge') + ' ' + (styles.corrected || 'corrected') + '">✎ </span>';
                              else if (st === 'verified') badge = '<span class="' + (styles['ai-badge'] || 'ai-badge') + ' ' + (styles.verified || 'verified') + '">✓ </span>';
                              return <td key={col.key} dangerouslySetInnerHTML={{ __html: badge + esc(val) }} />;
                            }
                            return <td key={col.key} title={val}>{esc(val)}</td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Keerthi Client Report Table */}
              {['keerthi_triumph', 'kt_due_overdue', 'kt_expiry_date', 'kt_both'].includes(dealerKey) && aiValidated && (
                <div className={styles['table-wrapper']} style={{ display: 'block' }}>
                  <div className={styles['table-header']}>
                    <div>
                      <div className={styles['table-title']}>HOT/WARM LEADS</div>
                      <div className={styles['table-caption']}>{keerthiReportRows.length} rows</div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button className={`${styles.btn} ${styles['btn-success']}`} onClick={copyKeerthiReport} disabled={keerthiReportRows.length === 0}>Copy Report</button>
                      <button className={`${styles.btn} ${styles['btn-success']}`} onClick={exportKeerthiReport} disabled={keerthiReportRows.length === 0}>Export to Excel</button>
                    </div>
                  </div>
                  {keerthiReportRows.length === 0 ? (
                    <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                      No Hot or Warm leads found after AI validation.
                    </div>
                  ) : (
                    <div className={styles['table-scroll']}>
                      <table>
                        <thead>
                          <tr>
                            {['Name', 'Phone Number', 'Campaign', 'Lead Category', 'Service Booked?', 'Vehicle Number', 'Vehicle Model', 'Showroom', 'Service Plan', 'Service Due Date', 'Confirmed Date', 'Disposition Detail', 'Call Date', 'Call Summary'].map(k => (
                              <th key={k}>{k}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {keerthiReportRows.slice(0, previewLimit).map((r, i) => (
                            <tr key={i}>
                              <td>{esc(r['Name'])}</td>
                              <td className={styles['cell-phone']}>{esc(r['Phone Number'])}</td>
                              <td>{esc(r['Campaign'])}</td>
                              <td>{esc(r['Lead Category'])}</td>
                              <td>{esc(r['Service Booked?'])}</td>
                              <td>{esc(r['Vehicle Number'])}</td>
                              <td>{esc(r['Vehicle Model'])}</td>
                              <td>{esc(r['Showroom'])}</td>
                              <td>{esc(r['Service Plan'])}</td>
                              <td>{esc(r['Service Due Date'])}</td>
                              <td>{esc(r['Confirmed Date'])}</td>
                              <td>{esc(r['Disposition Detail'])}</td>
                              <td>{esc(r['Call Date'])}</td>
                              <td>{esc(r['Call Summary'])}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {!showResults && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '1rem', alignItems: 'center', padding: '1rem 1.1rem', marginBottom: '1rem', border: '1px dashed var(--border)', borderRadius: 'var(--radius-lg)', background: 'var(--accent-soft-p, var(--accent-soft))' }}>
              <div>
                <strong style={{ display: 'block', marginBottom: '0.2rem', fontFamily: 'var(--sans)', fontSize: '1rem' }}>Waiting for data</strong>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>Upload leads and sessions files then click Process Files. Results will appear here.</p>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }} aria-hidden="true">
                <span style={{ padding: '0.42rem 0.62rem', border: '1px solid var(--border)', borderRadius: '999px', background: 'rgba(255,255,255,0.04)', color: 'var(--text-dim)', fontSize: '0.76rem', fontWeight: 700 }}>Upload</span>
                <span style={{ padding: '0.42rem 0.62rem', border: '1px solid var(--border)', borderRadius: '999px', background: 'rgba(255,255,255,0.04)', color: 'var(--text-dim)', fontSize: '0.76rem', fontWeight: 700 }}>Process</span>
                <span style={{ padding: '0.42rem 0.62rem', border: '1px solid var(--border)', borderRadius: '999px', background: 'rgba(255,255,255,0.04)', color: 'var(--text-dim)', fontSize: '0.76rem', fontWeight: 700 }}>Review</span>
                <span style={{ padding: '0.42rem 0.62rem', border: '1px solid var(--border)', borderRadius: '999px', background: 'rgba(255,255,255,0.04)', color: 'var(--text-dim)', fontSize: '0.76rem', fontWeight: 700 }}>Export</span>
              </div>
            </div>
          )}
        </section>
      </main>
      <footer>AutoNage — Post-Sales Disposition Sync</footer>
      <ProcessingOverlay show={processing} message="Processing files…" />
    </div>

  );
}
