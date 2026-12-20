/**
 * Shared HTML layout, CSS design system, and escaping helpers for CostOpsLab.
 */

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
  --text: #0f172a;
  --muted: #475569;
  --accent: #2563eb;
  --accent-dark: #1d4ed8;
  --emerald: #059669;
  --emerald-bg: #ecfdf5;
  --amber: #b45309;
  --amber-bg: #fffbeb;
  --radius: 12px;
  --shadow: 0 1px 3px rgba(15, 23, 42, 0.06), 0 1px 2px rgba(15, 23, 42, 0.04);
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text); font-family: var(--sans); line-height: 1.6; -webkit-font-smoothing: antialiased; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
.container { max-width: 1120px; margin: 0 auto; padding: 0 20px; }
header.topbar { background: var(--surface); border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 30; }
.topbar-inner { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 62px; flex-wrap: wrap; padding: 10px 0; }
.brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 1.05rem; color: var(--text); text-decoration: none; letter-spacing: -0.02em; }
.brand-mark { width: 28px; height: 28px; border-radius: 8px; background: linear-gradient(135deg, #2563eb, #059669); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-family: var(--mono); font-size: 0.85rem; }
nav.nav { display: flex; gap: 18px; flex-wrap: wrap; align-items: center; font-size: 0.92rem; }
nav.nav a { color: var(--muted); font-weight: 500; }
nav.nav a:hover, nav.nav a.active { color: var(--accent); text-decoration: none; }
.nav-cta { background: var(--text); color: #fff !important; padding: 7px 14px; border-radius: 8px; font-weight: 600 !important; }
.nav-cta:hover { background: #1e293b; }
main { padding: 34px 0 64px; }
.hero { margin-bottom: 28px; }
.hero-badge { display: inline-flex; align-items: center; gap: 8px; font-size: 0.8rem; font-weight: 600; color: var(--emerald); background: var(--emerald-bg); border: 1px solid #a7f3d0; padding: 4px 12px; border-radius: 999px; margin-bottom: 12px; }
h1 { font-size: clamp(1.75rem, 3.2vw, 2.5rem); line-height: 1.18; letter-spacing: -0.03em; margin: 0 0 12px; }
h2 { font-size: 1.35rem; letter-spacing: -0.02em; margin: 32px 0 14px; }
h3 { font-size: 1.08rem; margin: 0 0 8px; }
.lead { color: var(--muted); font-size: 1.05rem; max-width: 760px; margin: 0; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 22px; box-shadow: var(--shadow); }
.grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(310px, 1fr)); gap: 18px; }
.grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 18px; }
.grid-4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; }
.stat-box { background: var(--surface-alt); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
.stat-label { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); font-weight: 600; }
.stat-value { font-family: var(--mono); font-size: 1.45rem; font-weight: 700; margin-top: 4px; color: var(--text); }
.stat-sub { font-size: 0.8rem; color: var(--muted); margin-top: 2px; }
.mono { font-family: var(--mono); }
.pill { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 0.76rem; font-weight: 600; background: var(--surface-alt); color: var(--muted); border: 1px solid var(--border); }
.pill-green { background: var(--emerald-bg); color: var(--emerald); border-color: #a7f3d0; }
.pill-amber { background: var(--amber-bg); color: var(--amber); border-color: #fde68a; }
.controls-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; margin-bottom: 18px; }
label.field { display: flex; flex-direction: column; gap: 6px; font-size: 0.85rem; font-weight: 600; color: var(--text); }
.field-title { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
input[type="number"], input[type="text"], select {
  width: 100%; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.94rem; background: #fff; color: var(--text); font-family: inherit;
}
input[type="range"] { width: 100%; accent-color: var(--accent); }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 18px; border-radius: 8px; font-weight: 600; font-size: 0.92rem; border: 1px solid transparent; cursor: pointer; text-decoration: none !important; transition: 0.15s ease; }
.btn-primary { background: var(--accent); color: #fff; }
.btn-primary:hover { background: var(--accent-dark); }
.btn-emerald { background: var(--emerald); color: #fff; }
.btn-emerald:hover { background: #047857; }
.btn-outline { background: #fff; color: var(--text); border-color: #cbd5e1; }
.btn-outline:hover { background: var(--surface-alt); }
.table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
th, td { padding: 11px 14px; text-align: left; border-bottom: 1px solid var(--border); }
th { background: var(--surface-alt); font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); font-weight: 700; }
tr:last-child td { border-bottom: none; }
tr:hover td { background: #f8fafc; }
.cta-banner { background: linear-gradient(135deg, #0f172a, #1e293b); color: #f8fafc; border-radius: var(--radius); padding: 26px; display: flex; align-items: center; justify-content: space-between; gap: 20px; flex-wrap: wrap; margin-top: 28px; }
.cta-banner p { color: #cbd5e1; margin: 6px 0 0; max-width: 620px; font-size: 0.95rem; }
.disclosure { font-size: 0.8rem; color: var(--muted); background: var(--surface-alt); border: 1px solid var(--border); border-radius: 8px; padding: 10px 14px; margin-top: 22px; }
.code-inline { font-family: var(--mono); font-size: 0.84rem; background: #0f172a; color: #e2e8f0; padding: 5px 10px; border-radius: 6px; display: inline-flex; align-items: center; gap: 8px; max-width: 100%; overflow-x: auto; }
.link-list { display: flex; flex-wrap: wrap; gap: 8px; }
.link-chip { background: var(--surface); border: 1px solid var(--border); padding: 6px 12px; border-radius: 8px; font-size: 0.84rem; color: var(--text); }
.link-chip:hover { border-color: var(--accent); color: var(--accent); text-decoration: none; }
footer.site-footer { border-top: 1px solid var(--border); background: var(--surface); padding: 28px 0; color: var(--muted); font-size: 0.86rem; }
.footer-grid { display: flex; justify-content: space-between; gap: 20px; flex-wrap: wrap; }
.muted { color: var(--muted); }
.mt-1 { margin-top: 8px; }
.mt-2 { margin-top: 16px; }
.mt-3 { margin-top: 24px; }
.mb-2 { margin-bottom: 16px; }
.flex-row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.highlight-winner { background: var(--emerald-bg) !important; }
`;

export function renderLayout({
  site,
  monetization,
  title,
  description,
  canonicalPath,
  activeNav = '',
  syncedAt,
  jsonLd = null,
  bodyHtml,
  extraScript = '',
}) {
  const fullTitle = title.includes(site.brandName) ? title : `${title} | ${site.brandName}`;
  const baseUrl = site.domain.replace(/\/$/, '');
  const canonicalUrl = `${baseUrl}${canonicalPath}`;
  const ogImageUrl = `${baseUrl}/assets/og-card.svg`;
  const syncDate = (syncedAt || new Date().toISOString()).slice(0, 10);

  const navItems = [
    { href: '/', key: 'home', label: 'LLM Cost Calc' },
    { href: '/calculators/automation-cost/', key: 'automation', label: 'Zapier vs Make vs n8n' },
    { href: '/calculators/ai-voice-agent-cost/', key: 'voice', label: 'Voice Agent Calc' },
    { href: '/models/', key: 'models', label: '470+ Models' },
    { href: '/guides/cheapest-llm-apis-live-ranking/', key: 'guides', label: 'Guides' },
    { href: '/mcp-directory/', key: 'mcp', label: 'MCP Index' },
  ];

  const jsonLdScript = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:title" content="${escapeHtml(fullTitle)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(fullTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />
  <link rel="alternate" type="application/rss+xml" title="${escapeHtml(site.brandName)} Live Pricing Feed" href="/feed.xml" />
  <link rel="stylesheet" href="/assets/style.css" />
  ${jsonLdScript}
</head>
<body>
  <header class="topbar">
    <div class="container topbar-inner">
      <a class="brand" href="/">
        <span class="brand-mark">CO</span>
        <span>${escapeHtml(site.brandName)}</span>
      </a>
      <nav class="nav" aria-label="Main navigation">
        ${navItems
          .map(
            (n) =>
              `<a href="${n.href}" class="${activeNav === n.key ? 'active' : ''}">${escapeHtml(n.label)}</a>`
          )
          .join('')}
        <a href="/packs/" class="nav-cta">Starter Packs</a>
      </nav>
    </div>
  </header>

  <main class="container">
    ${bodyHtml}
    <div class="disclosure">
      ${escapeHtml(monetization.disclosureText)} Data auto-synced daily from official public APIs (last sync: <span class="mono">${escapeHtml(syncDate)}</span>).
    </div>
  </main>

  <footer class="site-footer">
    <div class="container footer-grid">
      <div>
        <strong>${escapeHtml(site.brandName)}</strong> — ${escapeHtml(site.tagline)}<br />
        <span class="muted">Official public data sources: OpenRouter Models API, npm Registry, n8n Community Templates.</span>
      </div>
      <div class="flex-row">
        <a href="/models/">Models</a>
        <a href="/guides/cheapest-llm-apis-live-ranking/">Cheapest LLMs</a>
        <a href="/price-changes/">Price Radar</a>
        <a href="/badges/">Badges</a>
        <a href="/packs/">Starter Kits</a>
        <a href="/about/">About</a>
        <a href="/privacy/">Privacy</a>
        <a href="/terms/">Terms</a>
        <a href="/refund-policy/">Refunds</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/llms-full.txt">llms-full.txt</a>
        <a href="/sitemap.xml">Sitemap</a>
      </div>
    </div>
  </footer>
  ${extraScript ? `<script>${extraScript}</script>` : ''}
</body>
</html>`;
}
