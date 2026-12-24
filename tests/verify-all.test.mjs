import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  calculateLlmMonthlyCost,
  calculatePlatformTierCost,
  calculateVoiceAgentMonthlyCost,
} from '../lib/pricing.mjs';
import { annotateModelAnomalies, normalizeModelDisplayName } from '../lib/catalog-quality.mjs';
import { evaluateCatalogQuality } from '../scripts/quality-gate.mjs';
import {
  buildWeeklyCommunityDraft,
  evaluateSentinelSignals,
  formatDailyTrafficDigest,
} from '../scripts/sentinel.mjs';
import {
  computeHmacSha256Hex,
  extractEmailPreview,
  handleFulfillmentRequest,
  handleInboundEmail,
} from '../worker/fulfillment-worker.js';
import costGuardWorker from '../products/ai-cost-guard-kit/src/cost-guard-worker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('Pricing math: LLM monthly cost with prompt cache read, write surcharge & 365-day annualization', () => {
  const model = { promptPer1M: 2.0, completionPer1M: 10.0, cacheReadPer1M: 0.2 };
  const res = calculateLlmMonthlyCost(model, {
    requestsPerDay: 1000,
    inputTokens: 1000,
    outputTokens: 500,
    cacheHitRate: 0.5,
  });
  // 30,000 reqs -> 30M input (15M uncached @ $2 = $30, 15M cached @ $0.2 = $3), 15M output @ $10 = $150 -> $183/mo
  // 365-day annual = (183 / 30) * 365 = 2226.50
  assert.equal(res.monthlyRequests, 30000);
  assert.equal(res.monthlyUsd, 183);
  assert.equal(res.annualUsd, 2226.5);

  // Explicit cacheWritePer1M surcharge (e.g. Anthropic 1.25x = $2.50/1M on 10% of misses = 1.5M tokens -> +$0.75/mo)
  const withWrite = calculateLlmMonthlyCost(
    { ...model, cacheWritePer1M: 2.5 },
    { requestsPerDay: 1000, inputTokens: 1000, outputTokens: 500, cacheHitRate: 0.5 }
  );
  assert.equal(withWrite.monthlyUsd, 183.75);
});

test('Catalog quality: flags batch>std anomalies, non-text zero-price rows, and normalizes provider prefixes', () => {
  assert.equal(normalizeModelDisplayName('x-ai', 'SpaceXSI: Grok 4.7'), 'xAI: Grok 4.7');
  assert.equal(normalizeModelDisplayName('amazon', 'Amazon Ergo'), 'Amazon: Ergo');
  const report = annotateModelAnomalies([
    { id: 'moonshotai/kimi-k3', name: 'MoonshotAI: Kimi K3', provider: 'moonshotai', promptPer1M: 0.192, completionPer1M: 15.9, cacheReadPer1M: 0.182 },
    { id: 'moonshotai/kimi-k3:batch', name: 'MoonshotAI: Kimi K3 (batch)', provider: 'moonshotai', promptPer1M: 2.28, completionPer1M: 11.4, cacheReadPer1M: 0.228 },
    { id: 'google/lyria-4', name: 'Google: Lyria 4', provider: 'google', promptPer1M: 0, completionPer1M: 0, cacheReadPer1M: null },
    { id: 'anthropic/claude-sonnet-5.6', name: 'Anthropic: Claude Sonnet 5.6', provider: 'anthropic', promptPer1M: 2, completionPer1M: 10, cacheReadPer1M: 0.1 },
  ]);
  const byId = new Map(report.models.map((m) => [m.id, m]));
  assert.equal(byId.get('moonshotai/kimi-k3').suspect, true);
  assert.equal(byId.get('moonshotai/kimi-k3:batch').suspect, true);
  assert.equal(byId.get('google/lyria-4').suspect, true);
  assert.equal(byId.get('anthropic/claude-sonnet-5.6').suspect, undefined);
});

