import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';

import { renderClientQuoteDocumentHtml } from '../lib/extra-pages.mjs';
import worker from '../worker/fulfillment-worker.js';
import { formatDailyTrafficDigest } from '../scripts/sentinel.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

function makeMemKv() {
  const map = new Map();
  return {
    map,
    async get(k) {
      return map.has(k) ? map.get(k) : null;
    },
    async put(k, v) {
      map.set(k, String(v));
    },
  };
}

function signHmacHex(raw, secret) {
  return crypto.createHmac('sha256', secret).update(raw).digest('hex');
}

test('Phase 1.1: Hostinger compliance — zero personal REFERRALCODE and accurate rel="sponsored"', () => {
  const mon = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/monetization.json'), 'utf8'));

  // No personal referral code anywhere in monetization.json
  assert.ok(!JSON.stringify(mon).includes('REFERRALCODE='), 'REFERRALCODE= must be removed');
  assert.equal(mon.affiliates.vps_hetzner.isAffiliate, false);
  assert.equal(mon.affiliates.make.isAffiliate, false);
  assert.equal(mon.affiliates.n8n_cloud.isAffiliate, false);
  assert.equal(mon.affiliates.elevenlabs.isAffiliate, true);

  // Built pages must contain zero REFERRALCODE=
  const pagesToCheck = [
    'dist/index.html',
    'dist/packs/index.html',
    'dist/calculators/automation-cost/index.html',
    'dist/calculators/ai-voice-agent-cost/index.html',
  ];
  for (const rel of pagesToCheck) {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!html.includes('REFERRALCODE='), `${rel} must not contain REFERRALCODE=`);
  }

  // Non-affiliate Hostinger/Make/n8n links must NOT carry rel="sponsored"
  const autoHtml = fs.readFileSync(path.join(ROOT, 'dist/calculators/automation-cost/index.html'), 'utf8');
  assert.ok(!autoHtml.includes('hostinger.com/vps-hosting" target="_blank" rel="noopener sponsored"'));
  assert.ok(!autoHtml.includes('make.com/en/register" target="_blank" rel="noopener sponsored"'));
  assert.ok(!autoHtml.includes('n8n.io/cloud/" target="_blank" rel="noopener sponsored"'));

  // Active commercial ElevenLabs link MUST carry rel="noopener sponsored"
  const voiceHtml = fs.readFileSync(path.join(ROOT, 'dist/calculators/ai-voice-agent-cost/index.html'), 'utf8');
  assert.ok(voiceHtml.includes('try.elevenlabs.io/enawqjgui4u9" target="_blank" rel="noopener sponsored"'));
});

test('Phase 1.2: Profit Calculator Client Quote PDF strictly isolates internal costs and margins', () => {
  const html = renderClientQuoteDocumentHtml({
    agencyName: 'Northstar AI Studio',
    clientName: 'Acme Logistics LLC',
    projectTitle: 'Invoice Triage AI Pipeline',
    monthlyRetainerUsd: 1850,
    oneTimeSetupUsd: 2400,
    includedMonthlyRuns: 5000,
    callsPerRun: 3,
    overagePolicy: 'Additional runs billed at $0.15/run after written approval.',
    quoteDate: '2026-12-24',
    validDays: 30,
  });

  // Must include client-facing terms
  assert.ok(html.includes('Northstar AI Studio'));
  assert.ok(html.includes('Acme Logistics LLC'));
  assert.ok(html.includes('Invoice Triage AI Pipeline'));
  assert.ok(html.includes('$1,850.00'));
  assert.ok(html.includes('$2,400.00'));
  assert.ok(html.includes('15,000 calls / month'));
  assert.ok(html.includes('2027-01-23'));
  assert.ok(html.includes('Additional runs billed at $0.15/run'));

  // Strip the .no-print screen-only banner before checking the printable proposal body
  const printableBody = html.replace(/<div class="no-print">[\s\S]*?<\/div>/, '');
  const forbiddenInClientQuote = [
    /net profit/i,
    /profit margin/i,
    /gross margin/i,
    /llm cost/i,
    /token cost/i,
    /retry waste/i,
    /vps cost/i,
    /labor cost/i,
    /hourly rate/i,
    /60%-margin/i,
    /internal cost/i,
  ];
  for (const rx of forbiddenInClientQuote) {
    assert.ok(!rx.test(printableBody), `Printable client quote must not contain ${rx}`);
  }

  // Built profit calculator page must separate internal CSV/URL from client quote PDF
  const profitHtml = fs.readFileSync(path.join(ROOT, 'dist/calculators/ai-automation-profit/index.html'), 'utf8');
  assert.ok(profitHtml.includes('id="client-quote-builder"'));
  assert.ok(profitHtml.includes('id="exportQuotePdf"'));
  assert.ok(profitHtml.includes('Export Internal P&amp;L CSV'));
  assert.ok(profitHtml.includes('Copy Internal P&amp;L Link (Team Only)'));
  assert.ok(!profitHtml.includes('Export Client Cost Breakdown CSV'));
  assert.ok(!profitHtml.includes('Copy Shareable Quote Link'));
});

