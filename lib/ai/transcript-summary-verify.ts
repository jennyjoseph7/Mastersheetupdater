import { INJECTION_GUARD, USER_DATA_DELIMITER, USER_DATA_END_DELIMITER } from '@/lib/ai/ai-config';
import { runLlmBatches } from '@/lib/ai/llm-batch-runner';

export interface SummaryVerifyCandidate {
  rowIndex: number;
  summary: string;
  history: string;
}

function sanitizeField(text: string): string {
  if (!text) return '';
  return String(text)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/"/g, "'")
    .slice(0, 2500);
}

function parseVerifyResponse(text: string): { summaryMatches: boolean; transcriptSummary: string | null }[] {
  let cleaned = text.trim();
  const tryParse = (raw: string): any[] | null => {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
      if (typeof parsed === 'string') {
        const inner = JSON.parse(parsed);
        if (Array.isArray(inner)) return inner;
      }
    } catch { /* ignore */ }
    return null;
  };

  let arr = tryParse(cleaned);
  if (!arr) {
    cleaned = cleaned.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '').replace(/\\"/g, '"').trim();
    arr = tryParse(cleaned);
  }
  if (!arr) {
    const match = cleaned.match(/\[[\s\S]*\]/);
    if (match) arr = tryParse(match[0]);
  }
  if (!arr) return [];

  return arr.map((item: any) => ({
    summaryMatches: item?.summaryMatches !== false,
    transcriptSummary: typeof item?.transcriptSummary === 'string' && item.transcriptSummary.trim()
      ? item.transcriptSummary.trim()
      : null,
  }));
}

/**
 * Re-summarizes conversation transcripts and compares against existing summaries
 * up to `maxAttempts` times. Returns confirmed replacement summaries keyed by `rowIndex`
 * only for rows that still mismatch after all attempts.
 */
export async function verifyMismatchedSummaries(opts: {
  items: SummaryVerifyCandidate[];
  buildHeaders: () => Record<string, string>;
  onProgress?: (message: string) => void;
  signal?: AbortSignal;
  maxAttempts?: number;
}): Promise<Map<number, string>> {
  const { items, buildHeaders, onProgress, signal, maxAttempts = 2 } = opts;
  const confirmedNewSummaries = new Map<number, string>();
  if (!items.length || signal?.aborted) return confirmedNewSummaries;

  let pending = items.filter(it => it.history.trim().length >= 30);
  const latestSummaries = new Map<number, string>();
  const BATCH_SIZE = 8;

  for (let attempt = 1; attempt <= maxAttempts && pending.length > 0 && !signal?.aborted; attempt++) {
    onProgress?.(`Re-verifying ${pending.length} mismatched transcript summary(s) (pass ${attempt}/${maxAttempts})…`);
    const currentBatchItems = pending;

    const res = await runLlmBatches({
      items: currentBatchItems,
      batchSize: BATCH_SIZE,
      maxConcurrent: 4,
      minGapMs: 100,
      maxRetries: 2,
      requestTimeoutMs: 90000,
      buildPrompt: (batch) => {
        const rowsText = (batch as SummaryVerifyCandidate[]).map((c, idx) =>
          `Row ${idx}:\nExisting Summary: "${sanitizeField(c.summary)}"\n--- BEGIN CONVERSATION HISTORY ---\n${sanitizeField(c.history)}\n--- END CONVERSATION HISTORY ---`
        ).join('\n\n---\n\n');

        return {
          system: `You are a multilingual automotive call transcript auditor.
DECODING RULES:
1. Conversation History may be in English, Telugu, Kannada, Hindi, Tamil, Malayalam, mixed languages (e.g. English+Telugu, English+Kannada), Romanized transliteration (Tenglish/Kanglish/Hinglish), or incomplete/broken ASR text.
2. First read Agent + Customer turns together to decode the customer's actual intent and call outcome, then translate/summarize it into 1-2 clear, factual English sentences ("transcriptSummary").
3. Compare "transcriptSummary" against "Existing Summary" by semantic intent and outcome (not word-for-word phrasing). Set "summaryMatches" to true if they agree, or if the transcript is too fragmented/noise-only (e.g. just greeting) to contradict Existing Summary. Set "summaryMatches" to false ONLY when the decoded transcript clearly shows a different outcome or intent than Existing Summary.
${INJECTION_GUARD}`,
          user: `Respond ONLY with a valid JSON array of objects, one per row in the same order:\n[{"rowIndex":0,"summaryMatches":true,"transcriptSummary":"Customer asked for callback tomorrow."}]\n\nRows:\n${USER_DATA_DELIMITER}\n${rowsText}\n${USER_DATA_END_DELIMITER}`,
          temperature: 0.2,
          maxTokens: 2000,
        };
      },
      buildHeaders,
      parseResponse: (text) => parseVerifyResponse(text),
      signal,
    });

    if (res.aborted || signal?.aborted) break;

    const stillMismatched: SummaryVerifyCandidate[] = [];
    currentBatchItems.forEach((c, idx) => {
      const dec = res.results.get(idx) as { summaryMatches: boolean; transcriptSummary: string | null } | undefined;
      if (!dec) {
        stillMismatched.push(c);
        return;
      }
      if (dec.transcriptSummary) {
        latestSummaries.set(c.rowIndex, dec.transcriptSummary);
      }
      if (!dec.summaryMatches) {
        stillMismatched.push(c);
      }
    });

    pending = stillMismatched;
  }

  for (const c of pending) {
    const replacement = latestSummaries.get(c.rowIndex);
    if (replacement) confirmedNewSummaries.set(c.rowIndex, replacement);
  }
  return confirmedNewSummaries;
}
