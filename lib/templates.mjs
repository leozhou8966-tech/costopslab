/**
 * Shared HTML layout, restrained Stripe/Linear engineering CSS system, and escaping helpers for CostOpsLab.
 */

import crypto from 'node:crypto';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const SITE_CSS = `
:root {
  --bg: #f8fafc;
  --surface: #ffffff;
  --surface-alt: #f1f5f9;
  --border: #e2e8f0;
  --border-strong: #cbd5e1;
  --text: #0f172a;
  --muted: #475569;
  --accent: #0f172a;
  --accent-dark: #1e293b;
  --link: #2563eb;
  --emerald: #059669;
  --emerald-bg: #ecfdf5;
  --emerald-border: #a7f3d0;
  --amber: #b45309;
  --amber-bg: #fffbeb;
  --radius: 10px;
  --shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text); font-family: var(--sans); line-height: 1.6; -webkit-font-smoothing: antialiased; }
a { color: var(--link); text-decoration: none; }
a:hover { text-decoration: underline; }
.container { max-width: 1100px; margin: 0 auto; padding: 0 20px; }
header.topbar { background: rgba(255, 255, 255, 0.92); backdrop-filter: blur(8px); border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 30; }
.topbar-inner { display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: 58px; flex-wrap: wrap; padding: 8px 0; }
.brand { display: flex; align-items: center; gap: 9px; font-weight: 800; font-size: 1.02rem; color: var(--text); text-decoration: none; letter-spacing: -0.025em; }
.brand-mark { width: 28px; height: 28px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; overflow: hidden; }
.brand-mark svg { width: 28px; height: 28px; display: block; }
nav.nav { display: flex; gap: 16px; flex-wrap: wrap; align-items: center; font-size: 0.88rem; }
nav.nav a { color: var(--muted); font-weight: 500; }
nav.nav a:hover, nav.nav a.active { color: var(--text); text-decoration: none; font-weight: 600; }
.nav-cta { background: var(--text); color: #fff !important; padding: 6px 13px; border-radius: 7px; font-weight: 600 !important; font-size: 0.85rem; }
.nav-cta:hover { background: #1e293b; }
main { padding: 30px 0 60px; }
.hero { margin-bottom: 24px; }
.hero-badge { display: inline-flex; align-items: center; gap: 7px; font-size: 0.77rem; font-weight: 600; color: var(--muted); background: var(--surface); border: 1px solid var(--border); padding: 4px 11px; border-radius: 999px; margin-bottom: 11px; font-family: var(--mono); }
.hero-badge::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--emerald); display: inline-block; }
h1 { font-size: clamp(1.7rem, 3.1vw, 2.35rem); line-height: 1.16; letter-spacing: -0.03em; margin: 0 0 10px; font-weight: 800; }
h2 { font-size: 1.28rem; letter-spacing: -0.02em; margin: 30px 0 12px; font-weight: 700; }
h3 { font-size: 1.02rem; margin: 0 0 7px; font-weight: 700; }
.lead { color: var(--muted); font-size: 1rem; max-width: 740px; margin: 0; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 20px; box-shadow: var(--shadow); min-width: 0; }
.card-featured { border: 2px solid var(--text); position: relative; box-shadow: 0 10px 26px rgba(15, 23, 42, 0.08); }
.grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(310px, 100%), 1fr)); gap: 16px; }
.grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); gap: 16px; }
.grid-4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr)); gap: 12px; }
.stat-box { background: var(--surface-alt); border: 1px solid var(--border); border-radius: 9px; padding: 13px 15px; min-width: 0; }
.stat-label { font-size: 0.74rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); font-weight: 700; }
.stat-value { font-family: var(--mono); font-variant-numeric: tabular-nums; font-size: 1.42rem; font-weight: 800; margin-top: 4px; color: var(--text); letter-spacing: -0.02em; }
.stat-sub { font-size: 0.79rem; color: var(--muted); margin-top: 3px; font-variant-numeric: tabular-nums; }
.mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }
.pill { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 0.74rem; font-weight: 600; background: var(--surface-alt); color: var(--muted); border: 1px solid var(--border); }
.pill-green { background: var(--emerald-bg); color: var(--emerald); border-color: var(--emerald-border); }
.pill-amber { background: var(--amber-bg); color: var(--amber); border-color: #fde68a; }
.pill-dark { background: var(--text); color: #fff; border-color: var(--text); }
.controls-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 13px; margin-bottom: 16px; }
.wrap-anywhere { overflow-wrap: anywhere; word-break: break-word; }
.price-stack { margin: 10px 0 8px; }
.price-main { font-family: var(--mono); font-variant-numeric: tabular-nums; font-size: 1.38rem; font-weight: 800; color: var(--text); letter-spacing: -0.02em; }
.price-term { font-family: var(--sans); font-size: 0.8rem; font-weight: 600; color: var(--muted); margin-left: 4px; }
.price-meta { font-size: 0.82rem; color: var(--emerald); font-weight: 600; margin-top: 3px; }
.price-delta { font-size: 0.82rem; color: var(--text); margin-top: 4px; background: var(--emerald-bg); border: 1px solid var(--emerald-border); border-radius: 6px; padding: 6px 9px; }
label.field { display: flex; flex-direction: column; gap: 5px; font-size: 0.82rem; font-weight: 600; color: var(--text); }
.field-title { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
input[type="number"], input[type="text"], input[type="search"], select {
  width: 100%; padding: 8px 11px; border: 1px solid var(--border-strong); border-radius: 7px; font-size: 0.9rem; background: #fff; color: var(--text); font-family: inherit;
}
input:focus, select:focus { outline: 2px solid rgba(15, 23, 42, 0.14); border-color: var(--text); }
input[type="range"] { width: 100%; accent-color: var(--text); }
.mini-filter { font-size: 0.8rem !important; padding: 5px 9px !important; margin-bottom: 4px; background: var(--surface-alt) !important; border-color: var(--border) !important; }
.preset-row { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; margin-bottom: 14px; }
.preset-label { font-size: 0.76rem; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; margin-right: 2px; }
.preset-btn { background: var(--surface-alt); border: 1px solid var(--border); color: var(--text); font-size: 0.79rem; font-weight: 600; padding: 5px 10px; border-radius: 7px; cursor: pointer; font-family: inherit; transition: 0.12s ease; }
.preset-btn:hover, .preset-btn.active { background: var(--text); color: #fff; border-color: var(--text); }
.cost-bars { margin-top: 16px; padding: 14px 16px; background: #0f172a; color: #f8fafc; border-radius: 9px; display: flex; flex-direction: column; gap: 10px; }
.cost-bars-head { display: flex; justify-content: space-between; align-items: center; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; font-weight: 700; }
.bar-row { display: grid; grid-template-columns: minmax(120px, 185px) 1fr minmax(86px, auto); gap: 12px; align-items: center; font-size: 0.83rem; }
.bar-name { color: #e2e8f0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bar-track { height: 10px; background: rgba(148, 163, 184, 0.2); border-radius: 999px; overflow: hidden; }
.bar-fill { height: 100%; border-radius: 999px; background: #64748b; transition: width 0.22s ease; min-width: 4px; }
.bar-fill.expensive { background: #f87171; }
.bar-fill.mid { background: #60a5fa; }
.bar-fill.winner { background: #34d399; }
.bar-val { font-family: var(--mono); font-variant-numeric: tabular-nums; font-weight: 700; text-align: right; color: #f8fafc; }
.bar-val.winner-txt { color: #34d399; }
.calc-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border); }
.calc-note { font-size: 0.84rem; color: var(--muted); }
.calc-note a { font-weight: 600; }
details.formula-box { margin-top: 12px; background: var(--surface-alt); border: 1px solid var(--border); border-radius: 8px; padding: 10px 14px; font-size: 0.84rem; color: var(--muted); }
details.formula-box summary { cursor: pointer; font-weight: 600; color: var(--text); list-style: none; display: flex; align-items: center; justify-content: space-between; }
details.formula-box summary::-webkit-details-marker { display: none; }
details.formula-box summary::after { content: "+"; font-family: var(--mono); font-weight: 700; color: var(--muted); }
details.formula-box[open] summary::after { content: "−"; }
.formula-code { font-family: var(--mono); font-size: 0.79rem; background: #0f172a; color: #e2e8f0; padding: 10px 12px; border-radius: 6px; margin: 10px 0 6px; overflow-x: auto; line-height: 1.5; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 9px 15px; border-radius: 7px; font-weight: 600; font-size: 0.88rem; border: 1px solid transparent; cursor: pointer; text-decoration: none !important; transition: 0.14s ease; font-family: inherit; }
.btn-sm { padding: 6px 11px; font-size: 0.8rem; }
.btn-primary { background: var(--text); color: #fff; }
.btn-primary:hover { background: var(--accent-dark); }
.btn-emerald { background: var(--emerald); color: #fff; }
.btn-emerald:hover { background: #047857; }
.btn-outline { background: #fff; color: var(--text); border-color: var(--border-strong); }
.btn-outline:hover { background: var(--surface-alt); border-color: var(--text); }
.table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
th, td { padding: 10px 13px; text-align: left; border-bottom: 1px solid var(--border); }
th { background: var(--surface-alt); font-size: 0.74rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); font-weight: 700; }
tr:last-child td { border-bottom: none; }
tr:hover td { background: #f8fafc; }
.cta-banner { background: #0f172a; color: #f8fafc; border-radius: var(--radius); padding: 22px 24px; display: flex; align-items: center; justify-content: space-between; gap: 18px; flex-wrap: wrap; margin-top: 22px; border: 1px solid #1e293b; }
.cta-banner p { color: #cbd5e1; margin: 6px 0 0; max-width: 620px; font-size: 0.91rem; }
.honest-box { background: var(--surface-alt); border: 1px solid var(--border); border-left: 3px solid var(--text); border-radius: 8px; padding: 16px 18px; margin-top: 22px; font-size: 0.9rem; }
.disclosure { font-size: 0.79rem; color: var(--muted); background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 10px 14px; margin-top: 22px; }
.code-inline { font-family: var(--mono); font-size: 0.82rem; background: #0f172a; color: #e2e8f0; padding: 5px 10px; border-radius: 6px; display: inline-flex; align-items: center; gap: 8px; max-width: 100%; overflow-x: auto; }
.link-list { display: flex; flex-wrap: wrap; gap: 8px; }
.link-chip { background: var(--surface); border: 1px solid var(--border); padding: 5px 11px; border-radius: 7px; font-size: 0.82rem; color: var(--text); }
.link-chip:hover { border-color: var(--text); color: var(--text); text-decoration: none; background: var(--surface-alt); }
footer.site-footer { border-top: 1px solid var(--border); background: var(--surface); padding: 26px 0; color: var(--muted); font-size: 0.84rem; }
.footer-grid { display: flex; justify-content: space-between; gap: 20px; flex-wrap: wrap; }
.muted { color: var(--muted); }
.mt-1 { margin-top: 8px; }
.mt-2 { margin-top: 16px; }
.mt-3 { margin-top: 22px; }
.mb-2 { margin-bottom: 16px; }
.flex-row { display: flex; gap: 9px; flex-wrap: wrap; align-items: center; }
.highlight-winner { background: var(--emerald-bg) !important; border-color: var(--emerald-border) !important; }
@media (max-width: 640px) {
  .bar-row { grid-template-columns: 110px 1fr 78px; gap: 8px; font-size: 0.78rem; }
}
`;

