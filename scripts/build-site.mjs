import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateLlmMonthlyCost,
  calculatePlatformTierCost,
  calculateSelfHostingTco,
  calculateVoiceAgentMonthlyCost,
  computeBundlePricing,
  formatUsd,
  formatUsdCents,
  roundMoney,
  toUsdCents,
} from '../lib/pricing.mjs';
import {
  annotateModelAnomalies,
  selectCleanCanonicalPaidModels,
} from '../lib/catalog-quality.mjs';
import { SITE_CSS, escapeHtml, renderLayout, renderPriceAlertBox } from '../lib/templates.mjs';
import {
  buildAboutPage,
  buildCheapestLlmsGuide,
  buildFreeN8nTemplatePage,
  buildGuidesIndexPage,
  buildNotFoundPage,
  buildPriceChangesPage,
  buildPricingFindingsGuide,
  buildPrivacyPage,
  buildProfitCalculatorPage,
  buildRefundPolicyPage,
  buildSelfHostN8nGuide,
  buildSpendCapGuide,
  buildTermsPage,
} from '../lib/extra-pages.mjs';
import {
  buildBadgesAndOgAssets,
  buildBadgesPage,
  buildLlmsFullTxt,
  buildSingleModelPage,
  selectTopIndividualModels,
} from '../lib/model-pages.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const MAJOR_PROVIDERS = [
  'anthropic',
  'openai',
  'google',
  'deepseek',
  'x-ai',
  'meta-llama',
  'qwen',
  'mistralai',
];

async function writePage(relPath, content) {
  const full = path.join(DIST, relPath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content, 'utf8');
}

function selectFlagshipModelsForComparisons(models) {
  const selected = [];
  const seen = new Set();

  for (const provider of MAJOR_PROVIDERS) {
    const candidates = selectCleanCanonicalPaidModels(models)
      .filter((m) => {
        if (m.provider !== provider) return false;
        const low = m.id.toLowerCase();
        if (/(guard|embed|moderation|tts|whisper|dall-e|image|audio|-\d{4}$)/.test(low)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.created - a.created);

    // Pick top 2 distinct models per provider (one flagship + one value/mid tier when available)
    const pickedForProvider = [];
    if (candidates[0]) pickedForProvider.push(candidates[0]);
    const cheaper = candidates.find(
      (c) => c.id !== candidates[0]?.id && c.blendedPer1M < (candidates[0]?.blendedPer1M || 999) * 0.65
    );
    if (cheaper) pickedForProvider.push(cheaper);
    else if (candidates[1]) pickedForProvider.push(candidates[1]);

    for (const item of pickedForProvider) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        selected.push(item);
      }
    }
  }
  return selected;
}

function generateComparisonPairs(flagshipModels, maxPairs = 66) {
  const pairs = [];
  for (let i = 0; i < flagshipModels.length; i++) {
    for (let j = i + 1; j < flagshipModels.length; j++) {
      const a = flagshipModels[i];
      const b = flagshipModels[j];
      // Prioritize cross-provider comparisons (much higher search intent)
      if (a.provider === b.provider) continue;
      pairs.push({
        a,
        b,
        slug: `${a.slug}-vs-${b.slug}`,
      });
    }
  }
  return pairs.slice(0, maxPairs);
}

function affiliateRel(entry) {
  return entry?.isAffiliate ? 'noopener sponsored' : 'noopener';
}

function formatProductPrice(product) {
  const cents = toUsdCents(product?.priceUsd);
  return cents !== null ? formatUsdCents(cents) : '';
}

function getProductActionHref(site, product) {
  const priceText = formatProductPrice(product);
  const url = String(product.checkoutUrl || '').trim();
  if (url && !url.includes('YOUR_') && /^https?:\/\//i.test(url)) {
    const label = product.ctaLabel || (priceText ? `Get pack — ${priceText}` : 'Get pack');
    return { href: url, isLiveCheckout: true, label };
  }
  const subj = encodeURIComponent(`Purchase Request: ${product.name} (${priceText})`);
  const body = encodeURIComponent(
    `Hi ${site.brandName} team,\n\nPlease send me the checkout link for ${product.name} (${priceText}).`
  );
  return {
    href: `mailto:${site.contactEmail}?subject=${subj}&body=${body}`,
    isLiveCheckout: false,
    label: priceText ? `Get Pack — ${priceText} (Direct Checkout)` : 'Get Pack (Direct Checkout)',
  };
}