test('Phase 1.3: Objective scenario recommendations on Automation TCO and Voice calculators', () => {
  const autoHtml = fs.readFileSync(path.join(ROOT, 'dist/calculators/automation-cost/index.html'), 'utf8');
  assert.ok(autoHtml.includes('id="tcoScenarioRec"'));
  assert.ok(autoHtml.includes('id="tcoRecHeadline"'));
  assert.ok(autoHtml.includes('data-rec-links='));

  const voiceHtml = fs.readFileSync(path.join(ROOT, 'dist/calculators/ai-voice-agent-cost/index.html'), 'utf8');
  assert.ok(voiceHtml.includes('id="voiceScenarioRec"'));
  assert.ok(voiceHtml.includes('id="voiceRecHeadline"'));

  // Verify TCO objective recommendation logic flips strictly based on math (never commission)
  const buildSiteSource = fs.readFileSync(path.join(ROOT, 'scripts/build-site.mjs'), 'utf8');
  const platformsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/platforms.json'), 'utf8'));
  const fnStart = buildSiteSource.indexOf('function buildAutomationCostPage');
  const scriptStart = buildSiteSource.indexOf('const extraScript = `', fnStart) + 'const extraScript = `'.length;
  const scriptEnd = buildSiteSource.indexOf('`;\n\n  return renderLayout({', scriptStart);
  const script = buildSiteSource
    .slice(scriptStart, scriptEnd)
    .replace('${JSON.stringify(platformsData.platforms)}', JSON.stringify(platformsData.platforms))
    .replaceAll('\\\\n', '\\n');

  const elements = {};
  const document = {
    getElementById: (id) =>
      (elements[id] ??= {
        value: '',
        style: {},
        textContent: '',
        innerHTML: '',
        hidden: false,
        addEventListener(k, fn) {
          this[k] = fn;
        },
      }),
    createElement: () => ({ click() {} }),
  };
  const preset = {
    runsInput: '15000', runsExact: '15000', stepsInput: '6', makeMode: 'unknown',
    makeCredits: '', tcoBaseline: 'make', tcoMaintenanceHours: '2', tcoHourlyRate: '25',
    tcoBackupExtra: '0', tcoMigrationFee: '0', tcoToolkitFee: '29',
  };
  for (const [id, value] of Object.entries(preset)) document.getElementById(id).value = value;
  vm.runInNewContext(script, {
    document,
    location: new URL('https://costopslab.com/calculators/automation-cost/'),
    history: { replaceState() {} },
    URL,
    URLSearchParams,
    Blob,
    setTimeout() {},
    navigator: { clipboard: { writeText: async () => {} } },
  });

  // Scenario A: 15,000 runs x 6 steps with 2h x $25/h maintenance -> Self-Hosted wins ($56/mo vs Make $116.47/mo)
  assert.match(elements.tcoRecHeadline.textContent, /Self-Hosted n8n wins on TCO/);

  // Scenario B: High maintenance valuation (6h x $50/h = $300/mo) -> Managed wins objectively
  elements.tcoMaintenanceHours.value = '6';
  elements.tcoHourlyRate.value = '50';
  elements.tcoMaintenanceHours.input();
  assert.match(elements.tcoRecHeadline.textContent, /Lowest total cost right now: Managed/);

  // Scenario C: Low volume (100 runs x 6 steps = 600 Make credits) -> Make Free ($0/mo) wins objectively
  elements.runsExact.value = '100';
  elements.runsExact.input();
  assert.match(elements.tcoRecHeadline.textContent, /Stay on Make Free \(\$0\/mo\)/);
});

