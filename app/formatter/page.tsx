'use client';
import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import Nav from '@/components/Nav';
import BrandLogo from '@/components/BrandLogo';
import ThemeToggle from '@/components/ThemeToggle';
import ProcessingOverlay from '@/components/ProcessingOverlay';
import { MappingModal } from '@/components/MappingModal';
import { readFileAsArrayBuffer, esc, excelSafe, validateFileSync } from '@/lib/data-pipeline';
import {
  autoMapHeaders,
  buildHeaderSignature,
  clearSessionMapping,
  collectSamples,
  loadSessionMapping,
  saveSessionMapping,
  type MappingRow,
} from '@/lib/column-mapping';
import * as XLSX from 'xlsx';
import {
  TEMPLATES,
  FormatterTemplate,
  buildTargetSources,
  getNativeMode,
  resolveTemplateForMode,
  normalizeHeader,
  normalizeToyotaVehicleModel,
  normalizeMahindraVehicleName,
  canonicalHeader,
  cleanPhoneNumber,
  formatAnantSheetBase,
} from './templates';
import styles from './formatter.module.css';

const AE_BATCH_STORAGE_KEY = 'jejo-ae-batch-export-v1';
const AE_BATCH_SIZE_KEY = 'jejo-ae-batch-size';
const FORMATTER_TEMPLATE_KEY = 'jejo-formatter-template';
const FORMATTER_MODE_KEY = 'jejo-formatter-multisheet-mode';

interface ParsedResult {
  data: Record<string, string>[];
  rawHeaders: string[];
}

interface AuditSection {
  title: string;
  level: string;
  rows: string[];
}

interface MappingAudit {
  hasWarnings: boolean;
  sections: AuditSection[];
}

interface GroupedSet {
  name: string;
  rows: Record<string, string>[];
}

