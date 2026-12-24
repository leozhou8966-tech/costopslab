// Funnel dedup tests: run the real client IIFE extracted from lib/templates.mjs
// in a fake browser, and the real Worker handler with an in-memory KV.
// Run: node --test tests/funnel-dedup.test.mjs   (from the funnel/ folder)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { handleFunnelEvent } from '../worker/fulfillment-worker.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const templates = fs.readFileSync(path.join(ROOT, 'lib/templates.mjs'), 'utf8');
const start = templates.indexOf('(function(){\n      // Production hosts only');
const end = templates.indexOf('})();', start);
assert.ok(start > 0 && end > start, 'funnel IIFE must be extractable');
const clientScript = templates.slice(start, end + '})();'.length);

function makeSession() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
}

// Simulate one page load. Reusing `session` simulates reload / re-open in the
// same browser session. Returns beacon payloads + dispatch helpers.
function loadPage({ hostname = 'costopslab.com', pathname = '/', search = '', session = makeSession() } = {}) {
  const beacons = [];
  const handlers = {};
  const sandbox = {
    location: { hostname, pathname, search },
    URLSearchParams,
    sessionStorage: session,
    window: { crypto: globalThis.crypto },
    crypto: globalThis.crypto,
    navigator: {
      sendBeacon: (_url, blob) => { beacons.push(JSON.parse(blob.parts.join(''))); return true; },
    },
    Blob: class { constructor(parts) { this.parts = parts; } },
    document: { addEventListener: (type, fn) => { handlers[type] = fn; } },
    fetch: () => Promise.resolve(),
  };
  vm.createContext(sandbox);
  vm.runInContext(clientScript, sandbox);
  const el = ({ href = '', id = '', classes = [], dataEvt = null, articleId = null } = {}) => ({
    id,
    classList: { contains: (c) => classes.includes(c) },
    getAttribute: (n) => (n === 'href' ? href : n === 'data-evt' ? dataEvt : null),
    closest: (sel) => (sel === 'article[id]' && articleId ? { id: articleId } : null),
  });
  return {
    beacons,
    session,
    input: (inControls = true) =>
      handlers.input?.({ target: { closest: (s) => (inControls && s === '.controls-grid' ? {} : null) } }),
    click: (opts) => handlers.click?.({ target: { closest: () => el(opts) } }),
  };
}
const events = (beacons) => beacons.map((b) => b.event);

test('client: /packs first load counts product_viewed once; reload in same session does not recount', () => {
  const session = makeSession();
  const first = loadPage({ pathname: '/packs/', session });
  assert.deepEqual(events(first.beacons), ['product_viewed']);
  const reload = loadPage({ pathname: '/packs/', session });
  assert.deepEqual(events(reload.beacons), []);
  const newSession = loadPage({ pathname: '/packs/' });
  assert.deepEqual(events(newSession.beacons), ['product_viewed']);
  // Prefix lookalike is not a product page
  assert.deepEqual(events(loadPage({ pathname: '/packsXYZ' }).beacons), []);
});

test('client: localhost / 127.0.0.1 / ?test=1 never count', () => {
  for (const hostname of ['localhost', '127.0.0.1', 'preview.example.com']) {
    const page = loadPage({ hostname, pathname: '/packs/' });
    page.input(); page.click({ href: 'https://www.creem.io/product/prod_x' });
    assert.deepEqual(events(page.beacons), [], hostname);
  }
  const testPage = loadPage({ pathname: '/packs/', search: '?test=1' });
  assert.deepEqual(events(testPage.beacons), []);
});

test('client: calculator_used needs real interaction, deduped per page per session', () => {
  const session = makeSession();
  const page = loadPage({ pathname: '/calculators/automation-cost/', session });
  assert.deepEqual(events(page.beacons), [], 'first load must not count calculator_used');
  page.input(false);
  assert.deepEqual(events(page.beacons), [], 'input outside controls must not count');
  page.input(); page.input(); page.input();
  page.click({ classes: ['preset-btn'] });
  assert.deepEqual(events(page.beacons), ['calculator_used']);
  const reload = loadPage({ pathname: '/calculators/automation-cost/', session });
  reload.input();
  assert.deepEqual(events(reload.beacons), [], 'reload + input in same session must not recount');
  const otherCalc = loadPage({ pathname: '/', session });
  otherCalc.input();
  assert.deepEqual(events(otherCalc.beacons), ['calculator_used'], 'a different calculator page counts once');
});