export function renderProductCardsHtml(site, monetization, compact = false) {
  const items = compact ? monetization.products.slice(0, 2) : monetization.products;
  const bundlePricing = computeBundlePricing(monetization.products);
  return `<div class="${compact ? 'grid-2' : 'grid-3'}">
    ${items
      .map((p) => {
        const act = getProductActionHref(site, p);
        const priceText = formatProductPrice(p);
        const isBundle = p.id === bundlePricing.bundleId;
        const badgeText = isBundle && !bundlePricing.hasValidSavings ? '' : p.badge || '';
        return `
      <article class="card ${isBundle ? 'card-featured' : ''}" id="home-${escapeHtml(p.slug)}" style="display:flex;flex-direction:column;justify-content:space-between;">
        <div>
          <div class="flex-row" style="justify-content:space-between;">
            ${badgeText ? `<span class="pill ${isBundle ? 'pill-dark' : 'pill-green'}">${escapeHtml(badgeText)}</span>` : '<span></span>'}
            <span class="mono"><strong>${escapeHtml(priceText)}</strong></span>
          </div>
          <h3 class="mt-1">${escapeHtml(p.name)}</h3>
          ${
            isBundle && bundlePricing.hasValidSavings
              ? `<div class="price-meta">${escapeHtml(bundlePricing.separateTotalText)} separately · Save ${escapeHtml(bundlePricing.savingsText)}</div>`
              : ''
          }
          <p class="muted" style="font-size:0.9rem;">${escapeHtml(p.summary)}</p>
          <ul style="padding-left:18px;font-size:0.86rem;color:var(--muted);margin:12px 0 18px;">
            ${p.highlights.slice(0, 3).map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
          </ul>
        </div>
        <div>
          <div class="flex-row">
            <a class="btn ${isBundle ? 'btn-emerald' : 'btn-primary'}" href="${escapeHtml(act.href)}" data-product="${escapeHtml(p.id)}" data-channel="creem" ${act.isLiveCheckout ? 'target="_blank" rel="noopener sponsored"' : ''}>${escapeHtml(act.label)}</a>
            <a class="btn btn-outline" href="/packs/#${escapeHtml(p.slug)}">Inspect Files</a>
          </div>
          <p class="muted mt-1" style="font-size:0.75rem;margin-bottom:0;">One-time purchase. Local taxes may apply at checkout.</p>
        </div>
      </article>`;
      })
      .join('')}
  </div>`;
}

function buildHomePage(site, monetization, catalog, flagshipModels, pairs) {
  const cleanPaid = selectCleanCanonicalPaidModels(catalog.models);
  const defaultA = flagshipModels[0] || cleanPaid[0] || catalog.models[0];
  const defaultB =
    flagshipModels.find(
      (m) => m.provider !== defaultA.provider && m.blendedPer1M < defaultA.blendedPer1M * 0.4
    ) ||
    flagshipModels.find((m) => m.provider !== defaultA.provider) ||
    cleanPaid[1] ||
    catalog.models[1];
  const budgetPick =
    cleanPaid
      .filter(
        (m) =>
          MAJOR_PROVIDERS.includes(m.provider) &&
          m.blendedPer1M > 0.05 &&
          m.blendedPer1M <= 0.6
      )
      .sort((a, b) => (b.created || 0) - (a.created || 0))[0] || defaultB;
  const deepseekPick =
    cleanPaid
      .filter((m) => m.provider === 'deepseek')
      .sort((a, b) => (b.created || 0) - (a.created || 0))[0] || budgetPick;
  const geminiPick =
    cleanPaid
      .filter((m) => m.provider === 'google' && /flash/i.test(m.id))
      .sort((a, b) => (b.created || 0) - (a.created || 0))[0] ||
    cleanPaid.find((m) => m.provider === 'google') ||
    defaultB;

  // Pre-populate static <option> list so crawlers and slow/failed JS never see empty selects
  const ssrOptions = Array.from(
    new Map(
      [defaultA, defaultB, geminiPick, deepseekPick, budgetPick, ...flagshipModels, ...cleanPaid.slice(0, 15)]
        .filter(Boolean)
        .map((m) => [m.id, m])
    ).values()
  );
  const renderSsrOptions = (selectedId) =>
    ssrOptions
      .map(
        (m) =>
          `<option value="${escapeHtml(m.id)}"${m.id === selectedId ? ' selected' : ''}>${escapeHtml(
            `${m.name} ($${m.promptPer1M} / $${m.completionPer1M})`
          )}</option>`
      )
      .join('');

  const sampleUsage = { requestsPerDay: 2000, inputTokens: 1200, outputTokens: 450, cacheHitRate: 0.25 };
  const costA = calculateLlmMonthlyCost(defaultA, sampleUsage);
  const costB = calculateLlmMonthlyCost(defaultB, sampleUsage);
  const maxCost = Math.max(costA.monthlyUsd, costB.monthlyUsd, 1);

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Synced Daily • ${catalog.stats.totalModels} Live LLM APIs • Built for AI Agencies &amp; Automation Builders</div>
      <h1>Know What Your AI Automations Cost Before They Eat Your Profit</h1>
      <p class="lead">Compare live OpenRouter token pricing across ${catalog.stats.totalModels} models (including prompt caching), stress-test client automation retainer margins, and benchmark Zapier, Make.com, n8n Cloud, and $6/mo self-hosted VPS bills. Runs 100% client-side, zero login.</p>
    </section>

    <section class="card" aria-label="Interactive LLM API Cost Calculator">
      <div class="flex-row" style="justify-content:space-between;margin-bottom:12px;">
        <h2 style="margin:0;">LLM API Monthly Cost Calculator</h2>
        <span class="pill">Cache Read + Write Modeled</span>
      </div>

      <div class="preset-row" aria-label="Quick presets">
        <span class="preset-label">Presets:</span>
        <button type="button" class="preset-btn active" data-preset="flagship">Flagship vs Mid-Tier</button>
        <button type="button" class="preset-btn" data-preset="deepseek">DeepSeek vs Gemini</button>
        <button type="button" class="preset-btn" data-preset="support">High-Volume Support (15k/day)</button>
        <button type="button" class="preset-btn" data-preset="coding">Coding Agent (8k in / 1.5k out)</button>
      </div>

      <div class="controls-grid">
        <label class="field">
          Model A (Primary)
          <input id="filterA" class="mini-filter" type="search" placeholder="Filter ${catalog.stats.totalModels} models (e.g. claude, gpt, deepseek)..." aria-label="Filter Model A" />
          <select id="modelA">${renderSsrOptions(defaultA.id)}</select>
        </label>
        <label class="field">
          Model B (Alternative)
          <input id="filterB" class="mini-filter" type="search" placeholder="Filter ${catalog.stats.totalModels} models..." aria-label="Filter Model B" />
          <select id="modelB">${renderSsrOptions(defaultB.id)}</select>
        </label>
        <label class="field">
          Requests / Day
          <input id="reqDay" type="number" min="1" max="5000000" value="2000" />
        </label>
        <label class="field">
          Avg Input Tokens / Req
          <input id="inTok" type="number" min="10" max="1000000" value="1200" />
        </label>
        <label class="field">
          Avg Output Tokens / Req
          <input id="outTok" type="number" min="10" max="200000" value="450" />
        </label>
        <label class="field">
          <span class="field-title"><span>Prompt Cache Hit Rate</span><span id="cacheLabel" class="mono">25%</span></span>
          <input id="cacheRate" type="range" min="0" max="100" step="5" value="25" />
        </label>
      </div>

      <div class="grid-3">
        <div class="stat-box" id="boxA">
          <div class="stat-label" id="labelA">${escapeHtml(defaultA.name)}</div>
          <div class="stat-value" id="monthlyA">${formatUsd(costA.monthlyUsd)}/mo</div>
          <div class="stat-sub" id="subA">Annual (365d): ${formatUsd(costA.annualUsd)} • In $${defaultA.promptPer1M}/1M • Out $${defaultA.completionPer1M}/1M</div>
        </div>
        <div class="stat-box" id="boxB">
          <div class="stat-label" id="labelB">${escapeHtml(defaultB.name)}</div>
          <div class="stat-value" id="monthlyB">${formatUsd(costB.monthlyUsd)}/mo</div>
          <div class="stat-sub" id="subB">Annual (365d): ${formatUsd(costB.annualUsd)} • In $${defaultB.promptPer1M}/1M • Out $${defaultB.completionPer1M}/1M</div>
        </div>
        <div class="stat-box highlight-winner">
          <div class="stat-label">Estimated Annual Difference</div>
          <div class="stat-value" id="savingsVal">${formatUsd(Math.abs(costA.annualUsd - costB.annualUsd))}/yr</div>
          <div class="stat-sub" id="savingsSub">30-day month / 365-day year with prompt cache read &amp; write.</div>
        </div>
      </div>

      <div id="calcAnomalyNote" class="honest-box" style="display:none;margin-top:12px;border-left-color:var(--amber);background:var(--amber-bg);font-size:0.84rem;"></div>

      <div class="cost-bars" aria-label="Visual monthly spend comparison">
        <div class="cost-bars-head">
          <span>Monthly Spend Comparison (Visual Scale)</span>
          <span id="barRatioLabel" class="mono"></span>
        </div>
        <div class="bar-row">
          <span class="bar-name" id="barNameA">${escapeHtml(defaultA.name)}</span>
          <div class="bar-track"><div class="bar-fill expensive" id="barFillA" style="width:${Math.round((costA.monthlyUsd / maxCost) * 100)}%"></div></div>
          <span class="bar-val" id="barValA">${formatUsd(costA.monthlyUsd)}</span>
        </div>
        <div class="bar-row">
          <span class="bar-name" id="barNameB">${escapeHtml(defaultB.name)}</span>
          <div class="bar-track"><div class="bar-fill winner" id="barFillB" style="width:${Math.max(2, Math.round((costB.monthlyUsd / maxCost) * 100))}%"></div></div>
          <span class="bar-val winner-txt" id="barValB">${formatUsd(costB.monthlyUsd)}</span>
        </div>
      </div>

      <p class="muted mt-1" style="font-size:0.8rem;margin-bottom:0;">
        Note: Reasoning models bill hidden thinking tokens at the <strong>output</strong> token rate — increase Avg Output Tokens accordingly when benchmarking reasoning workloads.
      </p>

      <div class="calc-toolbar">
        <div class="flex-row">
          <button type="button" class="btn btn-outline btn-sm" id="copyShareLlm">Copy Share Link</button>
          <button type="button" class="btn btn-outline btn-sm" id="exportCsvLlm">Export CSV</button>
          <a class="btn btn-outline btn-sm" href="/models/">All ${catalog.stats.totalModels} Models →</a>
        </div>
        <div class="calc-note" id="llmContextTip">
          Want hourly billing alerts? <a href="/templates/multi-provider-ai-cost-guard/">Grab the free 18-node n8n spend alert JSON</a> or <a href="/packs/#ai-cost-guard-kit">see the $19 Worker spend guard</a>.
        </div>
      </div>

      <details class="formula-box">
        <summary>Methodology, exact formula &amp; data source</summary>
        <div class="formula-code">monthlyReqs  = requestsPerDay × 30
missTokens   = monthlyReqs × inputTokens × (1 - cacheHitRate)
writeTokens  = cacheHitRate > 0 ? missTokens × 0.10 : 0
freshTokens  = missTokens - writeTokens
inputUsd     = (freshTokens × inRate + writeTokens × cacheWriteRate + hitTokens × cacheReadRate) / 1e6
outputUsd    = (monthlyReqs × outputTokens / 1e6) × outRate
monthlyUsd   = inputUsd + outputUsd
annualUsd    = (monthlyUsd / 30) × 365</div>
        <p style="margin:6px 0 0;">Rates are synced daily from OpenRouter's public routing API (automatic fallback to LiteLLM's open pricing JSON). Aggregator routing rates may differ from direct vendor list prices, batch API discounts, or enterprise commitments. Where a provider charges an explicit cache-write rate (e.g., Anthropic), 10% of cache misses are modeled as cache-creation tokens; otherwise <code>cacheWriteRate = inRate</code>. Raw CSV/JSON &amp; daily historical index snapshots available on <a href="https://github.com/leozhou8966-tech/llm-api-pricing-live" target="_blank" rel="noopener">GitHub</a>.</p>
      </details>
    </section>

    <h2>Specialized Automation &amp; Margin Calculators</h2>
    <div class="grid-2">
      <div class="card card-featured">
        <span class="pill pill-dark">New • For Agencies &amp; SaaS</span>
        <h3 class="mt-1"><a href="/calculators/ai-automation-profit/">AI Automation Profit &amp; Margin Calculator</a></h3>
        <p class="muted" style="font-size:0.88rem;">Model monthly client retainer margins across live LLM token pricing, multi-call workflows, retry overhead, 2×–5× usage surges, and VPS/support costs.</p>
      </div>
      <div class="card">
        <span class="pill pill-green">Automation TCO</span>
        <h3 class="mt-1"><a href="/calculators/automation-cost/">Zapier vs Make vs n8n TCO Calculator</a></h3>
        <p class="muted" style="font-size:0.88rem;">Model how multi-step workflows scale across Zapier tasks, Make credits, n8n Cloud executions, and an estimated $6/mo self-hosted VPS.</p>
      </div>
      <div class="card">
        <span class="pill">Voice AI</span>
        <h3 class="mt-1"><a href="/calculators/ai-voice-agent-cost/">AI Voice Agent Cost Estimator</a></h3>
        <p class="muted" style="font-size:0.88rem;">Break down per-minute voice agent spend across ElevenLabs TTS, STT, SIP telephony, and live LLM inference.</p>
      </div>
      <div class="card">
        <span class="pill pill-green">Free JSON Download</span>
        <h3 class="mt-1"><a href="/templates/multi-provider-ai-cost-guard/">18-Node n8n Multi-Provider Spend Guard</a></h3>
        <p class="muted" style="font-size:0.88rem;">Importable n8n workflow polling OpenRouter, OpenAI, and Anthropic billing hourly with 48h runway alerts &amp; Slack/Telegram deduplication.</p>
      </div>
    </div>

    <h2>Cross-Provider Model Comparisons</h2>
    <div class="link-list">
      ${pairs
        .slice(0, 24)
        .map(
          (p) =>
            `<a class="link-chip" href="/compare/${escapeHtml(p.slug)}/">${escapeHtml(p.a.name)} vs ${escapeHtml(p.b.name)}</a>`
        )
        .join('')}
    </div>

    <h2>Optional Self-Hosting &amp; Cost-Control Starter Kits</h2>
    ${renderProductCardsHtml(site, monetization, false)}

    <h2>Live Benchmarks &amp; Engineering Notes</h2>
    <div class="grid-2">
      <div class="card card-featured">
        <span class="pill pill-dark">Live Data Report</span>
        <h3 class="mt-1"><a href="/guides/llm-api-pricing-findings/">I Analyzed ${catalog.stats.totalModels} LLM API Prices — 5 Counter-Intuitive Findings</a></h3>
        <p class="muted" style="font-size:0.88rem;">Verified price spread across paid endpoints, output-token multipliers, prompt-cache discounts, and why tokens are often not your biggest production bill.</p>
      </div>
      <div class="card">
        <span class="pill pill-green">Synced Daily</span>
        <h3 class="mt-1"><a href="/guides/cheapest-llm-apis-live-ranking/">Cheapest LLM APIs Live Ranking</a></h3>
        <p class="muted" style="font-size:0.88rem;">Lowest-cost verified paid models, highest prompt-cache discounts, and largest context windows updated automatically.</p>
      </div>
      <div class="card">
        <span class="pill">Break-Even Math</span>
        <h3 class="mt-1"><a href="/guides/self-host-n8n-vs-zapier-make/">Self-Hosted n8n vs Zapier &amp; Make</a></h3>
        <p class="muted" style="font-size:0.88rem;">Where per-task pricing crosses the self-hosting threshold — and when it is simpler to stay on Make or n8n Cloud.</p>
      </div>
      <div class="card">
        <span class="pill">Cost Safety</span>
        <h3 class="mt-1"><a href="/guides/ai-api-spend-cap-playbook/">Preventing Runaway AI API Bills</a></h3>
        <p class="muted" style="font-size:0.88rem;">Edge Cloudflare Worker pattern for circuit-breaker daily USD guards, automatic model downgrade, and webhook alerts.</p>
      </div>
    </div>

    ${renderPriceAlertBox({ modelCount: catalog.stats.totalModels })}

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;font-size:1.14rem;">Paying $100+/mo on Zapier or Make?</h3>
        <p>Start with our <a href="https://github.com/leozhou8966-tech/n8n-docker-caddy-starter" target="_blank" rel="noopener" style="color:#93c5fd;">free MIT Docker + Caddy repo</a>, or grab the complete $29 pack if you want the daily gzip-compressed PostgreSQL backup script (14-day retention, once you schedule the cron job) and 3 pre-built n8n workflows ready to import.</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="/calculators/automation-cost/">Check Break-Even Math →</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="${escapeHtml(monetization.affiliates.vps_hetzner.url)}" target="_blank" rel="${affiliateRel(monetization.affiliates.vps_hetzner)}">${escapeHtml(monetization.affiliates.vps_hetzner.cta)}</a>
      </div>
    </div>
  `;

  const extraScript = `
    (async function(){
      let models = [];
      try {
        const res = await fetch('/data/models-compact.json');
        models = await res.json();
      } catch {
        return;
      }
      if (!Array.isArray(models) || models.length === 0) return;

      const selA = document.getElementById('modelA');
      const selB = document.getElementById('modelB');
      const filterA = document.getElementById('filterA');
      const filterB = document.getElementById('filterB');
      const byId = new Map(models.map(m => [m.id, m]));

      function populate(sel, query, keepVal){
        const q = (query || '').trim().toLowerCase();
        sel.innerHTML = '';
        const list = q ? models.filter(m => (m.name + ' ' + m.id + ' ' + m.provider).toLowerCase().includes(q)) : models;
        for (const m of list) {
          const flag = m.suspect ? ' ⚠' : '';
          sel.add(new Option(m.name + flag + ' ($' + m.in + ' / $' + m.out + ')', m.id));
        }
        if (keepVal && list.some(m => m.id === keepVal)) sel.value = keepVal;
        else if (list.length > 0) sel.value = list[0].id;
      }

      function clampVal(id, min, max, fallback){
        const el = document.getElementById(id);
        const n = Number(el.value);
        const clamped = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
        el.value = String(clamped);
        return clamped;
      }

      const qp = new URLSearchParams(location.search);
      const initA = byId.has(qp.get('a')) ? qp.get('a') : ${JSON.stringify(defaultA.id)};
      const initB = byId.has(qp.get('b')) ? qp.get('b') : ${JSON.stringify(defaultB.id)};
      populate(selA, '', initA);
      populate(selB, '', initB);
      if (qp.get('req')) document.getElementById('reqDay').value = qp.get('req');
      if (qp.get('in')) document.getElementById('inTok').value = qp.get('in');
      if (qp.get('out')) document.getElementById('outTok').value = qp.get('out');
      if (qp.get('cache')) document.getElementById('cacheRate').value = qp.get('cache');

      filterA.addEventListener('input', () => { populate(selA, filterA.value, selA.value); update(); });
      filterB.addEventListener('input', () => { populate(selB, filterB.value, selB.value); update(); });

      const presets = {
        flagship: { a: ${JSON.stringify(defaultA.id)}, b: ${JSON.stringify(defaultB.id)}, req: 2000, inT: 1200, outT: 450, cache: 25 },
        deepseek: { a: ${JSON.stringify(geminiPick.id)}, b: ${JSON.stringify(deepseekPick.id)}, req: 5000, inT: 2000, outT: 600, cache: 30 },
        support:  { a: ${JSON.stringify(defaultA.id)}, b: ${JSON.stringify(budgetPick.id)}, req: 15000, inT: 1500, outT: 400, cache: 50 },
        coding:   { a: ${JSON.stringify(defaultA.id)}, b: ${JSON.stringify(defaultB.id)}, req: 1000, inT: 8000, outT: 1500, cache: 65 }
      };

      document.querySelectorAll('.preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const p = presets[btn.dataset.preset];
          if (!p) return;
          document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          filterA.value = ''; filterB.value = '';
          populate(selA, '', p.a);
          populate(selB, '', p.b);
          document.getElementById('reqDay').value = p.req;
          document.getElementById('inTok').value = p.inT;
          document.getElementById('outTok').value = p.outT;
          document.getElementById('cacheRate').value = p.cache;
          update();
        });
      });

      function fmt(n){ return '$' + Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
      function calc(m, req, inT, outT, cache){
        const mr = req * 30;
        const totIn = mr * inT;
        const totOut = mr * outT;
        const cRate = (m.cache !== null && m.cache !== undefined) ? m.cache : m.in;
        const wRate = (m.cw !== null && m.cw !== undefined) ? m.cw : m.in;
        const hitTok = totIn * cache;
        const missTok = totIn - hitTok;
        const writeTok = cache > 0 ? missTok * 0.1 : 0;
        const freshTok = missTok - writeTok;
        const inCost = (freshTok / 1e6) * m.in + (writeTok / 1e6) * wRate + (hitTok / 1e6) * cRate;
        const outCost = (totOut / 1e6) * m.out;
        return inCost + outCost;
      }

      let lastState = {};
      function update(){
        const mA = byId.get(selA.value) || models[0];
        const mB = byId.get(selB.value) || models[1];
        const req = Math.min(5000000, Math.max(1, Number(document.getElementById('reqDay').value || 0)));
        const inT = Math.min(1000000, Math.max(10, Number(document.getElementById('inTok').value || 0)));
        const outT = Math.min(200000, Math.max(10, Number(document.getElementById('outTok').value || 0)));
        const cachePct = Math.min(100, Math.max(0, Number(document.getElementById('cacheRate').value || 0)));
        document.getElementById('cacheLabel').textContent = cachePct + '%';
        const cA = calc(mA, req, inT, outT, cachePct / 100);
        const cB = calc(mB, req, inT, outT, cachePct / 100);
        const annA = (cA / 30) * 365;
        const annB = (cB / 30) * 365;
        document.getElementById('labelA').textContent = mA.name + (mA.suspect ? ' ⚠' : '');
        document.getElementById('monthlyA').textContent = fmt(cA) + '/mo';
        document.getElementById('subA').textContent = 'Annual (365d): ' + fmt(annA) + ' • In $' + mA.in + '/1M • Out $' + mA.out + '/1M';
        document.getElementById('labelB').textContent = mB.name + (mB.suspect ? ' ⚠' : '');
        document.getElementById('monthlyB').textContent = fmt(cB) + '/mo';
        document.getElementById('subB').textContent = 'Annual (365d): ' + fmt(annB) + ' • In $' + mB.in + '/1M • Out $' + mB.out + '/1M';
        const diffYr = Math.abs(annA - annB);
        const aCheaper = cA <= cB;
        const cheaper = aCheaper ? mA.name : mB.name;
        document.getElementById('savingsVal').textContent = fmt(diffYr) + '/yr';
        document.getElementById('savingsSub').textContent = cheaper + ' saves ' + fmt(Math.abs(cA-cB)) + '/mo at this volume.';

        // Show upstream anomaly warning when either selected model is flagged
        const anomalyBox = document.getElementById('calcAnomalyNote');
        const notes = [];
        if (mA.suspect) notes.push(mA.name + ': ' + (mA.suspectReasons || ['Upstream rate anomaly']).join('; '));
        if (mB.suspect) notes.push(mB.name + ': ' + (mB.suspectReasons || ['Upstream rate anomaly']).join('; '));
        if (notes.length > 0) {
          anomalyBox.style.display = 'block';
          anomalyBox.textContent = '⚠ Upstream pricing anomaly flagged — verify against vendor rate card: ' + notes.join(' | ');
        } else {
          anomalyBox.style.display = 'none';
        }

        // Contextual tip: highlight $19 Worker guard when spend is meaningful (>=$200/mo)
        const maxMo = Math.max(cA, cB);
        const tipEl = document.getElementById('llmContextTip');
        if (maxMo >= 200) {
          tipEl.innerHTML = 'At ' + fmt(maxMo) + '/mo on uncapped keys, consider a <a href="/packs/#ai-cost-guard-kit">$19 Worker daily spend guard</a> or <a href="/templates/multi-provider-ai-cost-guard/">free n8n spend alert JSON</a>.';
        } else {
          tipEl.innerHTML = 'Want hourly billing alerts? <a href="/templates/multi-provider-ai-cost-guard/">Grab the free 18-node n8n spend alert JSON</a>.';
        }

        // Proportional visual bars
        const maxV = Math.max(cA, cB, 0.01);
        const pctA = Math.max(2, Math.round((cA / maxV) * 100));
        const pctB = Math.max(2, Math.round((cB / maxV) * 100));
        document.getElementById('barNameA').textContent = mA.name;
        document.getElementById('barNameB').textContent = mB.name;
        const fillA = document.getElementById('barFillA');
        const fillB = document.getElementById('barFillB');
        fillA.style.width = pctA + '%';
        fillB.style.width = pctB + '%';
        fillA.className = 'bar-fill ' + (aCheaper ? 'winner' : 'expensive');
        fillB.className = 'bar-fill ' + (aCheaper ? 'expensive' : 'winner');
        const valA = document.getElementById('barValA');
        const valB = document.getElementById('barValB');
        valA.textContent = fmt(cA);
        valB.textContent = fmt(cB);
        valA.className = 'bar-val' + (aCheaper ? ' winner-txt' : '');
        valB.className = 'bar-val' + (!aCheaper ? ' winner-txt' : '');
        const ratio = Math.min(cA, cB) > 0 ? (Math.max(cA, cB) / Math.min(cA, cB)).toFixed(1) + 'x difference' : '';
        document.getElementById('barRatioLabel').textContent = ratio;

        lastState = { mA, mB, req, inT, outT, cachePct, cA, cB, annA, annB };
      }

      document.getElementById('reqDay').addEventListener('change', () => { clampVal('reqDay', 1, 5000000, 2000); update(); });
      document.getElementById('inTok').addEventListener('change', () => { clampVal('inTok', 10, 1000000, 1200); update(); });
      document.getElementById('outTok').addEventListener('change', () => { clampVal('outTok', 10, 200000, 450); update(); });

      document.getElementById('copyShareLlm').addEventListener('click', async function(){
        const u = new URL(location.href);
        u.searchParams.set('a', lastState.mA.id);
        u.searchParams.set('b', lastState.mB.id);
        u.searchParams.set('req', String(lastState.req));
        u.searchParams.set('in', String(lastState.inT));
        u.searchParams.set('out', String(lastState.outT));
        u.searchParams.set('cache', String(lastState.cachePct));
        history.replaceState(null, '', u.toString());
        try { await navigator.clipboard.writeText(u.toString()); } catch {}
        this.textContent = 'Link Copied ✓';
        setTimeout(() => { this.textContent = 'Copy Share Link'; }, 1800);
      });

      document.getElementById('exportCsvLlm').addEventListener('click', () => {
        const s = lastState;
        const rows = [
          ['Model', 'Model ID', 'Input $/1M', 'Output $/1M', 'Requests/Day', 'Input Tok', 'Output Tok', 'Cache %', 'Monthly USD (30d)', 'Annual USD (365d)'],
          [s.mA.name, s.mA.id, s.mA.in, s.mA.out, s.req, s.inT, s.outT, s.cachePct, s.cA.toFixed(2), s.annA.toFixed(2)],
          [s.mB.name, s.mB.id, s.mB.in, s.mB.out, s.req, s.inT, s.outT, s.cachePct, s.cB.toFixed(2), s.annB.toFixed(2)],
        ];
        const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'costopslab-llm-estimate.csv';
        a.click();
      });

      ['modelA','modelB','reqDay','inTok','outTok','cacheRate'].forEach(id => document.getElementById(id).addEventListener('input', update));
      update();
    })();
  `;

  return renderLayout({
    site,
    monetization,
    title: `${site.brandName} — Live LLM API & Automation Cost Calculators`,
    description: `Compare live API pricing across ${catalog.stats.totalModels} AI models, estimate Zapier vs Make vs Self-Hosted n8n bills, and browse verified MCP servers updated daily.`,
    canonicalPath: '/',
    activeNav: 'home',
    syncedAt: catalog.syncedAt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: `${site.brandName} AI & Automation Cost Calculator`,
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Web',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    bodyHtml,
    extraScript,
  });
}

// Stat-box sub line for the automation TCO cards. Mirrors the browser-side subLine()
// in buildAutomationCostPage so generated values and interactive values stay identical.
function renderAutomationSub(row) {
  const base = `${row.billableUnits.toLocaleString('en-US')} ${escapeHtml(row.billingUnit)} • ${formatUsd(row.annualUsd)}/yr`;
  if (row.freePlan && row.paidAlternativeMonthlyUsd !== null) {
    return `${base} on Free plan* — else ${formatUsd(row.paidAlternativeMonthlyUsd)}/mo Core`;
  }
  return base;
}

// Savings headline that reports negative differences honestly instead of clamping to
// $0: when self-hosting costs MORE than a managed platform (e.g. vs Make's free tier),
// it says so instead of implying savings.
function renderSavingsHeadline(zapierRow, makeRow, selfRow) {
  const vsZap = zapierRow.annualUsd - selfRow.annualUsd;
  const vsMake = makeRow.annualUsd - selfRow.annualUsd;
  const zapPart =
    vsZap > 0
      ? `Save ${formatUsd(vsZap)}/year vs Zapier`
      : `Zapier costs ${formatUsd(-vsZap)}/year less than self-hosting`;
  const makePart =
    vsMake > 0
      ? `${formatUsd(vsMake)}/yr vs Make`
      : vsMake < 0
        ? `self-hosting costs ${formatUsd(-vsMake)}/yr more than Make${makeRow.freePlan ? " (free tier)" : ''}`
        : 'equal to Make';
  return `${zapPart} (${makePart})`;
}

function buildAutomationCostPage(site, monetization, catalog, platformsData) {
  const defaultRuns = 15000;
  const defaultSteps = 6;
  const rows = platformsData.platforms.map((p) =>
    calculatePlatformTierCost(p, defaultRuns, defaultSteps)
  );
  const zapierRow = rows.find((r) => r.id === 'zapier');
  const makeRow = rows.find((r) => r.id === 'make');
  const selfRow = rows.find((r) => r.id === 'n8n-self-hosted');
  // Initial estimated-TCO values match the browser defaults below (Make baseline,
  // 2 h/mo x $25/h maintenance, $0 backup/extras, $0 migration, $29 toolkit).
  const defaultTco = calculateSelfHostingTco({
    platformMonthlyFeeUsd: makeRow.monthlyUsd,
    vpsMonthlyUsd: selfRow.monthlyUsd,
    backupAndExtraServicesMonthlyUsd: 0,
    maintenanceHoursPerMonth: 2,
    hourlyRateUsd: 25,
    oneTimeMigrationFeeUsd: 0,
    optionalToolkitFeeUsd: 29,
  });

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Estimated Workflow TCO Benchmark • Updated ${escapeHtml(platformsData.updatedAt)}</div>
      <h1>Zapier vs Make.com vs n8n Cost Calculator</h1>
      <p class="lead">Multi-step automations multiply your monthly bill on per-task platforms. Adjust your workflow volume and step count to see estimated monthly &amp; annual TCO across Zapier, Make, n8n Cloud, and Self-Hosted n8n.</p>
    </section>

    <section class="card">
      <div class="controls-grid">
        <label class="field">
          <span class="field-title"><span>Monthly Workflow Runs</span><span id="runsLabel" class="mono">${defaultRuns.toLocaleString('en-US')}</span></span>
          <input id="runsInput" type="range" min="100" max="200000" step="1" value="${defaultRuns}" />
        </label>
        <label class="field">
          Exact Runs / Month
          <input id="runsExact" type="number" min="100" max="2000000" value="${defaultRuns}" />
        </label>
        <label class="field">
          <span class="field-title"><span>Avg Steps / Nodes per Workflow</span><span id="stepsLabel" class="mono">${defaultSteps}</span></span>
          <input id="stepsInput" type="range" min="2" max="25" step="1" value="${defaultSteps}" />
        </label>
      </div>

      <div class="controls-grid">
        <label class="field">Make credits per run (optional)
          <input id="makeCredits" type="number" min="0" step="any" placeholder="Default: one per step" />
          <small>Use average billed credits. Exclude routers and filters.</small>
        </label>
        <label class="field">Make Free eligibility
          <select id="makeMode">
            <option value="unknown">Unsure — show conditional prices</option>
            <option value="eligible">Free features and schedule work for me</option>
            <option value="paid">I need paid features or faster scheduling</option>
          </select>
          <small>Free includes 1,000 credits/month and schedules every 15 minutes or longer.</small>
        </label>
      </div>
      <div class="grid-4" id="platformCards">
        ${rows
          .map(
            (r) => `
          <div class="stat-box ${r.id === 'n8n-self-hosted' ? 'highlight-winner' : ''}" data-pid="${escapeHtml(r.id)}">
            <div class="stat-label">${escapeHtml(r.name)}</div>
            <div class="stat-value" id="cost-${escapeHtml(r.id)}">${formatUsd(r.monthlyUsd)}/mo</div>
            <div class="stat-sub" id="sub-${escapeHtml(r.id)}">${renderAutomationSub(r)}</div>
          </div>`
          )
          .join('')}
      </div>

      <div class="cost-bars" aria-label="Proportional monthly workflow cost comparison">
        <div class="cost-bars-head">
          <span>Monthly Cost Scale (Proportional)</span>
          <span id="autoSavingsPct" class="mono"></span>
        </div>
        ${rows
          .map((r) => {
            const maxMo = Math.max(...rows.map((x) => x.monthlyUsd), 1);
            const pct = r.mo === 0 ? 0 : Math.max(2, Math.round((r.monthlyUsd / maxMo) * 100));
            const cls =
              r.id === 'n8n-self-hosted' ? 'winner' : r.id === 'zapier' ? 'expensive' : 'mid';
            return `<div class="bar-row">
          <span class="bar-name">${escapeHtml(r.name)}</span>
          <div class="bar-track"><div class="bar-fill ${cls}" id="bar-${escapeHtml(r.id)}" style="width:${pct}%"></div></div>
          <span class="bar-val ${r.id === 'n8n-self-hosted' ? 'winner-txt' : ''}" id="barval-${escapeHtml(r.id)}">${formatUsd(r.monthlyUsd)}</span>
        </div>`;
          })
          .join('')}
      </div>

      <div class="calc-toolbar">
        <div class="flex-row">
          <button type="button" class="btn btn-outline btn-sm" id="copyShareAuto">Copy Share Link</button>
          <button type="button" class="btn btn-outline btn-sm" id="exportCsvAuto">Export CSV</button>
          <a class="btn btn-outline btn-sm" href="/templates/multi-provider-ai-cost-guard/">Free n8n Spend Guard JSON →</a>
        </div>
        <div class="calc-note" id="autoHonestNote">Under ~1,000 billable credits/mo (e.g. 100 runs × 6 steps), Make's Free plan may cover you entirely (1,000 credits/mo, ≥15-min schedule intervals, no premium-only modules) — managing a VPS is not worth it yet. Above that, Make Core ($10.59/mo) or n8n Cloud Starter ($24/mo, zero server maintenance) is often simpler than a VPS.</div>
      </div>

      <details class="formula-box">
        <summary>Billing formulas &amp; assumptions (Zapier vs Make vs n8n)</summary>
        <div class="formula-code">Zapier tasks   = monthlyRuns × max(1, steps - 1)   // trigger step is free
Make credits   = monthlyRuns × steps               // 1 credit per executed module; Router &amp; Filter are free
Make free tier = first 1,000 credits/mo ($0)       // requires ≥15-min schedules &amp; no premium-only modules
n8n Cloud      = monthlyRuns                       // billed per workflow execution regardless of steps
Self-Hosted    = estimated hosting tier by workload // actual capacity depends on your workflow; excludes setup time</div>
        <p style="margin:6px 0 0;">Tier tables updated ${escapeHtml(platformsData.updatedAt)}. Public published pricing only; enterprise SLAs, premium-module multipliers, and DevOps setup hours are not modeled. All figures are estimates, not quotes. Calculator math is 100% independent of affiliate partnerships.</p>
        <p style="margin:6px 0 0;"><strong>*Make Free-plan conditions:</strong> the $0 result assumes 1 credit per module (AI or premium connectors can bill more), scheduled scenarios no tighter than 15 minutes, and no premium-only apps. If any condition fails, the smallest paid plan (Core) applies.</p>
      </details>

      <details class="formula-box" id="tcoDetails">
        <summary>Estimated self-hosting TCO — expand to add maintenance, migration &amp; toolkit costs</summary>
        <p style="margin:6px 0;">Estimated TCO only — platform fees, VPS pricing, and your maintenance time vary, so treat every figure here as an estimate, not an exact total. The hosted fee and VPS fee follow the calculator above; adjust the expandable inputs to model your own costs.</p>
        <div class="controls-grid">
          <label class="field">Hosted platform baseline
            <select id="tcoBaseline">
              <option value="make" selected>Make.com (current estimate above)</option>
              <option value="zapier">Zapier (current estimate above)</option>
              <option value="n8n-cloud">n8n Cloud (current estimate above)</option>
            </select>
            <small>Compared against the Self-Hosted n8n VPS estimate above.</small>
          </label>
          <label class="field">Maintenance hours / month
            <input id="tcoMaintenanceHours" type="number" min="0" step="any" value="2" />
            <small>Incremental time to patch, monitor, and fix the VPS.</small>
          </label>
          <label class="field">Hourly rate (USD/h)
            <input id="tcoHourlyRate" type="number" min="0" step="any" value="25" />
          </label>
          <label class="field">Backup &amp; extra services (USD/mo)
            <input id="tcoBackupExtra" type="number" min="0" step="any" value="0" />
            <small>Off-site backups, monitoring, extra storage, etc.</small>
          </label>
          <label class="field">One-time migration fee (USD)
            <input id="tcoMigrationFee" type="number" min="0" step="any" value="0" />
            <small>One-off cost to rebuild / move workflows.</small>
          </label>
          <label class="field">Optional toolkit fee (USD)
            <input id="tcoToolkitFee" type="number" min="0" step="any" value="29" />
            <small>Optional starter toolkit. Set to 0 to exclude it.</small>
          </label>
        </div>
        <div class="grid-4">
          <div class="stat-box">
            <div class="stat-label">Estimated monthly net savings</div>
            <div class="stat-value" id="tcoMonthlyNet">${formatUsd(defaultTco.monthlyNetSavingsUsd)}/mo</div>
            <div class="stat-sub" id="tcoMonthlySub">Make.com ${formatUsd(makeRow.monthlyUsd)}/mo − VPS ${formatUsd(selfRow.monthlyUsd)}/mo − backup/extras − maintenance</div>
          </div>
          <div class="stat-box">
            <div class="stat-label">Estimated first-year net savings</div>
            <div class="stat-value" id="tcoFirstYearNet">${formatUsd(defaultTco.firstYearNetSavingsUsd)}</div>
            <div class="stat-sub">12 × monthly net − migration fee − optional toolkit</div>
          </div>
          <div class="stat-box">
            <div class="stat-label">Estimated payback</div>
            <div class="stat-value" id="tcoPayback">${defaultTco.paybackMonths === null ? 'Cannot pay back' : `${defaultTco.paybackMonths.toFixed(2)} months`}</div>
            <div class="stat-sub" id="tcoPaybackSub">(migration fee + optional toolkit) ÷ monthly net savings</div>
          </div>
        </div>
        <div class="formula-code">monthlyNetSavings    = platformMonthlyFee − vpsMonthly − backupAndExtraServices − maintenanceHours × hourlyRate
firstYearNetSavings = 12 × monthlyNetSavings − oneTimeMigrationFee − optionalToolkit
paybackMonths        = (oneTimeMigrationFee + optionalToolkit) ÷ monthlyNetSavings

Worked example (estimates only, default inputs at 15,000 runs × 6 steps):
  Make Core 150k-credit plan      $116.47/mo
  VPS (2 vCPU)                    $6.00/mo
  Backup &amp; extra services         $0.00/mo
  Incremental maintenance         2 h × $25/h = $50.00/mo
  monthly net savings             = 116.47 − 6 − 0 − 50           = $60.47
  One-time migration fee          $0
  Optional starter toolkit        $29
  first-year net savings          = 12 × 60.47 − 0 − 29           = $696.64</div>
        <p style="margin:6px 0 0;">When monthly net savings is zero or negative (e.g. Make's free tier vs a $6/mo VPS plus maintenance), self-hosting cannot pay back — it has no positive payback period — and this calculator reports the extra cost instead of implying savings.</p>
      </details>

      <div class="honest-box" id="tcoScenarioRec" aria-live="polite" data-rec-links="${escapeHtml(JSON.stringify({
        make: { url: monetization.affiliates.make.url, rel: affiliateRel(monetization.affiliates.make), cta: monetization.affiliates.make.cta },
        n8n: { url: monetization.affiliates.n8n_cloud.url, rel: affiliateRel(monetization.affiliates.n8n_cloud), cta: monetization.affiliates.n8n_cloud.cta },
        hostinger: { url: monetization.affiliates.vps_hetzner.url, rel: affiliateRel(monetization.affiliates.vps_hetzner), cta: monetization.affiliates.vps_hetzner.cta },
        do: { url: monetization.affiliates.vps_digitalocean.url, rel: affiliateRel(monetization.affiliates.vps_digitalocean), cta: monetization.affiliates.vps_digitalocean.cta }
      }))}">
        <div class="stat-label" style="margin-bottom:4px;">Objective Recommendation Based on Your Calculated TCO</div>
        <div id="tcoRecHeadline" style="font-weight:700;color:var(--text);">Calculating lowest total cost...</div>
        <p id="tcoRecDetail" class="muted" style="margin:4px 0 8px;font-size:0.86rem;"></p>
        <div id="tcoRecLinks" class="flex-row"></div>
      </div>

      <div class="cta-banner mt-3">
        <div>
          <h3 style="margin:0;color:#fff;" id="savingsHeadline">${renderSavingsHeadline(zapierRow, makeRow, selfRow)}</h3>
          <p id="selfOffer">Want to self-host n8n without piecing together Postgres backups and Caddy TLS headers? Start with our <a href="https://github.com/leozhou8966-tech/n8n-docker-caddy-starter" target="_blank" rel="noopener" style="color:#93c5fd;">free MIT repo</a>, or get the full $29 starter pack ($39 bundled with AI Spend Guard). Prefer zero server maintenance? Compare managed n8n Cloud or Make below. Need hands-on guidance? <a href="/packs/#setup-assistance" style="color:#93c5fd;">Send a setup inquiry</a>.</p>
        </div>
        <div class="flex-row">
          <a class="btn btn-emerald" href="/packs/#n8n-production-starter-pack" id="selfPack">Inspect $29 Starter Pack</a>
          ${monetization.affiliates.n8n_cloud ? `<a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="${escapeHtml(monetization.affiliates.n8n_cloud.url)}" target="_blank" rel="${affiliateRel(monetization.affiliates.n8n_cloud)}">${escapeHtml(monetization.affiliates.n8n_cloud.cta)}</a>` : ''}
          <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="${escapeHtml(monetization.affiliates.make.url)}" target="_blank" rel="${affiliateRel(monetization.affiliates.make)}">${escapeHtml(monetization.affiliates.make.cta)}</a>
          <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="${escapeHtml(monetization.affiliates.vps_hetzner.url)}" target="_blank" rel="${affiliateRel(monetization.affiliates.vps_hetzner)}">${escapeHtml(monetization.affiliates.vps_hetzner.cta)}</a>
        </div>
      </div>
    </section>

    <h2>Why Per-Task Pricing Explodes at Scale (Pre-Computed Benchmarks)</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Workload Scenario</th>
            <th>Zapier (Monthly)</th>
            <th>Make.com (Monthly)</th>
            <th>n8n Cloud (Monthly)</th>
            <th>Self-Hosted n8n (VPS)</th>
            <th>Annual Savings vs Zapier</th>
          </tr>
        </thead>
        <tbody>
          ${[
            { label: 'Micro Automator (100 runs × 6 steps)', runs: 100, steps: 6 },
            { label: 'Solo Creator (2,500 runs × 5 steps)', runs: 2500, steps: 5 },
            { label: 'Small Agency (15,000 runs × 6 steps)', runs: 15000, steps: 6 },
            { label: 'Growing SaaS (50,000 runs × 8 steps)', runs: 50000, steps: 8 },
            { label: 'High-Volume Ops (150,000 runs × 8 steps)', runs: 150000, steps: 8 },
          ]
            .map((sc) => {
              const res = platformsData.platforms.map((p) =>
                calculatePlatformTierCost(p, sc.runs, sc.steps)
              );
              const z = res[0];
              const m = res[1];
              const nc = res[2];
              const ns = res[3];
              return `<tr>
                <td><strong>${escapeHtml(sc.label)}</strong></td>
                <td class="mono">${formatUsd(z.monthlyUsd)}</td>
                <td class="mono">${formatUsd(m.monthlyUsd)}${m.freePlan ? '*' : ''}</td>
                <td class="mono">${formatUsd(nc.monthlyUsd)}</td>
                <td class="mono highlight-winner"><strong>${formatUsd(ns.monthlyUsd)}</strong></td>
                <td class="mono" style="color:var(--emerald);font-weight:700;">${formatUsd((z.monthlyUsd - ns.monthlyUsd) * 12)}/yr</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>
    <p class="muted" style="font-size:0.84rem;margin-top:-8px;">*Make Free plan (1,000 credits/mo): $0 only if eligibility holds — schedules no tighter than 15 minutes and no premium-only modules; otherwise the smallest paid plan (Core) applies. At exactly 1,000 credits (200 runs × 5 steps) you are on the boundary; 1,001 credits (143 runs × 7 steps) already requires a paid plan. Platform fees and VPS pricing are estimates; DevOps setup time is not modeled.</p>

    <h2>Billing Mechanics Compared</h2>
    <div class="grid-2">
      ${platformsData.platforms
        .map(
          (p) => `<div class="card">
        <h3>${escapeHtml(p.name)} <span class="pill">${escapeHtml(p.billingUnit)}</span></h3>
        <p class="muted" style="margin:0;font-size:0.9rem;">${escapeHtml(p.unitNote)}</p>
      </div>`
        )
        .join('')}
    </div>
  `;

  const extraScript = `
    (function(){
      const platforms = ${JSON.stringify(platformsData.platforms)};
      function calcTier(p, execs, steps, credits, mode){
        let units = execs;
        if (p.id === 'zapier') units = execs * Math.max(1, steps - 1);
        else if (p.id === 'make') units = Math.ceil(execs * credits);
        const ft = p.freeTier || null;
        const freeFits = ft !== null && mode !== 'paid' && units <= ft.monthlyCredits;
        if (freeFits) {
          // Make Free plan (1,000 credits/mo): $0 only if eligible (>=15-min schedules, no premium-only modules)
          return { units: Math.round(units), mo: 0, yr: 0, free: true, paidMo: p.tiers.length ? p.tiers[0].monthlyUsd : null };
        }
        const matched = p.tiers.find(t => units <= t.limit);
        let mo = 0;
        if (matched) mo = matched.monthlyUsd;
        else {
          const hi = p.tiers[p.tiers.length - 1];
          mo = hi.monthlyUsd + (Math.max(0, units - hi.limit) / 10000) * (p.overagePer10kUsd || 0);
        }
        return { units: Math.round(units), mo, yr: mo * 12, free: false, paidMo: null };
      }
      function subLine(p, r){
        const base = r.units.toLocaleString('en-US') + ' ' + p.billingUnit + ' • ' + fmt(r.yr) + '/yr';
        if (r.free && r.paidMo !== null) return base + ' on Free plan* — else ' + fmt(r.paidMo) + '/mo Core';
        return base;
      }
      function fmt(n){ return '$' + Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
      function fmtSigned(n){ return (n < 0 ? '-' : '') + fmt(Math.abs(n)); }
      // Estimated self-hosting TCO. Mirrors calculateSelfHostingTco() in lib/pricing.mjs.
      // monthlyNetSavings = platformMonthlyFee - vpsMonthly - backupAndExtraServices - maintenanceHours * hourlyRate
      // firstYearNetSavings = 12 * monthlyNetSavings - oneTimeMigrationFee - optionalToolkit
      // paybackMonths = (oneTimeMigrationFee + optionalToolkit) / monthlyNetSavings; null when monthlyNetSavings <= 0.
      function calcEstimatedTco(platformMonthlyFee, vpsMonthly, backupAndExtraServices, maintenanceHours, hourlyRate, oneTimeMigrationFee, optionalToolkit){
        const nonNeg = function(v){ const n = Number(v); return Number.isFinite(n) ? Math.max(0, n) : 0; };
        const backup = nonNeg(backupAndExtraServices);
        const hours = nonNeg(maintenanceHours);
        const rate = nonNeg(hourlyRate);
        const migration = nonNeg(oneTimeMigrationFee);
        const toolkit = nonNeg(optionalToolkit);
        const monthlyNetSavings = nonNeg(platformMonthlyFee) - nonNeg(vpsMonthly) - backup - hours * rate;
        const oneTimeCosts = migration + toolkit;
        const firstYearNetSavings = 12 * monthlyNetSavings - oneTimeCosts;
        const canPayBack = monthlyNetSavings > 0;
        return {
          backupAndExtraServices: backup, maintenanceHours: hours, hourlyRate: rate,
          oneTimeMigrationFee: migration, optionalToolkit: toolkit, oneTimeCosts: oneTimeCosts,
          monthlyNetSavings: monthlyNetSavings, firstYearNetSavings: firstYearNetSavings,
          canPayBack: canPayBack,
          paybackMonths: canPayBack ? oneTimeCosts / monthlyNetSavings : null
        };
      }
      const runsRange = document.getElementById('runsInput');
      const runsExact = document.getElementById('runsExact');
      const stepsRange = document.getElementById('stepsInput');
      const qp = new URLSearchParams(location.search);
      const creditsInput = document.getElementById('makeCredits');
      const modeInput = document.getElementById('makeMode');
      const tcoBaselineInput = document.getElementById('tcoBaseline');
      const tcoInputs = {
        maintenanceHours: document.getElementById('tcoMaintenanceHours'),
        hourlyRate: document.getElementById('tcoHourlyRate'),
        backupExtra: document.getElementById('tcoBackupExtra'),
        migrationFee: document.getElementById('tcoMigrationFee'),
        toolkitFee: document.getElementById('tcoToolkitFee')
      };
      const tcoDefaults = { maintenanceHours: '2', hourlyRate: '25', backupExtra: '0', migrationFee: '0', toolkitFee: '29' };
      const tcoParams = { maintenanceHours: 'maintH', hourlyRate: 'maintRate', backupExtra: 'backupExtra', migrationFee: 'migration', toolkitFee: 'toolkit' };
      creditsInput.value = qp.get('credits') || '';
      if (['eligible','paid'].includes(qp.get('mode'))) modeInput.value = qp.get('mode');
      if (qp.get('runs')) {
        const rv = Math.max(100, Number(qp.get('runs')) || 15000);
        runsExact.value = rv;
        runsRange.value = Math.min(200000, rv);
      }
      if (qp.get('steps')) {
        stepsRange.value = Math.min(25, Math.max(2, Number(qp.get('steps')) || 6));
      }
      if (['make','zapier','n8n-cloud'].includes(qp.get('tcoBase'))) tcoBaselineInput.value = qp.get('tcoBase');
      else if (!['make','zapier','n8n-cloud'].includes(tcoBaselineInput.value)) tcoBaselineInput.value = 'make';
      for (const key of Object.keys(tcoInputs)) {
        const fromQuery = qp.get(tcoParams[key]);
        if (fromQuery !== null && fromQuery !== '' && Number.isFinite(Number(fromQuery))) tcoInputs[key].value = String(Math.max(0, Number(fromQuery)));
        else if (tcoInputs[key].value === '' || tcoInputs[key].value === undefined) tcoInputs[key].value = tcoDefaults[key];
      }

      let lastAuto = { runs: 15000, steps: 6, map: {} };
      function update(fromExact){
        const runs = Math.max(100, Number(fromExact ? runsExact.value : runsRange.value) || 1000);
        if (!fromExact) runsExact.value = runs;
        else runsRange.value = Math.min(200000, runs);
        const steps = Math.max(2, Number(stepsRange.value) || 6);
        document.getElementById('runsLabel').textContent = runs.toLocaleString('en-US');
        document.getElementById('stepsLabel').textContent = steps;
        const map = {};
        let maxMo = 1;
        for (const p of platforms) {
          const credits = creditsInput.value === '' ? steps : Math.max(0, Number(creditsInput.value));
          const r = calcTier(p, runs, steps, credits, modeInput.value);
          map[p.id] = r;
          if (r.mo > maxMo) maxMo = r.mo;
          document.getElementById('cost-' + p.id).textContent = fmt(r.mo) + '/mo' + (r.free && modeInput.value === 'unknown' ? ' if eligible' : '');
          document.getElementById('sub-' + p.id).textContent = subLine(p, r);
        }
        for (const p of platforms) {
          const r = map[p.id];
          const pct = r.mo === 0 ? 0 : Math.max(2, Math.round((r.mo / maxMo) * 100));
          const b = document.getElementById('bar-' + p.id);
          const bv = document.getElementById('barval-' + p.id);
          if (b) b.style.width = pct + '%';
          if (bv) bv.textContent = fmt(r.mo);
        }
        const vsZap = map['zapier'].yr - map['n8n-self-hosted'].yr;
        const vsMake = map['make'].yr - map['n8n-self-hosted'].yr;
        const savePct = map['zapier'].mo > 0 ? ((1 - map['n8n-self-hosted'].mo / map['zapier'].mo) * 100).toFixed(1) : '0.0';
        document.getElementById('autoSavingsPct').textContent = 'Self-hosted saves ' + savePct + '% vs Zapier';
        // Report negative differences honestly: no Math.max(0, ...) clamping. If self-hosting
        // costs MORE than Make (e.g. Make's free tier at $0), say so instead of implying savings.
        const zapPart = vsZap > 0
          ? 'Save ' + fmt(vsZap) + '/year vs Zapier'
          : 'Zapier costs ' + fmt(-vsZap) + '/year less than self-hosting';
        const makePart = vsMake > 0
          ? fmt(vsMake) + '/yr vs Make'
          : (vsMake < 0
              ? 'self-hosting costs ' + fmt(-vsMake) + '/yr more than Make' + (map['make'].free ? ' (free tier)' : '')
              : 'equal to Make');
        document.getElementById('savingsHeadline').textContent = zapPart + ' (' + makePart + ')';
        const free = map.make.free;
        document.getElementById('selfOffer').hidden = free;
        document.getElementById('selfPack').style.display = free ? 'none' : '';
        if (free) document.getElementById('savingsHeadline').textContent =
          'Make Free costs ' + fmt(-vsMake) + '/yr less than self-hosting if eligible. Check scheduling and feature limits first.';
        const tcoBaselineId = ['make','zapier','n8n-cloud'].includes(tcoBaselineInput.value) ? tcoBaselineInput.value : 'make';
        const tcoBaselineName = (platforms.find(function(p){ return p.id === tcoBaselineId; }) || {}).name || tcoBaselineId;
        const tco = calcEstimatedTco(
          map[tcoBaselineId].mo, map['n8n-self-hosted'].mo,
          tcoInputs.backupExtra.value === '' ? 0 : tcoInputs.backupExtra.value,
          tcoInputs.maintenanceHours.value === '' ? 0 : tcoInputs.maintenanceHours.value,
          tcoInputs.hourlyRate.value === '' ? 0 : tcoInputs.hourlyRate.value,
          tcoInputs.migrationFee.value === '' ? 0 : tcoInputs.migrationFee.value,
          tcoInputs.toolkitFee.value === '' ? 0 : tcoInputs.toolkitFee.value
        );
        document.getElementById('tcoMonthlyNet').textContent = fmtSigned(tco.monthlyNetSavings) + '/mo';
        document.getElementById('tcoMonthlySub').textContent =
          tcoBaselineName + ' ' + fmt(map[tcoBaselineId].mo) + '/mo \u2212 VPS ' + fmt(map['n8n-self-hosted'].mo) +
          '/mo \u2212 backup/extras ' + fmt(tco.backupAndExtraServices) + '/mo \u2212 maintenance ' +
          tco.maintenanceHours + ' h \u00d7 ' + fmt(tco.hourlyRate) + '/h';
        document.getElementById('tcoFirstYearNet').textContent = fmtSigned(tco.firstYearNetSavings);
        if (tco.canPayBack) {
          document.getElementById('tcoPayback').textContent =
            tco.oneTimeCosts === 0 ? '0 months' : tco.paybackMonths.toFixed(2) + ' months';
          document.getElementById('tcoPaybackSub').textContent =
            tco.oneTimeCosts === 0
              ? 'No one-time migration/toolkit cost to recover'
              : '(' + fmt(tco.oneTimeMigrationFee) + ' migration + ' + fmt(tco.optionalToolkit) + ' toolkit) \u00f7 ' + fmt(tco.monthlyNetSavings) + '/mo';
        } else {
          // Monthly net <= 0: never show a positive payback period.
          document.getElementById('tcoPayback').textContent = 'Cannot pay back';
          document.getElementById('tcoPaybackSub').textContent =
            'Monthly net savings is ' + fmtSigned(tco.monthlyNetSavings) + '/mo (zero or negative), so there is no positive payback period';
        }
        // Objective scenario recommendation driven strictly by calculated monthly TCO + maintenance cost
        const recBox = document.getElementById('tcoScenarioRec');
        const recHead = document.getElementById('tcoRecHeadline');
        const recDet = document.getElementById('tcoRecDetail');
        const recLinks = document.getElementById('tcoRecLinks');
        if (recHead && recDet && recLinks) {
          let linkCfg = {};
          try {
            const raw = recBox && ((recBox.dataset && recBox.dataset.recLinks) || (typeof recBox.getAttribute === 'function' && recBox.getAttribute('data-rec-links')));
            if (raw) linkCfg = JSON.parse(raw);
          } catch {}
          const affMake = linkCfg.make || { url: 'https://www.make.com/en/pricing', rel: 'noopener', cta: 'Compare Make Plans →' };
          const affN8n = linkCfg.n8n || { url: 'https://n8n.io/pricing/', rel: 'noopener', cta: 'Inspect n8n Cloud →' };
          const affHostinger = linkCfg.hostinger || { url: 'https://www.hostinger.com/vps-hosting', rel: 'noopener', cta: 'Hostinger VPS →' };
          const affDo = linkCfg.do || { url: 'https://www.digitalocean.com/pricing/droplets', rel: 'noopener', cta: 'DigitalOcean Droplets →' };
          const managedCandidates = [
            { id: 'make', name: 'Make.com', mo: map['make'].mo, free: map['make'].free, link: affMake },
            { id: 'n8n-cloud', name: 'n8n Cloud', mo: map['n8n-cloud'].mo, free: false, link: affN8n },
            { id: 'zapier', name: 'Zapier', mo: map['zapier'].mo, free: false, link: null }
          ].sort((a, b) => a.mo - b.mo);
          const cheapestManaged = managedCandidates[0];
          const selfTotalMonthly = map['n8n-self-hosted'].mo + tco.backupAndExtraServices + tco.maintenanceHours * tco.hourlyRate;

          const mkBtn = (href, label, cls, rel, external) =>
            '<a class="btn ' + cls + ' btn-sm" href="' + href + '"' + (external ? ' target="_blank" rel="' + rel + '"' : '') + '>' + label + '</a>';

          if (free) {
            recHead.textContent = 'Stay on Make Free ($0/mo) — self-hosting costs more at this volume';
            recDet.textContent = 'Your estimated ' + map.make.units.toLocaleString('en-US') + ' credits/mo fit the Make Free tier (assuming >=15-min schedules and no premium-only modules). Self-hosting adds VPS + maintenance overhead with zero payback.';
            recLinks.innerHTML = mkBtn(affMake.url, affMake.cta, 'btn-primary', affMake.rel, true) + mkBtn(affN8n.url, affN8n.cta, 'btn-outline', affN8n.rel, true);
          } else if (selfTotalMonthly >= cheapestManaged.mo || !tco.canPayBack || (tco.paybackMonths !== null && tco.paybackMonths > 12)) {
            recHead.textContent = 'Lowest total cost right now: Managed ' + cheapestManaged.name + ' (' + fmt(cheapestManaged.mo) + '/mo)';
            recDet.textContent = 'After counting ' + tco.maintenanceHours + ' h/mo maintenance (' + fmt(tco.maintenanceHours * tco.hourlyRate) + '/mo) + ' + fmt(map['n8n-self-hosted'].mo) + '/mo VPS, self-hosting totals ' + fmt(selfTotalMonthly) + '/mo. Managed hosting avoids server ops until your volume grows or maintenance time drops.';
            const btns = [];
            if (cheapestManaged.link) btns.push(mkBtn(cheapestManaged.link.url, cheapestManaged.link.cta, 'btn-primary', cheapestManaged.link.rel, true));
            const alt = managedCandidates.find(c => c.id !== cheapestManaged.id && c.link);
            if (alt) btns.push(mkBtn(alt.link.url, alt.link.cta, 'btn-outline', alt.link.rel, true));
            recLinks.innerHTML = btns.join('');
          } else {
            const netVsBestManaged = cheapestManaged.mo - selfTotalMonthly;
            recHead.textContent = 'Self-Hosted n8n wins on TCO — saves ~' + fmt(netVsBestManaged) + '/mo even after maintenance';
            recDet.textContent = 'Estimated self-hosting total (' + fmt(selfTotalMonthly) + '/mo incl. VPS + maintenance) beats the cheapest managed option (' + cheapestManaged.name + ' at ' + fmt(cheapestManaged.mo) + '/mo). Estimated payback vs ' + tcoBaselineName + ': ' + (tco.oneTimeCosts === 0 ? 'immediate' : tco.paybackMonths.toFixed(1) + ' months') + '.';
            recLinks.innerHTML =
              mkBtn('https://github.com/leozhou8966-tech/n8n-docker-caddy-starter', 'Free MIT Docker Starter', 'btn-outline', 'noopener', true) +
              mkBtn('/packs/#n8n-production-starter-pack', 'Inspect $29 Starter Pack', 'btn-emerald', '', false) +
              mkBtn(affHostinger.url, affHostinger.cta, 'btn-outline', affHostinger.rel, true) +
              mkBtn(affDo.url, affDo.cta, 'btn-outline', affDo.rel, true);
          }
        }
        lastAuto = { runs, steps, map, tcoBaselineId, tco };
      }

      document.getElementById('copyShareAuto').addEventListener('click', async function(){
        const u = new URL(location.href);
        u.searchParams.set('runs', String(lastAuto.runs));
        u.searchParams.set('steps', String(lastAuto.steps));
        u.searchParams.set('mode', modeInput.value);
        if (creditsInput.value === '') u.searchParams.delete('credits');
        else u.searchParams.set('credits', creditsInput.value);
        u.searchParams.set('tcoBase', lastAuto.tcoBaselineId || 'make');
        for (const key of Object.keys(tcoInputs)) {
          u.searchParams.set(tcoParams[key], tcoInputs[key].value === '' ? '0' : String(Math.max(0, Number(tcoInputs[key].value) || 0)));
        }
        history.replaceState(null, '', u.toString());
        try { await navigator.clipboard.writeText(u.toString()); } catch {}
        this.textContent = 'Link Copied ✓';
        setTimeout(() => { this.textContent = 'Copy Share Link'; }, 1800);
      });

      document.getElementById('exportCsvAuto').addEventListener('click', () => {
        const rows = [['Platform', 'Monthly Runs', 'Steps/Workflow', 'Billable Units', 'Unit Type', 'Monthly USD', 'Annual USD', 'Plan assumption']];
        for (const p of platforms) {
          const r = lastAuto.map[p.id];
          rows.push([p.name, lastAuto.runs, lastAuto.steps, r.units, p.billingUnit, r.mo.toFixed(2), r.yr.toFixed(2), r.free ? 'Free if eligible; paid alternative USD ' + r.paidMo : 'Paid estimate']);
        }
        if (lastAuto.tco) {
          const t = lastAuto.tco;
          rows.push(['Estimated TCO baseline', lastAuto.tcoBaselineId, '', '', '', '', '', 'Estimated, not exact']);
          rows.push(['Estimated monthly net savings (USD)', t.monthlyNetSavings.toFixed(2), 'Maintenance hours/mo', t.maintenanceHours, 'Hourly rate USD', t.hourlyRate.toFixed(2), 'Backup/extras USD/mo', t.backupAndExtraServices.toFixed(2)]);
          rows.push(['Estimated first-year net savings (USD)', t.firstYearNetSavings.toFixed(2), 'Migration fee USD', t.oneTimeMigrationFee.toFixed(2), 'Optional toolkit USD', t.optionalToolkit.toFixed(2), 'Payback months', t.canPayBack ? t.paybackMonths.toFixed(2) : 'Cannot pay back']);
        }
        const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'costopslab-automation-tco.csv';
        a.click();
      });

      runsRange.addEventListener('input', () => update(false));
      runsExact.addEventListener('input', () => update(true));
      [stepsRange,creditsInput,modeInput,tcoBaselineInput].forEach(el => el.addEventListener('input', () => update(true)));
      Object.values(tcoInputs).forEach(el => el.addEventListener('input', () => update(true)));
      update(true);
    })();
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Zapier vs Make.com vs n8n Cost Calculator (Estimated Self-Hosting TCO)',
    description:
      'Interactive workflow automation pricing calculator comparing Zapier tasks, Make operations, n8n Cloud executions, and $6/mo self-hosted n8n VPS bills.',
    canonicalPath: '/calculators/automation-cost/',
    activeNav: 'automation',
    syncedAt: catalog.syncedAt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Why is self-hosted n8n dramatically cheaper than Zapier and Make?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Zapier charges per action task and Make charges per module operation, so a 6-step workflow running 15,000 times costs 75,000–90,000 billable units. Self-hosted n8n runs on a flat-rate VPS ($6–$24/month) with unlimited steps and executions.',
          },
        },
        {
          '@type': 'Question',
          name: 'When should I choose Make.com instead of self-hosted n8n?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: "If your workflows fit within Make's Free plan (1,000 credits/month with 15-minute minimum scheduling and no premium-only modules), automation costs $0/month. Above that, Make's Core plan starts around $10.59/month, and it is faster to onboard than managing a server.",
          },
        },
      ],
    },
    bodyHtml,
    extraScript,
  });
}

