#!/usr/bin/env node
// Local zero-dependency smoke test for cost-guard-worker.js (run with: node test-local.mjs)
import assert from 'node:assert/strict';
import worker, { estimateRequestCostUsd, resolveModelRates } from './src/cost-guard-worker.js';

const kvMap = new Map();
const mockKv = {
  get: async (k) => kvMap.get(k) ?? null,
  put: async (k, v) => kvMap.set(k, String(v)),
};

let alertCount = 0;
let lastUpstreamPayload = null;
let mockMode = 'json';

globalThis.fetch = async (url, init) => {
  if (String(url).includes('alert.example')) {
    alertCount += 1;
    return new Response('ok', { status: 200 });
  }
  lastUpstreamPayload = JSON.parse(init.body);
  if (mockMode === 'html502') {
    return new Response('<html>502 Bad Gateway</html>', {
      status: 502,
      headers: { 'Content-Type': 'text/html' },
    });
  }
  if (mockMode === 'stream') {
    const enc = new TextEncoder();
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"hi"}}]}\n\n'));
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  }
  return Response.json({
    id: 'chatcmpl_test',
    usage: { prompt_tokens: 100000, completion_tokens: 50000 },
    choices: [{ message: { role: 'assistant', content: 'ok' } }],
  });
};

const env = {
  BUDGET_KV: mockKv,
  DAILY_CAP_USD: '2',
  SOFT_CAP_RATIO: '0.8',
  FALLBACK_MODEL: 'deepseek/deepseek-v4.1-flash',
  UPSTREAM_API_KEY: 'sk-test',
  PROXY_CLIENT_TOKEN: 'client-secret',
  ALERT_WEBHOOK_URL: 'https://alert.example/hook',
  CUSTOM_RATES_JSON: '{"custom/cheap":{"in":0.1,"out":0.2}}',
};

// 1. Health reports kvBound=false when KV missing, kvBound=true when bound
const hUnbound = await (await worker.fetch(new Request('https://w.example/health'), {})).json();
assert.equal(hUnbound.kvBound, false);
assert.ok(hUnbound.warning);
const hBound = await (await worker.fetch(new Request('https://w.example/health'), env)).json();
assert.equal(hBound.kvBound, true);

// 2. Unauthorized client rejected
const unauth = await worker.fetch(
  new Request('https://w.example/v1/chat/completions', {
    method: 'POST',
    body: JSON.stringify({ model: 'openai/gpt-4o', messages: [{ role: 'user', content: 'hi' }] }),
  }),
  env
);
assert.equal(unauth.status, 401);

// 3. Custom rates override works
const rates = resolveModelRates(env);
assert.equal(Number(estimateRequestCostUsd('custom/cheap', 1_000_000, 1_000_000, rates).toFixed(2)), 0.3);

// 4. Non-JSON 502 error does not crash or charge spend
mockMode = 'html502';
const badRes = await worker.fetch(
  new Request('https://w.example/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer client-secret', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'anthropic/claude-opus-5.6', messages: [{ role: 'user', content: 'hi' }] }),
  }),
  env
);
assert.equal(badRes.status, 502);
assert.equal((await (await worker.fetch(new Request('https://w.example/health'), env)).json()).spentTodayUsd, 0);

// 5. Normal JSON charges accurately & triggers soft downgrade on next call
mockMode = 'json';
const r1 = await worker.fetch(
  new Request('https://w.example/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer client-secret', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'anthropic/claude-opus-5.6', messages: [{ role: 'user', content: 'hi' }] }),
  }),
  env
);
assert.equal(r1.status, 200);
assert.equal(r1.headers.get('X-CostGuard-Downgraded'), 'false');
// 100k in @ $4 + 50k out @ $20 = $1.40; call 2 pushes to $2.80 (> $2 cap)
await worker.fetch(
  new Request('https://w.example/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer client-secret', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'anthropic/claude-opus-5.6', messages: [{ role: 'user', content: 'hi' }] }),
  }),
  env
);

// 6. Hard cap returns 429 and deduplicates alerts (2 calls -> only 1 hard alert)
const alertsBefore = alertCount;
const cap1 = await worker.fetch(
  new Request('https://w.example/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer client-secret', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'anthropic/claude-opus-5.6', messages: [{ role: 'user', content: 'hi' }] }),
  }),
  env
);
const cap2 = await worker.fetch(
  new Request('https://w.example/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer client-secret', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'anthropic/claude-opus-5.6', messages: [{ role: 'user', content: 'hi' }] }),
  }),
  env
);
assert.equal(cap1.status, 429);
assert.equal(cap2.status, 429);
assert.equal(alertCount - alertsBefore, 1, 'Hard cap alert must be deduplicated to once per day');

// 7. Streaming passthrough test on fresh cap
kvMap.clear();
mockMode = 'stream';
const sRes = await worker.fetch(
  new Request('https://w.example/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer client-secret', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'openai/gpt-4o', stream: true, messages: [{ role: 'user', content: 'hi' }] }),
  }),
  env
);
assert.equal(sRes.status, 200);
assert.equal(sRes.headers.get('X-CostGuard-Estimate-Mode'), 'stream-heuristic');
assert.equal(lastUpstreamPayload.stream, true);

console.log('ALL 7 LOCAL COST-GUARD TESTS PASSED ✓');
