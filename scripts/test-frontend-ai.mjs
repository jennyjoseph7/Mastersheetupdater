import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const OUT_DIR = '/tmp/msu-frontend-test';
const ROOT = process.cwd();
const originalFetch = globalThis.fetch;

function rewriteAtAlias(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      rewriteAtAlias(full);
    } else if (entry.name.endsWith('.js')) {
      const src = fs.readFileSync(full, 'utf8');
      if (src.includes('require("@/')) {
        fs.writeFileSync(full, src.replaceAll('require("@/', `require("${OUT_DIR}/`));
      }
    }
  }
}

async function run() {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tempTsConfig = path.join(OUT_DIR, 'tsconfig.json');
  fs.writeFileSync(tempTsConfig, JSON.stringify({
    compilerOptions: {
      module: 'commonjs',
      target: 'es2022',
      moduleResolution: 'node',
      esModuleInterop: true,
      skipLibCheck: true,
      ignoreDeprecations: '6.0',
      rootDir: ROOT,
      baseUrl: ROOT,
      paths: { '@/*': ['./*'] },
      outDir: OUT_DIR,
    },
    files: [
      path.join(ROOT, 'lib/ai/llm-batch-runner.ts'),
      path.join(ROOT, 'lib/ai/transcript-summary-verify.ts'),
      path.join(ROOT, 'lib/data-pipeline.ts'),
      path.join(ROOT, 'app/disposition-sync-v2/pre-sales-prompt-builder.ts'),
      path.join(ROOT, 'app/post-sales-sync/prompt-builder.ts'),
    ],
  }, null, 2));
  execFileSync('npx', ['tsc', '--project', tempTsConfig], { stdio: 'inherit' });
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(OUT_DIR, 'node_modules'));
  rewriteAtAlias(OUT_DIR);

  const require = createRequire(import.meta.url);
  const { runLlmBatches } = require(`${OUT_DIR}/lib/ai/llm-batch-runner.js`);
  const { verifyMismatchedSummaries } = require(`${OUT_DIR}/lib/ai/transcript-summary-verify.js`);
  const { formatDispositionReport } = require(`${OUT_DIR}/lib/data-pipeline.js`);
  const preSales = require(`${OUT_DIR}/app/disposition-sync-v2/pre-sales-prompt-builder.js`);
  const postSales = require(`${OUT_DIR}/app/post-sales-sync/prompt-builder.js`);

  let passed = 0;

  // 1. runLlmBatches concurrency + monotonic progress
  {
    let active = 0;
    let peakActive = 0;
    globalThis.fetch = async (_url, init) => {
      active++;
      peakActive = Math.max(peakActive, active);
      await new Promise(r => setTimeout(r, 20));
      active--;
      const body = JSON.parse(init.body);
      const userMsg = body.messages.find(m => m.role === 'user').content;
      const count = (userMsg.match(/Row \d+/g) || []).length;
      const arr = Array.from({ length: count }, (_, i) => ({ rowIndex: i, ok: true }));
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(arr) } }] }), { status: 200 });
    };

    const items = Array.from({ length: 16 }, (_, i) => ({ id: i }));
    const progressDone = [];
    const res = await runLlmBatches({
      items,
      batchSize: 4,
      maxConcurrent: 4,
      minGapMs: 5,
      maxRetries: 1,
      requestTimeoutMs: 5000,
      buildPrompt: (batch) => ({
        system: 'test',
        user: batch.map((_, idx) => `Row ${idx}`).join('\n'),
      }),
      parseResponse: (text) => JSON.parse(text),
      onProgress: (done) => progressDone.push(done),
    });

    assert.equal(res.failedBatches.length, 0);
    assert.equal(res.results.size, 16);
    assert.ok(peakActive >= 2, `expected parallel execution, got peakActive=${peakActive}`);
    for (let i = 1; i < progressDone.length; i++) {
      assert.ok(progressDone[i] >= progressDone[i - 1], 'progress must be monotonic');
    }
    passed++;
  }

  // 2. runLlmBatches retries on 429
  {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      if (calls === 1) return new Response('rate limit', { status: 429, headers: { 'Retry-After': '0' } });
      return new Response(JSON.stringify({ choices: [{ message: { content: '[{"rowIndex":0}]' } }] }), { status: 200 });
    };
    const res = await runLlmBatches({
      items: [{ id: 1 }],
      batchSize: 1,
      maxConcurrent: 1,
      minGapMs: 1,
      maxRetries: 2,
      requestTimeoutMs: 5000,
      buildPrompt: () => ({ system: 's', user: 'u' }),
      parseResponse: (t) => JSON.parse(t),
    });
    assert.equal(calls, 2);
    assert.equal(res.failedBatches.length, 0);
    passed++;
  }

  // 3. verifyMismatchedSummaries: 2-retry loop keeps matching row and returns confirmed replacement for mismatched row
  {
    let round = 0;
    globalThis.fetch = async (_url, init) => {
      round++;
      const body = JSON.parse(init.body);
      const userMsg = body.messages.find(m => m.role === 'user').content;
      const hasRow0 = userMsg.includes('Existing Summary: "Old wrong summary"');
      const hasRow1 = userMsg.includes('Existing Summary: "Matches on retry"');
      const out = [];
      if (hasRow0) out.push({ rowIndex: 0, summaryMatches: false, transcriptSummary: 'Customer asked for callback at 5 PM.' });
      if (hasRow1) out.push({ rowIndex: 1, summaryMatches: true, transcriptSummary: 'Matches on retry' });
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }] }), { status: 200 });
    };

    const confirmed = await verifyMismatchedSummaries({
      items: [
        { rowIndex: 10, summary: 'Old wrong summary', history: '[0:01] Customer: Please call me back at 5 PM today.' },
        { rowIndex: 11, summary: 'Matches on retry', history: '[0:01] Customer: Yes, matches on retry in transcript.' },
        { rowIndex: 12, summary: 'Short', history: 'hi' },
      ],
      buildHeaders: () => ({}),
      maxAttempts: 2,
    });

    assert.equal(round, 2);
    assert.equal(confirmed.get(10), 'Customer asked for callback at 5 PM.');
    assert.equal(confirmed.has(11), false);
    assert.equal(confirmed.has(12), false);
    passed++;
  }

  // 4. Pre-Sales prompt builder + parseLlmResponse
  {
    const prompt = preSales.buildPreSalesValidationPrompt(
      [{ index: 0, summary: 'No interest', history: '[0:01] Customer: Book test drive tomorrow', currentDisp: 'Not Interested', model: 'Activa', outcome: 'connected', callDuration: '45s', leadSource: 'Web' }],
      0,
      8
    );
    assert.ok(prompt && prompt.user.includes('summaryMatches'));
    const parsed = preSales.parseLlmResponse(
      JSON.stringify([{ rowIndex: 0, isCorrect: false, correctedDisposition: 'Test Drive Booked', preferredShowroom: 'Indiranagar', summaryMatches: false, transcriptSummary: 'Customer booked test drive for tomorrow.' }]),
      0,
      8
    );
    assert.equal(parsed[0].isCorrect, false);
    assert.equal(parsed[0].correctedDisposition, 'Test Drive Booked');
    assert.equal(parsed[0].summaryMatches, false);
    assert.equal(parsed[0].transcriptSummary, 'Customer booked test drive for tomorrow.');
    passed++;
  }

  // 5. Post-Sales prompt builder + parseLlmResponse
  {
    const prompt = postSales.buildDispoValidationPrompt(
      [{ summary: 'Wrong summary', history: '[0:01] Customer: Call me back tomorrow', currentDisp: 'contacted', dealerName: 'Keerthi', supportedLanguages: 'English', vehicleModel: 'Speed 400', outcome: 'connected', callDate: '05/12/2026', campaignId: 'C1', rowIndex: 0 }],
      0,
      12
    );
    assert.ok(prompt && prompt.user.includes('summaryMatches'));
    const parsed = postSales.parseLlmResponse(
      JSON.stringify([{ rowIndex: 0, isCorrect: true, correctedDisposition: null, confirmedDate: null, summaryMatches: false, transcriptSummary: 'Customer requested callback tomorrow.' }]),
      0,
      12,
      [{ summary: 'Wrong summary', history: 'Customer requested callback tomorrow', currentDisp: 'contacted' }]
    );
    assert.equal(parsed[0].isCorrect, false);
    assert.equal(parsed[0].correctedDisposition, 'Requested Callback');
    assert.equal(parsed[0].summaryMatches, false);
    assert.equal(parsed[0].transcriptSummary, 'Customer requested callback tomorrow.');
    passed++;
  }

  // 6. parseLlmResponse handles escaped quotes, [0:05] brackets, and rowIndex alignment
  {
    const raw = '```json\n[{"rowIndex":1,"isCorrect":false,"correctedDisposition":"Requested Callback","reason":"At [0:05] customer said \\"call me back\\""}]\n```';
    const parsed = preSales.parseLlmResponse(raw, 0, 8, [{ currentDisp: 'General Inquiry' }, { currentDisp: 'Follow Up Required' }]);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].isCorrect, true);
    assert.equal(parsed[1].correctedDisposition, 'Requested Callback');
    passed++;
  }

  // 7. formatDispositionReport formats WhatsApp report sorted by count
  {
    const report = formatDispositionReport(['Requested Callback', 'Test Drive Booked', 'Test Drive Booked'], '11/12/2026');
    assert.equal(report, 'Disposition Report (11/12/2026)\n\nTest Drive Booked – 2\nRequested Callback – 1');
    passed++;
  }

  globalThis.fetch = originalFetch;
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  console.log(`[test-frontend-ai] PASS: ${passed}/5 frontend AI & parser checks passed.`);
}

run().catch((err) => {
  globalThis.fetch = originalFetch;
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  console.error('[test-frontend-ai] FAIL:', err);
  process.exit(1);
});