test('Pricing math: Automation platforms TCO (Zapier vs Make vs Self-Hosted n8n)', async () => {
  const platformsData = JSON.parse(
    await fs.readFile(path.join(ROOT, 'data/platforms.json'), 'utf8')
  );
  const zapier = calculatePlatformTierCost(platformsData.platforms[0], 15000, 6);
  const make = calculatePlatformTierCost(platformsData.platforms[1], 15000, 6);
  const selfHosted = calculatePlatformTierCost(platformsData.platforms[3], 15000, 6);

  assert.equal(zapier.billableUnits, 75000);
  assert.equal(make.billableUnits, 90000);
  assert.equal(selfHosted.monthlyUsd, 6);
  assert.ok(zapier.monthlyUsd > make.monthlyUsd);
  assert.ok(make.monthlyUsd > selfHosted.monthlyUsd);
});

test('Pricing math: AI voice agent monthly estimate', async () => {
  const platformsData = JSON.parse(
    await fs.readFile(path.join(ROOT, 'data/platforms.json'), 'utf8')
  );
  const res = calculateVoiceAgentMonthlyCost(
    { promptPer1M: 1.0, completionPer1M: 3.0 },
    platformsData.voiceStack,
    1000
  );
  assert.ok(res.monthlyUsd > 100 && res.monthlyUsd < 120);
  assert.ok(res.costPerMinuteUsd > 0.1);
});

test('Quality gate: passes healthy catalog and blocks sudden >35% collapse', async () => {
  const catalog = JSON.parse(await fs.readFile(path.join(ROOT, 'data/catalog.json'), 'utf8'));
  const okRes = evaluateCatalogQuality(catalog, [
    { totalModels: catalog.stats.totalModels },
    { totalModels: catalog.stats.totalModels },
  ]);
  assert.equal(okRes.passed, true);

  const collapsed = { ...catalog, models: catalog.models.slice(0, 100) };
  const badRes = evaluateCatalogQuality(collapsed, [
    { totalModels: 470 },
    { totalModels: 100 },
  ]);
  assert.equal(badRes.passed, false);
  assert.ok(badRes.errors.some((e) => e.includes('dropped')));
});