const CSS_HASH = crypto.createHash('sha256').update(SITE_CSS).digest('hex').slice(0, 8);

export const PRICE_ALERT_SUBSCRIBE_URL = 'https://costopslab.gumroad.com/subscribe';

export function renderPriceAlertBox({ compact = false, contextLabel = '', modelCount = 480 } = {}) {
  const roundedCount = Number.isFinite(Number(modelCount)) && Number(modelCount) > 0
    ? `${Math.floor(Number(modelCount) / 10) * 10}+`
    : '480+';
  const heading = contextLabel
    ? `Get Free Price-Drop Alerts for ${escapeHtml(contextLabel)}`
    : 'Get Free LLM API Price-Drop Alerts';
  const copy = contextLabel
    ? `We diff ${roundedCount} OpenRouter model rates every 24 hours. Get occasional free email notes when ${escapeHtml(contextLabel)} or rival models cut token prices — zero spam, unsubscribe anytime.`
    : `We diff ${roundedCount} OpenRouter model rates every 24 hours. Subscribe free for concise email alerts when OpenAI, Anthropic, Google, or DeepSeek cut token prices — or follow via RSS.`;

  if (compact) {
    return `
    <div class="honest-box">
      <div class="flex-row" style="justify-content:space-between;align-items:center;">
        <div style="max-width:680px;">
          <strong>${heading}:</strong>
          <span class="muted">${copy}</span>
        </div>
        <div class="flex-row">
          <a class="btn btn-primary btn-sm" href="${PRICE_ALERT_SUBSCRIBE_URL}" target="_blank" rel="noopener">Free Email Alerts →</a>
          <a class="btn btn-outline btn-sm" href="/price-changes/">Price Radar</a>
        </div>
      </div>
    </div>`;
  }

  return `
    <section class="card mt-3" aria-label="Free LLM price-drop email alerts">
      <div class="flex-row" style="justify-content:space-between;align-items:center;gap:16px;">
        <div style="max-width:640px;">
          <span class="pill pill-green">Free Daily Diff Alerts</span>
          <h3 class="mt-1">${heading}</h3>
          <p class="muted" style="margin:0;font-size:0.9rem;">${copy}</p>
        </div>
        <div class="flex-row">
          <a class="btn btn-emerald" href="${PRICE_ALERT_SUBSCRIBE_URL}" target="_blank" rel="noopener">Subscribe Free (Email) →</a>
          <a class="btn btn-outline" href="/price-changes/">View Price Radar</a>
          <a class="btn btn-outline" href="/feed.xml">RSS Feed</a>
        </div>
      </div>
    </section>`;
}