function buildVoiceAgentCostPage(site, monetization, catalog, platformsData, flagshipModels) {
  const defaultModel = flagshipModels.find((m) => m.blendedPer1M < 1.5) || flagshipModels[0];
  const sample = calculateVoiceAgentMonthlyCost(defaultModel, platformsData.voiceStack, 2000);

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Voice AI Stack Estimator • Live LLM Rates</div>
      <h1>AI Voice Agent Monthly Cost Calculator</h1>
      <p class="lead">Estimate the true per-minute and monthly cost of running AI phone/voice agents by combining Speech-to-Text, live LLM inference pricing, ElevenLabs TTS, and SIP/telephony charges.</p>
    </section>

    <section class="card">
      <div class="controls-grid">
        <label class="field">
          LLM Brain Model
          <select id="voiceModel"></select>
        </label>
        <label class="field">
          Monthly Call Minutes
          <input id="voiceMins" type="number" min="100" max="500000" value="2000" />
        </label>
        <label class="field">
          TTS Rate ($/min, e.g. ElevenLabs)
          <input id="ttsRate" type="number" step="0.001" min="0" max="0.5" value="${platformsData.voiceStack.elevenlabsPerMinUsd}" />
        </label>
        <label class="field">
          Telephony + STT ($/min)
          <input id="telRate" type="number" step="0.001" min="0" max="0.2" value="${roundMoney(platformsData.voiceStack.telephonyPerMinUsd + platformsData.voiceStack.sttPerMinUsd, 3)}" />
        </label>
      </div>

      <div class="grid-4">
        <div class="stat-box highlight-winner">
          <div class="stat-label">Total Monthly Cost</div>
          <div class="stat-value" id="vTotal">${formatUsd(sample.monthlyUsd)}/mo</div>
          <div class="stat-sub" id="vPerMin">${formatUsd(sample.costPerMinuteUsd, 4)} / minute</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Voice Synthesis (TTS)</div>
          <div class="stat-value" id="vTts">${formatUsd(sample.ttsUsd)}</div>
          <div class="stat-sub">Typically 65%–80% of voice bill</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">LLM Inference</div>
          <div class="stat-value" id="vLlm">${formatUsd(sample.llmUsd)}</div>
          <div class="stat-sub">650 in + 180 out tokens/min avg</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Telephony &amp; STT</div>
          <div class="stat-value" id="vTel">${formatUsd(sample.telephonyUsd + sample.sttUsd)}</div>
          <div class="stat-sub">Twilio/SIP + Deepgram/Whisper</div>
        </div>
      </div>

      <div class="cost-bars" aria-label="Voice stack cost share breakdown">
        <div class="cost-bars-head">
          <span>Cost Share by Component</span>
          <span id="vTtsPct" class="mono"></span>
        </div>
        <div class="bar-row">
          <span class="bar-name">Voice Synthesis (TTS)</span>
          <div class="bar-track"><div class="bar-fill expensive" id="vBarTts" style="width:72%"></div></div>
          <span class="bar-val" id="vBarValTts">${formatUsd(sample.ttsUsd)}</span>
        </div>
        <div class="bar-row">
          <span class="bar-name">Telephony &amp; STT</span>
          <div class="bar-track"><div class="bar-fill mid" id="vBarTel" style="width:20%"></div></div>
          <span class="bar-val" id="vBarValTel">${formatUsd(sample.telephonyUsd + sample.sttUsd)}</span>
        </div>
        <div class="bar-row">
          <span class="bar-name">LLM Inference</span>
          <div class="bar-track"><div class="bar-fill winner" id="vBarLlm" style="width:8%"></div></div>
          <span class="bar-val winner-txt" id="vBarValLlm">${formatUsd(sample.llmUsd)}</span>
        </div>
      </div>

      <div class="honest-box" id="voiceScenarioRec" aria-live="polite" style="margin-top:14px;">
        <div class="stat-label" style="margin-bottom:4px;">Primary Cost Lever for Your Voice Stack</div>
        <div id="voiceRecHeadline" style="font-weight:700;color:var(--text);">Calculating component shares...</div>
        <p id="voiceRecDetail" class="muted" style="margin:4px 0 0;font-size:0.86rem;"></p>
      </div>

      <div class="calc-toolbar">
        <div class="flex-row">
          <button type="button" class="btn btn-outline btn-sm" id="copyShareVoice">Copy Share Link</button>
          <button type="button" class="btn btn-outline btn-sm" id="exportCsvVoice">Export CSV</button>
          <a class="btn btn-primary btn-sm" href="${escapeHtml(monetization.affiliates.elevenlabs.url)}" target="_blank" rel="${affiliateRel(monetization.affiliates.elevenlabs)}">${escapeHtml(monetization.affiliates.elevenlabs.cta)} →</a>
        </div>
        <div class="calc-note">Want a daily USD circuit-breaker on voice LLM loops? <a href="/packs/#ai-cost-guard-kit">See the $19 Cost Guard Worker</a>.</div>
      </div>

      <details class="formula-box">
        <summary>Voice stack formula &amp; token assumptions</summary>
        <div class="formula-code">ttsUsd = monthlyMinutes × ttsRatePerMin
telUsd = monthlyMinutes × (telephonyPerMin + sttPerMin)
llmUsd = (monthlyMinutes × 650 / 1e6) × modelInRate + (monthlyMinutes × 180 / 1e6) × modelOutRate
total  = ttsUsd + telUsd + llmUsd</div>
        <p style="margin:6px 0 0;">Assumes ~650 input tokens and ~180 output tokens per active call minute (typical conversational turn density). Adjust TTS/STT rates above if you have custom volume tiers.</p>
      </details>
    </section>
  `;

  const extraScript = `
    (async function(){
      const models = await (await fetch('/data/models-compact.json')).json();
      const sel = document.getElementById('voiceModel');
      for (const m of models) sel.add(new Option(m.name + ' ($' + m.in + '/$' + m.out + ')', m.id));
      const byId = new Map(models.map(m => [m.id, m]));
      const qp = new URLSearchParams(location.search);
      sel.value = byId.has(qp.get('model')) ? qp.get('model') : ${JSON.stringify(defaultModel.id)};
      if (qp.get('mins')) document.getElementById('voiceMins').value = qp.get('mins');
      if (qp.get('tts')) document.getElementById('ttsRate').value = qp.get('tts');
      if (qp.get('tel')) document.getElementById('telRate').value = qp.get('tel');

      function fmt(n, d=2){ return '$' + Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}); }
      let lastV = {};
      function update(){
        const m = byId.get(sel.value) || models[0];
        const mins = Math.max(1, Number(document.getElementById('voiceMins').value || 0));
        const ttsR = Math.max(0, Number(document.getElementById('ttsRate').value || 0));
        const telR = Math.max(0, Number(document.getElementById('telRate').value || 0));
        const tts = mins * ttsR;
        const tel = mins * telR;
        const llm = ((mins * 650) / 1e6) * m.in + ((mins * 180) / 1e6) * m.out;
        const tot = Math.max(0.0001, tts + tel + llm);
        document.getElementById('vTotal').textContent = fmt(tot) + '/mo';
        document.getElementById('vPerMin').textContent = fmt(tot / mins, 4) + ' / minute';
        document.getElementById('vTts').textContent = fmt(tts);
        document.getElementById('vLlm').textContent = fmt(llm);
        document.getElementById('vTel').textContent = fmt(tel);
        document.getElementById('vBarTts').style.width = Math.max(2, Math.round((tts / tot) * 100)) + '%';
        document.getElementById('vBarTel').style.width = Math.max(2, Math.round((tel / tot) * 100)) + '%';
        document.getElementById('vBarLlm').style.width = Math.max(2, Math.round((llm / tot) * 100)) + '%';
        document.getElementById('vBarValTts').textContent = fmt(tts);
        document.getElementById('vBarValTel').textContent = fmt(tel);
        document.getElementById('vBarValLlm').textContent = fmt(llm);
        const ttsPct = Math.round((tts / tot) * 100);
        const telPct = Math.round((tel / tot) * 100);
        const llmPct = Math.round((llm / tot) * 100);
        document.getElementById('vTtsPct').textContent = 'TTS is ' + ttsPct + '% of total spend';
        const vHead = document.getElementById('voiceRecHeadline');
        const vDet = document.getElementById('voiceRecDetail');
        if (vHead && vDet) {
          if (ttsPct >= 55) {
            vHead.textContent = 'Voice synthesis (TTS) is ' + ttsPct + '% of your bill (' + fmt(tts) + '/mo) — optimize TTS tier before LLM tokens';
            vDet.textContent = 'At ' + mins.toLocaleString('en-US') + ' min/mo, negotiating a higher ElevenLabs volume tier or comparing lower-cost neural TTS options moves the needle far more than switching LLMs (' + llmPct + '% of cost).';
          } else if (llmPct >= 30) {
            vHead.textContent = 'LLM inference is ' + llmPct + '% of your bill (' + fmt(llm) + '/mo) — model routing is your biggest lever';
            vDet.textContent = 'Using a lower-latency budget model (<$0.50/1M blended) for routine conversational turns can cut your LLM share substantially while keeping call quality high.';
          } else {
            vHead.textContent = 'Telephony & STT account for ' + telPct + '% (' + fmt(tel) + '/mo) — focus on SIP trunking & streaming STT rates';
            vDet.textContent = 'Your TTS and LLM rates are already lean. Direct SIP trunking plus batch/streaming Deepgram pricing typically delivers the next round of per-minute savings.';
          }
        }
        lastV = { m, mins, ttsR, telR, tts, tel, llm, tot };
      }

      document.getElementById('copyShareVoice').addEventListener('click', async function(){
        const u = new URL(location.href);
        u.searchParams.set('model', lastV.m.id);
        u.searchParams.set('mins', String(lastV.mins));
        u.searchParams.set('tts', String(lastV.ttsR));
        u.searchParams.set('tel', String(lastV.telR));
        history.replaceState(null, '', u.toString());
        try { await navigator.clipboard.writeText(u.toString()); } catch {}
        this.textContent = 'Link Copied ✓';
        setTimeout(() => { this.textContent = 'Copy Share Link'; }, 1800);
      });

      document.getElementById('exportCsvVoice').addEventListener('click', () => {
        const s = lastV;
        const rows = [
          ['Component', 'Rate / Assumptions', 'Monthly USD', 'Per-Minute USD'],
          ['Voice Synthesis (TTS)', '$' + s.ttsR + '/min × ' + s.mins + ' min', s.tts.toFixed(2), (s.tts/s.mins).toFixed(4)],
          ['Telephony & STT', '$' + s.telR + '/min × ' + s.mins + ' min', s.tel.toFixed(2), (s.tel/s.mins).toFixed(4)],
          ['LLM (' + s.m.name + ')', '650 in + 180 out tok/min', s.llm.toFixed(2), (s.llm/s.mins).toFixed(4)],
          ['Total', s.mins + ' min/mo', s.tot.toFixed(2), (s.tot/s.mins).toFixed(4)],
        ];
        const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'costopslab-voice-agent-estimate.csv';
        a.click();
      });

      ['voiceModel','voiceMins','ttsRate','telRate'].forEach(id => document.getElementById(id).addEventListener('input', update));
      update();
    })();
  `;

  return renderLayout({
    site,
    monetization,
    title: 'AI Voice Agent Cost Calculator (ElevenLabs + LLM + Telephony)',
    description:
      `Calculate exact per-minute and monthly costs for AI voice support agents across ${catalog.stats.totalModels} live LLMs, ElevenLabs TTS, STT, and SIP telephony.`,
    canonicalPath: '/calculators/ai-voice-agent-cost/',
    activeNav: 'voice',
    syncedAt: catalog.syncedAt,
    bodyHtml,
    extraScript,
  });
}

function buildComparisonPage(site, monetization, catalog, pair, allPairs, singleModelSlugs = new Set()) {
  const { a, b, slug } = pair;
  const shortA = String(a.name || '').replace(/^[^:]+:\s*/, '').trim() || a.name;
  const shortB = String(b.name || '').replace(/^[^:]+:\s*/, '').trim() || b.name;
  const scenarios = [
    { name: 'Solo Side Project', reqDay: 500, inTok: 1000, outTok: 400, cache: 0.1 },
    { name: 'Growing Micro-SaaS', reqDay: 5000, inTok: 1500, outTok: 500, cache: 0.25 },
    { name: 'Production AI Agent', reqDay: 50000, inTok: 2500, outTok: 600, cache: 0.4 },
  ];
  const computed = scenarios.map((sc) => {
    const ca = calculateLlmMonthlyCost(a, {
      requestsPerDay: sc.reqDay,
      inputTokens: sc.inTok,
      outputTokens: sc.outTok,
      cacheHitRate: sc.cache,
    });
    const cb = calculateLlmMonthlyCost(b, {
      requestsPerDay: sc.reqDay,
      inputTokens: sc.inTok,
      outputTokens: sc.outTok,
      cacheHitRate: sc.cache,
    });
    const winner = ca.rawMonthlyUsd <= cb.rawMonthlyUsd ? a : b;
    const diffMonthly = Math.abs(ca.rawMonthlyUsd - cb.rawMonthlyUsd);
    return { sc, ca, cb, winner, diffMonthly };
  });

  const cheaperBase = a.blendedPer1M <= b.blendedPer1M ? a : b;
  const pricierBase = a.blendedPer1M <= b.blendedPer1M ? b : a;
  const cheaperShort = cheaperBase.id === a.id ? shortA : shortB;
  const pricierShort = pricierBase.id === a.id ? shortA : shortB;
  const multiple =
    cheaperBase.blendedPer1M > 0
      ? roundMoney(pricierBase.blendedPer1M / cheaperBase.blendedPer1M, 1)
      : 1;

  // Data-driven scenario verdict & fit/anti-fit analysis
  const prodRow = computed[2];
  const saasRow = computed[1];
  const prodHigher = Math.max(prodRow.ca.monthlyUsd, prodRow.cb.monthlyUsd);
  const prodSavePct = prodHigher > 0 ? Math.max(1, Math.round((prodRow.diffMonthly / prodHigher) * 100)) : 0;
  const prodWinnerShort = prodRow.winner.id === a.id ? shortA : shortB;
  const prodLoserShort = prodRow.winner.id === a.id ? shortB : shortA;

  const cacheDiscA =
    a.cacheReadPer1M !== null && a.promptPer1M > 0
      ? Math.round((1 - a.cacheReadPer1M / a.promptPer1M) * 100)
      : 0;
  const cacheDiscB =
    b.cacheReadPer1M !== null && b.promptPer1M > 0
      ? Math.round((1 - b.cacheReadPer1M / b.promptPer1M) * 100)
      : 0;
  const cacheNote =
    Math.abs(cacheDiscA - cacheDiscB) >= 20
      ? cacheDiscA > cacheDiscB
        ? `${shortA} offers a deeper prompt-cache read discount (${cacheDiscA}% vs ${cacheDiscB}%), which narrows the gap on repeated system prompts and RAG pipelines.`
        : `${shortB} offers a deeper prompt-cache read discount (${cacheDiscB}% vs ${cacheDiscA}%), which narrows the gap on repeated system prompts and RAG pipelines.`
      : `Output tokens carry the biggest weight here (${shortA}: $${a.completionPer1M}/1M out vs ${shortB}: $${b.completionPer1M}/1M out), so long-form generation shifts total spend faster than prompt length.`;

  const cheaperCtxK = cheaperBase.contextLength ? Math.round(cheaperBase.contextLength / 1000) : 0;
  const pricierCtxK = pricierBase.contextLength ? Math.round(pricierBase.contextLength / 1000) : 0;
  const skipCheaperReasons = [];
  if (pricierCtxK > cheaperCtxK && pricierCtxK >= 128) {
    skipCheaperReasons.push(
      `your prompts exceed ${cheaperShort}'s ${cheaperCtxK.toLocaleString('en-US')}K context limit (${pricierShort} supports up to ${pricierCtxK.toLocaleString('en-US')}K tokens)`
    );
  }
  const cheaperCacheDisc = cheaperBase.id === a.id ? cacheDiscA : cacheDiscB;
  const pricierCacheDisc = pricierBase.id === a.id ? cacheDiscA : cacheDiscB;
  if (pricierCacheDisc >= cheaperCacheDisc + 25) {
    skipCheaperReasons.push(
      `your workload hits >70% prompt caching where ${pricierShort}'s ${pricierCacheDisc}% cache discount offsets part of its list price`
    );
  }
  skipCheaperReasons.push(
    `you need complex multi-step coding, nuanced reasoning, or high-stakes customer responses where ${pricierShort}'s quality justifies the extra ${formatUsd(saasRow.diffMonthly)}/mo at 5,000 reqs/day`
  );

  const mainCalcHref = `/?a=${encodeURIComponent(a.id)}&b=${encodeURIComponent(b.id)}&req=5000&in=1500&out=500&cache=25`;

  // Smart internal linking: related sibling pairs sharing Model A or Model B
  const relatedPairs = allPairs
    .filter((p) => p.slug !== slug && (p.a.id === a.id || p.b.id === a.id || p.a.id === b.id || p.b.id === b.id))
    .slice(0, 10);

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Live API Pricing Comparison • ${escapeHtml(a.provider)} vs ${escapeHtml(b.provider)}</div>
      <h1>${escapeHtml(a.name)} vs ${escapeHtml(b.name)}: API Pricing Calculator</h1>
      <p class="lead">At standard 3:1 input-to-output token ratios, <strong>${escapeHtml(cheaperBase.name)}</strong> is roughly <strong>${multiple}× cheaper</strong> than ${escapeHtml(pricierBase.name)} (${formatUsd(cheaperBase.blendedPer1M, 4)} vs ${formatUsd(pricierBase.blendedPer1M, 4)} blended per 1M tokens). Simulate your exact workload below.</p>
    </section>

    <section class="grid-2 mb-2">
      <div class="card ${cheaperBase.id === a.id ? 'highlight-winner' : ''}">
        <div class="flex-row" style="justify-content:space-between;">
          <span class="pill">${escapeHtml(a.provider)}</span>
          ${cheaperBase.id === a.id ? '<span class="pill pill-green">Lower Cost</span>' : ''}
        </div>
        <h2 style="margin:10px 0 8px;">${escapeHtml(a.name)}</h2>
        <div class="mono" style="font-size:0.95rem;">
          Input: <strong>$${a.promptPer1M}/1M</strong> • Output: <strong>$${a.completionPer1M}/1M</strong><br />
          Cache Read: <strong>${a.cacheReadPer1M !== null ? `$${a.cacheReadPer1M}/1M` : 'N/A'}</strong> • Context: <strong>${a.contextLength.toLocaleString('en-US')}</strong>
        </div>
        <p class="muted mt-1" style="font-size:0.86rem;">${escapeHtml(a.description || 'Live API model tracked daily from OpenRouter.')}</p>
      </div>
      <div class="card ${cheaperBase.id === b.id ? 'highlight-winner' : ''}">
        <div class="flex-row" style="justify-content:space-between;">
          <span class="pill">${escapeHtml(b.provider)}</span>
          ${cheaperBase.id === b.id ? '<span class="pill pill-green">Lower Cost</span>' : ''}
        </div>
        <h2 style="margin:10px 0 8px;">${escapeHtml(b.name)}</h2>
        <div class="mono" style="font-size:0.95rem;">
          Input: <strong>$${b.promptPer1M}/1M</strong> • Output: <strong>$${b.completionPer1M}/1M</strong><br />
          Cache Read: <strong>${b.cacheReadPer1M !== null ? `$${b.cacheReadPer1M}/1M` : 'N/A'}</strong> • Context: <strong>${b.contextLength.toLocaleString('en-US')}</strong>
        </div>
        <p class="muted mt-1" style="font-size:0.86rem;">${escapeHtml(b.description || 'Live API model tracked daily from OpenRouter.')}</p>
      </div>
    </section>

    <section class="card">
      <h2 style="margin-top:0;">Custom Workload Simulator</h2>
      <div class="controls-grid">
        <label class="field">Requests / Day <input id="pReq" type="number" min="1" value="5000" /></label>
        <label class="field">Avg Input Tokens <input id="pIn" type="number" min="10" value="1500" /></label>
        <label class="field">Avg Output Tokens <input id="pOut" type="number" min="10" value="500" /></label>
        <label class="field"><span class="field-title"><span>Cache Hit Rate</span><span id="pCacheVal" class="mono">25%</span></span><input id="pCache" type="range" min="0" max="100" step="5" value="25" /></label>
      </div>
      <div class="grid-3">
        <div class="stat-box">
          <div class="stat-label">${escapeHtml(a.name)}</div>
          <div class="stat-value" id="pCostA">${formatUsd(computed[1].ca.monthlyUsd)}/mo</div>
          <div class="stat-sub" id="pYrA">Annual: ${formatUsd(computed[1].ca.annualUsd)}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">${escapeHtml(b.name)}</div>
          <div class="stat-value" id="pCostB">${formatUsd(computed[1].cb.monthlyUsd)}/mo</div>
          <div class="stat-sub" id="pYrB">Annual: ${formatUsd(computed[1].cb.annualUsd)}</div>
        </div>
        <div class="stat-box highlight-winner">
          <div class="stat-label">Annual Cost Difference</div>
          <div class="stat-value" id="pDiff">${formatUsd(computed[1].diffMonthly * 12)}/yr</div>
          <div class="stat-sub" id="pWinner">${escapeHtml(computed[1].winner.name)} saves ${formatUsd(computed[1].diffMonthly)}/mo</div>
        </div>
      </div>

      <div class="calc-toolbar">
        <div class="flex-row">
          <a class="btn btn-primary btn-sm" data-full-calculator href="${escapeHtml(mainCalcHref)}">Open in Full ${catalog.stats.totalModels}-Model Calculator →</a>
          ${singleModelSlugs.has(a.slug) ? `<a class="btn btn-outline btn-sm" href="/pricing/${escapeHtml(a.slug)}/">${escapeHtml(shortA)} Calculator</a>` : ''}
          ${singleModelSlugs.has(b.slug) ? `<a class="btn btn-outline btn-sm" href="/pricing/${escapeHtml(b.slug)}/">${escapeHtml(shortB)} Calculator</a>` : ''}
        </div>
        <div class="calc-note">Want to export CSV or compare a 3rd model? Jump into the <a data-full-calculator href="${escapeHtml(mainCalcHref)}">main LLM cost calculator</a> with these models pre-loaded.</div>
      </div>
    </section>

    <h2>Decision Verdict: ${escapeHtml(shortA)} vs ${escapeHtml(shortB)}</h2>
    <div class="honest-box" style="margin-top:0;">
      <p style="margin:0 0 10px;">
        <strong>Scenario Takeaway:</strong> For high-volume customer support or automated agent pipelines (50,000 reqs/day at 40% prompt cache hit), <strong>${escapeHtml(prodWinnerShort)}</strong> cuts your monthly bill by <strong>${prodSavePct}%</strong> — saving ${formatUsd(prodRow.diffMonthly)}/mo (${formatUsd(prodRow.diffMonthly * 12)}/yr) compared to ${escapeHtml(prodLoserShort)}. ${escapeHtml(cacheNote)}
      </p>
      <ul style="margin:0;padding-left:18px;color:var(--muted);font-size:0.9rem;">
        <li><strong>Choose ${escapeHtml(cheaperShort)} when:</strong> unit economics dominate — batch summarization, ticket triage, structured extraction, or high-frequency n8n workflows${cheaperCtxK ? ` fitting within its ${cheaperCtxK.toLocaleString('en-US')}K context window` : ''}.</li>
        <li><strong>Skip ${escapeHtml(cheaperShort)} (pick ${escapeHtml(pricierShort)}) when:</strong> ${escapeHtml(skipCheaperReasons.join('; '))}. In production, routing simple calls to ${escapeHtml(cheaperShort)} and escalating hard prompts to ${escapeHtml(pricierShort)} usually gives the best cost-quality ratio.</li>
      </ul>
    </div>

    <h2>Pre-Computed Monthly Cost Scenarios</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Workload Tier</th>
            <th>Volume / Month</th>
            <th>${escapeHtml(a.name)}</th>
            <th>${escapeHtml(b.name)}</th>
            <th>Cheaper Option &amp; Monthly Savings</th>
          </tr>
        </thead>
        <tbody>
          ${computed
            .map(
              (row) => `<tr>
            <td><strong>${escapeHtml(row.sc.name)}</strong></td>
            <td class="mono">${(row.sc.reqDay * 30).toLocaleString('en-US')} reqs (${row.sc.inTok}/${row.sc.outTok} tok)</td>
            <td class="mono">${formatUsd(row.ca.monthlyUsd)}/mo</td>
            <td class="mono">${formatUsd(row.cb.monthlyUsd)}/mo</td>
            <td class="mono" style="color:var(--emerald);font-weight:700;">${escapeHtml(row.winner.name)} saves ${formatUsd(row.diffMonthly)}/mo</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    ${renderPriceAlertBox({ compact: true, contextLabel: `${shortA} vs ${shortB}`, modelCount: catalog.stats.totalModels })}

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;">Route easy prompts to ${escapeHtml(cheaperBase.name)} &amp; complex tasks to ${escapeHtml(pricierBase.name)}</h3>
        <p>Our Cloudflare Worker circuit-breaker proxy tracks recorded daily spend in KV, switches to a lower-cost model at a configurable threshold, and rejects further requests once recorded spend reaches your limit (keep provider-side limits enabled).</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="/packs/#ai-cost-guard-kit">Get AI Cost Guard Kit ($19)</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" data-full-calculator href="${escapeHtml(mainCalcHref)}">Open in Main Calculator</a>
      </div>
    </div>

    <h2>Related Live Model Comparisons</h2>
    <div class="link-list">
      ${relatedPairs
        .map(
          (rp) =>
            `<a class="link-chip" href="/compare/${escapeHtml(rp.slug)}/">${escapeHtml(rp.a.name)} vs ${escapeHtml(rp.b.name)}</a>`
        )
        .join('')}
      <a class="link-chip" href="/models/${escapeHtml(a.provider)}/">All ${escapeHtml(a.provider)} pricing →</a>
      <a class="link-chip" href="/models/${escapeHtml(b.provider)}/">All ${escapeHtml(b.provider)} pricing →</a>
    </div>
  `;

  const extraScript = `
    (function(){
      const mA = { name: ${JSON.stringify(a.name)}, in: ${a.promptPer1M}, out: ${a.completionPer1M}, cache: ${a.cacheReadPer1M === null ? 'null' : a.cacheReadPer1M} };
      const mB = { name: ${JSON.stringify(b.name)}, in: ${b.promptPer1M}, out: ${b.completionPer1M}, cache: ${b.cacheReadPer1M === null ? 'null' : b.cacheReadPer1M} };
      function fmt(n){ return '$' + Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
      function calc(m, req, inT, outT, cache){
        const mr = req * 30;
        const cRate = m.cache !== null ? m.cache : m.in;
        return (((mr * inT * (1 - cache)) / 1e6) * m.in) + (((mr * inT * cache) / 1e6) * cRate) + (((mr * outT) / 1e6) * m.out);
      }
      function update(){
        const req = Math.max(1, Number(document.getElementById('pReq').value || 0));
        const inT = Math.max(1, Number(document.getElementById('pIn').value || 0));
        const outT = Math.max(1, Number(document.getElementById('pOut').value || 0));
        const cp = Number(document.getElementById('pCache').value || 0);
        const workload = { req, in: inT, out: outT, cache: cp };
        document.querySelectorAll('a[data-full-calculator]').forEach(link => {
          const url = new URL(link.href);
          for (const [key, value] of Object.entries(workload)) url.searchParams.set(key, value);
          link.href = url.href;
        });
        document.getElementById('pCacheVal').textContent = cp + '%';
        const cA = calc(mA, req, inT, outT, cp / 100);
        const cB = calc(mB, req, inT, outT, cp / 100);
        document.getElementById('pCostA').textContent = fmt(cA) + '/mo';
        document.getElementById('pYrA').textContent = 'Annual: ' + fmt(cA * 12);
        document.getElementById('pCostB').textContent = fmt(cB) + '/mo';
        document.getElementById('pYrB').textContent = 'Annual: ' + fmt(cB * 12);
        const w = cA <= cB ? mA.name : mB.name;
        const diff = Math.abs(cA - cB);
        document.getElementById('pDiff').textContent = fmt(diff * 12) + '/yr';
        document.getElementById('pWinner').textContent = w + ' saves ' + fmt(diff) + '/mo';
      }
      ['pReq','pIn','pOut','pCache'].forEach(id => document.getElementById(id).addEventListener('input', update));
    })();
  `;

  return renderLayout({
    site,
    monetization,
    title: `${a.name} vs ${b.name} API Cost Calculator & Pricing`,
    description: `Live ${a.name} ($${a.promptPer1M}/$${a.completionPer1M}) vs ${b.name} ($${b.promptPer1M}/$${b.completionPer1M}) API cost comparison with prompt cache savings and monthly workload estimator.`,
    canonicalPath: `/compare/${slug}/`,
    activeNav: 'models',
    syncedAt: catalog.syncedAt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: `Which is cheaper: ${a.name} or ${b.name}?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: `${cheaperBase.name} is approximately ${multiple}x cheaper on blended token pricing ($${cheaperBase.promptPer1M} input / $${cheaperBase.completionPer1M} output per 1M tokens) compared to ${pricierBase.name} ($${pricierBase.promptPer1M} input / $${pricierBase.completionPer1M} output per 1M tokens).`,
          },
        },
      ],
    },
    bodyHtml,
    extraScript,
  });
}

function buildModelsDirectoryPage(site, monetization, catalog, providerFilter = null, singleModelSlugs = new Set()) {
  const filtered = providerFilter
    ? catalog.models.filter((m) => m.provider === providerFilter)
    : catalog.models;

  const title = providerFilter
    ? `${providerFilter} API Pricing Directory (${filtered.length} Live Models)`
    : `Live LLM API Pricing Directory (${catalog.stats.totalModels} Models)`;

  const topProviders = catalog.providers.slice(0, 15);

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Synced Daily from OpenRouter Public API • ${filtered.length} Models</div>
      <h1>${escapeHtml(title)}</h1>
      <p class="lead">Filter live OpenRouter routing token rates per 1M tokens across ${providerFilter ? providerFilter : `${catalog.stats.totalProviders} AI providers`} (may differ from direct vendor list prices). Rows flagged with ⚠ failed automated upstream sanity checks and are excluded from rankings.</p>
    </section>

    <div class="link-list mb-2">
      <a class="link-chip" href="/models/" style="${!providerFilter ? 'border-color:var(--accent);color:var(--accent);font-weight:700;' : ''}">All (${catalog.stats.totalModels})</a>
      ${topProviders
        .map(
          (p) =>
            `<a class="link-chip" href="/models/${escapeHtml(p.id)}/" style="${providerFilter === p.id ? 'border-color:var(--accent);color:var(--accent);font-weight:700;' : ''}">${escapeHtml(p.id)} (${p.count})</a>`
        )
        .join('')}
    </div>

    <div class="card mb-2">
      <div class="controls-grid" style="margin-bottom:0;">
        <label class="field">Search Models <input id="mSearch" type="text" placeholder="e.g. claude, gpt, gemini, deepseek..." /></label>
        <label class="field">Sort By
          <select id="mSort">
            <option value="default">Featured / Newest</option>
            <option value="cheapest">Cheapest Blended ($/1M)</option>
            <option value="context">Largest Context Window</option>
          </select>
        </label>
      </div>
    </div>

    <div class="table-wrap">
      <table id="modelsTable">
        <thead>
          <tr>
            <th>Model</th>
            <th>Provider</th>
            <th>Input / 1M</th>
            <th>Output / 1M</th>
            <th>Cache Read / 1M</th>
            <th>Context</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map(
              (m) => `<tr data-search="${escapeHtml((m.name + ' ' + m.id + ' ' + m.provider).toLowerCase())}" data-blended="${m.blendedPer1M}" data-ctx="${m.contextLength}">
            <td>${
              singleModelSlugs.has(m.slug)
                ? `<a href="/pricing/${escapeHtml(m.slug)}/"><strong>${escapeHtml(m.name)}</strong></a>`
                : `<strong>${escapeHtml(m.name)}</strong>`
            }${
              m.suspect
                ? ` <span class="pill pill-amber" title="${escapeHtml((m.suspectReasons || ['Upstream rate anomaly']).join(' | '))}">⚠ Flagged</span>`
                : ''
            }<br /><span class="mono muted" style="font-size:0.78rem;">${escapeHtml(m.id)}</span></td>
            <td><a href="/models/${escapeHtml(m.provider)}/">${escapeHtml(m.provider)}</a></td>
            <td class="mono">${m.isFree ? '<span class="pill pill-green">Free</span>' : `$${m.promptPer1M}`}</td>
            <td class="mono">${m.isFree ? '<span class="pill pill-green">Free</span>' : `$${m.completionPer1M}`}</td>
            <td class="mono">${m.cacheReadPer1M !== null ? `$${m.cacheReadPer1M}` : '—'}</td>
            <td class="mono">${m.contextLength ? m.contextLength.toLocaleString('en-US') : '—'}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  const extraScript = `
    (function(){
      const input = document.getElementById('mSearch');
      const sortSel = document.getElementById('mSort');
      const tbody = document.querySelector('#modelsTable tbody');
      const rows = Array.from(tbody.querySelectorAll('tr'));
      function render(){
        const q = (input.value || '').trim().toLowerCase();
        const mode = sortSel.value;
        let visible = rows.filter(r => !q || r.dataset.search.includes(q));
        if (mode === 'cheapest') visible.sort((a,b) => Number(a.dataset.blended) - Number(b.dataset.blended));
        else if (mode === 'context') visible.sort((a,b) => Number(b.dataset.ctx) - Number(a.dataset.ctx));
        tbody.innerHTML = '';
        visible.forEach(r => tbody.appendChild(r));
      }
      input.addEventListener('input', render);
      sortSel.addEventListener('change', render);
    })();
  `;

  return renderLayout({
    site,
    monetization,
    title,
    description: `Live searchable pricing table of ${filtered.length} AI models updated daily from official API metadata.`,
    canonicalPath: providerFilter ? `/models/${providerFilter}/` : '/models/',
    activeNav: 'models',
    syncedAt: catalog.syncedAt,
    bodyHtml,
    extraScript,
  });
}

function buildMcpDirectoryPage(site, monetization, catalog) {
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Auto-Synced Daily • npm Registry &amp; n8n Templates</div>
      <h1>Open-Source MCP Servers &amp; Automation Templates Directory</h1>
      <p class="lead">Top ${catalog.mcpPackages.length} active Model Context Protocol (MCP) server packages ranked by live npm quality &amp; maintenance scores, plus ${catalog.n8nTemplates.length} trending n8n community workflows.</p>
    </section>

    <div class="card mb-2">
      <label class="field" style="max-width:420px;">Filter MCP Servers <input id="mcpSearch" type="text" placeholder="Search by package name or capability..." /></label>
    </div>

    <div class="grid-2" id="mcpGrid">
      ${catalog.mcpPackages
        .map(
          (pkg) => `<article class="card" data-q="${escapeHtml((pkg.name + ' ' + pkg.description).toLowerCase())}">
        <div class="flex-row" style="justify-content:space-between;">
          <strong class="mono">${escapeHtml(pkg.name)}</strong>
          <span class="pill pill-green">Score ${pkg.score}</span>
        </div>
        <p class="muted mt-1" style="font-size:0.88rem;">${escapeHtml(pkg.description)}</p>
        <div class="code-inline mt-1">${escapeHtml(pkg.installCmd)}</div>
        <div class="flex-row mt-2" style="font-size:0.84rem;">
          <span class="pill">v${escapeHtml(pkg.version)}</span>
          <a href="${escapeHtml(pkg.npmUrl)}" target="_blank" rel="noopener">npm →</a>
          ${pkg.repoUrl ? `<a href="${escapeHtml(pkg.repoUrl)}" target="_blank" rel="noopener">Source Repo →</a>` : ''}
        </div>
      </article>`
        )
        .join('')}
    </div>

    <h2>Trending Open-Source n8n Workflows</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Workflow Template</th><th>Key Nodes</th><th>Views</th><th>Link</th></tr>
        </thead>
        <tbody>
          ${catalog.n8nTemplates
            .map(
              (w) => `<tr>
            <td><strong>${escapeHtml(w.name)}</strong></td>
            <td class="muted" style="font-size:0.84rem;">${escapeHtml(w.nodes.join(', ') || `${w.nodeCount} nodes`)}</td>
            <td class="mono">${w.totalViews.toLocaleString('en-US')}</td>
            <td><a href="${escapeHtml(w.url)}" target="_blank" rel="noopener">View on n8n →</a></td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;">Want a Turnkey Self-Hosted n8n Server + Production Templates?</h3>
        <p>Skip Docker networking headaches. Get our $29 Production Starter Pack with auto-HTTPS, daily gzip-compressed PostgreSQL backups (14-day retention, scheduled via cron), and 3 importable operational workflows.</p>
      </div>
      <a class="btn btn-emerald" href="/packs/#n8n-production-starter-pack">Explore Starter Packs →</a>
    </div>
  `;

  const extraScript = `
    (function(){
      const inp = document.getElementById('mcpSearch');
      const cards = Array.from(document.querySelectorAll('#mcpGrid article'));
      inp.addEventListener('input', () => {
        const q = (inp.value || '').trim().toLowerCase();
        cards.forEach(c => { c.style.display = (!q || c.dataset.q.includes(q)) ? '' : 'none'; });
      });
    })();
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Verified MCP Server Directory & n8n Workflows (Auto-Updated)',
    description:
      'Live open-source Model Context Protocol (MCP) server directory synced daily from npm with one-click npx commands, maintenance scores, and trending n8n workflows.',
    canonicalPath: '/mcp-directory/',
    activeNav: 'mcp',
    syncedAt: catalog.syncedAt,
    bodyHtml,
    extraScript,
  });
}

export function buildPacksStorePage(site, monetization, catalog, releaseMeta = {}) {
  const manifestMap = releaseMeta.manifestMap || {};
  const snippets = releaseMeta.snippets || {};
  const bundlePricing = computeBundlePricing(monetization.products);
  const baseUrl = site.domain.replace(/\/$/, '');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${site.brandName} Starter Kits`,
    url: `${baseUrl}/packs/`,
    itemListElement: (monetization.products || []).map((p, idx) => {
      const cents = toUsdCents(p.priceUsd);
      const priceStr = cents !== null ? (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2)) : '';
      return {
        '@type': 'ListItem',
        position: idx + 1,
        item: {
          '@type': 'Product',
          name: p.name,
          sku: p.id,
          description: p.summary,
          url: `${baseUrl}/packs/#${p.slug}`,
          offers: {
            '@type': 'Offer',
            price: priceStr,
            priceCurrency: 'USD',
            availability: 'https://schema.org/InStock',
            url: p.checkoutUrl,
          },
        },
      };
    }),
  };

  const bodyHtml = `
    <section class="hero" style="margin-bottom:18px;">
      <div class="hero-badge">One-Time Purchase • Instant ZIP Download • 14-Day Refund</div>
      <h1>Choose the tools you need to run your automation stack</h1>
      <p class="lead">Deploy n8n, manage AI API spending, or get both kits in one purchase. One-time purchase. Local taxes may apply at checkout.</p>
    </section>

    <section class="grid-3" aria-label="Starter kit pricing options">
      ${monetization.products
        .map((p) => {
          const act = getProductActionHref(site, p);
          const priceText = formatProductPrice(p);
          const isFeatured = p.id === bundlePricing.bundleId;
          const badgeText = isFeatured && !bundlePricing.hasValidSavings ? '' : p.badge || '';
          const pkgInfo = manifestMap[p.slug] || null;
          const preview = snippets[p.slug] || null;
          const showShortSubtitle = p.shortTitle && p.shortTitle !== p.name;

          return `<article class="card ${isFeatured ? 'card-featured' : ''}" id="${escapeHtml(p.slug)}" style="display:flex;flex-direction:column;justify-content:space-between;">
        <div>
          <div class="flex-row" style="justify-content:space-between;align-items:center;">
            ${badgeText ? `<span class="pill ${isFeatured ? 'pill-dark' : 'pill-green'}">${escapeHtml(badgeText)}</span>` : '<span></span>'}
            <span class="muted mono" style="font-size:0.75rem;">USD · One-time</span>
          </div>
          <h2 style="margin:10px 0 4px;font-size:1.12rem;line-height:1.28;">${escapeHtml(p.name)}</h2>
          ${showShortSubtitle ? `<div class="muted" style="font-size:0.8rem;font-weight:600;margin-bottom:6px;">${escapeHtml(p.shortTitle)}</div>` : ''}
          <div class="price-stack">
            <div><span class="price-main">${escapeHtml(priceText)}</span><span class="price-term">· One-time purchase</span></div>
            ${
              isFeatured && bundlePricing.hasValidSavings
                ? `<div class="price-meta">${escapeHtml(bundlePricing.separateTotalText)} separately · Save ${escapeHtml(bundlePricing.savingsText)}</div>`
                : ''
            }
            ${
              isFeatured && bundlePricing.hasValidDelta
                ? `<div class="price-delta">Get both kits and two bonus tools for ${escapeHtml(bundlePricing.deltaVsReferenceText)} more than the n8n pack.</div>`
                : ''
            }
          </div>
          <p class="muted" style="font-size:0.88rem;margin:6px 0 10px;">${escapeHtml(p.summary)}</p>
          <ul style="padding-left:18px;font-size:0.85rem;margin:0 0 14px;">
            ${p.highlights.slice(0, 3).map((h) => `<li style="margin-bottom:5px;">${escapeHtml(h)}</li>`).join('')}
          </ul>
        </div>

        <div>
          <a class="btn ${isFeatured ? 'btn-emerald' : 'btn-primary'}" style="width:100%;" href="${escapeHtml(act.href)}" data-product="${escapeHtml(p.id)}" data-channel="creem" ${act.isLiveCheckout ? 'target="_blank" rel="noopener sponsored"' : ''}>${escapeHtml(act.label)}</a>
          ${
            p.fallbackCheckoutUrl
              ? `<a class="btn btn-outline mt-1" style="width:100%;font-size:0.82rem;padding:7px 11px;" href="${escapeHtml(p.fallbackCheckoutUrl)}" data-product="${escapeHtml(p.id)}" data-channel="gumroad" target="_blank" rel="noopener sponsored">Or checkout via Gumroad (PayPal / Card)</a>`
              : ''
          }
          <p class="muted mt-1" style="font-size:0.75rem;text-align:center;margin-bottom:10px;">One-time purchase. Local taxes may apply at checkout. <a href="/refund-policy/">14-day refund</a> • <a href="/terms/">Commercial license</a>.</p>

          ${
            Array.isArray(p.includedFiles) && p.includedFiles.length
              ? `<details class="formula-box" style="margin-top:8px;">
              <summary>Included files &amp; local build SHA-256 (${p.includedFiles.length} items${pkgInfo ? ` · ${(pkgInfo.bytes / 1024).toFixed(1)} KB` : ''})</summary>
              <div class="mono wrap-anywhere" style="font-size:0.75rem;line-height:1.55;color:var(--muted);margin-top:8px;">
                <div style="margin-bottom:4px;"><strong>Archive:</strong> ${escapeHtml(p.releaseFile)}</div>
                ${p.includedFiles.map((f) => `<div>• ${escapeHtml(f)}</div>`).join('')}
                ${pkgInfo?.sha256 ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border);font-size:0.72rem;">SHA-256: <code class="wrap-anywhere">${escapeHtml(pkgInfo.sha256)}</code></div>` : ''}
              </div>
            </details>`
              : ''
          }
          ${
            preview
              ? `<details class="formula-box" style="margin-top:8px;">
              <summary>${escapeHtml(preview.label)}</summary>
              <div class="formula-code" style="font-size:0.72rem;white-space:pre;">${escapeHtml(preview.code)}</div>
            </details>`
              : ''
          }
        </div>
      </article>`;
        })
        .join('')}
    </section>

    <h2>AI Credit Monitor (Inside n8n Pack) vs AI Spend Guard &amp; Smart Router ($19 Kit)</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Buyer Question</th>
            <th>AI Credit Monitor (Included in $29 n8n Pack)</th>
            <th>AI Spend Guard &amp; Smart Router ($19 Standalone / in $39 Bundle)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>When does it run?</strong></td>
            <td>Checks your OpenRouter credit balance every 6 hours by default (scheduled n8n workflow).</td>
            <td>Runs inline on every API request routed through the Cloudflare Worker.</td>
          </tr>
          <tr>
            <td><strong>Can it switch to a cheaper model?</strong></td>
            <td>No — sends a low-balance webhook alert only.</td>
            <td>Yes — tries to switch to your fallback model once recorded daily spend reaches 80% of your budget (configurable).</td>
          </tr>
          <tr>
            <td><strong>Can it reject further requests?</strong></td>
            <td>No — alerts arrive after polling detects low balance.</td>
            <td>Yes — returns HTTP <code>429</code> and fires a webhook alert once recorded daily spend reaches your limit.</td>
          </tr>
        </tbody>
      </table>
    </div>

    <details class="formula-box">
      <summary>Illustrative example: How request-level model downgrade works (example only, not a production case study)</summary>
      <div class="formula-code"># Illustrative example with DAILY_CAP_USD=10, SOFT_CAP_RATIO=0.80, FALLBACK_MODEL=deepseek/deepseek-v4.1-flash
1) Recorded spend = $4.20 (&lt; $8.00)  -> Routed to requested primary model  (X-CostGuard-Downgraded: false)
2) Recorded spend = $8.15 (&gt;= $8.00) -> Routed to fallback budget model    (X-CostGuard-Downgraded: true)
3) Recorded spend = $10.05 (&gt;= $10)  -> Subsequent requests rejected HTTP 429 + webhook alert</div>
      <p style="margin:6px 0 0;"><strong>Important:</strong> Concurrent or streaming requests can exceed the budget before recorded spend updates. Keep provider-side limits enabled. Verify <code>BUDGET_KV</code> is bound and check <code>/health</code> after deploy (if unbound, the Worker fails open).</p>
    </details>

    <section class="grid-3 mt-2" aria-label="Verify before you buy">
      <div class="stat-box">
        <div class="stat-label">1. Run Our Free Samples First</div>
        <p class="muted" style="margin:6px 0 0;font-size:0.84rem;">Test before spending a dollar: download our <a href="/templates/multi-provider-ai-cost-guard/">free 18-node n8n Spend Guard JSON</a>, inspect the <a href="https://github.com/leozhou8966-tech/n8n-docker-caddy-starter" target="_blank" rel="noopener">free MIT Docker starter</a>, and check <a href="https://github.com/leozhou8966-tech/llm-api-pricing-live/commits/main" target="_blank" rel="noopener">daily GitHub commits</a>.</p>
      </div>
      <div class="stat-box">
        <div class="stat-label">2. Protected MoR Checkout</div>
        <p class="muted" style="margin:6px 0 0;font-size:0.84rem;">Checkout runs on <strong>Creem</strong> or <strong>Gumroad</strong> (Merchants of Record). Your card or PayPal details never touch our servers. One-time purchase. Local taxes may apply at checkout.</p>
      </div>
      <div class="stat-box">
        <div class="stat-label">3. Real Engineer Behind It</div>
        <p class="muted" style="margin:6px 0 0;font-size:0.84rem;">Maintained by <a href="/about/">Leo Zhou</a> (<a href="https://github.com/leozhou8966-tech" target="_blank" rel="noopener">GitHub</a> · <a href="https://dev.to/costopslab" target="_blank" rel="noopener">DEV.to</a>). Questions before buying? Email <a href="mailto:${escapeHtml(site.contactEmail)}">${escapeHtml(site.contactEmail)}</a> first.</p>
      </div>
    </section>

    <div class="card mt-2">
      <h2 style="margin-top:0;font-size:1.15rem;">Backup Scope, Tested Environment, Technical Boundaries &amp; Self-Serve Support</h2>
      <div class="grid-2" style="margin-top:10px;">
        <div>
          <div class="stat-label">Backup Scope &amp; Verified Stack</div>
          <ul style="margin:6px 0 0;padding-left:18px;color:var(--muted);font-size:0.86rem;">
            <li><strong>PostgreSQL Backup Script ($29 Pack):</strong> Includes a PostgreSQL backup script with gzip compression and 14-day retention. Configure the included cron schedule for daily backups. Backup files are not encrypted by the script. It handles local database dumps with gzip/SHA-256 verification — not full-server imaging, off-site replication, or complete disaster recovery.</li>
            <li><strong>Verified Stack:</strong> Ubuntu 22.04 / 24.04 LTS (x86_64 &amp; ARM64), Docker Engine 26+, Docker Compose v2.27+, PostgreSQL 16-alpine, Caddy 2.8+, n8n 1.40+ (<code>psql</code> restore &amp; rollback steps included in <code>README.md</code>).</li>
          </ul>
        </div>
        <div>
          <div class="stat-label">Cost Guard Limits &amp; Support Policy</div>
          <ul style="margin:6px 0 0;padding-left:18px;color:var(--muted);font-size:0.86rem;">
            <li><strong>Spend Guard Boundary ($19 Kit):</strong> Concurrent or streaming requests can exceed the budget before recorded spend updates. Keep provider-side limits enabled. Make sure <code>BUDGET_KV</code> is bound and verify <code>/health</code> counters. Cloudflare Workers / KV free-tier eligibility depends on your request volume and Cloudflare plan rules.</li>
            <li><strong>License &amp; Support:</strong> Single-seat commercial license covers unlimited internal and client deployments (reselling raw ZIPs is prohibited). Self-serve digital download — no custom server installation or 1-on-1 calls. Async email support at <a href="mailto:${escapeHtml(site.contactEmail)}">${escapeHtml(site.contactEmail)}</a> within <strong>2–3 business days</strong>.</li>
          </ul>
        </div>
      </div>
    </div>

    <div class="honest-box">
      <h3 style="margin:0 0 6px;">When you do NOT need to buy any of these packs</h3>
      <ul style="margin:0;padding-left:18px;color:var(--muted);font-size:0.88rem;">
        <li><strong>Under ~1,000–2,500 workflow runs/month?</strong> Stay on Make.com's free/Core plan or n8n Cloud Starter — managing a Linux VPS is usually not worth it yet.</li>
        <li><strong>Only need a bare Docker Compose + Caddy setup or a polling alert workflow?</strong> Grab our <a href="https://github.com/leozhou8966-tech/n8n-docker-caddy-starter" target="_blank" rel="noopener">free MIT lite repo</a> and <a href="/templates/multi-provider-ai-cost-guard/">free 18-node n8n Spend Guard JSON</a> — zero paywall.</li>
        <li><strong>Already have Postgres backup cron + request-level spend guards running?</strong> You don't need a starter kit.</li>
      </ul>
    </div>

    <section class="card mt-2" id="setup-assistance" aria-label="Setup assistance inquiry">
      <div class="flex-row" style="justify-content:space-between;align-items:center;gap:16px;">
        <div style="max-width:680px;">
          <span class="pill">Inquiry Only • No Upfront Checkout</span>
          <h3 class="mt-1">Need Hands-On Setup Assistance?</h3>
          <p class="muted" style="margin:0;font-size:0.88rem;">All packs above are self-serve digital downloads. If your team prefers guided VPS/n8n setup or an AI cost architecture review, send a brief email with your target VPS provider, approximate monthly workflow runs, and stack. We review fit and scope over email first — no upfront payment and no guaranteed turnaround window until scope is confirmed.</p>
        </div>
        <div class="flex-row">
          <a class="btn btn-outline" href="mailto:${escapeHtml(site.contactEmail)}?subject=${encodeURIComponent('Setup Assistance Inquiry — CostOpsLab')}&amp;body=${encodeURIComponent('Hi Leo,\n\nI would like to inquire about setup assistance.\n- Current stack / VPS provider:\n- Approximate monthly workflow runs:\n- What I need help with:\n')}" data-evt="setup_inquiry_clicked">Request Setup Assistance →</a>
        </div>
      </div>
    </section>

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;">Just want the free price-drop alerts?</h3>
        <p>Subscribe free on Gumroad for occasional notes when OpenAI, Anthropic, Google, or DeepSeek make major API price cuts — or watch our open-source CSV repo on GitHub.</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="https://costopslab.gumroad.com/subscribe" target="_blank" rel="noopener">Subscribe Free →</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="https://github.com/leozhou8966-tech/llm-api-pricing-live" target="_blank" rel="noopener">Open-Source Pricing CSV</a>
      </div>
    </div>

    <h2>Frequently Asked Questions</h2>
    <div class="grid-2">
      <div class="card">
        <h3>How does delivery work?</h3>
        <p class="muted" style="margin:0;font-size:0.9rem;">After checkout on Creem or Gumroad, you receive your ZIP archive download, SHA-256 checksum, and commercial license key. If delivery is delayed, email support@costopslab.com with your order ID.</p>
      </div>
      <div class="card">
        <h3>Can I use these templates for client work?</h3>
        <p class="muted" style="margin:0;font-size:0.9rem;">Yes. Each pack includes a single-seat commercial license covering unlimited internal and client deployments (reselling the raw template bundle as a competing product is prohibited). <a href="/terms/">Read full terms</a> or <a href="/refund-policy/">14-day refund policy</a>.</p>
      </div>
    </div>
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Production n8n & AI Automation Starter Kits ($19–$39)',
    description:
      'One-time purchase starter kits: Self-Hosted n8n Production Starter Pack ($29), AI API Cost Guard & Multi-Model Router Kit ($19), or both kits bundled ($39). Local taxes may apply at checkout.',
    canonicalPath: '/packs/',
    activeNav: 'packs',
    syncedAt: catalog.syncedAt,
    jsonLd,
    bodyHtml,
  });
}