test('Phase 1.4: Setup Assistance is inquiry-only on /packs/ while preserving $19 / $29 / $39 prices', () => {
  const packsHtml = fs.readFileSync(path.join(ROOT, 'dist/packs/index.html'), 'utf8');
  assert.ok(packsHtml.includes('id="setup-assistance"'));
  assert.ok(packsHtml.includes('Request Setup Assistance'));
  assert.ok(packsHtml.includes('data-evt="setup_inquiry_clicked"'));
  assert.ok(packsHtml.includes('mailto:support@costopslab.com'));
  assert.ok(packsHtml.includes('Inquiry Only • No Upfront Checkout'));
  assert.ok(packsHtml.includes('no upfront payment'));
  assert.ok(!packsHtml.includes('$199'));
  assert.ok(!packsHtml.includes('48-hour'));

  // Prices preserved
  assert.ok(packsHtml.includes('Get Cost Guard — $19'));
  assert.ok(packsHtml.includes('Get the n8n pack — $29'));
  assert.ok(packsHtml.includes('Get both kits — $39'));
});

test('Phase 1.5: End-to-end funnel telemetry (partner, setup_inquiry, verified Creem/Gumroad orders & refunds)', async () => {
  const kv = makeMemKv();
  const env = {
    ORDERS_KV: kv,
    CREEM_WEBHOOK_SECRET: 'creem_sec_test',
    GUMROAD_WEBHOOK_SECRET: 'gum_sec_test',
    LICENSE_SIGNING_SECRET: 'lic_sec_test',
  };

  // 1) Client /events tracks affiliate_clicked by partner + setup_inquiry_clicked
  const rAff = await worker.fetch(
    new Request('https://costopslab.com/events', {
      method: 'POST',
      headers: { Origin: 'https://costopslab.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'affiliate_clicked',
        path: '/calculators/ai-voice-agent-cost/',
        partner: 'elevenlabs',
        eventId: 'evt-aff-1',
      }),
    }),
    env
  );
  assert.equal(rAff.status, 200);

  const rInq = await worker.fetch(
    new Request('https://costopslab.com/events', {
      method: 'POST',
      headers: { Origin: 'https://costopslab.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'setup_inquiry_clicked',
        path: '/packs/',
        eventId: 'evt-inq-1',
      }),
    }),
    env
  );
  assert.equal(rInq.status, 200);

  // 2) Client /events MUST still reject spoofed server-only revenue events
  for (const forged of ['purchase', 'order_completed', 'order_refunded']) {
    const rBad = await worker.fetch(
      new Request('https://costopslab.com/events', {
        method: 'POST',
        headers: { Origin: 'https://costopslab.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: forged, path: '/packs/', eventId: `evt-${forged}` }),
      }),
      env
    );
    assert.equal(rBad.status, 400, `Client /events must reject ${forged}`);
  }

  // 3) Verified Creem order webhook records order_completed + revenueUsd idempotently
  const creemBody = JSON.stringify({
    eventType: 'checkout.completed',
    object: {
      id: 'ord_creem_101',
      customer: { email: 'buyer1@example.com' },
      product: { name: 'Complete AI Automation Production Bundle' },
      amount: 3900,
    },
  });
  const creemSig = signHmacHex(creemBody, env.CREEM_WEBHOOK_SECRET);
  const rCreem1 = await worker.fetch(
    new Request('https://costopslab.com/webhooks/creem', {
      method: 'POST',
      headers: { 'creem-signature': creemSig, 'Content-Type': 'application/json' },
      body: creemBody,
    }),
    env
  );
  assert.equal(rCreem1.status, 200);
  const creemJson1 = await rCreem1.json();
  assert.equal(creemJson1.action, 'fulfilled');

  // Duplicate Creem retry MUST NOT double-count revenue
  const rCreemDup = await worker.fetch(
    new Request('https://costopslab.com/webhooks/creem', {
      method: 'POST',
      headers: { 'creem-signature': creemSig, 'Content-Type': 'application/json' },
      body: creemBody,
    }),
    env
  );
  assert.equal((await rCreemDup.json()).action, 'duplicate_ignored');

  // 4) Verified Gumroad Ping webhook (form-encoded) records order_completed + revenueUsd
  const gumForm = new URLSearchParams({
    sale_id: 'gum_sale_202',
    email: 'buyer2@example.com',
    product_name: 'AI API Cost Guard & Multi-Model Router Kit',
    price: '1900',
    refunded: 'false',
  }).toString();

  // Bad secret rejected with 401
  const rGumBad = await worker.fetch(
    new Request('https://costopslab.com/webhooks/gumroad?secret=wrong', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: gumForm,
    }),
    env
  );
  assert.equal(rGumBad.status, 401);

  const rGumOk = await worker.fetch(
    new Request('https://costopslab.com/webhooks/gumroad?secret=gum_sec_test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: gumForm,
    }),
    env
  );
  assert.equal(rGumOk.status, 200);
  assert.equal((await rGumOk.json()).action, 'fulfilled');

  // 5) Verified Gumroad refund webhook records order_refunded + refundedUsd idempotently
  const gumRefund = new URLSearchParams({
    sale_id: 'gum_sale_202',
    email: 'buyer2@example.com',
    product_name: 'AI API Cost Guard & Multi-Model Router Kit',
    price: '1900',
    refunded: 'true',
  }).toString();
  const rRef1 = await worker.fetch(
    new Request('https://costopslab.com/webhooks/gumroad?secret=gum_sec_test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: gumRefund,
    }),
    env
  );
  assert.equal((await rRef1.json()).action, 'escalated_to_human');
  // Duplicate refund webhook should not double count
  await worker.fetch(
    new Request('https://costopslab.com/webhooks/gumroad?secret=gum_sec_test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: gumRefund,
    }),
    env
  );

  // Verify KV daily counters
  const today = new Date().toISOString().slice(0, 10);
  const counts = JSON.parse(kv.map.get(`events:${today}`));
  assert.equal(counts.affiliate_clicked, 1);
  assert.equal(counts.byPartner.elevenlabs, 1);
  assert.equal(counts.setup_inquiry_clicked, 1);
  assert.equal(counts.order_completed, 2);
  assert.equal(counts.revenueUsd, 58); // 39 + 19
  assert.equal(counts.ordersByChannel.creem, 1);
  assert.equal(counts.ordersByChannel.gumroad, 1);
  assert.equal(counts.order_refunded, 1);
  assert.equal(counts.refundedUsd, 19);
  assert.equal(counts.refundsByChannel.gumroad, 1);

  // 6) Sentinel daily digest renders revenue, refunds, and setup inquiry counts without crashing on nested objects
  const nowMs = Date.now();
  const yesterdayStr = new Date(nowMs - 86400000).toISOString().slice(0, 10);
  const digest = formatDailyTrafficDigest(
    { brandName: 'CostOpsLab', url: 'https://costopslab.com' },
    { ok: true, daily: [{ date: yesterdayStr, visits: 120, pageViews: 280 }], topPaths: [], topRefs: [] },
    { stats: { totalModels: 100 } },
    nowMs,
    {
      days: [{ date: yesterdayStr, counts }],
    }
  );
  assert.ok(digest.includes('成交 2/2 ($58/$58)'));
  assert.ok(digest.includes('退款 1/1'));
  assert.ok(digest.includes('询价 1/1'));
});

test('Phase 1.6: Releases manifest SHA-256 matches all 3 packaged ZIP archives', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'releases/manifest.json'), 'utf8'));
  assert.equal(manifest.packages.length, 3);
  for (const item of manifest.packages) {
    const zipPath = path.join(ROOT, 'releases', item.file);
    assert.ok(fs.existsSync(zipPath), `Missing ${item.file}`);
    const actualSha = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');
    assert.equal(actualSha, item.sha256, `SHA-256 mismatch for ${item.file}`);
  }
});
