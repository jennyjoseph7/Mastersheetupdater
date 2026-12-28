'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import XLSXStyle from 'xlsx-js-style';
import { useAuth } from '@/hooks/useAuth';
import Nav from '@/components/Nav';
import BrandLogo from '@/components/BrandLogo';
import ThemeToggle from '@/components/ThemeToggle';
import ProcessingOverlay from '@/components/ProcessingOverlay';
import { processCreditData, formatNum, repairEncoding } from '@/app/credit-report/credit-utils';
import {
  ExecutiveAiCopy,
  ExecutiveDeckPayload,
  extractPdfTextWithOcria,
  parsePdfMetricsWithAi,
  parseCreditPptxFile,
  parseDataReportRows,
  buildExecutiveDeckPayload,
  generateExecutiveAiCopy,
  generateExecutivePptx,
  generateExecutivePrintHtml,
} from './executive-deck-utils';
import styles from './executive-deck.module.css';

const XLSX: any = XLSXStyle && (XLSXStyle as any).utils ? XLSXStyle : ((XLSXStyle as any).default || XLSXStyle);

async function readSpreadsheetRows(file: File): Promise<Record<string, any>[]> {
  const buffer = await file.arrayBuffer();
  let wb: any;
  if (file.name.toLowerCase().endsWith('.csv')) {
    let text = new TextDecoder('utf-8').decode(buffer);
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    text = repairEncoding(text);
    wb = XLSX.read(text, { type: 'string', cellDates: true });
  } else {
    wb = XLSX.read(buffer, { type: 'array', cellDates: true, codepage: 65001 });
  }
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return (XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, any>[]) || [];
}