test('Built static site: core pages, 404, guides hub, PNG OG card, redirects, programmatic comparisons, sitemap, llms.txt exist', async () => {
  const required = [
    'dist/index.html',
    'dist/404.html',
    'dist/_redirects',
    'dist/calculators/ai-automation-profit/index.html',
    'dist/calculators/automation-cost/index.html',
    'dist/calculators/ai-voice-agent-cost/index.html',
    'dist/templates/multi-provider-ai-cost-guard/index.html',
    'dist/downloads/multi-provider-ai-cost-guard-v2.json',
    'dist/models/index.html',
    'dist/mcp-directory/index.html',
    'dist/packs/index.html',
    'dist/badges/index.html',
    'dist/badges/models-tracked.svg',
    'dist/badges/cheapest-llm.svg',
    'dist/badges/n8n-vs-zapier.svg',
    'dist/assets/og-card.png',
    'dist/assets/og-card.svg',
    'dist/favicon.svg',
    'dist/favicon-32x32.png',
    'dist/apple-touch-icon.png',
    'dist/assets/covers/n8n-production-starter-pack.png',
    'dist/assets/covers/ai-cost-guard-kit.png',
    'dist/assets/covers/solo-ops-automation-bundle.png',
    'dist/about/index.html',
    'dist/privacy/index.html',
    'dist/terms/index.html',
    'dist/refund-policy/index.html',
    'dist/guides/index.html',
    'dist/guides/llm-api-pricing-findings/index.html',
    'dist/guides/cheapest-llm-apis-live-ranking/index.html',
    'dist/guides/self-host-n8n-vs-zapier-make/index.html',
    'dist/guides/ai-api-spend-cap-playbook/index.html',
    'dist/price-changes/index.html',
    'dist/sitemap.xml',
    'dist/robots.txt',
    'dist/llms.txt',
    'dist/llms-full.txt',
    'dist/feed.xml',
    'dist/data/models-compact.json',
    'dist/data/price-index-history.json',
    'dist/data/health.json',
  ];
  for (const rel of required) {
    const stat = await fs.stat(path.join(ROOT, rel));
    assert.ok(stat.size > 50, `${rel} should be non-empty`);
  }

  // Zero broken placeholder links allowed in built production HTML
  const packsHtml = await fs.readFile(path.join(ROOT, 'dist/packs/index.html'), 'utf8');
  const homeHtml = await fs.readFile(path.join(ROOT, 'dist/index.html'), 'utf8');
  const aboutHtml = await fs.readFile(path.join(ROOT, 'dist/about/index.html'), 'utf8');
  const privacyHtml = await fs.readFile(path.join(ROOT, 'dist/privacy/index.html'), 'utf8');
  const refundHtml = await fs.readFile(path.join(ROOT, 'dist/refund-policy/index.html'), 'utf8');
  const notFoundHtml = await fs.readFile(path.join(ROOT, 'dist/404.html'), 'utf8');
  const redirectsTxt = await fs.readFile(path.join(ROOT, 'dist/_redirects'), 'utf8');
  const compactModels = JSON.parse(
    await fs.readFile(path.join(ROOT, 'dist/data/models-compact.json'), 'utf8')
  );

  assert.ok(!packsHtml.includes('YOUR_'), 'packs/index.html must not contain placeholder URLs');
  assert.ok(!homeHtml.includes('YOUR_'), 'index.html must not contain placeholder URLs');
  assert.ok(homeHtml.includes('assets/og-card.png'), 'index.html must use PNG OG preview card meta');
  assert.ok(!homeHtml.includes('470+'), 'index.html must not carry stale hardcoded 470+ copy');
  assert.ok(homeHtml.includes('<select id="modelA"><option '), 'index.html should SSR-populate modelA options');
  assert.ok(notFoundHtml.includes('noindex'), '404.html should include noindex meta');
  assert.ok(redirectsTxt.includes('/guides/470-llm-api-pricing-findings/ /guides/llm-api-pricing-findings/ 301'));
  assert.ok(privacyHtml.includes('Gumroad') && !privacyHtml.includes('Lemon Squeezy'), 'privacy page should reflect Creem + Gumroad');
  assert.ok(!refundHtml.includes('No-Hassle'), 'refund page heading should not contradict conditional terms');
  assert.ok(compactModels.some((m) => 'cw' in m), 'models-compact.json should include cw (cache write) field');
  assert.ok(compactModels.some((m) => m.suspect === true), 'models-compact.json should flag upstream anomalies');
  assert.ok(aboutHtml.includes('Leo Zhou') && aboutHtml.includes('dev.to/costopslab'), 'about page should identify real maintainer');
  assert.ok(packsHtml.includes('SHA-256:') && packsHtml.includes('backup-n8n.sh'), 'packs page should include SHA-256 and real code preview');
  assert.ok(packsHtml.includes('$39') && packsHtml.includes('$48'), 'packs page should show repriced $39 bundle vs $48 separate');
  assert.ok(packsHtml.includes('Tested Environment, Technical Boundaries'), 'packs page should disclose tested stack & KV boundaries');
  assert.ok(!packsHtml.includes('Hard Daily USD Cap'), 'packs page must not overpromise strict atomic hard caps');

  const pricingDirs = await fs.readdir(path.join(ROOT, 'dist/pricing'));
  assert.ok(pricingDirs.length >= 75, `Expected >= 75 single-model pricing calculators, got ${pricingDirs.length}`);

  // Anti-thin-content & price-drop alert checks on programmatic pages + homepage + price-changes
  assert.ok(homeHtml.includes('costopslab.gumroad.com/subscribe'), 'index.html should surface free price-drop email alerts');
  const priceChangesHtml = await fs.readFile(path.join(ROOT, 'dist/price-changes/index.html'), 'utf8');
  assert.ok(priceChangesHtml.includes('costopslab.gumroad.com/subscribe'), 'price-changes page should surface free price-drop email alerts');

  const compareDirs = await fs.readdir(path.join(ROOT, 'dist/compare'));
  assert.ok(compareDirs.length >= 40, `Expected >= 40 comparison pages, got ${compareDirs.length}`);
  const sampleCompareHtml = await fs.readFile(
    path.join(ROOT, 'dist/compare', compareDirs[0], 'index.html'),
    'utf8'
  );
  assert.ok(sampleCompareHtml.includes('Decision Verdict:'), 'compare page should include scenario decision verdict');
  assert.ok(sampleCompareHtml.includes('Scenario Takeaway:'), 'compare page should include scenario takeaway');
  assert.ok(sampleCompareHtml.includes('/?a='), 'compare page should deep-link to main calculator with pre-filled models');
  assert.ok(sampleCompareHtml.includes('costopslab.gumroad.com/subscribe'), 'compare page should include price-drop alert link');

  const samplePricingHtml = await fs.readFile(
    path.join(ROOT, 'dist/pricing', pricingDirs[0], 'index.html'),
    'utf8'
  );
  assert.ok(samplePricingHtml.includes('When to Use (and When to Skip)'), 'pricing page should include fit/anti-fit guidance');
  assert.ok(samplePricingHtml.includes('Scenario Takeaway:'), 'pricing page should include scenario takeaway');
  assert.ok(samplePricingHtml.includes('/?a='), 'pricing page should deep-link to main calculator');
  assert.ok(samplePricingHtml.includes('costopslab.gumroad.com/subscribe'), 'pricing page should include price-drop alert link');

  const sitemap = await fs.readFile(path.join(ROOT, 'dist/sitemap.xml'), 'utf8');
  const urlCount = (sitemap.match(/<loc>/g) || []).length;
  assert.ok(urlCount >= 170, `Expected >= 170 URLs in sitemap, got ${urlCount}`);
});