export function renderLayout({
  site,
  monetization,
  title,
  description,
  canonicalPath,
  activeNav = '',
  syncedAt,
  jsonLd = null,
  noindex = false,
  bodyHtml,
  extraScript = '',
}) {
  const fullTitle = title.includes(site.brandName) ? title : `${title} | ${site.brandName}`;
  const baseUrl = site.domain.replace(/\/$/, '');
  const canonicalUrl = `${baseUrl}${canonicalPath}`;
  const ogImageUrl = `${baseUrl}/assets/og-card.png`;
  const syncDate = (syncedAt || new Date().toISOString()).slice(0, 10);

  const navItems = [
    { href: '/', key: 'home', label: 'LLM Calc' },
    { href: '/calculators/automation-cost/', key: 'automation', label: 'n8n vs Zapier' },
    { href: '/calculators/ai-automation-profit/', key: 'profit', label: 'Profit Calc' },
    { href: '/calculators/ai-voice-agent-cost/', key: 'voice', label: 'Voice Calc' },
    { href: '/models/', key: 'models', label: 'Models' },
    { href: '/guides/', key: 'guides', label: 'Guides' },
  ];

  const jsonLdScript = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`
    : '';
  const robotsMeta = noindex ? '\n  <meta name="robots" content="noindex, follow" />' : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}" />${robotsMeta}
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:title" content="${escapeHtml(fullTitle)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(fullTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />
  <meta name="theme-color" content="#0f172a" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
  <link rel="alternate" type="application/rss+xml" title="${escapeHtml(site.brandName)} Live Pricing Feed" href="/feed.xml" />
  <link rel="stylesheet" href="/assets/style.css?v=${CSS_HASH}" />
  ${jsonLdScript}
</head>
<body>
  <header class="topbar">
    <div class="container topbar-inner">
      <a class="brand" href="/">
        <span class="brand-mark" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="navBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e293b"/></linearGradient><linearGradient id="navEm" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#34d399"/><stop offset="100%" stop-color="#059669"/></linearGradient></defs><rect x="0" y="0" width="512" height="512" rx="112" fill="url(#navBg)"/><path d="M 350 156 A 126 126 0 1 0 350 356" fill="none" stroke="#f8fafc" stroke-width="46" stroke-linecap="round"/><circle cx="268" cy="256" r="46" fill="url(#navEm)"/><circle cx="268" cy="256" r="18" fill="#0f172a"/></svg></span>
        <span>${escapeHtml(site.brandName)}</span>
      </a>
      <nav class="nav" aria-label="Main navigation">
        ${navItems
          .map(
            (n) =>
              `<a href="${n.href}" class="${activeNav === n.key ? 'active' : ''}">${escapeHtml(n.label)}</a>`
          )
          .join('')}
        <a href="/packs/" class="nav-cta">Starter Kits</a>
      </nav>
    </div>
  </header>

  <main class="container">
    ${bodyHtml}
    <div class="disclosure">
      ${escapeHtml(monetization.disclosureText)} Pricing data synced daily from public APIs (last sync: <span class="mono">${escapeHtml(syncDate)}</span>).
    </div>
  </main>

  <footer class="site-footer">
    <div class="container footer-grid">
      <div>
        <strong>${escapeHtml(site.brandName)}</strong> — ${escapeHtml(site.tagline)}<br />
        <span class="muted">Public data sources: OpenRouter Models API (LiteLLM fallback), npm Registry, n8n Community Templates.</span>
      </div>
      <div class="flex-row">
        <a href="/calculators/ai-automation-profit/">Profit Calc</a>
        <a href="/templates/multi-provider-ai-cost-guard/">Free n8n Template</a>
        <a href="/models/">Models</a>
        <a href="/price-changes/">Price Index</a>
        <a href="/mcp-directory/">MCP Directory</a>
        <a href="/badges/">Badges</a>
        <a href="/packs/">Starter Kits</a>
        <a href="/about/">About</a>
        <a href="/privacy/">Privacy</a>
        <a href="/terms/">Terms</a>
        <a href="/refund-policy/">Refunds</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/sitemap.xml">Sitemap</a>
      </div>
    </div>
  </footer>
  ${extraScript ? `<script>${extraScript}</script>` : ''}
  <script>
    (function(){
      // Production hosts only: localhost / 127.0.0.1 / previews / ?test=1 never count.
      if (!['costopslab.com', 'www.costopslab.com'].includes(location.hostname) ||
          new URLSearchParams(location.search).get('test') === '1') return;
      var EP = 'https://costopslab-fulfillment.leozhou8966.workers.dev/events';
      // Allowlist only. There is deliberately no 'purchase' event here: a checkout
      // click is 'checkout_started', never a paid order (orders/refunds are webhook-only).
      var ALLOWED = { calculator_used:1, result_exported:1, template_downloaded:1,
                      product_viewed:1, checkout_started:1, affiliate_clicked:1,
                      setup_inquiry_clicked:1 };
      var fired = {};
      // Dedup per browser session + event + target, so reloads, back/forward,
      // re-opening the same page, and repeated clicks/inputs count once.
      // A new browser session may count again. In-memory fallback if storage throws.
      function seen(key){
        if (fired[key]) return true;
        fired[key] = 1;
        try {
          var k = 'col_funnel_v1:' + key;
          if (sessionStorage.getItem(k)) return true;
          sessionStorage.setItem(k, '1');
        } catch(e){}
        return false;
      }
      function eventId(key){
        try {
          var k = 'col_funnel_id:' + key;
          var id = sessionStorage.getItem(k);
          if (!id) {
            id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
              : 'evt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 14);
            sessionStorage.setItem(k, id);
          }
          return id;
        } catch(e){ return undefined; }
      }
      function track(evt, scope, meta){
        if (!ALLOWED[evt]) return;
        var key = evt + ':' + (scope || location.pathname);
        if (seen(key)) return;
        var body = { event: evt, eventId: eventId(key) };
        if (meta && meta.product) body.product = meta.product;
        if (meta && meta.channel) body.channel = meta.channel;
        if (meta && meta.partner) body.partner = meta.partner;
        var payload = JSON.stringify(body);
        try {
          if (navigator.sendBeacon) {
            navigator.sendBeacon(EP, new Blob([payload], { type: 'application/json' }));
            return;
          }
        } catch(e){}
        fetch(EP, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(function(){});
      }
      function cleanHref(href){ return String(href || '').split(/[?#]/)[0]; }
      function detectPartner(href){
        if (/hostinger\.com/i.test(href)) return 'hostinger';
        if (/elevenlabs\.io/i.test(href)) return 'elevenlabs';
        if (/make\.com/i.test(href)) return 'make';
        if (/n8n\.io\/cloud/i.test(href)) return 'n8n_cloud';
        if (/digitalocean\.com/i.test(href)) return 'digitalocean';
        return '';
      }
      // First load: only product_viewed fires, and only on /packs or /packs/*.
      // calculator_used requires a real input/preset interaction below.
      if (location.pathname === '/packs' || location.pathname.indexOf('/packs/') === 0) {
        track('product_viewed', location.pathname);
      }
      document.addEventListener('input', function(e){
        var t = e.target;
        if (t && t.closest && t.closest('.controls-grid')) track('calculator_used', location.pathname);
      }, { passive: true });
      document.addEventListener('click', function(e){
        var el = e.target && e.target.closest ? e.target.closest('a,button') : null;
        if (!el) return;
        if (el.classList && el.classList.contains('preset-btn')) { track('calculator_used', location.pathname); return; }
        var href = el.getAttribute('href') || '';
        var de = el.getAttribute('data-evt');
        if (de) { track(de, cleanHref(href) || el.id || location.pathname); return; }
        var id = el.id || '';
        if (/^(exportCsv|copyShare|exportQuote)/.test(id)) { track('result_exported', location.pathname + ':' + id); return; }
        if (/\/downloads\/.*\.json$/i.test(href)) track('template_downloaded', cleanHref(href));
        else if (/creem\.io\/product\/|gumroad\.com\/l\//i.test(href)) {
          var card = el.closest ? el.closest('article[id]') : null;
          var product = el.getAttribute('data-product') || (card && card.id) || '';
          var channel = el.getAttribute('data-channel') || (/creem\.io\/product\//i.test(href) ? 'creem' : 'gumroad');
          track('checkout_started', product || cleanHref(href), { product: product || undefined, channel: channel });
        }
        else if (/hostinger\.com|elevenlabs\.io|make\.com|n8n\.io\/cloud|digitalocean\.com/i.test(href)) {
          var partner = detectPartner(href);
          track('affiliate_clicked', cleanHref(href), { partner: partner || undefined });
        }
      }, { passive: true });
    })();
  </script>
</body>
</html>`;
}