test('client: repeated checkout clicks count once as checkout_started, never purchase', () => {
  const page = loadPage({ pathname: '/packs/' });
  const href = 'https://www.creem.io/product/prod_AAA';
  page.click({ href, articleId: 'kit-a' });
  page.click({ href, articleId: 'kit-a' });
  page.click({ href: 'https://costopslab.gumroad.com/l/aaa', articleId: 'kit-a' }); // fallback, same product
  assert.deepEqual(events(page.beacons), ['product_viewed', 'checkout_started']);
  page.click({ href: 'https://www.creem.io/product/prod_BBB', articleId: 'kit-b' });
  assert.deepEqual(events(page.beacons), ['product_viewed', 'checkout_started', 'checkout_started']);
  assert.ok(!events(page.beacons).includes('purchase'));
  // A stray data-evt="purchase" is rejected by the client allowlist
  page.click({ href: '/x', dataEvt: 'purchase' });
  assert.ok(!events(page.beacons).includes('purchase'));
});

test('client: template/export/affiliate repeats deduped per target', () => {
  const page = loadPage({ pathname: '/templates/multi-provider-ai-cost-guard/' });
  page.click({ href: '/downloads/multi-provider-ai-cost-guard-v2.json', dataEvt: 'template_downloaded' });
  page.click({ href: '/downloads/multi-provider-ai-cost-guard-v2.json', dataEvt: 'template_downloaded' });
  page.click({ id: 'exportCsvAuto' }); page.click({ id: 'exportCsvAuto' });
  page.click({ id: 'copyShareAuto' });
  page.click({ href: 'https://www.hostinger.com?REFERRALCODE=X' });
  page.click({ href: 'https://www.hostinger.com?REFERRALCODE=Y' });
  assert.deepEqual(events(page.beacons), [
    'template_downloaded', 'result_exported', 'result_exported', 'affiliate_clicked',
  ]);
  assert.ok(page.beacons.every((b) => /^[A-Za-z0-9-]{16,64}$/.test(b.eventId)), 'eventId sent for server dedup');
});

// ---- Worker ----
function makeEnv() {
  const kv = new Map();
  return { kv, env: { ORDERS_KV: { get: async (k) => kv.get(k) || null, put: async (k, v) => kv.set(k, v) } } };
}
async function post(env, { origin, body }) {
  const headers = origin ? { origin } : {};
  const res = await handleFunnelEvent(
    new Request('https://worker.example/events', { method: 'POST', headers, body: JSON.stringify(body) }),
    env
  );
  return { status: res.status, cors: res.headers.get('access-control-allow-origin'), json: await res.json() };
}

test('worker: localhost / missing / third-party Origin ignored; apex + www counted', async () => {
  const { env, kv } = makeEnv();
  for (const origin of ['http://localhost:8788', 'http://127.0.0.1:3000', 'https://evil.example', undefined]) {
    const r = await post(env, { origin, body: { event: 'calculator_used', eventId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' } });
    assert.equal(r.json.ignored, 'test_traffic', String(origin));
  }
  assert.equal(kv.size, 0, 'ignored traffic writes nothing');
  const www = await post(env, { origin: 'https://www.costopslab.com', body: { event: 'product_viewed', eventId: '11111111-2222-3333-4444-555555555555' } });
  assert.equal(www.json.count, 1);
  assert.equal(www.cors, 'https://www.costopslab.com', 'www origin reflected for CORS');
  const apex = await post(env, { origin: 'https://costopslab.com', body: { event: 'product_viewed', eventId: '66666666-7777-8888-9999-000000000000' } });
  assert.equal(apex.json.count, 2);
});

test('worker: replayed eventId counts once; purchase event rejected', async () => {
  const { env } = makeEnv();
  const body = { event: 'checkout_started', eventId: 'abcdefab-cdef-abcd-efab-cdefabcdefab' };
  const first = await post(env, { origin: 'https://costopslab.com', body });
  assert.equal(first.json.count, 1);
  const replay = await post(env, { origin: 'https://costopslab.com', body });
  assert.equal(replay.json.ignored, 'duplicate_event');
  const other = await post(env, { origin: 'https://costopslab.com', body: { ...body, eventId: '12345678-1234-1234-1234-123456789abc' } });
  assert.equal(other.json.count, 2, 'a distinct checkout click still counts');
  const purchase = await post(env, { origin: 'https://costopslab.com', body: { event: 'purchase' } });
  assert.equal(purchase.status, 400);
  assert.equal(purchase.json.error, 'unsupported_event');
});

test('copy: fixed files carry none of the named unevidenced claims', () => {
  const banned = /Best Seller|Developer Favorite|encrypted (daily )?(DB )?backups?|hard ceiling|stop all overspending|exact TCO|Most Popular|Save 90%|100% objective/i;
  for (const rel of ['config/monetization.json', 'lib/templates.mjs', 'lib/model-pages.mjs', 'lib/extra-pages.mjs', 'scripts/build-site.mjs', 'worker/fulfillment-worker.js']) {
    assert.ok(!banned.test(fs.readFileSync(path.join(ROOT, rel), 'utf8')), rel);
  }
});