test('Digital products: n8n JSON workflows are valid & packaged ZIPs exist', async () => {
  const wfDir = path.join(ROOT, 'products/n8n-production-starter-pack/workflows');
  const files = (await fs.readdir(wfDir)).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 3);
  for (const f of files) {
    const parsed = JSON.parse(await fs.readFile(path.join(wfDir, f), 'utf8'));
    assert.ok(Array.isArray(parsed.nodes) && parsed.nodes.length >= 4);
    assert.ok(parsed.connections && typeof parsed.connections === 'object');
  }

  const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'releases/manifest.json'), 'utf8'));
  assert.equal(manifest.packages.length, 3);
  for (const pkg of manifest.packages) {
    assert.ok(pkg.bytes > 1000 && pkg.sha256.length === 64);
  }
});

test('Fulfillment worker: validates HMAC, fulfills Creem order idempotently, escalates refunds', async () => {
  const secret = 'test_creem_secret_123';
  const kvStore = new Map();
  const env = {
    CREEM_WEBHOOK_SECRET: secret,
    LICENSE_SIGNING_SECRET: 'license_secret_456',
    ORDERS_KV: {
      get: async (k) => kvStore.get(k) || null,
      put: async (k, v) => kvStore.set(k, v),
    },
  };

  // 1) Forged signature must be rejected (401)
  const badReq = new Request('https://worker.example/webhooks/creem', {
    method: 'POST',
    headers: { 'creem-signature': 'deadbeef' },
    body: JSON.stringify({ eventType: 'checkout.completed' }),
  });
  const badRes = await handleFulfillmentRequest(badReq, env);
  assert.equal(badRes.status, 401);

  // 2) Valid Creem checkout.completed -> fulfilled + license key returned
  const orderPayload = JSON.stringify({
    eventType: 'checkout.completed',
    object: {
      order: { id: 'ord_999', amount: 2900 },
      customer: { email: 'buyer@example.com' },
      product: { id: 'prod_n8n', name: 'Self-Hosted n8n Starter Pack' },
    },
  });
  const validSig = await computeHmacSha256Hex(secret, orderPayload);
  const okReq = new Request('https://worker.example/webhooks/creem', {
    method: 'POST',
    headers: { 'creem-signature': validSig },
    body: orderPayload,
  });
  const okRes = await handleFulfillmentRequest(okReq, env);
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.equal(okJson.action, 'fulfilled');
  assert.match(okJson.licenseKey, /^COL-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);

  // 3) Duplicate retry -> ignored idempotently
  const dupReq = new Request('https://worker.example/webhooks/creem', {
    method: 'POST',
    headers: { 'creem-signature': validSig },
    body: orderPayload,
  });
  const dupJson = await (await handleFulfillmentRequest(dupReq, env)).json();
  assert.equal(dupJson.action, 'duplicate_ignored');

  // 4) Refund event -> escalated to human operator
  const refundPayload = JSON.stringify({
    eventType: 'refund.created',
    object: {
      order: { id: 'ord_999', amount: 2900 },
      customer: { email: 'buyer@example.com' },
      product: { id: 'prod_n8n', name: 'Self-Hosted n8n Starter Pack' },
    },
  });
  const refundSig = await computeHmacSha256Hex(secret, refundPayload);
  const refReq = new Request('https://worker.example/webhooks/creem', {
    method: 'POST',
    headers: { 'creem-signature': refundSig },
    body: refundPayload,
  });
  const refJson = await (await handleFulfillmentRequest(refReq, env)).json();
  assert.equal(refJson.action, 'escalated_to_human');

  // 5) Inbound support email -> forwards to Gmail + extracts clean preview
  let forwardedTo = null;
  const rawEmail = [
    'From: customer@example.com',
    'To: support@costopslab.com',
    'Subject: Question about client license',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'Hi Leo, can I use the $29 n8n starter pack for 3 client VPS deployments?',
  ].join('\r\n');
  const emailRes = await handleInboundEmail(
    {
      from: 'customer@example.com',
      to: 'support@costopslab.com',
      headers: new Headers({ subject: 'Question about client license' }),
      raw: rawEmail,
      forward: async (dest) => {
        forwardedTo = dest;
      },
    },
    {}
  );
  assert.equal(forwardedTo, 'leozhou8966@gmail.com');
  assert.equal(emailRes.forwarded, true);
  assert.ok(emailRes.preview.includes('client VPS deployments'));
  assert.ok(extractEmailPreview('Subject: x\r\n\r\n<p>Hello <b>world</b></p>').includes('Hello world'));
});