async function main() {
  const site = JSON.parse(await fs.readFile(path.join(ROOT, 'config/site.json'), 'utf8'));
  const monetization = JSON.parse(
    await fs.readFile(path.join(ROOT, 'config/monetization.json'), 'utf8')
  );
  const catalog = JSON.parse(await fs.readFile(path.join(ROOT, 'data/catalog.json'), 'utf8'));
  const annotated = annotateModelAnomalies(catalog.models);
  catalog.models = annotated.models;
  catalog.stats = { ...catalog.stats, suspectModels: annotated.suspectCount };
  const platformsData = JSON.parse(
    await fs.readFile(path.join(ROOT, 'data/platforms.json'), 'utf8')
  );
  let priceIndexHistory = [];
  try {
    priceIndexHistory = JSON.parse(
      await fs.readFile(path.join(ROOT, 'data/price-index-history.json'), 'utf8')
    );
  } catch {
    priceIndexHistory = [];
  }
  let priceChangelog = null;
  try {
    priceChangelog = JSON.parse(
      await fs.readFile(path.join(ROOT, 'data/price-changelog.json'), 'utf8')
    );
  } catch {
    priceChangelog = null;
  }

  // Load real release manifest & verbatim code excerpts for transparent "verify before you buy" previews
  const manifestMap = {};
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'releases/manifest.json'), 'utf8'));
    for (const pkg of manifest.packages || []) manifestMap[pkg.id] = pkg;
  } catch {
    // Optional manifest on first build
  }
  const readExcerpt = async (relPath, maxLines) => {
    try {
      const txt = await fs.readFile(path.join(ROOT, relPath), 'utf8');
      return txt.split('\n').slice(0, maxLines).join('\n');
    } catch {
      return '';
    }
  };
  const n8nBackupSnippet = await readExcerpt('products/n8n-production-starter-pack/scripts/backup-n8n.sh', 18);
  const costGuardSnippet = await readExcerpt('products/ai-cost-guard-kit/src/cost-guard-worker.js', 21);
  const releaseMeta = {
    manifestMap,
    snippets: {
      'n8n-production-starter-pack': n8nBackupSnippet
        ? { label: 'Preview real script inside ZIP (backup-n8n.sh)', code: n8nBackupSnippet }
        : null,
      'ai-cost-guard-kit': costGuardSnippet
        ? { label: 'Preview real Worker inside ZIP (cost-guard-worker.js)', code: costGuardSnippet }
        : null,
      'solo-ops-automation-bundle': {
        label: 'Preview bundle folder structure inside ZIP',
        code: [
          '# Includes both standalone kits plus two brand-neutral bonus tools (each with README + local test):',
          '1) 01-n8n-production-starter-pack/  (Hardened Docker Compose, Postgres 16, Caddy 2, backup-n8n.sh, 3 n8n JSONs)',
          '2) 02-ai-cost-guard-kit/            (Cloudflare Worker spend guard, 30+ rates, deduped alerts, test-local.mjs)',
          '3) 03-webhook-fulfillment-worker/   (Standalone Creem/Lemon Squeezy/Gumroad Worker, wrangler.toml, README, test-local.mjs)',
          '4) 04-anomaly-sentinel/             (Standalone uptime/latency/JSON health sentinel, config.example.json, README, test-local.mjs)',
        ].join('\n'),
      },
    },
  };

  await fs.rm(DIST, { recursive: true, force: true });
  await fs.mkdir(DIST, { recursive: true });

  const flagshipModels = selectFlagshipModelsForComparisons(catalog.models);
  const pairs = generateComparisonPairs(flagshipModels, site.seo.maxComparisonPairs || 66);
  const topSingleModels = selectTopIndividualModels(catalog.models, 100);
  const singleModelSlugs = new Set(topSingleModels.map((m) => m.slug));

  // Static assets, favicons, live SVG badges, OG preview card (PNG + SVG), product cover PNGs & compact JSON data
  await writePage('assets/style.css', SITE_CSS.trim() + '\n');
  for (const iconFile of ['favicon.svg', 'favicon-32x32.png', 'apple-touch-icon.png']) {
    try {
      await fs.copyFile(path.join(ROOT, 'assets', iconFile), path.join(DIST, iconFile));
    } catch {
      // Optional icon asset
    }
  }
  try {
    await fs.mkdir(path.join(DIST, 'assets'), { recursive: true });
    await fs.copyFile(path.join(ROOT, 'assets', 'og-card.png'), path.join(DIST, 'assets', 'og-card.png'));
  } catch {
    // Optional PNG OG card
  }
  const coversSrcDir = path.join(ROOT, 'assets/covers');
  try {
    const coverFiles = (await fs.readdir(coversSrcDir)).filter((f) => /\.(png|jpg|jpeg|webp|svg)$/i.test(f));
    await fs.mkdir(path.join(DIST, 'assets/covers'), { recursive: true });
    for (const f of coverFiles) {
      await fs.copyFile(path.join(coversSrcDir, f), path.join(DIST, 'assets/covers', f));
    }
  } catch {
    // Optional covers directory
  }
  const badgeAssets = buildBadgesAndOgAssets(site, catalog);
  for (const [relPath, svgContent] of Object.entries(badgeAssets)) {
    await writePage(relPath, svgContent);
  }
  const compactModels = catalog.models.map((m) => {
    const row = {
      id: m.id,
      name: m.name,
      provider: m.provider,
      in: m.promptPer1M,
      out: m.completionPer1M,
      cache: m.cacheReadPer1M,
      cw: m.cacheWritePer1M ?? null,
      ctx: m.contextLength,
    };
    if (m.suspect) {
      row.suspect = true;
      row.suspectReasons = m.suspectReasons || [];
    }
    return row;
  });
  await writePage('data/models-compact.json', JSON.stringify(compactModels));
  await writePage('data/platforms.json', JSON.stringify(platformsData));
  await writePage('data/price-index-history.json', JSON.stringify(priceIndexHistory));
  if (priceChangelog) {
    await writePage('data/price-changelog.json', JSON.stringify(priceChangelog));
  }
  try {
    const v2Json = await fs.readFile(
      path.join(ROOT, 'n8n-community-templates/multi-provider-ai-cost-guard-v2.json'),
      'utf8'
    );
    await writePage('downloads/multi-provider-ai-cost-guard-v2.json', v2Json);
  } catch {
    // Optional download asset
  }
  await writePage(
    'data/health.json',
    JSON.stringify({
      status: 'ok',
      syncedAt: catalog.syncedAt,
      builtAt: new Date().toISOString(),
      totalModels: catalog.stats.totalModels,
      suspectModels: catalog.stats.suspectModels || 0,
      totalComparisons: pairs.length,
      totalSingleModelCalculators: topSingleModels.length,
      totalMcpPackages: catalog.stats.totalMcpPackages,
      priceIndexSnapshots: priceIndexHistory.length,
    })
  );

  // Core pages + true HTTP 404 page (disables Cloudflare Pages SPA fallback)
  await writePage('index.html', buildHomePage(site, monetization, catalog, flagshipModels, pairs));
  await writePage('404.html', buildNotFoundPage(site, monetization, catalog));
  await writePage(
    'calculators/ai-automation-profit/index.html',
    buildProfitCalculatorPage(site, monetization, catalog, flagshipModels)
  );
  await writePage(
    'calculators/automation-cost/index.html',
    buildAutomationCostPage(site, monetization, catalog, platformsData)
  );
  await writePage(
    'calculators/ai-voice-agent-cost/index.html',
    buildVoiceAgentCostPage(site, monetization, catalog, platformsData, flagshipModels)
  );
  await writePage(
    'templates/multi-provider-ai-cost-guard/index.html',
    buildFreeN8nTemplatePage(site, monetization, catalog)
  );
  await writePage(
    'models/index.html',
    buildModelsDirectoryPage(site, monetization, catalog, null, singleModelSlugs)
  );
  await writePage('mcp-directory/index.html', buildMcpDirectoryPage(site, monetization, catalog));
  await writePage('packs/index.html', buildPacksStorePage(site, monetization, catalog, releaseMeta));
  await writePage('badges/index.html', buildBadgesPage(site, monetization, catalog));

  // Mandatory compliance/trust pages (required for MoR & AdSense approval)
  await writePage('about/index.html', buildAboutPage(site, monetization, catalog));
  await writePage('privacy/index.html', buildPrivacyPage(site, monetization, catalog));
  await writePage('terms/index.html', buildTermsPage(site, monetization, catalog));
  await writePage('refund-policy/index.html', buildRefundPolicyPage(site, monetization, catalog));

  // High-intent evergreen live-data guides, hub page & price-change radar
  await writePage('guides/index.html', buildGuidesIndexPage(site, monetization, catalog));
  await writePage(
    'guides/llm-api-pricing-findings/index.html',
    buildPricingFindingsGuide(site, monetization, catalog, platformsData)
  );
  await writePage(
    'guides/cheapest-llm-apis-live-ranking/index.html',
    buildCheapestLlmsGuide(site, monetization, catalog)
  );
  await writePage(
    'guides/self-host-n8n-vs-zapier-make/index.html',
    buildSelfHostN8nGuide(site, monetization, catalog, platformsData)
  );
  await writePage(
    'guides/ai-api-spend-cap-playbook/index.html',
    buildSpendCapGuide(site, monetization, catalog)
  );
  await writePage(
    'price-changes/index.html',
    buildPriceChangesPage(site, monetization, catalog, priceIndexHistory)
  );

  const urls = [
    '/',
    '/calculators/ai-automation-profit/',
    '/calculators/automation-cost/',
    '/calculators/ai-voice-agent-cost/',
    '/templates/multi-provider-ai-cost-guard/',
    '/models/',
    '/mcp-directory/',
    '/packs/',
    '/badges/',
    '/guides/',
    '/guides/llm-api-pricing-findings/',
    '/guides/cheapest-llm-apis-live-ranking/',
    '/guides/self-host-n8n-vs-zapier-make/',
    '/guides/ai-api-spend-cap-playbook/',
    '/price-changes/',
    '/about/',
    '/privacy/',
    '/terms/',
    '/refund-policy/',
  ];

  // Top 15 provider pages
  for (const prov of catalog.providers.slice(0, 15)) {
    await writePage(
      `models/${prov.id}/index.html`,
      buildModelsDirectoryPage(site, monetization, catalog, prov.id, singleModelSlugs)
    );
    urls.push(`/models/${prov.id}/`);
  }

  // Top single-model interactive pricing calculator pages
  for (const model of topSingleModels) {
    await writePage(
      `pricing/${model.slug}/index.html`,
      buildSingleModelPage(site, monetization, catalog, model, topSingleModels, pairs)
    );
    urls.push(`/pricing/${model.slug}/`);
  }

  // Programmatic comparison pages
  for (const pair of pairs) {
    await writePage(
      `compare/${pair.slug}/index.html`,
      buildComparisonPage(site, monetization, catalog, pair, pairs, singleModelSlugs)
    );
    urls.push(`/compare/${pair.slug}/`);
  }

  // SEO & AI Search files: sitemap.xml, robots.txt, llms.txt, feed.xml, _headers, _redirects
  const baseUrl = site.domain.replace(/\/$/, '');
  const today = (catalog.syncedAt || new Date().toISOString()).slice(0, 10);

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${baseUrl}${u}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>${u === '/' ? '1.0' : u.startsWith('/calculators/') ? '0.9' : '0.7'}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;
  await writePage('sitemap.xml', sitemapXml);

  await writePage(
    'robots.txt',
    `User-agent: *\nAllow: /\n\nSitemap: ${baseUrl}/sitemap.xml\n`
  );

  // llms.txt for AI search engines (Perplexity, ChatGPT Search, Claude)
  const llmsTxt = `# ${site.brandName}
> ${site.tagline}
> Updated daily: ${catalog.syncedAt}

## Core Calculators & Directories
- [Live LLM API Cost Calculator](${baseUrl}/): Real-time token pricing across ${catalog.stats.totalModels} models.
- [AI Automation Profit & Client Retainer Margin Calculator](${baseUrl}/calculators/ai-automation-profit/): Stress-test monthly client retainer margins across LLM calls, retry loops, 2x–5x volume spikes, and VPS/labor overhead.
- [Free 18-Node n8n Multi-Provider AI Cost Guard Workflow](${baseUrl}/templates/multi-provider-ai-cost-guard/): Importable n8n JSON polling OpenRouter, OpenAI, and Anthropic billing hourly with Slack/Telegram alerts.
- [Engineering Guides Hub](${baseUrl}/guides/): Live pricing studies, cheapest model rankings, and self-hosting playbooks.
- [5 Counter-Intuitive LLM API Pricing Findings](${baseUrl}/guides/llm-api-pricing-findings/): Auto-updated data study across ${catalog.stats.totalModels} models (price spread, output multipliers, cache discounts, 1M-context costs).
- [Zapier vs Make vs n8n Cost Calculator](${baseUrl}/calculators/automation-cost/): Multi-step workflow TCO benchmark and self-hosting savings.
- [AI Voice Agent Cost Estimator](${baseUrl}/calculators/ai-voice-agent-cost/): End-to-end per-minute cost combining TTS, STT, telephony, and LLM rates.
- [Daily Price Change Radar & AI API Price Index](${baseUrl}/price-changes/): Daily model price drops, new launches, and historical standardized workload index.
- [${catalog.stats.totalModels} LLM Pricing Table](${baseUrl}/models/): Structured input, output, and prompt cache token rates.
- [Production Automation Starter Packs](${baseUrl}/packs/): Hardened self-hosted n8n Docker configs and AI spend circuit-breaker Cloudflare Workers ($19–$39).
- [Embeddable Live Pricing SVG Badges](${baseUrl}/badges/): Auto-updated shields for GitHub READMEs.
- [Full Structured AI Reference (llms-full.txt)](${baseUrl}/llms-full.txt): Complete Markdown pricing tables for Top ${topSingleModels.length} models, TCO benchmarks, and comparisons.

## Top Live Model Comparisons
${pairs
  .slice(0, 20)
  .map(
    (p) =>
      `- [${p.a.name} vs ${p.b.name}](${baseUrl}/compare/${p.slug}/): $${p.a.promptPer1M}/$${p.a.completionPer1M} vs $${p.b.promptPer1M}/$${p.b.completionPer1M} per 1M tokens`
  )
  .join('\n')}
`;
  await writePage('llms.txt', llmsTxt);
  await writePage(
    'llms-full.txt',
    buildLlmsFullTxt(site, catalog, platformsData, topSingleModels, pairs)
  );

  const feedXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeHtml(site.brandName)} Live Pricing &amp; Tool Updates</title>
    <link>${baseUrl}/</link>
    <description>${escapeHtml(site.tagline)}</description>
    <lastBuildDate>${new Date(catalog.syncedAt).toUTCString()}</lastBuildDate>
    <item>
      <title>I Analyzed ${catalog.stats.totalModels} LLM API Prices — 5 Counter-Intuitive Findings</title>
      <link>${baseUrl}/guides/llm-api-pricing-findings/</link>
      <guid>${baseUrl}/guides/llm-api-pricing-findings/</guid>
      <pubDate>${new Date(catalog.syncedAt).toUTCString()}</pubDate>
      <description>Live data report across ${catalog.stats.totalModels} LLM APIs updated daily: price spread, output-to-input multipliers, prompt cache discounts, and 1M-context token rates.</description>
    </item>
    ${pairs
      .slice(0, 15)
      .map(
        (p) => `    <item>
      <title>${escapeHtml(p.a.name)} vs ${escapeHtml(p.b.name)} API Cost Comparison</title>
      <link>${baseUrl}/compare/${escapeHtml(p.slug)}/</link>
      <guid>${baseUrl}/compare/${escapeHtml(p.slug)}/</guid>
      <pubDate>${new Date(catalog.syncedAt).toUTCString()}</pubDate>
      <description>${escapeHtml(p.a.name)} ($${p.a.promptPer1M}/$${p.a.completionPer1M}) vs ${escapeHtml(p.b.name)} ($${p.b.promptPer1M}/$${p.b.completionPer1M}) per 1M tokens.</description>
    </item>`
      )
      .join('\n')}
  </channel>
