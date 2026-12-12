import assert from 'node:assert/strict';
import worker from '../worker/worker.js';

const ORIGIN = 'https://jennyjoseph7.github.io';
const originalFetch = globalThis.fetch;

function makeRequest(path, { method = 'GET', headers = {}, body } = {}) {
  return new Request(`https://worker.example.com${path}`, {
    method,
    headers: { Origin: ORIGIN, ...headers },
    body,
  });
}

async function run() {
  let passed = 0;

  // 1. OPTIONS CORS preflight
  {
    const res = await worker.fetch(makeRequest('/gryd/v1/chat/completions', { method: 'OPTIONS' }), {}, {});
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
    passed++;
  }

  // 2. GET /health
  {
    const res = await worker.fetch(makeRequest('/health'), {}, {});
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.status, 'ok');
    passed++;
  }

  // 3. GET /auth/check without token -> 401
  {
    const res = await worker.fetch(makeRequest('/auth/check'), {}, {});
    assert.equal(res.status, 401);
    passed++;
  }

  // 4. GET /auth/check with token -> 200 valid:true
  {
    globalThis.fetch = async () => new Response(JSON.stringify('OK'), { status: 200 });
    const res = await worker.fetch(makeRequest('/auth/check', { headers: { 'X-GRYD-TOKEN': 'tok-123' } }), {}, {});
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.valid, true);
    passed++;
  }

  // 5. POST /gryd/v1/chat/completions translates messages & unwraps stringified JSON
  {
    let capturedBody = null;
    let capturedHeaders = null;
    globalThis.fetch = async (_url, init) => {
      capturedBody = JSON.parse(init.body);
      capturedHeaders = init.headers;
      return new Response(JSON.stringify('[{"rowIndex":0,"isCorrect":true}]'), { status: 200 });
    };

    const res = await worker.fetch(
      makeRequest('/gryd/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-gryd-token': 'tok-abc' },
        body: JSON.stringify({
          messages: [
            { role: 'system', content: 'sys-prompt' },
            { role: 'user', content: 'user-prompt' },
          ],
        }),
      }),
      { GRYD_SIGNUP_TOKEN: 'signup-xyz' },
      {}
    );

    assert.equal(res.status, 200);
    assert.equal(capturedBody.kwargs.system_prompt, 'sys-prompt');
    assert.equal(capturedBody.kwargs.user_query, 'user-prompt');
    assert.equal(capturedHeaders['x-gryd-signup-token'], 'signup-xyz');
    const json = await res.json();
    assert.equal(json.choices[0].message.content, '[{"rowIndex":0,"isCorrect":true}]');
    passed++;
  }

  // 6. POST /gryd/v1/chat/completions invalid JSON -> 400
  {
    const res = await worker.fetch(
      makeRequest('/gryd/v1/chat/completions', { method: 'POST', body: '{bad-json' }),
      {},
      {}
    );
    assert.equal(res.status, 400);
    passed++;
  }

  // 7. POST /gryd/v1/chat/completions upstream 526 -> 502
  {
    globalThis.fetch = async () => new Response('SSL cert expired', { status: 526 });
    const res = await worker.fetch(
      makeRequest('/gryd/v1/chat/completions', {
        method: 'POST',
        body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
      }),
      {},
      {}
    );
    assert.equal(res.status, 502);
    passed++;
  }

  // 8. POST /gryd/* >1MB -> 413
  {
    const bigBody = 'x'.repeat(1024 * 1024 + 10);
    const res = await worker.fetch(
      makeRequest('/gryd/db/objects/test', { method: 'POST', body: bigBody }),
      {},
      {}
    );
    assert.equal(res.status, 413);
    passed++;
  }

  globalThis.fetch = originalFetch;
  console.log(`[test-worker] PASS: ${passed}/8 backend worker checks passed.`);
}

run().catch((err) => {
  globalThis.fetch = originalFetch;
  console.error('[test-worker] FAIL:', err);
  process.exit(1);
});
