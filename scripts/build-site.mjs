import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateLlmMonthlyCost,
  calculatePlatformTierCost,
  calculateVoiceAgentMonthlyCost,
  formatUsd,
  roundMoney,
} from '../lib/pricing.mjs';
import { SITE_CSS, escapeHtml, renderLayout } from '../lib/templates.mjs';
import {
  buildAboutPage,
  buildCheapestLlmsGuide,
  buildPriceChangesPage,
  buildPrivacyPage,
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
    const candidates = models
      .filter((m) => {
        if (m.provider !== provider || m.isFree) return false;
        if (m.id.includes(':')) return false;
        const low = m.id.toLowerCase();
        if (/(guard|embed|moderation|tts|whisper|dall-e|image|audio|-\d{4}$)/.test(low)) {
          return false;
        }
        return m.promptPer1M > 0 && m.completionPer1M > 0;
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

function getProductActionHref(site, product) {
  const url = String(product.checkoutUrl || '').trim();
  if (url && !url.includes('YOUR_') && /^https?:\/\//i.test(url)) {
    return { href: url, isLiveCheckout: true, label: `Instant Download — $${product.priceUsd}` };
  }
  const subj = encodeURIComponent(`Purchase Request: ${product.name} ($${product.priceUsd})`);
  const body = encodeURIComponent(
    `Hi ${site.brandName} team,\n\nPlease send me the checkout link for ${product.name} ($${product.priceUsd}).`
  );
  return {
    href: `mailto:${site.contactEmail}?subject=${subj}&body=${body}`,
    isLiveCheckout: false,
    label: `Get Pack — $${product.priceUsd} (Direct Checkout)`,
  };
}

function renderProductCardsHtml(site, monetization, compact = false) {
  const items = compact ? monetization.products.slice(0, 2) : monetization.products;
  return `<div class="${compact ? 'grid-2' : 'grid-3'}">
    ${items
      .map((p) => {
        const act = getProductActionHref(site, p);
        return `
      <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;">
        <div>
          <div class="flex-row" style="justify-content:space-between;">
            <span class="pill pill-green">${escapeHtml(p.badge)}</span>
            <span class="mono"><strong>$${p.priceUsd}</strong> <span class="muted" style="text-decoration:line-through;font-size:0.84rem;">$${p.compareAtUsd}</span></span>
          </div>
          <h3 class="mt-1">${escapeHtml(p.name)}</h3>
          <p class="muted" style="font-size:0.9rem;">${escapeHtml(p.summary)}</p>
          <ul style="padding-left:18px;font-size:0.86rem;color:var(--muted);margin:12px 0 18px;">
            ${p.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
          </ul>
        </div>
        <div class="flex-row">
          <a class="btn btn-primary" href="${escapeHtml(act.href)}" ${act.isLiveCheckout ? 'target="_blank" rel="noopener sponsored"' : ''}>${escapeHtml(act.label)}</a>
          <a class="btn btn-outline" href="/packs/#${escapeHtml(p.slug)}">Inspect Files</a>
        </div>
      </div>`;
      })
      .join('')}
  </div>`;
}

function buildHomePage(site, monetization, catalog, flagshipModels, pairs) {
  const defaultA = flagshipModels[0] || catalog.models[0];
  const defaultB =
    flagshipModels.find(
      (m) => m.provider !== defaultA.provider && m.blendedPer1M < defaultA.blendedPer1M * 0.4
    ) ||
    flagshipModels.find((m) => m.provider !== defaultA.provider) ||
    catalog.models[1];
  const sampleUsage = { requestsPerDay: 2000, inputTokens: 1200, outputTokens: 450, cacheHitRate: 0.25 };
  const costA = calculateLlmMonthlyCost(defaultA, sampleUsage);
  const costB = calculateLlmMonthlyCost(defaultB, sampleUsage);

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Live Synced Daily • ${catalog.stats.totalModels} LLM Models • ${catalog.stats.totalMcpPackages} MCP Servers</div>
      <h1>AI API &amp; Workflow Automation Cost Calculator</h1>
      <p class="lead">Compare live per-token pricing across ${catalog.stats.totalModels} models, benchmark Zapier vs Make vs Self-Hosted n8n bills, and deploy production-ready automation packs in minutes.</p>
    </section>

    <section class="card" aria-label="Interactive LLM API Cost Calculator">
      <div class="flex-row" style="justify-content:space-between;margin-bottom:14px;">
        <h2 style="margin:0;">Interactive LLM API Cost Calculator</h2>
        <span class="pill">Includes Prompt Cache Savings</span>
      </div>
      <div class="controls-grid">
        <label class="field">
          Model A (Primary)
          <select id="modelA"></select>
        </label>
        <label class="field">
          Model B (Alternative)
          <select id="modelB"></select>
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
          <input id="cacheRate" type="range" min="0" max="90" step="5" value="25" />
        </label>
      </div>

      <div class="grid-3">
        <div class="stat-box" id="boxA">
          <div class="stat-label" id="labelA">${escapeHtml(defaultA.name)}</div>
          <div class="stat-value" id="monthlyA">${formatUsd(costA.monthlyUsd)}/mo</div>
          <div class="stat-sub" id="subA">Annual: ${formatUsd(costA.annualUsd)} • In $${defaultA.promptPer1M}/1M • Out $${defaultA.completionPer1M}/1M</div>
        </div>
        <div class="stat-box" id="boxB">
          <div class="stat-label" id="labelB">${escapeHtml(defaultB.name)}</div>
          <div class="stat-value" id="monthlyB">${formatUsd(costB.monthlyUsd)}/mo</div>
          <div class="stat-sub" id="subB">Annual: ${formatUsd(costB.annualUsd)} • In $${defaultB.promptPer1M}/1M • Out $${defaultB.completionPer1M}/1M</div>
        </div>
        <div class="stat-box highlight-winner">
          <div class="stat-label">Estimated Annual Savings</div>
          <div class="stat-value" id="savingsVal">${formatUsd(Math.abs(costA.annualUsd - costB.annualUsd))}/yr</div>
          <div class="stat-sub" id="savingsSub">Switch &amp; enforce hard spend caps automatically.</div>
        </div>
      </div>

      <div class="flex-row mt-2">
        <a class="btn btn-primary" href="/calculators/automation-cost/">Calculate Zapier vs Make vs n8n Bill →</a>
        <a class="btn btn-outline" href="/models/">Browse All ${catalog.stats.totalModels} Live Models</a>
        <a class="btn btn-emerald" href="/packs/#ai-cost-guard-kit">Cap API Bills Automatically ($19 Kit)</a>
      </div>
    </section>

    <h2>Specialized Cost Calculators &amp; Live Directories</h2>
    <div class="grid-3">
      <div class="card">
        <span class="pill pill-green">Highest ROI</span>
        <h3 class="mt-1"><a href="/calculators/automation-cost/">Zapier vs Make vs n8n Calculator</a></h3>
        <p class="muted" style="font-size:0.9rem;">See how multi-step workflows inflate Zapier/Make bills and calculate exact annual savings from self-hosting n8n on a $6 VPS.</p>
      </div>
      <div class="card">
        <span class="pill">Voice AI</span>
        <h3 class="mt-1"><a href="/calculators/ai-voice-agent-cost/">AI Voice Agent Cost Estimator</a></h3>
        <p class="muted" style="font-size:0.9rem;">Model end-to-end per-minute costs combining ElevenLabs TTS, speech-to-text, telephony, and live LLM inference rates.</p>
      </div>
      <div class="card">
        <span class="pill">Auto-Updated Daily</span>
        <h3 class="mt-1"><a href="/mcp-directory/">Verified MCP Server Directory</a></h3>
        <p class="muted" style="font-size:0.9rem;">Top ${catalog.stats.totalMcpPackages} open-source Model Context Protocol packages synced daily from npm with quality scores and one-click npx commands.</p>
      </div>
    </div>

    <h2>Popular Cross-Provider Model Comparisons</h2>
    <div class="link-list">
      ${pairs
        .slice(0, 24)
        .map(
          (p) =>
            `<a class="link-chip" href="/compare/${escapeHtml(p.slug)}/">${escapeHtml(p.a.name)} vs ${escapeHtml(p.b.name)}</a>`
        )
        .join('')}
    </div>

    <h2>Ready-to-Deploy Automation Starter Packs</h2>
    ${renderProductCardsHtml(site, monetization, true)}

    <h2>Live Benchmarks &amp; Engineering Playbooks</h2>
    <div class="grid-3">
      <div class="card">
        <span class="pill pill-green">Auto-Updated Daily</span>
        <h3 class="mt-1"><a href="/guides/cheapest-llm-apis-live-ranking/">Cheapest LLM APIs Live Ranking</a></h3>
        <p class="muted" style="font-size:0.9rem;">Top 25 lowest-cost production models, best prompt-caching discounts, and largest context windows scanned daily.</p>
      </div>
      <div class="card">
        <span class="pill">Break-Even Math</span>
        <h3 class="mt-1"><a href="/guides/self-host-n8n-vs-zapier-make/">Self-Hosted n8n vs Zapier &amp; Make</a></h3>
        <p class="muted" style="font-size:0.9rem;">Exact monthly break-even thresholds and production migration checklist from per-task billing to a $6 VPS.</p>
      </div>
      <div class="card">
        <span class="pill">Cost Safety</span>
        <h3 class="mt-1"><a href="/guides/ai-api-spend-cap-playbook/">Prevent $500 Overnight AI Bills</a></h3>
        <p class="muted" style="font-size:0.9rem;">3-layer Cloudflare Worker architecture for hard daily USD caps, budget model fallback, and silent alerts.</p>
      </div>
    </div>

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;font-size:1.2rem;">Paying $100+/mo for Zapier or Make?</h3>
        <p>Move your high-volume workflows to self-hosted n8n on a $6 VPS in 20 minutes with hardened Docker Compose, auto-SSL, encrypted backups, and 3 pre-built JSON workflows.</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="/packs/#n8n-production-starter-pack">Get Starter Pack ($29)</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="${escapeHtml(monetization.affiliates.vps_hetzner.url)}" target="_blank" rel="noopener sponsored">${escapeHtml(monetization.affiliates.vps_hetzner.cta)}</a>
      </div>
    </div>
  `;

  const extraScript = `
    (async function(){
      const res = await fetch('/data/models-compact.json');
      const models = await res.json();
      const selA = document.getElementById('modelA');
      const selB = document.getElementById('modelB');
      for (const m of models) {
        const label = m.name + ' ($' + m.in + ' / $' + m.out + ' per 1M)';
        selA.add(new Option(label, m.id));
        selB.add(new Option(label, m.id));
      }
      selA.value = ${JSON.stringify(defaultA.id)};
      selB.value = ${JSON.stringify(defaultB.id)};
      const byId = new Map(models.map(m => [m.id, m]));
      function fmt(n){ return '$' + Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
      function calc(m, req, inT, outT, cache){
        const mr = req * 30;
        const totIn = mr * inT;
        const totOut = mr * outT;
        const cRate = (m.cache !== null && m.cache !== undefined) ? m.cache : m.in;
        const inCost = ((totIn * (1 - cache)) / 1e6) * m.in + ((totIn * cache) / 1e6) * cRate;
        const outCost = (totOut / 1e6) * m.out;
        return inCost + outCost;
      }
      function update(){
        const mA = byId.get(selA.value) || models[0];
        const mB = byId.get(selB.value) || models[1];
        const req = Math.max(1, Number(document.getElementById('reqDay').value || 0));
        const inT = Math.max(1, Number(document.getElementById('inTok').value || 0));
        const outT = Math.max(1, Number(document.getElementById('outTok').value || 0));
        const cachePct = Number(document.getElementById('cacheRate').value || 0);
        document.getElementById('cacheLabel').textContent = cachePct + '%';
        const cA = calc(mA, req, inT, outT, cachePct / 100);
        const cB = calc(mB, req, inT, outT, cachePct / 100);
        document.getElementById('labelA').textContent = mA.name;
        document.getElementById('monthlyA').textContent = fmt(cA) + '/mo';
        document.getElementById('subA').textContent = 'Annual: ' + fmt(cA*12) + ' • In $' + mA.in + '/1M • Out $' + mA.out + '/1M';
        document.getElementById('labelB').textContent = mB.name;
        document.getElementById('monthlyB').textContent = fmt(cB) + '/mo';
        document.getElementById('subB').textContent = 'Annual: ' + fmt(cB*12) + ' • In $' + mB.in + '/1M • Out $' + mB.out + '/1M';
        const diffYr = Math.abs(cA - cB) * 12;
        const cheaper = cA <= cB ? mA.name : mB.name;
        document.getElementById('savingsVal').textContent = fmt(diffYr) + '/yr';
        document.getElementById('savingsSub').textContent = cheaper + ' is cheaper at this workload (' + fmt(Math.abs(cA-cB)) + '/mo saved).';
      }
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

function buildAutomationCostPage(site, monetization, catalog, platformsData) {
  const defaultRuns = 15000;
  const defaultSteps = 6;
  const rows = platformsData.platforms.map((p) =>
    calculatePlatformTierCost(p, defaultRuns, defaultSteps)
  );
  const zapierRow = rows.find((r) => r.id === 'zapier');
  const makeRow = rows.find((r) => r.id === 'make');
  const selfRow = rows.find((r) => r.id === 'n8n-self-hosted');

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Workflow TCO Benchmark • Updated ${escapeHtml(platformsData.updatedAt)}</div>
      <h1>Zapier vs Make.com vs n8n Cost Calculator</h1>
      <p class="lead">Multi-step automations multiply your monthly bill on per-task platforms. Adjust your workflow volume and step count to see exact monthly &amp; annual TCO across Zapier, Make, n8n Cloud, and Self-Hosted n8n.</p>
    </section>

    <section class="card">
      <div class="controls-grid">
        <label class="field">
          <span class="field-title"><span>Monthly Workflow Runs</span><span id="runsLabel" class="mono">${defaultRuns.toLocaleString('en-US')}</span></span>
          <input id="runsInput" type="range" min="1000" max="200000" step="1000" value="${defaultRuns}" />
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

      <div class="grid-4" id="platformCards">
        ${rows
          .map(
            (r) => `
          <div class="stat-box ${r.id === 'n8n-self-hosted' ? 'highlight-winner' : ''}" data-pid="${escapeHtml(r.id)}">
            <div class="stat-label">${escapeHtml(r.name)}</div>
            <div class="stat-value" id="cost-${escapeHtml(r.id)}">${formatUsd(r.monthlyUsd)}/mo</div>
            <div class="stat-sub" id="sub-${escapeHtml(r.id)}">${r.billableUnits.toLocaleString('en-US')} ${escapeHtml(r.billingUnit)} • ${formatUsd(r.annualUsd)}/yr</div>
          </div>`
          )
          .join('')}
      </div>

      <div class="cta-banner mt-3">
        <div>
          <h3 style="margin:0;color:#fff;" id="savingsHeadline">Save ${formatUsd((zapierRow.annualUsd - selfRow.annualUsd))}/year vs Zapier (${formatUsd(Math.max(0, makeRow.annualUsd - selfRow.annualUsd))}/yr vs Make)</h3>
          <p>Skip trial-and-error DevOps. Deploy hardened self-hosted n8n with automatic HTTPS, PostgreSQL, encrypted backups, and 3 production JSON templates in 20 minutes.</p>
        </div>
        <div class="flex-row">
          <a class="btn btn-emerald" href="/packs/#n8n-production-starter-pack">Get n8n Starter Pack ($29)</a>
          <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="${escapeHtml(monetization.affiliates.make.url)}" target="_blank" rel="noopener sponsored">${escapeHtml(monetization.affiliates.make.cta)}</a>
          <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="${escapeHtml(monetization.affiliates.vps_hetzner.url)}" target="_blank" rel="noopener sponsored">${escapeHtml(monetization.affiliates.vps_hetzner.cta)}</a>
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
                <td class="mono">${formatUsd(m.monthlyUsd)}</td>
                <td class="mono">${formatUsd(nc.monthlyUsd)}</td>
                <td class="mono highlight-winner"><strong>${formatUsd(ns.monthlyUsd)}</strong></td>
                <td class="mono" style="color:var(--emerald);font-weight:700;">${formatUsd((z.monthlyUsd - ns.monthlyUsd) * 12)}/yr</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>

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
      function calcTier(p, execs, steps){
        let units = execs;
        if (p.id === 'zapier') units = execs * Math.max(1, steps - 1);
        else if (p.id === 'make') units = execs * steps;
        const matched = p.tiers.find(t => units <= t.limit);
        let mo = 0;
        if (matched) mo = matched.monthlyUsd;
        else {
          const hi = p.tiers[p.tiers.length - 1];
          mo = hi.monthlyUsd + (Math.max(0, units - hi.limit) / 10000) * (p.overagePer10kUsd || 0);
        }
        return { units: Math.round(units), mo, yr: mo * 12 };
      }
      function fmt(n){ return '$' + Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
      const runsRange = document.getElementById('runsInput');
      const runsExact = document.getElementById('runsExact');
      const stepsRange = document.getElementById('stepsInput');
      function update(fromExact){
        const runs = Math.max(100, Number(fromExact ? runsExact.value : runsRange.value) || 1000);
        if (!fromExact) runsExact.value = runs;
        else runsRange.value = Math.min(200000, runs);
        const steps = Math.max(2, Number(stepsRange.value) || 6);
        document.getElementById('runsLabel').textContent = runs.toLocaleString('en-US');
        document.getElementById('stepsLabel').textContent = steps;
        const map = {};
        for (const p of platforms) {
          const r = calcTier(p, runs, steps);
          map[p.id] = r;
          document.getElementById('cost-' + p.id).textContent = fmt(r.mo) + '/mo';
          document.getElementById('sub-' + p.id).textContent = r.units.toLocaleString('en-US') + ' ' + p.billingUnit + ' • ' + fmt(r.yr) + '/yr';
        }
        const vsZap = Math.max(0, map['zapier'].yr - map['n8n-self-hosted'].yr);
        const vsMake = Math.max(0, map['make'].yr - map['n8n-self-hosted'].yr);
        document.getElementById('savingsHeadline').textContent = 'Save ' + fmt(vsZap) + '/year vs Zapier (' + fmt(vsMake) + '/yr vs Make)';
      }
      runsRange.addEventListener('input', () => update(false));
      runsExact.addEventListener('input', () => update(true));
      stepsRange.addEventListener('input', () => update(false));
    })();
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Zapier vs Make.com vs n8n Cost Calculator (Self-Hosted TCO)',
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
            text: 'If you run fewer than 10,000 operations/month and want zero server maintenance, Make.com starts around $10.59/month and is faster to onboard.',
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
          <input id="ttsRate" type="number" step="0.005" min="0.01" max="0.5" value="${platformsData.voiceStack.elevenlabsPerMinUsd}" />
        </label>
        <label class="field">
          Telephony + STT ($/min)
          <input id="telRate" type="number" step="0.002" min="0.005" max="0.2" value="${roundMoney(platformsData.voiceStack.telephonyPerMinUsd + platformsData.voiceStack.sttPerMinUsd, 3)}" />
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

      <div class="flex-row mt-2">
        <a class="btn btn-primary" href="${escapeHtml(monetization.affiliates.elevenlabs.url)}" target="_blank" rel="noopener sponsored">${escapeHtml(monetization.affiliates.elevenlabs.cta)} →</a>
        <a class="btn btn-outline" href="/packs/#ai-cost-guard-kit">Add Spend Caps &amp; Model Fallback ($19 Kit)</a>
      </div>
    </section>
  `;

  const extraScript = `
    (async function(){
      const models = await (await fetch('/data/models-compact.json')).json();
      const sel = document.getElementById('voiceModel');
      for (const m of models) sel.add(new Option(m.name + ' ($' + m.in + '/$' + m.out + ')', m.id));
      sel.value = ${JSON.stringify(defaultModel.id)};
      const byId = new Map(models.map(m => [m.id, m]));
      function fmt(n, d=2){ return '$' + Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}); }
      function update(){
        const m = byId.get(sel.value) || models[0];
        const mins = Math.max(1, Number(document.getElementById('voiceMins').value || 0));
        const ttsR = Math.max(0, Number(document.getElementById('ttsRate').value || 0));
        const telR = Math.max(0, Number(document.getElementById('telRate').value || 0));
        const tts = mins * ttsR;
        const tel = mins * telR;
        const llm = ((mins * 650) / 1e6) * m.in + ((mins * 180) / 1e6) * m.out;
        const tot = tts + tel + llm;
        document.getElementById('vTotal').textContent = fmt(tot) + '/mo';
        document.getElementById('vPerMin').textContent = fmt(tot / mins, 4) + ' / minute';
        document.getElementById('vTts').textContent = fmt(tts);
        document.getElementById('vLlm').textContent = fmt(llm);
        document.getElementById('vTel').textContent = fmt(tel);
      }
      ['voiceModel','voiceMins','ttsRate','telRate'].forEach(id => document.getElementById(id).addEventListener('input', update));
      update();
    })();
  `;

  return renderLayout({
    site,
    monetization,
    title: 'AI Voice Agent Cost Calculator (ElevenLabs + LLM + Telephony)',
    description:
      'Calculate exact per-minute and monthly costs for AI voice support agents across 470+ live LLMs, ElevenLabs TTS, STT, and SIP telephony.',
    canonicalPath: '/calculators/ai-voice-agent-cost/',
    activeNav: 'voice',
    syncedAt: catalog.syncedAt,
    bodyHtml,
    extraScript,
  });
}

function buildComparisonPage(site, monetization, catalog, pair, allPairs) {
  const { a, b, slug } = pair;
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
    const winner = ca.monthlyUsd <= cb.monthlyUsd ? a : b;
    const diffMonthly = Math.abs(ca.monthlyUsd - cb.monthlyUsd);
    return { sc, ca, cb, winner, diffMonthly };
  });

  const cheaperBase = a.blendedPer1M <= b.blendedPer1M ? a : b;
  const pricierBase = a.blendedPer1M <= b.blendedPer1M ? b : a;
  const multiple =
    cheaperBase.blendedPer1M > 0
      ? roundMoney(pricierBase.blendedPer1M / cheaperBase.blendedPer1M, 1)
      : 1;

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
        <label class="field"><span class="field-title"><span>Cache Hit Rate</span><span id="pCacheVal" class="mono">25%</span></span><input id="pCache" type="range" min="0" max="90" step="5" value="25" /></label>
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
    </section>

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

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;">Route easy prompts to ${escapeHtml(cheaperBase.name)} &amp; complex tasks to ${escapeHtml(pricierBase.name)}</h3>
        <p>Our AI Cost Guard Cloudflare Worker kit caps daily spend, caches repeated prompts, and routes between providers automatically with zero server overhead.</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="/packs/#ai-cost-guard-kit">Get AI Cost Guard Kit ($19)</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="/models/${escapeHtml(a.provider)}/">More ${escapeHtml(a.provider)} Models</a>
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
      <p class="lead">Filter live input, output, and prompt-cache token rates per 1M tokens across ${providerFilter ? providerFilter : `${catalog.stats.totalProviders} AI providers`}.</p>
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
        <p>Skip Docker networking headaches. Get our $29 Production Starter Pack with auto-HTTPS, encrypted daily backups, and 3 importable operational workflows.</p>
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

function buildPacksStorePage(site, monetization, catalog) {
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Instant Automated Delivery • Commercial License • One-Time Payment</div>
      <h1>Production Automation Starter Packs</h1>
      <p class="lead">Battle-tested, cleanly documented Docker configs, Cloudflare Workers, and importable n8n JSON workflows. Pay once, receive instant download + signed license key automatically by email.</p>
    </section>

    <div class="grid-3">
      ${monetization.products
        .map((p) => {
          const act = getProductActionHref(site, p);
          return `<article class="card" id="${escapeHtml(p.slug)}" style="display:flex;flex-direction:column;justify-content:space-between;">
        <div>
          ${
            p.coverImage
              ? `<img src="${escapeHtml(p.coverImage)}" alt="${escapeHtml(p.name)}" loading="lazy" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px;border:1px solid var(--border);margin-bottom:14px;display:block;" />`
              : ''
          }
          <div class="flex-row" style="justify-content:space-between;">
            <span class="pill pill-green">${escapeHtml(p.badge)}</span>
            <span class="mono" style="font-size:1.25rem;"><strong>$${p.priceUsd}</strong> <span class="muted" style="text-decoration:line-through;font-size:0.88rem;">$${p.compareAtUsd}</span></span>
          </div>
          <h2 style="margin:12px 0 8px;font-size:1.2rem;">${escapeHtml(p.name)}</h2>
          <p class="muted" style="font-size:0.9rem;">${escapeHtml(p.summary)}</p>
          <ul style="padding-left:18px;font-size:0.88rem;margin:14px 0 14px;">
            ${p.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
          </ul>
          ${
            Array.isArray(p.includedFiles) && p.includedFiles.length
              ? `<div class="stat-box mb-2" style="padding:10px 12px;">
              <div class="stat-label" style="margin-bottom:6px;">Included Files (${escapeHtml(p.releaseFile)})</div>
              <div class="mono" style="font-size:0.76rem;line-height:1.55;color:var(--muted);">
                ${p.includedFiles.map((f) => `• ${escapeHtml(f)}`).join('<br />')}
              </div>
            </div>`
              : ''
          }
        </div>
        <div>
          <a class="btn btn-primary" style="width:100%;" href="${escapeHtml(act.href)}" ${act.isLiveCheckout ? 'target="_blank" rel="noopener sponsored"' : ''}>${escapeHtml(act.label)}</a>
          ${
            p.fallbackCheckoutUrl
              ? `<a class="btn btn-outline mt-1" style="width:100%;font-size:0.84rem;padding:8px 12px;" href="${escapeHtml(p.fallbackCheckoutUrl)}" target="_blank" rel="noopener sponsored">Or Checkout via Gumroad (PayPal / Card)</a>`
              : ''
          }
          <p class="muted mt-1" style="font-size:0.78rem;text-align:center;">Global taxes &amp; invoices handled via Merchant of Record. <a href="/refund-policy/">14-day refund policy</a> • <a href="/terms/">Commercial license</a>.</p>
        </div>
      </article>`;
        })
        .join('')}
    </div>

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;">Not Ready to Buy Yet? Grab Our Free Lite Stack &amp; Price-Drop Radar</h3>
        <p>Try our free MIT-licensed n8n Docker + Caddy starter on GitHub, or subscribe free to get alerted whenever OpenAI, Anthropic, Google, or DeepSeek cut API pricing.</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="https://costopslab.gumroad.com/subscribe" target="_blank" rel="noopener">Subscribe Free (Price-Drop Alerts) →</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="https://github.com/leozhou8966-tech/n8n-docker-caddy-starter" target="_blank" rel="noopener">Free MIT Lite Repo</a>
      </div>
    </div>

    <h2>Frequently Asked Questions</h2>
    <div class="grid-2">
      <div class="card">
        <h3>How does delivery work?</h3>
        <p class="muted" style="margin:0;font-size:0.9rem;">Immediately after checkout, our automated webhook sends your ZIP bundle download link, SHA-256 checksum, and commercial license key to your email within 10 seconds.</p>
      </div>
      <div class="card">
        <h3>Can I use these templates for client work?</h3>
        <p class="muted" style="margin:0;font-size:0.9rem;">Yes. Each pack includes a single-seat commercial license covering unlimited internal and client deployments (reselling the raw template bundle as a competing product is prohibited).</p>
      </div>
    </div>
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Production n8n & AI Automation Starter Packs',
    description:
      'Download production-hardened self-hosted n8n Docker setups, AI API spend-cap Cloudflare Workers, and importable JSON workflow templates with instant delivery.',
    canonicalPath: '/packs/',
    activeNav: 'packs',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

async function main() {
  const site = JSON.parse(await fs.readFile(path.join(ROOT, 'config/site.json'), 'utf8'));
  const monetization = JSON.parse(
    await fs.readFile(path.join(ROOT, 'config/monetization.json'), 'utf8')
  );
  const catalog = JSON.parse(await fs.readFile(path.join(ROOT, 'data/catalog.json'), 'utf8'));
  const platformsData = JSON.parse(
    await fs.readFile(path.join(ROOT, 'data/platforms.json'), 'utf8')
  );

  await fs.rm(DIST, { recursive: true, force: true });
  await fs.mkdir(DIST, { recursive: true });

  const flagshipModels = selectFlagshipModelsForComparisons(catalog.models);
  const pairs = generateComparisonPairs(flagshipModels, site.seo.maxComparisonPairs || 66);
  const topSingleModels = selectTopIndividualModels(catalog.models, 100);
  const singleModelSlugs = new Set(topSingleModels.map((m) => m.slug));

  // Static assets, live SVG badges, OG preview card, product cover PNGs & compact JSON data
  await writePage('assets/style.css', SITE_CSS.trim() + '\n');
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
  const compactModels = catalog.models.map((m) => ({
    id: m.id,
    name: m.name,
    provider: m.provider,
    in: m.promptPer1M,
    out: m.completionPer1M,
    cache: m.cacheReadPer1M,
    ctx: m.contextLength,
  }));
  await writePage('data/models-compact.json', JSON.stringify(compactModels));
  await writePage('data/platforms.json', JSON.stringify(platformsData));
  await writePage(
    'data/health.json',
    JSON.stringify({
      status: 'ok',
      syncedAt: catalog.syncedAt,
      builtAt: new Date().toISOString(),
      totalModels: catalog.stats.totalModels,
      totalComparisons: pairs.length,
      totalSingleModelCalculators: topSingleModels.length,
      totalMcpPackages: catalog.stats.totalMcpPackages,
    })
  );

  // Core pages
  await writePage('index.html', buildHomePage(site, monetization, catalog, flagshipModels, pairs));
  await writePage(
    'calculators/automation-cost/index.html',
    buildAutomationCostPage(site, monetization, catalog, platformsData)
  );
  await writePage(
    'calculators/ai-voice-agent-cost/index.html',
    buildVoiceAgentCostPage(site, monetization, catalog, platformsData, flagshipModels)
  );
  await writePage(
    'models/index.html',
    buildModelsDirectoryPage(site, monetization, catalog, null, singleModelSlugs)
  );
  await writePage('mcp-directory/index.html', buildMcpDirectoryPage(site, monetization, catalog));
  await writePage('packs/index.html', buildPacksStorePage(site, monetization, catalog));
  await writePage('badges/index.html', buildBadgesPage(site, monetization, catalog));

  // Mandatory compliance/trust pages (required for MoR & AdSense approval)
  await writePage('about/index.html', buildAboutPage(site, monetization, catalog));
  await writePage('privacy/index.html', buildPrivacyPage(site, monetization, catalog));
  await writePage('terms/index.html', buildTermsPage(site, monetization, catalog));
  await writePage('refund-policy/index.html', buildRefundPolicyPage(site, monetization, catalog));

  // High-intent evergreen live-data guides & price-change radar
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
  await writePage('price-changes/index.html', buildPriceChangesPage(site, monetization, catalog));

  const urls = [
    '/',
    '/calculators/automation-cost/',
    '/calculators/ai-voice-agent-cost/',
    '/models/',
    '/mcp-directory/',
    '/packs/',
    '/badges/',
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

  // Top 80 high-intent single-model interactive pricing calculator pages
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
      buildComparisonPage(site, monetization, catalog, pair, pairs)
    );
    urls.push(`/compare/${pair.slug}/`);
  }

  // SEO & AI Search files: sitemap.xml, robots.txt, llms.txt, feed.xml, _headers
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
- [Zapier vs Make vs n8n Cost Calculator](${baseUrl}/calculators/automation-cost/): Multi-step workflow TCO benchmark and self-hosting savings.
- [AI Voice Agent Cost Estimator](${baseUrl}/calculators/ai-voice-agent-cost/): End-to-end per-minute cost combining TTS, STT, telephony, and LLM rates.
- [470+ LLM Pricing Table](${baseUrl}/models/): Structured input, output, and prompt cache token rates.
- [MCP Server Directory](${baseUrl}/mcp-directory/): Top ${catalog.stats.totalMcpPackages} open-source Model Context Protocol packages from npm.
- [Production Automation Starter Packs](${baseUrl}/packs/): Hardened self-hosted n8n Docker configs and AI spend-cap Cloudflare Workers.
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

main().catch((err) => {
  console.error('[build] Error:', err);
  process.exit(1);
});