test('Anomaly Sentinel: silent when healthy, alerts on stale data or revenue drop, flags 3x breakout', async () => {
  const now = Date.now();
  const freshCatalog = {
    syncedAt: new Date(now - 2 * 36e5).toISOString(),
    sourceStatus: { openRouter: 'live', npmMcp: 'live' },
    stats: { totalModels: 470 },
  };
  const quiet = evaluateSentinelSignals({
    catalog: freshCatalog,
    history: [{ totalModels: 468 }, { totalModels: 470 }],
    liveHealth: { ok: true, latencyMs: 180 },
    metrics: { baselineDailyUsd: 20, recent3dAvgUsd: 21 },
    nowMs: now,
  });
  assert.equal(quiet.healthy, true);
  assert.equal(quiet.shouldNotify, false);

  const revenueDrop = evaluateSentinelSignals({
    catalog: freshCatalog,
    metrics: { baselineDailyUsd: 20, recent3dAvgUsd: 8 },
    nowMs: now,
  });
  assert.equal(revenueDrop.healthy, false);
  assert.equal(revenueDrop.shouldNotify, true);

  const breakout = evaluateSentinelSignals({
    catalog: freshCatalog,
    metrics: { baselineDailyUsd: 15, recent3dAvgUsd: 55 },
    nowMs: now,
  });
  assert.equal(breakout.healthy, true);
  assert.equal(breakout.shouldNotify, true);
  assert.equal(breakout.opportunities.length, 1);

  const realCatalog = JSON.parse(await fs.readFile(path.join(ROOT, 'data/catalog.json'), 'utf8'));
  const draft = buildWeeklyCommunityDraft(realCatalog, { domain: 'https://costopslab.com' });
  assert.ok(draft.includes('Title:') && draft.includes('https://costopslab.com/'));

  const digest = formatDailyTrafficDigest(
    { brandName: 'CostOpsLab' },
    {
      ok: true,
      daily: [
        { date: '2026-12-23', visits: 10, pageViews: 12 },
        { date: '2026-12-22', visits: 11, pageViews: 15 },
        { date: '2026-12-21', visits: 8, pageViews: 14 },
      ],
      topPaths: [
        { path: '/', visits: 20, pageViews: 25 },
        { path: '/packs/', visits: 3, pageViews: 5 },
      ],
      topRefs: [
        { host: 'www.google.com', visits: 2, pageViews: 3 },
        { host: 'Direct', visits: 20, pageViews: 25 },
      ],
    },
    realCatalog,
    new Date('2026-12-23T01:00:00Z').getTime(),
    {
      ok: true,
      days: [
        { date: '2026-12-22', counts: { calculator_used: 5, template_downloaded: 2, checkout_started: 1 } },
      ],
    }
  );
  assert.ok(digest.includes('11 Visits / 15 PV') && digest.includes('www.google.com (2)') && digest.includes('曝光与优化建议'));
  assert.ok(digest.includes('转化漏斗(昨/7日)：算账 5/5') && digest.includes('模板下载 2/2'), 'digest should include funnel event summary');
});

