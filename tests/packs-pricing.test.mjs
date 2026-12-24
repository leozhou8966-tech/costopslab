import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  computeBundlePricing,
  formatUsdCents,
  toUsdCents,
} from '../lib/pricing.mjs';
import { buildPacksStorePage, renderProductCardsHtml } from '../scripts/build-site.mjs';
import { handleFunnelEvent } from '../worker/fulfillment-worker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('Pricing cents & bundle math: exact integer cents, $48 separately, Save $9, $10 delta vs n8n', async () => {
  assert.equal(toUsdCents(29), 2900);
  assert.equal(toUsdCents(19.5), 1950);
  assert.equal(toUsdCents(0), null);
  assert.equal(toUsdCents(-5), null);
  assert.equal(toUsdCents(NaN), null);
  assert.equal(toUsdCents(undefined), null);

  assert.equal(formatUsdCents(2900), '$29');
  assert.equal(formatUsdCents(2950), '$29.50');

  const monetization = JSON.parse(await fs.readFile(path.join(ROOT, 'config/monetization.json'), 'utf8'));
  for (const p of monetization.products) {
    assert.equal(p.compareAtUsd, undefined, `${p.id} must not carry compareAtUsd`);
  }

  const bp = computeBundlePricing(monetization.products);
  assert.equal(bp.bundlePriceCents, 3900);
  assert.equal(bp.separateTotalCents, 4800);
  assert.equal(bp.savingsCents, 900);
  assert.equal(bp.deltaVsReferenceCents, 1000);
  assert.equal(bp.hasValidSavings, true);
  assert.equal(bp.hasValidDelta, true);
  assert.equal(bp.bundlePriceText, '$39');
  assert.equal(bp.separateTotalText, '$48');
  assert.equal(bp.savingsText, '$9');
  assert.equal(bp.deltaVsReferenceText, '$10');
});

test('Bundle pricing resilience: missing, non-positive, NaN, or non-saving prices hide promo lines safely', async () => {
  const site = JSON.parse(await fs.readFile(path.join(ROOT, 'config/site.json'), 'utf8'));
  const monetization = JSON.parse(await fs.readFile(path.join(ROOT, 'config/monetization.json'), 'utf8'));
  const catalog = JSON.parse(await fs.readFile(path.join(ROOT, 'data/catalog.json'), 'utf8'));

  const edgeCases = [
    // Missing second included product
    monetization.products.filter((p) => p.id !== 'ai-cost-guard-kit'),
    // Non-positive price on included product
    monetization.products.map((p) => (p.id === 'ai-cost-guard-kit' ? { ...p, priceUsd: 0 } : p)),
    // NaN price on included product
    monetization.products.map((p) => (p.id === 'n8n-production-starter-pack' ? { ...p, priceUsd: 'bad' } : p)),
    // Bundle priced higher than separate total (negative savings)
    monetization.products.map((p) => (p.id === 'solo-ops-automation-bundle' ? { ...p, priceUsd: 55 } : p)),
    // Bundle priced equal to separate total (zero savings)
    monetization.products.map((p) => (p.id === 'solo-ops-automation-bundle' ? { ...p, priceUsd: 48 } : p)),
  ];

  for (const products of edgeCases) {
    const bp = computeBundlePricing(products);
    assert.equal(bp.hasValidSavings, false);
    const fakeMon = { ...monetization, products };
    const packsHtml = buildPacksStorePage(site, fakeMon, catalog);
    const homeCards = renderProductCardsHtml(site, fakeMon, false);
    assert.ok(!packsHtml.includes('NaN'), 'packs HTML must never output NaN');
    assert.ok(!homeCards.includes('NaN'), 'home cards HTML must never output NaN');
    assert.ok(!packsHtml.includes('separately · Save'), 'packs HTML must hide savings when invalid');
    assert.ok(!homeCards.includes('separately · Save'), 'home cards must hide savings when invalid');
  }
});