export default function FormatterPage() {
  const log = (...args) => console.log('[Formatter]', ...args);
  log('Page mounted');
  const { isAuthenticated, loading } = useAuth();
  const router = useRouter();

  const [rawFile, setRawFile] = useState<File | null>(null);
  const [templateId, setTemplateId] = useState<string>('standard');
  const [multiSheetMode, setMultiSheetMode] = useState<'presales' | 'postsales'>('presales');
  const [outputRows, setOutputRows] = useState<Record<string, string>[]>([]);
  const [groupedSets, setGroupedSets] = useState<GroupedSet[]>([]);
  const [inputRowCount, setInputRowCount] = useState(0);
  const [mappedCells, setMappedCells] = useState(0);
  const [defaultCells, setDefaultCells] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [statusType, setStatusType] = useState('');
  const [fileStatus, setFileStatus] = useState('No file selected');
  const [processing, setProcessing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [startLead, setStartLead] = useState(1);
  const [numBatches, setNumBatches] = useState(1);
  const [batchSize, setBatchSize] = useState(100);
  const [audit, setAudit] = useState<MappingAudit | null>(null);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [hasFile, setHasFile] = useState(false);
  const [serviceDueDate, setServiceDueDate] = useState('');
  const [dueDateTargets, setDueDateTargets] = useState<Set<string>>(new Set());
  const [dueDropdownOpen, setDueDropdownOpen] = useState(false);
  const [mappingModalOpen, setMappingModalOpen] = useState(false);
  const [mappingRows, setMappingRows] = useState<MappingRow[]>([]);
  const [uploadedHeaders, setUploadedHeaders] = useState<string[]>([]);
  const [columnSamples, setColumnSamples] = useState<Record<string, string[]>>({});
  const [activeOutputOrder, setActiveOutputOrder] = useState<string[] | null>(null);
  const pendingParseRef = useRef<{ ab: ArrayBuffer; mode: 'multisheet' | 'single'; sheets?: { sheetName: string; parsed: ParsedResult }[]; parsed?: ParsedResult; sessionKey: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dueDropdownRef = useRef<HTMLDivElement>(null);
  const batchFingerprintRef = useRef('');
  const batchInputRowCountRef = useRef(0);
  const batchTemplateIdRef = useRef('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(AE_BATCH_SIZE_KEY);
      if (saved) {
        const v = parseInt(saved, 10);
        if (v > 0) setBatchSize(v);
      }
      const savedTpl = localStorage.getItem(FORMATTER_TEMPLATE_KEY);
      if (savedTpl && (savedTpl === 'standard' || TEMPLATES[savedTpl]?.splitBySheet)) {
        setTemplateId(savedTpl);
      }
      const savedMode = localStorage.getItem(FORMATTER_MODE_KEY);
      if (savedMode === 'presales' || savedMode === 'postsales') {
        setMultiSheetMode(savedMode);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!dueDropdownOpen) return;
    function onDocClick(e: MouseEvent) {
      if (dueDropdownRef.current && !dueDropdownRef.current.contains(e.target as Node)) {
        setDueDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [dueDropdownOpen]);

  useEffect(() => {
    if (!loading && !isAuthenticated) router.replace('/login');
  }, [loading, isAuthenticated, router]);

  const template = resolveTemplateForMode(templateId, multiSheetMode);

  function readAeBatchStore(): Record<string, unknown> {
    try { return JSON.parse(localStorage.getItem(AE_BATCH_STORAGE_KEY) || '{}'); }
    catch { return {}; }
  }

  function writeAeBatchStore(store: Record<string, unknown>) {
    try { localStorage.setItem(AE_BATCH_STORAGE_KEY, JSON.stringify(store)); }
    catch { /* quota */ }
  }

  function getSavedBatchProgress(fp: string, tId: string, rowCount: number) {
    const store = readAeBatchStore();
    const rec = store[fp] as Record<string, unknown> | undefined;
    if (!rec || rec.templateId !== tId || Number(rec.inputRowCount) !== Number(rowCount)) return null;
    return { nextLeadIndex: Number(rec.nextLeadIndex) || 1 };
  }

  function saveBatchProgress(fp: string, tId: string, rowCount: number, nextLeadIndex: number) {
    const store = readAeBatchStore();
    store[fp] = { templateId: tId, inputRowCount: rowCount, nextLeadIndex };
    writeAeBatchStore(store);
  }

  function clearBatchProgressForFingerprint(fp: string) {
    const store = readAeBatchStore();
    delete store[fp];
    writeAeBatchStore(store);
  }

  function fileBatchFingerprint(file: File, rowCount: number): string {
    return [file.name, String(file.size), String(file.lastModified), String(rowCount)].join('|');
  }

  function cellToString(val: unknown): string {
    if (val == null) return '';
    if (typeof val === 'number') {
      if (Number.isInteger(val) && val > 40000 && val < 200000) {
        const d = new Date((val - 25569) * 86400 * 1000);
        if (!isNaN(d.getTime())) {
          const dd = String(d.getDate()).padStart(2, '0');
          const mm = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()];
          const yy = String(d.getFullYear()).slice(-2);
          return `${dd}-${mm}-${yy}`;
        }
      }
      if (Number.isInteger(val)) return String(val);
      if (val > 999999 && Math.abs(val - Math.round(val)) < 0.01) return String(Math.round(val));
    }
    return String(val).trim();
  }

  function limitedRows(rows: string[], emptyText: string): string[] {
    if (!rows.length) return [emptyText];
    const limit = 8;
    const shown = rows.slice(0, limit);
    if (rows.length > limit) shown.push('+' + (rows.length - limit) + ' more');
    return shown;
  }

  function buildMappingHint() {
    const t = template;
    const lines: string[] = [];
    for (const [src, trg] of Object.entries(t.sourceToTarget || {})) lines.push(src + ' -> ' + trg);
    if (t.multiSource) {
      for (const [tgt, arr] of Object.entries(t.multiSource)) {
        lines.push('[' + tgt + ' alt] ' + arr.join(' | '));
      }
    }
    for (const [key, val] of Object.entries(t.defaults || {})) lines.push('[default] ' + key + ' = ' + val);
    return lines.join(' | ');
  }

  function extractSheetRows(ws: XLSX.WorkSheet, allTargetKeys: Set<string>): ParsedResult & { maxMatches: number } {
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true }) as unknown[][];
    if (rows.length < 1) return { data: [], rawHeaders: [], maxMatches: -1 };

    let bestHeaderIndex = 0;
    let maxMatches = -1;
    for (let i = 0; i < Math.min(rows.length, 25); i++) {
      const candidateHeaders = rows[i].map(cellToString).map(normalizeHeader);
      const matches = candidateHeaders.filter(h => h && allTargetKeys.has(h)).length;
      if (matches > maxMatches) {
        maxMatches = matches;
        bestHeaderIndex = i;
      }
    }

    if (maxMatches === 0) {
      if (rows.length < 2) return { data: [], rawHeaders: [], maxMatches: 0 };
      const rawHeaders = rows[0].map(cellToString);
      const headers = rawHeaders.map(normalizeHeader);
      const data: Record<string, string>[] = [];
      for (let i = 1; i < rows.length; i++) {
        const raw = rows[i] as unknown[];
        if (!raw || raw.every(c => cellToString(c) === '')) continue;
        const obj: Record<string, string> = {};
        for (let j = 0; j < headers.length; j++) obj[headers[j]] = cellToString(raw[j]);
        data.push(obj);
      }
      return { data, rawHeaders, maxMatches: 0 };
    }

    const rawHeaders = rows[bestHeaderIndex].map(cellToString);
    const headers = rawHeaders.map(normalizeHeader);
    const data: Record<string, string>[] = [];
    for (let i = bestHeaderIndex + 1; i < rows.length; i++) {
      const raw = rows[i] as unknown[];
      if (!raw || raw.every(c => cellToString(c) === '')) continue;
      const obj: Record<string, string> = {};
      for (let j = 0; j < headers.length; j++) {
        if (headers[j]) obj[headers[j]] = cellToString(raw[j]);
      }
      data.push(obj);
    }
    return { data, rawHeaders, maxMatches };
  }

  function parseSheet(ab: ArrayBuffer, tmpl: FormatterTemplate): ParsedResult {
    const wb = XLSX.read(ab, { type: 'array', raw: true, cellText: false, cellDates: false, codepage: 65001 });
    const targetSources = buildTargetSources(tmpl);
    const allTargetKeys = new Set<string>();
    for (const keys of Object.values(targetSources)) keys.forEach(k => allTargetKeys.add(k));

    let bestResult: (ParsedResult & { maxMatches: number }) | null = null;
    for (const sheetName of wb.SheetNames) {
      const res = extractSheetRows(wb.Sheets[sheetName], allTargetKeys);
      if (res.maxMatches < 0) continue;
      if (!bestResult || res.maxMatches > bestResult.maxMatches) {
        bestResult = res;
      }
      if (res.maxMatches >= 3) break;
    }

    if (!bestResult || bestResult.maxMatches === 0) {
      const fallback = extractSheetRows(wb.Sheets[wb.SheetNames[0]], allTargetKeys);
      return { data: fallback.data, rawHeaders: fallback.rawHeaders };
    }
    return { data: bestResult.data, rawHeaders: bestResult.rawHeaders };
  }

  function parseAllSheets(ab: ArrayBuffer, tmpl: FormatterTemplate): { sheetName: string; parsed: ParsedResult }[] {
    const wb = XLSX.read(ab, { type: 'array', raw: true, cellText: false, cellDates: false, codepage: 65001 });
    const targetSources = buildTargetSources(tmpl);
    const allTargetKeys = new Set<string>();
    for (const keys of Object.values(targetSources)) keys.forEach(k => allTargetKeys.add(k));

    const results: { sheetName: string; parsed: ParsedResult }[] = [];
    for (const sheetName of wb.SheetNames) {
      const res = extractSheetRows(wb.Sheets[sheetName], allTargetKeys);
      if (res.data.length > 0) {
        results.push({ sheetName, parsed: { data: res.data, rawHeaders: res.rawHeaders } });
      }
    }
    return results;
  }

  function firstMappedCell(inputRow: Record<string, string>, canonicalKeys: string[]): string {
    if (!canonicalKeys?.length) return '';
    for (const ck of canonicalKeys) {
      const v = inputRow[ck];
      if (v !== undefined && v !== null && v !== '') return v;
    }
    return '';
  }

  function buildMappingAudit(tmpl: FormatterTemplate, parsed: ParsedResult, rows: Record<string, string>[]): MappingAudit {
    const headerSet = new Set(parsed.rawHeaders.map(normalizeHeader).filter(Boolean));
    const targetSources = buildTargetSources(tmpl);
    const mappingEntries = Object.entries(targetSources).map(([target, keys]) => ({
      target, keys, matchedKeys: keys.filter(k => headerSet.has(k)),
    }));
    const matched = mappingEntries.filter(e => e.matchedKeys.length);
    const missing = mappingEntries.filter(e => !e.matchedKeys.length);
    const usedSourceKeys = new Set<string>();
    matched.forEach(e => e.matchedKeys.forEach(k => usedSourceKeys.add(k)));
    const defaults = Object.entries(tmpl.defaults || {});
    const blankColumns = tmpl.outputOrder.filter(key => rows.every(row => String(row[key] || '').trim() === ''));
    const ignoredHeaders = parsed.rawHeaders.filter(header => {
      const key = normalizeHeader(header);
      return key && !usedSourceKeys.has(key);
    });

    return {
      hasWarnings: Boolean(missing.length || blankColumns.length),
      sections: [
        { title: 'Matched mappings', level: matched.length ? 'ok' : 'warn', rows: limitedRows(matched.map(e => e.target + ' <- ' + e.matchedKeys.join(', ')), 'No template mappings matched.') },
        { title: 'Missing source columns', level: missing.length ? 'warn' : 'ok', rows: limitedRows(missing.map(e => e.target + ' (need: ' + e.keys.join(', ') + ')'), 'None') },
        { title: 'Defaults applied', level: defaults.length ? 'info' : 'ok', rows: limitedRows(defaults.map(p => p[0] + ' = ' + p[1]), 'None') },
        { title: 'Blank output columns', level: blankColumns.length ? 'warn' : 'ok', rows: limitedRows(blankColumns, 'None') },
        { title: 'Ignored upload columns', level: ignoredHeaders.length ? 'info' : 'ok', rows: limitedRows(ignoredHeaders, 'None') },
      ],
    };
  }

  function formatParsedRows(
    data: Record<string, string>[],
    tmpl: FormatterTemplate,
    targetSources: Record<string, string[]>,
  ): { rows: Record<string, string>[]; mappedCount: number; defaultCount: number } {
    const rows: Record<string, string>[] = [];
    let mappedCount = 0;
    let defaultCount = 0;

    for (const inputRow of data) {
      const out: Record<string, string> = {};
      for (const key of tmpl.outputOrder) {
        const keys = targetSources[key];
        const rawVal = keys?.length ? firstMappedCell(inputRow, keys) : '';
        if (rawVal !== '') {
          out[key] = key.includes('phone') ? cleanPhoneNumber(rawVal) : rawVal;
          mappedCount++;
        } else if (tmpl.defaults[key] !== undefined) {
          out[key] = tmpl.defaults[key];
          defaultCount++;
        } else {
          out[key] = '';
        }
      }
      if (tmpl.normalizeToyotaModels && out.vehicle_model) {
        out.vehicle_model = normalizeToyotaVehicleModel(out.vehicle_model);
      }
      if (tmpl.normalizeMahindraModels && out.interested_vehicle_name) {
        out.interested_vehicle_name = normalizeMahindraVehicleName(out.interested_vehicle_name);
      }
      rows.push(out);
    }
    return { rows, mappedCount, defaultCount };
  }

  function extractAgentName(raw: string): string {
    const m = raw.match(/\(([^)]*)\)/);
    const inside = m ? m[1].trim() : '';
    return inside || raw.replace(/\([^)]*\)/g, '').trim() || 'Unassigned';
  }

  function formatCalendarDate(isoDate: string): string {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-');
    if (!y || !m || !d) return isoDate;
    return `${d}/${m}/${y}`;
  }

  function applyDueDateToRows(rows: Record<string, string>[], formattedDate: string, onlyEmpty = false): Record<string, string>[] {
    if (!formattedDate) return rows;
    return rows.map(r => {
      if (onlyEmpty && String(r.next_service_due || '').trim() !== '') return r;
      return { ...r, next_service_due: formattedDate };
    });
  }

  function applyServiceDueDate() {
    const formatted = formatCalendarDate(serviceDueDate);
    if (!formatted || !outputRows.length) return;

    if (groupedSets.length > 0) {
      if (groupedSets.length > 1 && dueDateTargets.size === 0) {
        setStatusMsg('Select at least one sheet to apply the due date.');
        setStatusType('warn');
        return;
      }
      const applyAllSingle = groupedSets.length === 1;
      const updatedSets = groupedSets.map(set => {
        if (applyAllSingle || dueDateTargets.has(set.name)) {
          return { ...set, rows: applyDueDateToRows(set.rows, formatted, false) };
        }
        return set;
      });
      setGroupedSets(updatedSets);
      setOutputRows(updatedSets.flatMap(s => s.rows));
      setDueDropdownOpen(false);
      const scopeLabel = applyAllSingle
        ? `all ${updatedSets[0].rows.length} row(s)`
        : dueDateTargets.size === groupedSets.length
          ? `all ${groupedSets.length} sheets`
          : `${dueDateTargets.size} sheet(s)`;
      setStatusMsg(`Applied Next Service Due (${formatted}) to ${scopeLabel}.`);
      setStatusType('ok');
    } else {
      setOutputRows(prev => applyDueDateToRows(prev, formatted, false));
      setStatusMsg(`Applied Next Service Due (${formatted}) to all ${outputRows.length} row(s).`);
      setStatusType('ok');
    }
  }

  async function processFile(modeOverride?: 'presales' | 'postsales') {
    if (!rawFile) return;
    setProcessing(true);
    setStatusMsg('Parsing file...');
    setStatusType('');

    try {
      const ab = await readFileAsArrayBuffer(rawFile);
      const activeTemplate = resolveTemplateForMode(templateId, modeOverride ?? multiSheetMode);

      let sheets: { sheetName: string; parsed: ParsedResult }[] | undefined;
      let parsed: ParsedResult | undefined;
      let rawHeaders: string[] = [];
      let allData: Record<string, string>[] = [];

      if (activeTemplate.splitBySheet) {
        sheets = parseAllSheets(ab, activeTemplate);
        if (!sheets.length) {
          setStatusMsg('No data rows found in file.');
          setStatusType('err');
          setOutputRows([]);
          setGroupedSets([]);
          setInputRowCount(0);
          setProcessing(false);
          return;
        }
        const seen = new Set<string>();
        for (const s of sheets) {
          for (const h of s.parsed.rawHeaders) {
            if (!seen.has(h)) {
              seen.add(h);
              rawHeaders.push(h);
            }
          }
        }
        allData = sheets.flatMap(s => s.parsed.data);
      } else {
        parsed = parseSheet(ab, activeTemplate);
        if (!parsed.data.length) {
          setStatusMsg('No data rows found in file.');
          setStatusType('err');
          setOutputRows([]);
          setGroupedSets([]);
          setInputRowCount(0);
          setProcessing(false);
          return;
        }
        rawHeaders = parsed.rawHeaders;
        allData = parsed.data;
      }

      const samples = collectSamples(rawHeaders, allData);
      const targetSources = buildTargetSources(activeTemplate);
      const sessionKey = `${templateId}:${buildHeaderSignature(rawHeaders)}`;
      const autoRows = autoMapHeaders(activeTemplate.outputOrder, targetSources, rawHeaders, samples);
      const saved = loadSessionMapping(sessionKey);
      const initialRows = saved && saved.length === autoRows.length ? saved : autoRows;

      pendingParseRef.current = {
        ab,
        mode: activeTemplate.splitBySheet ? 'multisheet' : 'single',
        sheets,
        parsed,
        sessionKey,
      };
      setUploadedHeaders(rawHeaders);
      setColumnSamples(samples);
      setMappingRows(initialRows);
      setMappingModalOpen(true);
      setStatusMsg('Review column mapping to continue.');
      setStatusType('');
    } catch (err: unknown) {
      setStatusMsg('Error processing request.');
      setStatusType('err');
    } finally {
      setProcessing(false);
    }
  }

  function applyConfirmedMapping() {
    const pending = pendingParseRef.current;
    if (!pending) return;

    saveSessionMapping(pending.sessionKey, mappingRows);
    const enabledOrder = mappingRows.filter(r => r.enabled).map(r => r.target);
    const customSources: Record<string, string[]> = {};
    for (const r of mappingRows) {
      customSources[r.target] = r.enabled && r.source ? [normalizeHeader(r.source)] : [];
    }
    const customTemplate: FormatterTemplate = { ...template, outputOrder: enabledOrder };
    const preselectedDue = customTemplate.outputOrder.includes('next_service_due') ? formatCalendarDate(serviceDueDate) : '';

    if (pending.mode === 'multisheet' && pending.sheets) {
      const sheets = pending.sheets;
      const isInsuranceSingleSheet =
        templateId === 'anant_sales_multisheet' &&
        multiSheetMode === 'postsales' &&
        sheets.length === 1 &&
        sheets[0].parsed.rawHeaders.some(h => canonicalHeader(h) === canonicalHeader('Assigned To'));

      if (isInsuranceSingleSheet) {
        const parsed = sheets[0].parsed;
        const res = formatParsedRows(parsed.data, customTemplate, customSources);
        const rows = preselectedDue ? applyDueDateToRows(res.rows, preselectedDue, true) : res.rows;
        const colKey = canonicalHeader('Assigned To');
        const groupMap = new Map<string, Record<string, string>[]>();
        for (let i = 0; i < rows.length; i++) {
          const agent = extractAgentName(parsed.data[i]?.[colKey] || '');
          const list = groupMap.get(agent);
          if (list) list.push(rows[i]);
          else groupMap.set(agent, [rows[i]]);
        }
        const sets: GroupedSet[] = Array.from(groupMap.entries()).map(([name, groupRows]) => ({
          name: `Insurance_${name}`,
          rows: groupRows,
        }));
        setOutputRows(rows);
        setGroupedSets(sets);
        setInputRowCount(parsed.data.length);
        setMappedCells(res.mappedCount);
        setDefaultCells(res.defaultCount);
        setDueDateTargets(new Set(sets.map(s => s.name)));

        const mappingAudit = buildMappingAudit(customTemplate, parsed, rows);
        setAudit(mappingAudit);

        if (rawFile) {
          batchFingerprintRef.current = fileBatchFingerprint(rawFile, parsed.data.length);
        }
        batchInputRowCountRef.current = parsed.data.length;
        batchTemplateIdRef.current = templateId;
        setStartLead(1);
        setNumBatches(1);

        setStatusMsg(mappingAudit.hasWarnings
          ? `Formatted ${rows.length} insurance row(s) across ${sets.length} assignee(s). Review mapping audit before download.`
          : `Formatted ${rows.length} insurance row(s) across ${sets.length} assignee(s). Ready to download.`);
        setStatusType(mappingAudit.hasWarnings ? 'warn' : 'ok');
        setActiveOutputOrder(enabledOrder);
        setMappingModalOpen(false);
        return;
      }

      const sets: GroupedSet[] = [];
      const usedSetNames = new Set<string>();
      const rows: Record<string, string>[] = [];
      const mergedHeaders: string[] = [];
      const seenHeaders = new Set<string>();
      const allInputData: Record<string, string>[] = [];
      let mappedCount = 0;
      let defaultCount = 0;
      let totalInputRows = 0;

      for (const s of sheets) {
        const res = formatParsedRows(s.parsed.data, customTemplate, customSources);
        const finalRows = preselectedDue ? applyDueDateToRows(res.rows, preselectedDue, true) : res.rows;
        const baseSetName = templateId === 'anant_sales_multisheet'
          ? formatAnantSheetBase(s.sheetName)
          : s.sheetName;
        let normalizedSetName = baseSetName;
        let suffix = 2;
        while (usedSetNames.has(normalizedSetName)) {
          normalizedSetName = `${baseSetName}_${suffix}`;
          suffix += 1;
        }
        usedSetNames.add(normalizedSetName);
        sets.push({ name: normalizedSetName, rows: finalRows });
        rows.push(...finalRows);
        for (const h of s.parsed.rawHeaders) {
          if (!seenHeaders.has(h)) {
            seenHeaders.add(h);
            mergedHeaders.push(h);
          }
        }
        allInputData.push(...s.parsed.data);
        mappedCount += res.mappedCount;
        defaultCount += res.defaultCount;
        totalInputRows += s.parsed.data.length;
      }

      setOutputRows(rows);
      setGroupedSets(sets);
      setInputRowCount(totalInputRows);
      setMappedCells(mappedCount);
      setDefaultCells(defaultCount);
      setDueDateTargets(new Set(sets.map(s => s.name)));

      const mappingAudit = buildMappingAudit(customTemplate, { data: allInputData, rawHeaders: mergedHeaders }, rows);
      setAudit(mappingAudit);

      if (rawFile) {
        batchFingerprintRef.current = fileBatchFingerprint(rawFile, totalInputRows);
      }
      batchInputRowCountRef.current = totalInputRows;
      batchTemplateIdRef.current = templateId;
      setStartLead(1);
      setNumBatches(1);

      setStatusMsg(mappingAudit.hasWarnings
        ? `Formatted ${rows.length} row(s) across ${sets.length} sheet(s). Review mapping audit before download.`
        : `Formatted ${rows.length} row(s) across ${sets.length} sheet(s). Ready to download.`,
      );
      setStatusType(mappingAudit.hasWarnings ? 'warn' : 'ok');
    } else if (customTemplate.splitByColumn && pending.parsed) {
      const parsed = pending.parsed;
      const { rows: formattedRows, mappedCount, defaultCount } = formatParsedRows(parsed.data, customTemplate, customSources);
      const rows = preselectedDue ? applyDueDateToRows(formattedRows, preselectedDue, true) : formattedRows;
      const colKey = canonicalHeader(customTemplate.splitByColumn);
      const groupMap = new Map<string, Record<string, string>[]>();

      for (let i = 0; i < rows.length; i++) {
        const agent = extractAgentName(parsed.data[i]?.[colKey] || '');
        const list = groupMap.get(agent);
        if (list) list.push(rows[i]);
        else groupMap.set(agent, [rows[i]]);
      }

      const sets: GroupedSet[] = Array.from(groupMap.entries()).map(([name, groupRows]) => ({
        name,
        rows: groupRows,
      }));

      setOutputRows(rows);
      setGroupedSets(sets);
      setDueDateTargets(new Set(sets.map(s => s.name)));
      setInputRowCount(parsed.data.length);
      setMappedCells(mappedCount);
      setDefaultCells(defaultCount);

      const mappingAudit = buildMappingAudit(customTemplate, parsed, rows);
      setAudit(mappingAudit);

      if (rawFile) {
        batchFingerprintRef.current = fileBatchFingerprint(rawFile, parsed.data.length);
      }
      batchInputRowCountRef.current = parsed.data.length;
      batchTemplateIdRef.current = templateId;
      setStartLead(1);
      setNumBatches(1);

      setStatusMsg(mappingAudit.hasWarnings
        ? `Formatted ${rows.length} row(s) across ${sets.length} set(s). Review mapping audit before download.`
        : `Formatted ${rows.length} row(s) across ${sets.length} set(s). Ready to download.`,
      );
      setStatusType(mappingAudit.hasWarnings ? 'warn' : 'ok');
    } else if (pending.parsed) {
      const parsed = pending.parsed;
      const { rows: formattedRows, mappedCount, defaultCount } = formatParsedRows(parsed.data, customTemplate, customSources);
      const rows = preselectedDue ? applyDueDateToRows(formattedRows, preselectedDue, true) : formattedRows;

      setOutputRows(rows);
      setGroupedSets([]);
      setInputRowCount(parsed.data.length);
      setMappedCells(mappedCount);
      setDefaultCells(defaultCount);

      const mappingAudit = buildMappingAudit(customTemplate, parsed, rows);
      setAudit(mappingAudit);

      if (rawFile) {
        batchFingerprintRef.current = fileBatchFingerprint(rawFile, parsed.data.length);
      }
      batchInputRowCountRef.current = parsed.data.length;
      batchTemplateIdRef.current = templateId;
      setStartLead(1);
      setNumBatches(1);

      setStatusMsg(mappingAudit.hasWarnings
        ? `Formatted ${rows.length} row(s). Review mapping audit before download.`
        : `Formatted ${rows.length} row(s). Ready to download.`,
      );
      setStatusType(mappingAudit.hasWarnings ? 'warn' : 'ok');
    }

    setActiveOutputOrder(enabledOrder);
    setMappingModalOpen(false);
  }

  function downloadCsvSlice(fileName: string, headers: string[], slice: Record<string, string>[]) {
    const aoa: string[][] = [headers];
    for (const row of slice) aoa.push(headers.map(h => row[h] || ''));
    const csvRows = aoa.map(row => row.map(c => {
      const s = excelSafe(c);
      return /[\",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(','));
    const bom = '\uFEFF';
    const blob = new Blob([bom + csvRows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  function buildSetFileBase(safeSetName: string): string {
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const shortDate = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][now.getMonth()] + now.getDate();
    return template.shortDateFilename
      ? `${safeSetName}_${shortDate}`
      : template.splitByColumn
        ? `Insurance_${safeSetName}_${dateStr}`
        : `${safeSetName}_AutoEngage_${dateStr}`;
  }

  const effectiveOutputOrder = activeOutputOrder ?? template.outputOrder;

  async function exportSetFiles(set: GroupedSet, effectiveBatchSize: number, startDelayMs = 80, safeSetNameOverride?: string): Promise<{ filesWritten: number; exported: number }> {
    const headers = effectiveOutputOrder;
    const safeSetName = safeSetNameOverride ?? (set.name.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || 'Set');
    const total = set.rows.length;
    const num = Math.max(1, Math.ceil(total / effectiveBatchSize));
    let filesWritten = 0;
    let exported = 0;

    for (let b = 0; b < num; b++) {
      if (filesWritten > 0 && startDelayMs > 0) {
        await new Promise(r => setTimeout(r, startDelayMs));
      }
      const sliceStartIdx = b * effectiveBatchSize;
      const slice = set.rows.slice(sliceStartIdx, sliceStartIdx + effectiveBatchSize);
      const part = num > 1 ? '_batch' + (b + 1) : '';
      const fileName = `${buildSetFileBase(safeSetName)}${part}.csv`;
      downloadCsvSlice(fileName, headers, slice);
      exported += slice.length;
      filesWritten++;
    }
    return { filesWritten, exported };
  }

  async function downloadOutput() {
    if (!outputRows.length || exporting) return;
    setExporting(true);
    try {
      const effectiveBatchSize = Math.max(1, batchSize || 100);

      if (groupedSets.length > 0) {
        let totalFiles = 0;
        let totalExported = 0;
        const usedNames = new Set<string>();
        for (let i = 0; i < groupedSets.length; i++) {
          if (i > 0) await new Promise(r => setTimeout(r, 80));
          const base = groupedSets[i].name.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || 'Set';
          let uniqueName = base;
          let suffix = 2;
          while (usedNames.has(uniqueName)) {
            uniqueName = `${base}_${suffix++}`;
          }
          usedNames.add(uniqueName);
          const res = await exportSetFiles(groupedSets[i], effectiveBatchSize, 80, uniqueName);
          totalFiles += res.filesWritten;
          totalExported += res.exported;
        }
        setStatusMsg(`Downloaded ${totalFiles} file(s) across ${groupedSets.length} set(s), ${totalExported} lead(s).`);
        setStatusType('ok');
        return;
      }

      const total = outputRows.length;
      let start = startLead || 1;
      if (start < 1) start = 1;
      if (start > total) { setStatusMsg(`Start lead must be between 1 and ${total}.`); setStatusType('err'); return; }
      const remaining = total - start + 1;
      if (remaining < 1) { setStatusMsg('Nothing left to export.'); setStatusType('err'); return; }
      const maxBatches = Math.ceil(remaining / effectiveBatchSize);
      let num = numBatches || 1;
      if (num < 1) num = 1;
      if (num > maxBatches) num = maxBatches;

      const headers = effectiveOutputOrder;
      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10);
      const shortDate = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][now.getMonth()] + now.getDate();
      const safeName = template.label.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '');

      let exported = 0;
      let filesWritten = 0;

      for (let b = 0; b < num; b++) {
        const sliceStartIdx = start - 1 + b * effectiveBatchSize;
        if (sliceStartIdx >= total) break;
        const sliceLen = Math.min(effectiveBatchSize, total - sliceStartIdx);
        const slice = outputRows.slice(sliceStartIdx, sliceStartIdx + sliceLen);
        const part = num > 1 ? '_batch' + (b + 1) : '';
        const fileName = template.shortDateFilename
          ? `${safeName}_${shortDate}${part}.csv`
          : `${safeName}_AutoEngage_${dateStr}${part}.csv`;
        downloadCsvSlice(fileName, headers, slice);
        exported += sliceLen;
        filesWritten++;
      }

      const nextLeadIndex = start + exported;
      if (batchFingerprintRef.current && batchTemplateIdRef.current) {
        saveBatchProgress(batchFingerprintRef.current, batchTemplateIdRef.current, batchInputRowCountRef.current, nextLeadIndex);
      }
      if (nextLeadIndex <= total) {
        setStartLead(nextLeadIndex);
        const rem = total - nextLeadIndex + 1;
        setNumBatches(Math.max(1, Math.ceil(rem / effectiveBatchSize)));
      } else {
        setStartLead(1);
        setNumBatches(1);
      }
      setStatusMsg(`Downloaded ${filesWritten} file(s), ${exported} lead(s).`);
      setStatusType('ok');
    } finally {
      setExporting(false);
    }
  }

  function clearOutput() {
    setOutputRows([]);
    setGroupedSets([]);
    setDueDateTargets(new Set());
    setDueDropdownOpen(false);
    setInputRowCount(0);
    setMappedCells(0);
    setDefaultCells(0);
    setAudit(null);
    setActiveOutputOrder(null);
    setMappingModalOpen(false);
    pendingParseRef.current = null;
  }

  function handleReset() {
    setRawFile(null);
    setHasFile(false);
    setFileStatus('No file selected');
    setStatusMsg('');
    setStatusType('');
    setStartLead(1);
    setNumBatches(1);
    setServiceDueDate('');
    setDueDateTargets(new Set());
    setDueDropdownOpen(false);
    batchFingerprintRef.current = '';
    batchInputRowCountRef.current = 0;
    clearOutput();
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const v = validateFileSync(file);
    if (!v.valid) { setFileStatus(v.error!); return; }
    setRawFile(file);
    clearOutput();
    setFileStatus('Loaded: ' + file.name);
    setHasFile(true);
    setStatusMsg('File loaded. Click Format File.');
    setStatusType('');
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setFileDragOver(false);
    const f = e.dataTransfer.files[0];
    if (!f) return;
    const dt = new DataTransfer();
    dt.items.add(f);
    if (fileInputRef.current) {
      fileInputRef.current.files = dt.files;
      fileInputRef.current.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function handleTemplateChange(val: string) {
    setTemplateId(val);
    try { localStorage.setItem(FORMATTER_TEMPLATE_KEY, val); } catch {}
    if (val !== 'standard' && TEMPLATES[val]) {
      const nativeMode = getNativeMode(TEMPLATES[val]);
      setMultiSheetMode(nativeMode);
      try { localStorage.setItem(FORMATTER_MODE_KEY, nativeMode); } catch {}
    }
    setServiceDueDate('');
    clearOutput();
    if (rawFile) { setStatusMsg('Template changed. Click Format File again.'); setStatusType('warn'); }
  }

  function handleMultiSheetModeChange(mode: 'presales' | 'postsales') {
    setMultiSheetMode(mode);
    try { localStorage.setItem(FORMATTER_MODE_KEY, mode); } catch {}
    clearOutput();
    if (rawFile) {
      void processFile(mode);
    }
  }

  const mappingHint = buildMappingHint();
  const sortedRows = outputRows.slice(0, 250);

  let resumeData: { nextLeadIndex: number } | null = null;
  if (outputRows.length > 0 && batchFingerprintRef.current && batchTemplateIdRef.current) {
    resumeData = getSavedBatchProgress(batchFingerprintRef.current, batchTemplateIdRef.current, batchInputRowCountRef.current);
  }

  if (loading || !isAuthenticated) return null;

  return (
    <div className="sub-page">
      <header>
        <div className="header-inner">
          <div className="header-left">
            <BrandLogo />
            <div>
              <h1>AutoEngage Formatter</h1>
              <div className="header-sub">Client file → AutoEngage upload schema</div>
            </div>
          </div>
          <div className="header-right">
            <Nav />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main style={{ maxWidth: '1580px', width: '96%', margin: '0 auto', padding: '1.5rem 1rem' }}>
        <section className={styles.panel}>
          <div className={styles['card-header']}>
            <span className={styles['step-badge']}>STEP 1</span>
            <h3 className={styles['section-title']}>Template & Client File</h3>
            <span className={styles['card-desc']}>Choose template, drop client spreadsheet, and format to schema.</span>
          </div>
          <div className={styles.controls}>
            <div
              role="group"
              aria-label="Template category"
              style={{
                display: 'inline-flex',
                padding: 3,
                borderRadius: 10,
                border: '1px solid var(--border, rgba(255,255,255,0.14))',
                background: 'var(--surface-2, rgba(0,0,0,0.06))',
                gap: 2,
              }}
            >
              <button
                type="button"
                className={`${styles.btn} ${templateId === 'standard' ? styles['btn-primary'] : styles['btn-secondary']}`}
                style={{ border: 'none', padding: '0.4rem 0.85rem', fontSize: '0.84rem' }}
                onClick={() => {
                  if (templateId !== 'standard') {
                    handleTemplateChange('standard');
                  }
                }}
              >
                Standard
              </button>
              <button
                type="button"
                className={`${styles.btn} ${templateId !== 'standard' ? styles['btn-primary'] : styles['btn-secondary']}`}
                style={{ border: 'none', padding: '0.4rem 0.85rem', fontSize: '0.84rem' }}
                onClick={() => {
                  if (templateId === 'standard') {
                    const firstCustom = Object.entries(TEMPLATES).find(([, tpl]) => tpl.splitBySheet)?.[0] || 'anant_sales_multisheet';
                    handleTemplateChange(firstCustom);
                  }
                }}
              >
                Custom
              </button>
            </div>
            {templateId !== 'standard' && (
              <select className={styles.select} aria-label="Formatter Template" value={templateId} onChange={e => handleTemplateChange(e.target.value)}>
                {Object.entries(TEMPLATES)
                  .filter(([, tpl]) => Boolean(tpl.splitBySheet))
                  .map(([key, tpl]) => (
                    <option key={key} value={key}>{tpl.label}</option>
                  ))}
              </select>
            )}
            {(templateId === 'standard' || templateId === 'anant_sales_multisheet') && (
              <div
                role="group"
                aria-label="Sales stage mode"
                style={{
                  display: 'inline-flex',
                  padding: 3,
                  borderRadius: 10,
                  border: '1px solid var(--border, rgba(255,255,255,0.14))',
                  background: 'var(--surface-2, rgba(0,0,0,0.06))',
                  gap: 2,
                }}
              >
                <button
                  type="button"
                  className={`${styles.btn} ${multiSheetMode === 'presales' ? styles['btn-primary'] : styles['btn-secondary']}`}
                  style={{ border: 'none', padding: '0.4rem 0.85rem', fontSize: '0.84rem' }}
                  onClick={() => handleMultiSheetModeChange('presales')}
                >
                  Pre-Sales
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${multiSheetMode === 'postsales' ? styles['btn-primary'] : styles['btn-secondary']}`}
                  style={{ border: 'none', padding: '0.4rem 0.85rem', fontSize: '0.84rem' }}
                  onClick={() => handleMultiSheetModeChange('postsales')}
                >
                  Post-Sales
                </button>
              </div>
            )}
            <button type="button" className={`${styles.btn} ${styles['btn-primary']}`} onClick={() => void processFile()} disabled={!rawFile || processing}>
              {processing ? 'Formatting...' : 'Format File'}
            </button>
            {(hasFile || outputRows.length > 0) && (
              <button type="button" className={`${styles.btn} ${styles['btn-secondary']}`} style={{ marginLeft: 'auto' }} onClick={handleReset}>
                Reset
              </button>
            )}
          </div>

          {(multiSheetMode === 'postsales' || (template.outputOrder.includes('next_service_due') && outputRows.length > 0)) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', marginBottom: '0.85rem', padding: '0.65rem 0.9rem', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2, rgba(255,255,255,0.03))' }}>
              <label htmlFor="service-due-picker" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                Next Service Due Date:
              </label>
              <input
                id="service-due-picker"
                type="date"
                className={styles.select}
                style={{ width: 'auto', minWidth: 165 }}
                value={serviceDueDate}
                onChange={e => setServiceDueDate(e.target.value)}
              />
              {groupedSets.length > 1 && (
                <div ref={dueDropdownRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>Apply to:</span>
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={dueDropdownOpen}
                    className={styles.select}
                    style={{ width: 'auto', minWidth: 200, display: 'inline-flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', textAlign: 'left', cursor: 'pointer' }}
                    onClick={() => setDueDropdownOpen(prev => !prev)}
                  >
                    <span>
                      {dueDateTargets.size === groupedSets.length
                        ? `All Sheets (${groupedSets.length})`
                        : dueDateTargets.size === 0
                          ? 'Select sheets...'
                          : dueDateTargets.size === 1
                            ? Array.from(dueDateTargets)[0]
                            : `${dueDateTargets.size} of ${groupedSets.length} sheets`}
                    </span>
                    <span style={{ fontSize: '0.7rem', opacity: 0.75 }}>{dueDropdownOpen ? '▲' : '▼'}</span>
                  </button>

                  {dueDropdownOpen && (
                    <div
                      role="listbox"
                      aria-multiselectable="true"
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 4px)',
                        right: 0,
                        minWidth: 240,
                        maxHeight: 260,
                        overflowY: 'auto',
                        zIndex: 40,
                        background: 'var(--surface, #18181b)',
                        border: '1px solid var(--border, rgba(255,255,255,0.14))',
                        borderRadius: 10,
                        padding: '0.35rem',
                        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)',
                      }}
                    >
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.55rem',
                          padding: '0.45rem 0.6rem',
                          borderRadius: 6,
                          cursor: 'pointer',
                          fontSize: '0.84rem',
                          fontWeight: 700,
                          borderBottom: '1px solid var(--border, rgba(255,255,255,0.1))',
                          marginBottom: '0.25rem',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={dueDateTargets.size === groupedSets.length && groupedSets.length > 0}
                          onChange={e => {
                            if (e.target.checked) setDueDateTargets(new Set(groupedSets.map(s => s.name)));
                            else setDueDateTargets(new Set());
                          }}
                        />
                        <span>All Sheets ({groupedSets.length})</span>
                      </label>
                      {groupedSets.map((s, idx) => {
                        const checked = dueDateTargets.has(s.name);
                        return (
                          <label
                            key={idx}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.55rem',
                              padding: '0.4rem 0.6rem',
                              borderRadius: 6,
                              cursor: 'pointer',
                              fontSize: '0.83rem',
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem' }}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={e => {
                                  const next = new Set(dueDateTargets);
                                  if (e.target.checked) next.add(s.name);
                                  else next.delete(s.name);
                                  setDueDateTargets(next);
                                }}
                              />
                              <span>{s.name}</span>
                            </span>
                            <span style={{ fontSize: '0.76rem', opacity: 0.7 }}>({s.rows.length})</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              <button
                type="button"
                className={`${styles.btn} ${styles['btn-secondary']}`}
                onClick={applyServiceDueDate}
                disabled={!serviceDueDate || !outputRows.length}
              >
                Apply Due Date
              </button>
            </div>
          )}

          <div
            className={`${styles['drop-zone']} ${fileDragOver ? styles['drag-over'] : ''} ${hasFile ? styles['has-file'] : ''}`}
            onDragOver={e => { e.preventDefault(); setFileDragOver(true); }}
            onDragLeave={() => setFileDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <div className={styles['upload-row']}>
              <div className={styles['dz-icon-wrap']}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/></svg>
              </div>
              <div className={styles['dz-label']}>Upload client CSV/XLSX</div>
              <div className={styles['dz-sub']}>Click here or drag and drop your spreadsheet.</div>
            </div>
            <div className={`${styles.status} ${hasFile ? styles['ok'] : ''}`}>{fileStatus}</div>
            <input ref={fileInputRef} type="file" aria-label="Upload Client Data File" accept=".csv,.xlsx,.xls" onChange={handleFileChange} style={{ display: 'none' }} />
          </div>

          <div className={`${styles.status} ${statusType ? styles[statusType] : ''}`}>{statusMsg}</div>

          <div className={styles['batch-panel']} style={{ display: outputRows.length ? 'block' : 'none' }}>
            <div className={styles['batch-panel-title']}>Batch download</div>
            <div className={styles['batch-panel-note']}>
              Each file uses a <strong>header row</strong> plus up to <strong>{batchSize || 100} leads</strong> per batch.
            </div>
            {groupedSets.length === 0 && resumeData && resumeData.nextLeadIndex > 1 && (
              <>
                <div className={`${styles['resume-banner']} ${styles['show']}`}>
                  {resumeData.nextLeadIndex <= outputRows.length
                    ? `Previously exported up to lead ${resumeData.nextLeadIndex - 1} of ${outputRows.length}. Next lead: ${resumeData.nextLeadIndex}.`
                    : `Saved progress (lead ${resumeData.nextLeadIndex}) is past the end (${outputRows.length} leads).`
                  }
                </div>
                <div className={styles['resume-actions']}>
                  {resumeData.nextLeadIndex <= outputRows.length && (
                    <button className={`${styles.btn} ${styles['btn-primary']}`} onClick={() => {
                      setStartLead(resumeData.nextLeadIndex);
                      const rem = outputRows.length - resumeData.nextLeadIndex + 1;
                      setNumBatches(Math.max(1, Math.ceil(rem / (batchSize || 100))));
                    }}>
                      Continue from lead {resumeData.nextLeadIndex}
                    </button>
                  )}
                  <button className={`${styles.btn} ${styles['btn-secondary']}`} onClick={() => {
                    setStartLead(1);
                    setNumBatches(1);
                    if (batchFingerprintRef.current) clearBatchProgressForFingerprint(batchFingerprintRef.current);
                  }}>
                    {resumeData.nextLeadIndex <= outputRows.length ? 'Start from lead 1' : 'Start from lead 1 (clear saved position)'}
                  </button>
                </div>
              </>
            )}
            <div className={styles['batch-row']}>
              {groupedSets.length === 0 && (
                <>
                  <div className={styles['batch-field']}>
                    <label>Start at lead #</label>
                    <input type="number" min={1} value={startLead || ''} onChange={e => setStartLead(Math.max(0, parseInt(e.target.value, 10) || 0))} onBlur={() => { if (startLead < 1) setStartLead(1); }} />
                  </div>
                  <div className={styles['batch-field']}>
                    <label>Batches to download</label>
                    <input type="number" min={1} value={numBatches || ''} onChange={e => setNumBatches(Math.max(0, parseInt(e.target.value, 10) || 0))} onBlur={() => { if (numBatches < 1) setNumBatches(1); }} />
                  </div>
                </>
              )}
              <div className={styles['batch-field']}>
                <label>Batch size</label>
                <input type="number" min={1} value={batchSize || ''} onChange={e => { const v = Math.max(0, parseInt(e.target.value, 10) || 0); setBatchSize(v); if (v >= 1) { try { localStorage.setItem(AE_BATCH_SIZE_KEY, String(v)); } catch {} } }} onBlur={() => { const v = batchSize < 1 ? 100 : batchSize; setBatchSize(v); try { localStorage.setItem(AE_BATCH_SIZE_KEY, String(v)); } catch {} }} />
              </div>
              <div className={styles['batch-field']} style={{ marginLeft: 'auto', alignSelf: 'flex-end' }}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles['btn-primary']}`}
                  onClick={downloadOutput}
                  disabled={!outputRows.length || exporting}
                >
                  {exporting ? 'Exporting...' : 'Export Batches'}
                </button>
              </div>
            </div>
            <div className={`${styles['batch-hint']} ${styles.mono}`}>
              {outputRows.length > 0 && `${outputRows.length} lead(s) formatted.`}
            </div>
            {groupedSets.length === 0 && (
              <button className={styles['batch-forget']} onClick={() => {
                if (batchFingerprintRef.current) clearBatchProgressForFingerprint(batchFingerprintRef.current);
                setStatusMsg('Forgot saved batch progress.');
                setStatusType('ok');
              }}>Forget saved progress</button>
            )}
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles['card-header']}>
            <span className={styles['step-badge']}>STEP 2</span>
            <h3 className={styles['section-title']}>Output Preview & Export</h3>
            <span className={styles['card-desc']}>Spot-check converted rows and audit mapping quality.</span>
          </div>

          {outputRows.length > 0 ? (
            <>
              <div className={styles.stats}>
                <div className={styles.stat}><div className={styles['stat-label']}>Input Rows</div><div className={styles['stat-value']}>{inputRowCount}</div></div>
                <div className={styles.stat}><div className={styles['stat-label']}>Output Rows</div><div className={styles['stat-value']}>{outputRows.length}</div></div>
                <div className={styles.stat}><div className={styles['stat-label']}>Mapped Cells</div><div className={styles['stat-value']}>{mappedCells}</div></div>
                <div className={styles.stat}><div className={styles['stat-label']}>Default Cells</div><div className={styles['stat-value']}>{defaultCells}</div></div>
              </div>

              {audit && (
                <details className={styles['audit-card']} style={{ display: 'block' }}>
                  <summary style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', cursor: 'pointer', listStyle: 'none', padding: '0.2rem 0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', fontWeight: 600 }}>Mapping audit</span>
                      <span style={{ fontSize: '0.84rem', fontWeight: 600, color: audit.sections.filter(s => s.level === 'warn').length > 0 ? 'var(--warn)' : 'var(--success)' }}>
                        {audit.sections.filter(s => s.level === 'warn').length > 0
                          ? `${audit.sections.filter(s => s.level === 'warn').length} warning(s) — click to inspect`
                          : 'All columns mapped'}
                      </span>
                    </div>
                  </summary>
                  <div className={styles['audit-grid']} style={{ marginTop: '0.75rem' }}>
                    {audit.sections.map((s, i) => (
                      <div key={i} className={`${styles['audit-item']} ${styles[s.level]}`}>
                        <strong>{s.title}</strong>
                        {s.rows.map((r, j) => <div key={j}>{r}</div>)}
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {groupedSets.length > 0 && (
                <div className={styles['audit-card']} style={{ display: 'block', marginBottom: '1rem' }}>
                  <div className={styles['audit-title']}>Split sets ({groupedSets.length})</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))', gap: '0.5rem', marginTop: '0.5rem' }}>
                    {groupedSets.map((set, idx) => {
                      const safeSetName = set.name.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || 'Set';
                      const displayFileName = `${buildSetFileBase(safeSetName)}.csv`;
                      return (
                      <div key={idx} className={styles['audit-item']} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', padding: '0.5rem 0.75rem', minWidth: 0 }}>
                        <div style={{ minWidth: 0 }}>
                          <div title={displayFileName} style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayFileName}</div>
                          <div style={{ fontSize: '0.8rem', opacity: 0.8 }}>{set.rows.length} lead(s)</div>
                        </div>
                        <button
                          className={`${styles.btn} ${styles['btn-secondary']}`}
                          style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', flexShrink: 0 }}
                          disabled={exporting}
                          onClick={async () => {
                            if (exporting) return;
                            setExporting(true);
                            try {
                              const effectiveBatchSize = Math.max(1, batchSize || 100);
                              const res = await exportSetFiles(set, effectiveBatchSize, 80);
                              setStatusMsg(`Downloaded ${res.filesWritten} file(s) for ${set.name}, ${res.exported} lead(s).`);
                              setStatusType('ok');
                            } finally {
                              setExporting(false);
                            }
                          }}
                        >
                          Download
                        </button>
                      </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className={styles['table-wrap']} style={{ display: sortedRows.length ? 'block' : 'none' }}>
                <div className={styles['table-scroll']}>
                  <table>
                    <thead><tr>{effectiveOutputOrder.map(h => <th key={h}>{esc(h)}</th>)}</tr></thead>
                    <tbody>
                      {sortedRows.map((row, i) => (
                        <tr key={i}>{effectiveOutputOrder.map(h => <td key={h}>{esc(row[h])}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className={styles['empty-banner']}>
              <div>
                <div className={styles['empty-banner-title']}>Waiting for file formatting</div>
                <div className={styles['empty-banner-sub']}>Select a schema template and upload a client spreadsheet to review mapping and export batches.</div>
              </div>
              <div className={styles['empty-banner-steps']}>
                <span className={styles['empty-banner-step']}>1. Template</span>
                <span className={styles['empty-banner-step']}>2. Upload</span>
                <span className={styles['empty-banner-step']}>3. Format</span>
                <span className={styles['empty-banner-step']}>4. Export</span>
              </div>
            </div>
          )}
        </section>
      </main>
      <footer>AutoNage — AutoEngage Formatter</footer>
      <ProcessingOverlay show={processing} message="Formatting file…" />
      <MappingModal
        open={mappingModalOpen}
        title={`Verify column mapping — ${template.label}`}
        uploadedHeaders={uploadedHeaders}
        samples={columnSamples}
        rows={mappingRows}
        onChangeRows={setMappingRows}
        onReset={() => {
          if (!pendingParseRef.current) return;
          clearSessionMapping(pendingParseRef.current.sessionKey);
          const fresh = autoMapHeaders(template.outputOrder, buildTargetSources(template), uploadedHeaders, columnSamples);
          setMappingRows(fresh);
        }}
        onConfirm={applyConfirmedMapping}
        onClose={() => setMappingModalOpen(false)}
      />
    </div>
  );
}
