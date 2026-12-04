/**
 * Client-side Whisper audio transcription helper for static browser apps.
 * Fetches recording URLs (direct with optional CORS proxy fallback),
 * resamples audio to 16 kHz mono via Web Audio API, and runs Xenova/whisper-tiny.
 */

const CACHE_PREFIX = 'whisper-tx-v1-';
const TARGET_SAMPLE_RATE = 16000;
const FETCH_TIMEOUT_MS = 45000;

type AsrPipeline = (
  audio: Float32Array,
  options?: { chunk_length_s?: number; stride_length_s?: number }
) => Promise<{ text?: string } | Array<{ text?: string }>>;

let transcriberPromise: Promise<AsrPipeline> | null = null;

function hashUrl(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function isAllowedRecordingUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('172.') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getCorsProxyUrl(): string {
  if (typeof window === 'undefined') return '';
  return String((window as unknown as { JEJO_CONFIG?: { corsProxyUrl?: string } }).JEJO_CONFIG?.corsProxyUrl || '').trim();
}

async function fetchWithTimeout(fetchUrl: string, externalSignal?: AbortSignal): Promise<ArrayBuffer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    const res = await fetch(fetchUrl, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.arrayBuffer();
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

async function fetchRecordingBuffer(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  try {
    return await fetchWithTimeout(url, signal);
  } catch (directErr) {
    if ((directErr as Error)?.name === 'AbortError' && signal?.aborted) {
      throw directErr;
    }
    const proxy = getCorsProxyUrl();
    if (!proxy) {
      throw new Error(
        `Audio fetch failed (${(directErr as Error)?.message || 'CORS/network'}). Configure corsProxyUrl in jejo-config.js if needed.`
      );
    }
    const proxied = `${proxy}${proxy.includes('?') ? '&' : '?'}url=${encodeURIComponent(url)}`;
    return await fetchWithTimeout(proxied, signal);
  }
}

async function decodeTo16kMono(arrayBuffer: ArrayBuffer): Promise<Float32Array> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) throw new Error('Web Audio API is not supported in this browser.');

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    if (decoded.sampleRate === TARGET_SAMPLE_RATE && decoded.numberOfChannels === 1) {
      return decoded.getChannelData(0);
    }
    const targetLength = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
    const offline = new OfflineAudioContext(1, targetLength, TARGET_SAMPLE_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

async function getTranscriber(onModelStatus?: (msg: string) => void): Promise<AsrPipeline> {
  if (!transcriberPromise) {
    transcriberPromise = (async () => {
      onModelStatus?.('Loading Whisper model (first run downloads ~40 MB)…');
      const { pipeline } = await import('@huggingface/transformers');
      const pipe = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny');
      return pipe as unknown as AsrPipeline;
    })().catch((err) => {
      transcriberPromise = null;
      throw err;
    });
  }
  return transcriberPromise;
}

export function getCachedTranscript(url: string): string | null {
  if (typeof window === 'undefined' || !url) return null;
  try {
    return localStorage.getItem(CACHE_PREFIX + hashUrl(url.trim()));
  } catch {
    return null;
  }
}

export async function transcribeRecordingUrl(
  url: string,
  options?: { signal?: AbortSignal; force?: boolean; onModelStatus?: (msg: string) => void }
): Promise<string> {
  const cleanUrl = String(url || '').trim();
  if (!isAllowedRecordingUrl(cleanUrl)) {
    throw new Error('Invalid or disallowed recording URL (must be public https://).');
  }

  if (!options?.force) {
    const cached = getCachedTranscript(cleanUrl);
    if (cached !== null) return cached;
  }

  const audioBuffer = await fetchRecordingBuffer(cleanUrl, options?.signal);
  if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const pcm16k = await decodeTo16kMono(audioBuffer);
  if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const transcriber = await getTranscriber(options?.onModelStatus);
  if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const out = await transcriber(pcm16k, { chunk_length_s: 30, stride_length_s: 5 });
  const text = (Array.isArray(out) ? out.map((c) => c.text || '').join(' ') : out?.text || '').trim();

  if (typeof window !== 'undefined' && text) {
    try {
      localStorage.setItem(CACHE_PREFIX + hashUrl(cleanUrl), text);
    } catch {
      /* ignore quota errors */
    }
  }

  return text;
}

/**
 * Combines existing session conversation history with a recording transcript
 * so AI disposition validation uses both sources without losing either.
 */
export function combineHistoryAndTranscript(history: string, transcript: string): string {
  const h = (history || '').trim();
  const t = (transcript || '').trim();
  if (h && t) return `${h}\n\n[Recording Transcript]:\n${t}`;
  if (t) return `[Recording Transcript]:\n${t}`;
  return h;
}