test('Built /packs/ & homepage: 3 prices, no strikethrough, 6 checkout URLs, JSON-LD Offers, and honest copy', async () => {
  const packsHtml = await fs.readFile(path.join(ROOT, 'dist/packs/index.html'), 'utf8');
  const homeHtml = await fs.readFile(path.join(ROOT, 'dist/index.html'), 'utf8');

  // 1) No strikethrough compare-at prices on standalone or bundle cards
  assert.ok(!packsHtml.includes('line-through'), '/packs/ must not render strikethrough compare-at prices');
  assert.ok(!homeHtml.includes('line-through'), 'homepage must not render strikethrough compare-at prices');

  // 2) Exact CTA labels, one-time tax note, and bundle breakdown
  for (const needle of [
    'Choose the tools you need to run your automation stack',
    'Get the n8n pack — $29',
    'Get Cost Guard — $19',
    'Get both kits — $39',
    '$48 separately · Save $9',
    'Get both kits and two bonus tools for $10 more than the n8n pack.',
    'One-time purchase. Local taxes may apply at checkout.',
    'Includes a PostgreSQL backup script with gzip compression and 14-day retention. Configure the included cron schedule for daily backups. Backup files are not encrypted by the script.',
    'Concurrent or streaming requests can exceed the budget before recorded spend updates. Keep provider-side limits enabled.',
    'AI Credit Monitor',
    'AI Spend Guard &amp; Smart Router',
  ]) {
    assert.ok(packsHtml.includes(needle), `/packs/ missing expected text: ${needle}`);
  }

  // 3) All 6 checkout URL mappings (Creem + Gumroad) with product/channel data attributes
  const expectedLinks = [
    ['n8n-production-starter-pack', 'creem', 'https://www.creem.io/product/prod_60JzN8RjOXEPb1nP36zCey'],
    ['n8n-production-starter-pack', 'gumroad', 'https://costopslab.gumroad.com/l/mxokft'],
    ['ai-cost-guard-kit', 'creem', 'https://www.creem.io/product/prod_3tTQIWfu4AKxFI48AvY6ps'],
    ['ai-cost-guard-kit', 'gumroad', 'https://costopslab.gumroad.com/l/ootif'],
    ['solo-ops-automation-bundle', 'creem', 'https://www.creem.io/product/prod_5W8e8kdc0s524trKShBfsp'],
    ['solo-ops-automation-bundle', 'gumroad', 'https://costopslab.gumroad.com/l/nvxsyk'],
  ];
  for (const [productId, channel, href] of expectedLinks) {
    assert.ok(
      packsHtml.includes(`href="${href}" data-product="${productId}" data-channel="${channel}"`),
      `/packs/ missing exact mapped link for ${productId} (${channel})`
    );
  }

  // 4) Structured data (JSON-LD) Product Offers match exact USD prices and checkout URLs
  const ldMatch = packsHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, '/packs/ must include JSON-LD structured data');
  const ld = JSON.parse(ldMatch[1]);
  assert.equal(ld['@type'], 'ItemList');
  assert.equal(ld.itemListElement.length, 3);
  const offersBySku = Object.fromEntries(
    ld.itemListElement.map((el) => [el.item.sku, el.item.offers])
  );
  assert.equal(offersBySku['n8n-production-starter-pack'].price, '29');
  assert.equal(offersBySku['n8n-production-starter-pack'].priceCurrency, 'USD');
  assert.equal(offersBySku['ai-cost-guard-kit'].price, '19');
  assert.equal(offersBySku['ai-cost-guard-kit'].priceCurrency, 'USD');
  assert.equal(offersBySku['solo-ops-automation-bundle'].price, '39');
  assert.equal(offersBySku['solo-ops-automation-bundle'].priceCurrency, 'USD');

  // 5) No untrue claims or stale cover image baked text on /packs/
  for (const forbidden of [
    'Best Seller',
    '100% objective',
    'zero-cost Cloudflare Worker',
    '$0/mo server cost',
    'caches repeated prompts',
    'Complete Solo-Ops',
    'assets/covers/',
  ]) {
    assert.ok(!packsHtml.includes(forbidden), `/packs/ must not contain: ${forbidden}`);
  }
});

test('Funnel attribution: Worker tracks checkout_started by allowlisted product and channel', async () => {
  const kv = new Map();
  const env = {
    ORDERS_KV: {
      get: async (k) => kv.get(k) || null,
      put: async (k, v) => kv.set(k, v),
    },
  };

  const res = await handleFunnelEvent(
    new Request('https://worker.example/events', {
      method: 'POST',
      headers: { origin: 'https://costopslab.com' },
      body: JSON.stringify({
        event: 'checkout_started',
        eventId: '11111111-aaaa-bbbb-cccc-222222222222',
        product: 'solo-ops-automation-bundle',
        channel: 'creem',
      }),
    }),
    env
  );
  assert.equal(res.status, 200);
  const summaryRes = await handleFunnelEvent(
    new Request('https://worker.example/events/summary', { method: 'GET' }),
    env
  );
  const summary = await summaryRes.json();
  const todayCounts = summary.days[0].counts;
  assert.equal(todayCounts.checkout_started, 1);
  assert.equal(todayCounts.byProduct['solo-ops-automation-bundle'], 1);
  assert.equal(todayCounts.byChannel.creem, 1);
  assert.equal(todayCounts.byProductChannel['solo-ops-automation-bundle:creem'], 1);
});