</rss>
`;
  await writePage('feed.xml', feedXml);

  // Cloudflare Pages permanent redirects for renamed evergreen URLs
  await writePage(
    '_redirects',
    `/guides/470-llm-api-pricing-findings /guides/llm-api-pricing-findings/ 301
/guides/470-llm-api-pricing-findings/ /guides/llm-api-pricing-findings/ 301
`
  );

  // Cloudflare Pages security & caching headers
  await writePage(
    '_headers',
    `/*
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin

/assets/*
  Cache-Control: public, max-age=604800, immutable

/data/*
  Cache-Control: public, max-age=3600

/badges/*
  Cache-Control: public, max-age=3600

/downloads/*
  Cache-Control: public, max-age=3600
  Content-Type: application/json; charset=utf-8
`
  );

  // IndexNow verification file if configured
  if (site.indexNowKey) {
    await writePage(`${site.indexNowKey}.txt`, site.indexNowKey);
  }

  console.log(
    `[build] Generated ${urls.length} HTML pages (${topSingleModels.length} single-model calculators, ${pairs.length} comparisons, ${Math.min(15, catalog.providers.length)} provider hubs) + badges + og-card + llms-full.txt + sitemap.xml -> dist/`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[build] Error:', err);
    process.exit(1);
  });
}