test('Funnel events & Cost Guard Worker: tracks anonymous events, ignores localhost, and passes SSE stream: true', async () => {
  const kvStore = new Map();
  const env = {
    ORDERS_KV: {
      get: async (k) => kvStore.get(k) || null,
      put: async (k, v) => kvStore.set(k, v),
    },
  };

  // 1) Localhost test traffic should be ignored
  const localEvt = await handleFulfillmentRequest(
    new Request('https://worker.example/events', {
      method: 'POST',
      headers: { origin: 'http://localhost:8788' },
      body: JSON.stringify({ event: 'calculator_used' }),
    }),
    env
  );
  assert.equal((await localEvt.json()).ignored, 'test_traffic');

  // 2) Real production event should increment today's KV counter
  const prodEvt = await handleFulfillmentRequest(
    new Request('https://worker.example/events', {
      method: 'POST',
      headers: { origin: 'https://costopslab.com' },
      body: JSON.stringify({ event: 'template_downloaded', path: '/templates/multi-provider-ai-cost-guard/' }),
    }),
    env
  );
  const prodJson = await prodEvt.json();
  assert.equal(prodJson.ok, true);
  assert.equal(prodJson.count, 1);

  const summaryRes = await handleFulfillmentRequest(
    new Request('https://worker.example/events/summary', { method: 'GET' }),
    env
  );
  const summaryJson = await summaryRes.json();
  assert.equal(summaryJson.ok, true);
  assert.equal(summaryJson.days[0].counts.template_downloaded, 1);

  // 3) Cost Guard Worker SSE streaming (`stream: true`) pass-through without crashing on .json()
  const origFetch = globalThis.fetch;
  const budgetKv = new Map();
  try {
    globalThis.fetch = async () =>
      new Response('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\ndata: [DONE]\n\n', {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    const streamRes = await costGuardWorker.fetch(
      new Request('https://guard.example/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer client_tok', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'openai/gpt-4o',
          stream: true,
          max_tokens: 256,
          messages: [{ role: 'user', content: 'Hello streaming world' }],
        }),
      }),
      {
        PROXY_CLIENT_TOKEN: 'client_tok',
        UPSTREAM_API_KEY: 'sk_test',
        DAILY_CAP_USD: '5',
        BUDGET_KV: {
          get: async (k) => budgetKv.get(k) || null,
          put: async (k, v) => budgetKv.set(k, v),
        },
      }
    );
    assert.equal(streamRes.status, 200);
    assert.equal(streamRes.headers.get('X-CostGuard-Estimate-Mode'), 'stream-heuristic');
    const sseText = await streamRes.text();
    assert.ok(sseText.includes('[DONE]'));
    assert.ok(budgetKv.size === 1, 'Streaming request should record estimated spend in BUDGET_KV');
  } finally {
    globalThis.fetch = origFetch;
  }
});