function downloadBlob(data: Uint8Array, filename: string, mimeType: string) {
  const blob = new Blob([data as unknown as BlobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ExecutiveDeckPage() {
  const { isAuthenticated, loading, token, sessionId } = useAuth();
  const router = useRouter();

  const [creditFile, setCreditFile] = useState<File | null>(null);
  const [dataFile, setDataFile] = useState<File | null>(null);
  const [isPdfData, setIsPdfData] = useState(false);
  const [manualLeads, setManualLeads] = useState('');
  const [manualAttempts, setManualAttempts] = useState('');
  const [manualConnected, setManualConnected] = useState('');
  const [manualUniqueConnected, setManualUniqueConnected] = useState('');
  const [manualConversions, setManualConversions] = useState('');
  const [manualConvLabel, setManualConvLabel] = useState('Service Booked');
  const [manualCallbacks, setManualCallbacks] = useState('');
  const [manualFollowUps, setManualFollowUps] = useState('');
  const [manualWarm, setManualWarm] = useState('');
  const [manualSignals, setManualSignals] = useState('');
  const [clientName, setClientName] = useState('');
  const [useAiCopy, setUseAiCopy] = useState(true);
  const [dragTarget, setDragTarget] = useState<'credit' | 'data' | null>(null);

  const [processing, setProcessing] = useState(false);
  const [processingText, setProcessingText] = useState('Building deck...');
  const [statusMsg, setStatusMsg] = useState('');
  const [statusType, setStatusType] = useState<'ok' | 'err' | ''>('');
  const [payload, setPayload] = useState<ExecutiveDeckPayload | null>(null);

  const creditInputRef = useRef<HTMLInputElement>(null);
  const dataInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!loading && !isAuthenticated) router.replace('/login');
  }, [loading, isAuthenticated, router]);

  function validateFile(file: File | undefined, kind: 'credit' | 'data') {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const validCredit = lower.endsWith('.pptx') || lower.endsWith('.csv') || lower.endsWith('.xlsx') || lower.endsWith('.xls');
    const validData = lower.endsWith('.pdf') || lower.endsWith('.csv') || lower.endsWith('.xlsx') || lower.endsWith('.xls');
    if (kind === 'credit' && !validCredit) {
      setStatusType('err');
      setStatusMsg('Credit report must be a PPTX, CSV, XLSX, or XLS file.');
      return;
    }
    if (kind === 'data' && !validData) {
      setStatusType('err');
      setStatusMsg('Data report must be a PDF, CSV, XLSX, or XLS file.');
      return;
    }
    if (kind === 'credit') {
      setCreditFile(file);
      setClientName('');
      setPayload(null);
      setStatusMsg('');
      setStatusType('');
    } else {
      setDataFile(file);
      const isPdf = lower.endsWith('.pdf');
      setIsPdfData(isPdf);
      setStatusMsg('');
      setStatusType('');
      if (isPdf) {
        void runPdfAutoExtract(file);
      }
    }
  }

  async function runPdfAutoExtract(file: File) {
    setProcessing(true);
    setProcessingText('Starting OCRia-nano-1…');
    setStatusMsg('');
    setStatusType('');
    try {
      const ocrText = await extractPdfTextWithOcria(file, msg => setProcessingText(msg));
      if (!ocrText.trim()) {
        setStatusType('err');
        setStatusMsg('OCRia-nano-1 returned empty text. Enter the numbers manually below.');
        return;
      }

      setProcessingText('Auto-filling KPIs with AI service…');
      const extracted = await parsePdfMetricsWithAi(ocrText, token || '', sessionId || '');

      if (extracted.uniqueLeads) setManualLeads(String(extracted.uniqueLeads));
      if (extracted.totalAttempts) setManualAttempts(String(extracted.totalAttempts));
      if (extracted.connectedSessions) setManualConnected(String(extracted.connectedSessions));
      if (extracted.uniqueConnected) setManualUniqueConnected(String(extracted.uniqueConnected));
      if (extracted.conversions) setManualConversions(String(extracted.conversions));
      if (extracted.conversionLabel) setManualConvLabel(extracted.conversionLabel);
      if (extracted.callbacksRequested) setManualCallbacks(String(extracted.callbacksRequested));
      if (extracted.followUpRequired) setManualFollowUps(String(extracted.followUpRequired));
      if (extracted.warmOrPositive) setManualWarm(String(extracted.warmOrPositive));
      if (extracted.topSignals.length > 0) {
        setManualSignals(extracted.topSignals.map(s => `${s.label}: ${s.count}`).join('\n'));
      }

      setStatusType('ok');
      setStatusMsg(
        `OCRia-nano-1 + AI extracted KPIs from ${file.name}. Quick-check the numbers below before clicking Build.`
      );
    } catch (err: any) {
      setStatusType('err');
      setStatusMsg(err?.message || 'OCRia-nano-1 failed on this PDF. You can enter the KPIs manually below.');
    } finally {
      setProcessing(false);
    }
  }

  async function handleBuild(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!creditFile || !dataFile) {
      setStatusType('err');
      setStatusMsg('Upload both the credit report and the data report to continue.');
      return;
    }

    setProcessing(true);
    setProcessingText('Reading credit and data reports...');
    setStatusMsg('');
    setStatusType('');

    try {
      const isCreditPptx = creditFile.name.toLowerCase().endsWith('.pptx');
      const credits = isCreditPptx
        ? await parseCreditPptxFile(creditFile)
        : await readSpreadsheetRows(creditFile).then(rows => {
            if (!rows.length) throw new Error('Credit report contains no rows.');
            return processCreditData(rows, clientName.trim() || undefined);
          });

      let data;
      if (isPdfData) {
        const uniqueLeads = Math.max(0, Number(manualLeads) || 0);
        const totalAttempts = Math.max(uniqueLeads, Number(manualAttempts) || 0);
        if (!uniqueLeads && !totalAttempts) {
          throw new Error('Image-based PDFs need the KPI numbers below filled in before building the deck.');
        }
        const connectedSessions = Math.max(0, Number(manualConnected) || 0);
        const uniqueConnected = Math.max(0, Number(manualUniqueConnected) || 0);
        const conversions = Math.max(0, Number(manualConversions) || 0);
        const callbacksRequested = Math.max(0, Number(manualCallbacks) || 0);
        const followUpRequired = Math.max(0, Number(manualFollowUps) || 0);
        const warmOrPositive = Math.max(0, Number(manualWarm) || 0);
        const topSignals = manualSignals
          .split('\n')
          .map(line => line.trim())
          .filter(Boolean)
          .map(line => {
            const m = line.match(/^(.+?)[:=]\s*([\d,]+)$/);
            if (!m) return null;
            return { label: m[1].trim(), count: Number(m[2].replace(/,/g, '')) || 0 };
          })
          .filter((x): x is { label: string; count: number } => Boolean(x && x.count > 0))
          .slice(0, 7);

        data = {
          totalAttempts,
          uniqueLeads,
          connectedSessions,
          uniqueConnected: uniqueConnected || Math.min(uniqueLeads, connectedSessions),
          conversions,
          conversionLabel: manualConvLabel.trim() || 'Converted',
          warmOrPositive,
          callbacksRequested,
          followUpRequired,
          notConnected: Math.max(0, totalAttempts - connectedSessions),
          voicemail: 0,
          autoRetriggers: Math.max(0, totalAttempts - uniqueLeads),
          attemptsPerLead: uniqueLeads > 0 ? totalAttempts / uniqueLeads : 0,
          topSignals,
          voiceLeads: uniqueLeads,
          voiceAttempts: totalAttempts,
          voiceConnected: connectedSessions,
          voiceConversions: conversions,
          whatsAppLeads: 0,
          whatsAppAttempts: 0,
          whatsAppConnected: 0,
          whatsAppConversions: 0,
          sampleNotes: [],
          detectedCampaignType: 'post-sales' as const,
        };
      } else {
        const dataRows = await readSpreadsheetRows(dataFile);
        if (!dataRows.length) throw new Error('Data report contains no rows.');
        data = parseDataReportRows(dataRows);
      }
      const resolvedClient = clientName.trim() || credits.clientName || 'Client';

      let copy: ExecutiveAiCopy | undefined;
      if (useAiCopy && token) {
        setProcessingText('Drafting executive insights with AI service...');
        copy = await generateExecutiveAiCopy(resolvedClient, credits, data, token, sessionId || '');
      }

      const built = buildExecutiveDeckPayload(resolvedClient, credits, data, copy);

      // Warn if the uploaded credit filename clearly disagrees with the client parsed from inside the PPTX
      const nameWords = creditFile.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .split(' ')
        .filter(w => w.length >= 4 && !['credit', 'usage', 'report', 'presentation', 'india', 'private', 'limited', 'pptx', 'xlsx'].includes(w));
      const parsedLower = (credits.clientName || '').toLowerCase();
      if (isCreditPptx && nameWords.length > 0 && parsedLower && parsedLower !== 'client') {
        const sharesWord = nameWords.some(w => parsedLower.includes(w));
        if (!sharesWord) {
          built.discrepancies.unshift(
            `Possible wrong file: "${creditFile.name}" contains data for "${credits.clientName}" (${credits.periodStr}, ${formatNum(Math.round(credits.totalCredits))} credits). Verify you selected the right PPTX.`
          );
        }
      }

      setPayload(built);
      if (!clientName.trim()) setClientName(built.clientName);

      setStatusType('ok');
      setStatusMsg(
        `Combined ${formatNum(credits.debitsCount)} billing debits with ${formatNum(data.totalAttempts)} call/chat rows (${built.copy.source === 'ai' ? 'AI insights ready' : 'deterministic summary ready'}).`
      );
    } catch (err: any) {
      setStatusType('err');
      setStatusMsg(err?.message || 'Failed to combine reports.');
    } finally {
      setProcessing(false);
    }
  }

  async function handleExportPptx() {
    if (!payload) return;
    setProcessing(true);
    setProcessingText('Generating PowerPoint deck...');
    try {
      const bytes = await generateExecutivePptx(payload);
      const slug = payload.clientName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'Client';
      downloadBlob(
        bytes,
        `Executive_Summary_${slug}.pptx`,
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      );
      setStatusType('ok');
      setStatusMsg(`Downloaded Executive_Summary_${slug}.pptx`);
    } catch (err: any) {
      setStatusType('err');
      setStatusMsg(err?.message || 'PowerPoint export failed.');
    } finally {
      setProcessing(false);
    }
  }

  function handleOpenPrintPdf() {
    if (!payload) return;
    const html = generateExecutivePrintHtml(payload);
    const win = window.open('', '_blank', 'noopener,noreferrer');
    if (!win) {
      setStatusType('err');
      setStatusMsg('Pop-up blocked. Allow pop-ups to open the printable PDF view.');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  function handleReset() {
    setCreditFile(null);
    setDataFile(null);
    setIsPdfData(false);
    setManualLeads('');
    setManualAttempts('');
    setManualConnected('');
    setManualUniqueConnected('');
    setManualConversions('');
    setManualCallbacks('');
    setManualFollowUps('');
    setManualWarm('');
    setManualSignals('');
    setPayload(null);
    setStatusMsg('');
    setStatusType('');
    if (creditInputRef.current) creditInputRef.current.value = '';
    if (dataInputRef.current) dataInputRef.current.value = '';
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <BrandLogo />
        <Nav />
        <div className="header-actions">
          <ThemeToggle />
        </div>
      </header>

      <main className={styles['page-wrap']}>
        <section className={styles.intro}>
          <h1 className={styles.title}>Executive Deck</h1>
          <p className={styles.subtitle}>
            Combine a dealership credit report with its calling or session data report to export a 4-slide presentation as editable PowerPoint and print-ready PDF.
          </p>
        </section>

        <form className={styles.panel} onSubmit={handleBuild}>
          <div className={styles['grid-two']}>
            <div
              className={`${styles['drop-card']} ${dragTarget === 'credit' ? styles['drop-over'] : ''} ${creditFile ? styles['drop-loaded'] : ''}`}
              onClick={() => creditInputRef.current?.click()}
              onDragOver={e => { e.preventDefault(); setDragTarget('credit'); }}
              onDragLeave={() => setDragTarget(null)}
              onDrop={e => {
                e.preventDefault();
                setDragTarget(null);
                validateFile(e.dataTransfer.files?.[0], 'credit');
              }}
            >
              <div>
                <div className={styles['drop-label']}>Credit report (PPTX, CSV, or XLSX)</div>
                <div className={styles['drop-hint']}>
                  Supports the generated Credit Usage PowerPoint (.pptx) as well as raw billing CSV/XLSX exports.
                </div>
              </div>
              <div className={creditFile ? styles['file-name'] : styles['drop-hint']}>
                {creditFile ? `${creditFile.name} (${(creditFile.size / 1024).toFixed(1)} KB)` : 'Click or drop credit file (.pptx / .csv / .xlsx)'}
              </div>
              <input
                ref={creditInputRef}
                type="file"
                accept=".pptx,.csv,.xlsx,.xls"
                hidden
                onChange={e => validateFile(e.target.files?.[0], 'credit')}
              />
            </div>

            <div
              className={`${styles['drop-card']} ${dragTarget === 'data' ? styles['drop-over'] : ''} ${dataFile ? styles['drop-loaded'] : ''}`}
              onClick={() => dataInputRef.current?.click()}
              onDragOver={e => { e.preventDefault(); setDragTarget('data'); }}
              onDragLeave={() => setDragTarget(null)}
              onDrop={e => {
                e.preventDefault();
                setDragTarget(null);
                validateFile(e.dataTransfer.files?.[0], 'data');
              }}
            >
              <div>
                <div className={styles['drop-label']}>Data report (PDF, CSV, or XLSX)</div>
                <div className={styles['drop-hint']}>
                  CSV/XLSX auto-parse. PDFs run in-browser OCRia-nano-1 + AI auto-fill (editable check shown below).
                </div>
              </div>
              <div className={dataFile ? styles['file-name'] : styles['drop-hint']}>
                {dataFile ? `${dataFile.name} (${(dataFile.size / 1024).toFixed(1)} KB)` : 'Click or drop data file (.pdf / .csv / .xlsx)'}
              </div>
              <input
                ref={dataInputRef}
                type="file"
                accept=".pdf,.csv,.xlsx,.xls"
                hidden
                onChange={e => validateFile(e.target.files?.[0], 'data')}
              />
            </div>
          </div>

          {isPdfData && (
            <div className={styles['pdf-kpis']}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div className={styles['pdf-kpis-title']} style={{ marginBottom: 0 }}>
                  Auto-filled from PDF via OCRia-nano-1 + AI (quick sanity check)
                </div>
                {dataFile && (
                  <button
                    type="button"
                    className={styles['btn-secondary']}
                    style={{ height: '32px', padding: '0 0.8rem', fontSize: '0.8rem' }}
                    disabled={processing}
                    onClick={() => void runPdfAutoExtract(dataFile)}
                  >
                    Re-run OCR
                  </button>
                )}
              </div>
              <div className={styles['pdf-grid']}>
                <div className={styles['mini-field']}>
                  <label htmlFor="m-leads">Unique leads</label>
                  <input id="m-leads" type="number" className={styles.input} placeholder="2094" value={manualLeads} onChange={e => setManualLeads(e.target.value)} />
                </div>
                <div className={styles['mini-field']}>
                  <label htmlFor="m-attempts">Total attempts</label>
                  <input id="m-attempts" type="number" className={styles.input} placeholder="16280" value={manualAttempts} onChange={e => setManualAttempts(e.target.value)} />
                </div>
                <div className={styles['mini-field']}>
                  <label htmlFor="m-conn">Connected sessions</label>
                  <input id="m-conn" type="number" className={styles.input} placeholder="4762" value={manualConnected} onChange={e => setManualConnected(e.target.value)} />
                </div>
                <div className={styles['mini-field']}>
                  <label htmlFor="m-uconn">Unique connected</label>
                  <input id="m-uconn" type="number" className={styles.input} placeholder="967" value={manualUniqueConnected} onChange={e => setManualUniqueConnected(e.target.value)} />
                </div>
                <div className={styles['mini-field']}>
                  <label htmlFor="m-conv">Conversions / Booked</label>
                  <input id="m-conv" type="number" className={styles.input} placeholder="111" value={manualConversions} onChange={e => setManualConversions(e.target.value)} />
                </div>
                <div className={styles['mini-field']}>
                  <label htmlFor="m-conv-lbl">Outcome label</label>
                  <input id="m-conv-lbl" type="text" className={styles.input} placeholder="Service Booked" value={manualConvLabel} onChange={e => setManualConvLabel(e.target.value)} />
                </div>
                <div className={styles['mini-field']}>
                  <label htmlFor="m-cb">Callbacks requested</label>
                  <input id="m-cb" type="number" className={styles.input} placeholder="67" value={manualCallbacks} onChange={e => setManualCallbacks(e.target.value)} />
                </div>
                <div className={styles['mini-field']}>
                  <label htmlFor="m-fu">Follow-up required</label>
                  <input id="m-fu" type="number" className={styles.input} placeholder="26" value={manualFollowUps} onChange={e => setManualFollowUps(e.target.value)} />
                </div>
                <div className={styles['mini-field']}>
                  <label htmlFor="m-warm">Positive / warm</label>
                  <input id="m-warm" type="number" className={styles.input} placeholder="93" value={manualWarm} onChange={e => setManualWarm(e.target.value)} />
                </div>
              </div>
              <div className={styles['mini-field']} style={{ marginTop: '0.85rem' }}>
                <label htmlFor="m-signals">Top signals / complaints (one per line as Label: Count)</label>
                <textarea
                  id="m-signals"
                  className={styles.textarea}
                  rows={4}
                  placeholder={'Booking requests: 131\nDistance complaints: 62\nRepeat service issues: 18'}
                  value={manualSignals}
                  onChange={e => setManualSignals(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className={styles['controls-row']}>
            <div className={styles.field}>
              <label htmlFor="client-name-input">Client name (optional override)</label>
              <input
                id="client-name-input"
                type="text"
                className={styles.input}
                placeholder="Auto-detected from credit report"
                value={clientName}
                onChange={e => setClientName(e.target.value)}
              />
            </div>
            <label className={styles['checkbox-row']}>
              <input
                type="checkbox"
                checked={useAiCopy}
                onChange={e => setUseAiCopy(e.target.checked)}
              />
              Draft slide headlines and recommendations with AI service
            </label>
          </div>

          <div className={styles['actions-bar']}>
            <button
              type="submit"
              className={styles['btn-primary']}
              disabled={processing || !creditFile || !dataFile}
            >
              Build 4-slide deck
            </button>
            <button
              type="button"
              className={styles['btn-secondary']}
              disabled={!payload || processing}
              onClick={handleExportPptx}
            >
              Download PPTX
            </button>
            <button
              type="button"
              className={styles['btn-secondary']}
              disabled={!payload || processing}
              onClick={handleOpenPrintPdf}
            >
              Open printable PDF
            </button>
            <button
              type="button"
              className={styles['btn-reset']}
              onClick={handleReset}
            >
              Reset
            </button>
          </div>

          {statusMsg && (
            <div className={`${styles.status} ${statusType === 'err' ? styles['status-err'] : styles['status-ok']}`}>
              {statusMsg}
            </div>
          )}
        </form>

        {payload && (
          <section className={styles.panel}>
            <div className={styles['kpi-grid']}>
              <div className={styles['kpi-box']}>
                <div className={styles['kpi-label']}>Total credits</div>
                <div className={styles['kpi-value']}>{formatNum(Math.round(payload.credits.totalCredits))}</div>
                <div className={styles['kpi-note']}>{payload.periodStr}</div>
              </div>
              <div className={styles['kpi-box']}>
                <div className={styles['kpi-label']}>Unique leads</div>
                <div className={styles['kpi-value']}>{formatNum(payload.data.uniqueLeads)}</div>
                <div className={styles['kpi-note']}>{formatNum(payload.data.totalAttempts)} attempts</div>
              </div>
              <div className={styles['kpi-box']}>
                <div className={styles['kpi-label']}>{payload.data.conversionLabel}</div>
                <div className={styles['kpi-value']}>{formatNum(payload.data.conversions)}</div>
                <div className={styles['kpi-note']}>
                  {payload.data.uniqueLeads > 0
                    ? `${((payload.data.conversions / payload.data.uniqueLeads) * 100).toFixed(1)}% of leads`
                    : '0%'}
                </div>
              </div>
              <div className={styles['kpi-box']}>
                <div className={styles['kpi-label']}>Credits per outcome</div>
                <div className={styles['kpi-value']}>
                  {payload.creditsPerConversion != null ? formatNum(Math.round(payload.creditsPerConversion)) : '—'}
                </div>
                <div className={styles['kpi-note']}>{payload.copy.source === 'ai' ? 'AI insights active' : 'Rule-based copy'}</div>
              </div>
            </div>

            {payload.discrepancies.length > 0 && (
              <div className={styles['warn-list']}>
                {payload.discrepancies.map((d, i) => (
                  <div key={i}>{d}</div>
                ))}
              </div>
            )}

            <table className={styles['data-table']}>
              <thead>
                <tr>
                  <th>Top outcome signal</th>
                  <th className={styles.num}>Count</th>
                </tr>
              </thead>
              <tbody>
                {payload.data.topSignals.map(sig => (
                  <tr key={sig.label}>
                    <td>{sig.label}</td>
                    <td className={styles.num}>{formatNum(sig.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>

      <ProcessingOverlay show={processing} message={processingText} />
    </div>
  );
}
