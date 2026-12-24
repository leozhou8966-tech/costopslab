/**
 * Programmatic single-model pricing calculators, live SVG badges, OG card, and llms-full.txt (GEO).
 * Strict quality rule: only canonical non-variant models (no :free/:batch/:nitro duplicates),
 * every page carries an interactive calculator, live workload breakdown, cheaper alternatives, and FAQ schema.
 */

import { calculateLlmMonthlyCost } from './pricing.mjs';
import { selectCleanCanonicalPaidModels } from './catalog-quality.mjs';
import { escapeHtml, renderLayout, renderPriceAlertBox } from './templates.mjs';

const PRIORITY_PROVIDERS = [
  'openai',
  'anthropic',
  'google',
  'deepseek',
  'x-ai',
  'qwen',
  'mistralai',
  'meta-llama',
  'meta',
  'moonshotai',
  'z-ai',
  'cohere',
  'perplexity',
  'amazon',
  'nvidia',
];

function cleanModelName(name) {
  return String(name || '').replace(/^[^:]+:\s*/, '').trim() || String(name || '');
}

function fmtUsd(n, digits = 2) {
  if (!Number.isFinite(n)) return '$0.00';
  if (n > 0 && n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

function fmtRate(n) {
  if (!Number.isFinite(n)) return '—';
  if (n === 0) return '$0';
  if (n < 0.01) return `$${n.toFixed(4)}`;
  if (n < 1) return `$${Number(n.toFixed(3))}`;
  return `$${Number(n.toFixed(2))}`;
}

export function selectTopIndividualModels(models, limit = 100) {
  const seen = new Set();
  const canonical = selectCleanCanonicalPaidModels(models).filter((m) => {
    if (!m.slug || !m.id) return false;
    if (m.blendedPer1M <= 0) return false;
    if (seen.has(m.slug)) return false;
    seen.add(m.slug);
    return true;
  });

  const picked = [];
  const pickedSlugs = new Set();
  const counts = new Map();

  // Pass 1: guarantee the 4 newest canonical paid models from each top priority provider
  for (const prov of PRIORITY_PROVIDERS.slice(0, 10)) {
    const newest = canonical
      .filter((m) => m.provider === prov)
      .sort((a, b) => (b.created || 0) - (a.created || 0))
      .slice(0, 4);
    for (const m of newest) {
      if (picked.length >= limit || pickedSlugs.has(m.slug)) continue;
      pickedSlugs.add(m.slug);
      counts.set(m.provider, (counts.get(m.provider) || 0) + 1);
      picked.push(m);
    }
  }

  // Pass 2: fill remaining slots by flagshipRank + provider priority + recency
  const candidates = canonical
    .filter((m) => !pickedSlugs.has(m.slug))
    .map((m) => {
      const provIdx = PRIORITY_PROVIDERS.indexOf(m.provider);
      const provBoost = provIdx >= 0 ? (PRIORITY_PROVIDERS.length - provIdx) * 4 : 0;
      const recencyBoost = m.created ? Math.min(40, Math.max(0, (m.created - 1700000000) / 2500000)) : 0;
      const score = (m.flagshipRank || 0) + provBoost + recencyBoost;
      return { model: m, score };
    })
    .sort((a, b) => b.score - a.score);

  for (const item of candidates) {
    if (picked.length >= limit) break;
    const p = item.model.provider;
    const c = counts.get(p) || 0;
    if (c >= 16) continue;
    counts.set(p, c + 1);
    pickedSlugs.add(item.model.slug);
    picked.push(item.model);
  }
  return picked;
}

export function buildSingleModelPage(site, monetization, catalog, model, topModels, pairs) {
  const shortName = cleanModelName(model.name);
  const year = (catalog.syncedAt || new Date().toISOString()).slice(0, 4);
  const canonicalPath = `/pricing/${model.slug}/`;
  const fullUrl = `${site.domain.replace(/\/$/, '')}${canonicalPath}`;

  const presets = [
    { label: 'Indie / MVP', reqPerDay: 500, inTok: 1200, outTok: 400, cache: 0.25 },
    { label: 'Growth SaaS', reqPerDay: 5000, inTok: 2000, outTok: 600, cache: 0.4 },
    { label: 'High-Volume Agent', reqPerDay: 25000, inTok: 3500, outTok: 800, cache: 0.5 },
  ].map((p) => ({
    ...p,
    calc: calculateLlmMonthlyCost(model, {
      requestsPerDay: p.reqPerDay,
      inputTokens: p.inTok,
      outputTokens: p.outTok,
      cacheHitRate: p.cache,
    }),
  }));

  const cheaperPeers = topModels
    .filter((m) => m.slug !== model.slug && m.blendedPer1M > 0 && m.blendedPer1M < model.blendedPer1M)
    .sort((a, b) => Math.abs(b.contextLength - model.contextLength) - Math.abs(a.contextLength - model.contextLength) || b.flagshipRank - a.flagshipRank)
    .slice(0, 6);

  const sameProviderPeers = topModels
    .filter((m) => m.provider === model.provider && m.slug !== model.slug)
    .slice(0, 6);

  const relatedComparisons = pairs
    .filter((p) => p.a.slug === model.slug || p.b.slug === model.slug)
    .slice(0, 8);

  const defaultCalc = presets[1].calc;
  const costGuardPack = monetization.products.find((p) => p.slug === 'ai-cost-guard-kit') || monetization.products[0];
  const costGuardHref = costGuardPack?.checkoutUrl || '/packs/#ai-cost-guard-kit';

  // Data-driven scenario verdict & fit/anti-fit guidance (prevents thin/boilerplate pages)
  const topCheaper = cheaperPeers[0] || null;
  const topCheaperCalc = topCheaper
    ? calculateLlmMonthlyCost(topCheaper, {
        requestsPerDay: 5000,
        inputTokens: 2000,
        outputTokens: 600,
        cacheHitRate: 0.4,
      })
    : null;
  const topCheaperSavePct =
    topCheaperCalc && defaultCalc.monthlyUsd > 0
      ? Math.max(1, Math.round((1 - topCheaperCalc.monthlyUsd / defaultCalc.monthlyUsd) * 100))
      : 0;
  const topCheaperSaveUsd = topCheaperCalc ? Math.max(0, defaultCalc.monthlyUsd - topCheaperCalc.monthlyUsd) : 0;

  const cacheDiscountPct =
    model.cacheReadPer1M !== null && model.promptPer1M > 0
      ? Math.round((1 - model.cacheReadPer1M / model.promptPer1M) * 100)
      : 0;
  const outputInputRatio =
    model.promptPer1M > 0 ? Number((model.completionPer1M / model.promptPer1M).toFixed(1)) : 1;
  const ctxK = model.contextLength ? Math.round(model.contextLength / 1000) : 0;
  const priceTier =
    model.blendedPer1M < 0.5 ? 'budget' : model.blendedPer1M < 3.0 ? 'mid-tier' : 'frontier';

  const scenarioTakeaway =
    topCheaper && topCheaperSavePct >= 15
      ? `In a Growth SaaS workload (5,000 reqs/day, 2k in / 600 out, 40% cache hit), ${shortName} runs about ${fmtUsd(defaultCalc.monthlyUsd)}/mo (${fmtUsd(defaultCalc.annualUsd)}/yr). For high-volume classification, routing, or Tier-1 support where frontier reasoning is unnecessary, switching to ${cleanModelName(topCheaper.name)} cuts that bill by ${topCheaperSavePct}% (saving ~${fmtUsd(topCheaperSaveUsd)}/mo).`
      : `In a Growth SaaS workload (5,000 reqs/day, 2k in / 600 out, 40% cache hit), ${shortName} costs roughly ${fmtUsd(defaultCalc.monthlyUsd)}/mo (${fmtUsd(defaultCalc.annualUsd)}/yr), placing it among the lowest-cost paid endpoints at ${fmtRate(model.blendedPer1M)} blended per 1M tokens.`;

  const bestFitParts = [];
  if (priceTier === 'budget') {
    bestFitParts.push(`high-volume extraction, classification, customer-support bots, and automated n8n pipelines where unit economics matter most`);
  } else if (priceTier === 'mid-tier') {
    bestFitParts.push(`general production SaaS features balancing quality and predictable per-seat margins`);
  } else {
    bestFitParts.push(`complex coding, architecture review, and multi-step reasoning where output accuracy justifies ${fmtRate(model.blendedPer1M)}/1M blended pricing`);
  }
  if (cacheDiscountPct >= 50) {
    bestFitParts.push(`repeated system-prompt or RAG workloads that can capture its ${cacheDiscountPct}% prompt-cache read discount`);
  }
  if (ctxK >= 200) {
    bestFitParts.push(`long-context document analysis using its ${ctxK.toLocaleString('en-US')}K token window`);
  }

  const avoidWhenParts = [];
  if (priceTier === 'frontier') {
    avoidWhenParts.push(`uncapped high-frequency background jobs or simple formatting tasks — route those to a sub-$0.50/1M model instead`);
  } else if (priceTier === 'budget') {
    avoidWhenParts.push(`mission-critical legal, financial, or deep multi-file refactoring tasks without an evaluation benchmark first`);
  } else {
    avoidWhenParts.push(`ultra-high-volume batch pipelines (>25k reqs/day) unless you benchmark whether a cheaper model holds accuracy`);
  }
  if (outputInputRatio >= 4) {
    avoidWhenParts.push(`long-output generation workloads (output tokens cost ${outputInputRatio}× input tokens at ${fmtRate(model.completionPer1M)}/1M)`);
  } else if (cacheDiscountPct === 0) {
    avoidWhenParts.push(`heavy repeated-prefix caching setups, since no discounted prompt-cache read rate is currently listed for this endpoint`);
  }

  const mainCalcCompareHref = topCheaper
    ? `/?a=${encodeURIComponent(model.id)}&b=${encodeURIComponent(topCheaper.id)}&req=5000&in=2000&out=600&cache=40`
    : `/?a=${encodeURIComponent(model.id)}&req=5000&in=2000&out=600&cache=40`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: `${shortName} API Cost Calculator`,
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Web',
      url: fullUrl,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: `How much does ${shortName} API cost per 1 million tokens?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: `${model.name} costs ${fmtRate(model.promptPer1M)} per 1M input tokens and ${fmtRate(model.completionPer1M)} per 1M output tokens${model.cacheReadPer1M !== null ? ` (prompt cache reads: ${fmtRate(model.cacheReadPer1M)} per 1M tokens)` : ''}. Blended cost (3:1 input/output ratio) is ${fmtRate(model.blendedPer1M)} per 1M tokens.`,
          },
        },
        {
          '@type': 'Question',
          name: `How much does ${shortName} cost for 5,000 requests per day?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: `At 5,000 requests/day (2,000 input tokens, 600 output tokens, 40% prompt cache hit rate), ${shortName} costs approximately ${fmtUsd(defaultCalc.monthlyUsd)}/month (${fmtUsd(defaultCalc.annualUsd)}/year).`,
          },
        },
        {
          '@type': 'Question',
          name: `What is the context window of ${shortName}?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: `${shortName} supports up to ${model.contextLength ? model.contextLength.toLocaleString('en-US') : 'standard'} context tokens per request.`,
          },
        },
      ],
    },
  ];

  const bodyHtml = `
    <nav class="muted" style="font-size:0.84rem;margin-bottom:12px;">
      <a href="/">Home</a> / <a href="/models/">Models</a> / <a href="/models/${escapeHtml(model.provider)}/">${escapeHtml(model.provider)}</a> / <span>${escapeHtml(shortName)}</span>
    </nav>

    <section class="hero">
      <div class="hero-badge">Live API Pricing • Synced Daily • ${escapeHtml(model.provider)}</div>
      <h1>${escapeHtml(shortName)} API Pricing &amp; Cost Calculator (${escapeHtml(year)})</h1>
      <p class="lead">${escapeHtml(model.description || `Estimate monthly and annual API spend for ${model.name} with prompt caching and workload scaling.`)}</p>
    </section>

    <section class="grid-4 mb-2">
      <div class="stat-box">
        <div class="stat-label">Input / 1M Tokens</div>
        <div class="stat-value">${escapeHtml(fmtRate(model.promptPer1M))}</div>
        <div class="stat-sub mono">${escapeHtml(model.id)}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Output / 1M Tokens</div>
        <div class="stat-value">${escapeHtml(fmtRate(model.completionPer1M))}</div>
        <div class="stat-sub">Blended (3:1): ${escapeHtml(fmtRate(model.blendedPer1M))}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Prompt Cache Read</div>
        <div class="stat-value">${model.cacheReadPer1M !== null ? escapeHtml(fmtRate(model.cacheReadPer1M)) : 'N/A'}</div>
        <div class="stat-sub">${model.cacheReadPer1M !== null && model.promptPer1M > 0 ? `${Math.round((1 - model.cacheReadPer1M / model.promptPer1M) * 100)}% input discount` : 'Standard input rate'}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Context Window</div>
        <div class="stat-value">${model.contextLength ? escapeHtml(Math.round(model.contextLength / 1000).toLocaleString('en-US') + 'K') : '—'}</div>
        <div class="stat-sub">${model.contextLength ? escapeHtml(model.contextLength.toLocaleString('en-US') + ' tokens') : 'Provider default'}</div>
      </div>
    </section>

    <section class="card">
      <h2 style="margin-top:0;">Interactive ${escapeHtml(shortName)} Monthly Cost Calculator</h2>
      <div class="controls-grid">
        <label class="field">
          <span class="field-title"><span>Requests / Day</span><span class="mono" id="smReqOut">5,000</span></span>
          <input id="smReq" type="number" min="1" step="100" value="5000" />
        </label>
        <label class="field">
          <span class="field-title"><span>Avg Input Tokens / Req</span><span class="mono" id="smInOut">2,000</span></span>
          <input id="smIn" type="number" min="10" step="100" value="2000" />
        </label>
        <label class="field">
          <span class="field-title"><span>Avg Output Tokens / Req</span><span class="mono" id="smOutOut">600</span></span>
          <input id="smOut" type="number" min="10" step="50" value="600" />
        </label>
        <label class="field">
          <span class="field-title"><span>Prompt Cache Hit Rate</span><span class="mono" id="smCacheOut">40%</span></span>
          <input id="smCache" type="range" min="0" max="100" step="5" value="40" />
        </label>
      </div>

      <div class="grid-4">
        <div class="stat-box highlight-winner">
          <div class="stat-label">Estimated Monthly Spend</div>
          <div class="stat-value" id="smMonthly">${escapeHtml(fmtUsd(defaultCalc.monthlyUsd))}</div>
          <div class="stat-sub" id="smDaily">${escapeHtml(fmtUsd(defaultCalc.monthlyUsd / 30))}/day</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Estimated Annual Spend</div>
          <div class="stat-value" id="smAnnual">${escapeHtml(fmtUsd(defaultCalc.annualUsd))}</div>
          <div class="stat-sub">12-month run rate</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Cost per 1,000 Requests</div>
          <div class="stat-value" id="smPer1k">${escapeHtml(fmtUsd((defaultCalc.monthlyUsd / defaultCalc.monthlyRequests) * 1000, 3))}</div>
          <div class="stat-sub" id="smMonthlyReqs">${escapeHtml(defaultCalc.monthlyRequests.toLocaleString('en-US'))} reqs/mo</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Input vs Output Split</div>
          <div class="stat-value" id="smSplit">${escapeHtml(fmtUsd(defaultCalc.inputCostUsd))} / ${escapeHtml(fmtUsd(defaultCalc.outputCostUsd))}</div>
          <div class="stat-sub">Monthly input / output</div>
        </div>
      </div>

      <div class="calc-toolbar">
        <div class="flex-row">
          <a class="btn btn-primary btn-sm" data-full-calculator href="${escapeHtml(mainCalcCompareHref)}">Compare ${escapeHtml(shortName)} in Full ${catalog.stats.totalModels}-Model Calculator →</a>
          <a class="btn btn-outline btn-sm" href="/price-changes/">Daily Price Radar</a>
        </div>
        <div class="calc-note">
          Prices synced daily from OpenRouter (${escapeHtml((catalog.syncedAt || '').slice(0, 10))}). Public list rates only.
        </div>
      </div>
    </section>

    <h2>When to Use (and When to Skip) ${escapeHtml(shortName)}</h2>
    <div class="honest-box" style="margin-top:0;">
      <p style="margin:0 0 10px;"><strong>Scenario Takeaway:</strong> ${escapeHtml(scenarioTakeaway)}</p>
      <ul style="margin:0;padding-left:18px;color:var(--muted);font-size:0.9rem;">
        <li><strong>Best fit:</strong> ${escapeHtml(bestFitParts.join('; '))}.</li>
        <li><strong>Not ideal for:</strong> ${escapeHtml(avoidWhenParts.join('; '))}.</li>
      </ul>
    </div>

    <h2>Workload Cost Benchmarks for ${escapeHtml(shortName)}</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Workload Tier</th>
            <th>Requests / Day</th>
            <th>Tokens (In / Out)</th>
            <th>Cache Hit</th>
            <th>Monthly Cost</th>
            <th>Annual Cost</th>
          </tr>
        </thead>
        <tbody>
          ${presets
            .map(
              (p) => `<tr>
            <td><strong>${escapeHtml(p.label)}</strong></td>
            <td class="mono">${p.reqPerDay.toLocaleString('en-US')}</td>
            <td class="mono">${p.inTok.toLocaleString('en-US')} / ${p.outTok.toLocaleString('en-US')}</td>
            <td class="mono">${Math.round(p.cache * 100)}%</td>
            <td class="mono"><strong>${escapeHtml(fmtUsd(p.calc.monthlyUsd))}</strong></td>
            <td class="mono">${escapeHtml(fmtUsd(p.calc.annualUsd))}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    ${
      cheaperPeers.length
        ? `<h2>Cheaper Live Alternatives to ${escapeHtml(shortName)}</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Alternative Model</th>
            <th>Input / 1M</th>
            <th>Output / 1M</th>
            <th>Context</th>
            <th>Blended Savings</th>
          </tr>
        </thead>
        <tbody>
          ${cheaperPeers
            .map((alt) => {
              const pct = Math.max(1, Math.round((1 - alt.blendedPer1M / model.blendedPer1M) * 100));
              return `<tr>
            <td><a href="/pricing/${escapeHtml(alt.slug)}/"><strong>${escapeHtml(cleanModelName(alt.name))}</strong></a> <span class="muted" style="font-size:0.8rem;">(${escapeHtml(alt.provider)})</span></td>
            <td class="mono">${escapeHtml(fmtRate(alt.promptPer1M))}</td>
            <td class="mono">${escapeHtml(fmtRate(alt.completionPer1M))}</td>
            <td class="mono">${alt.contextLength ? escapeHtml(Math.round(alt.contextLength / 1000) + 'K') : '—'}</td>
            <td><span class="pill pill-green">-${pct}% cheaper</span></td>
          </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>`
        : ''
    }

    ${
      relatedComparisons.length
        ? `<h2>Head-to-Head Comparisons Including ${escapeHtml(shortName)}</h2>
    <div class="link-list">
      ${relatedComparisons
        .map(
          (p) =>
            `<a class="link-chip" href="/compare/${escapeHtml(p.slug)}/">${escapeHtml(cleanModelName(p.a.name))} vs ${escapeHtml(cleanModelName(p.b.name))}</a>`
        )
        .join('')}
    </div>`
        : ''
    }

    ${
      sameProviderPeers.length
        ? `<h2>More ${escapeHtml(model.provider)} Model Calculators</h2>
    <div class="link-list">
      ${sameProviderPeers
        .map(
          (m) =>
            `<a class="link-chip" href="/pricing/${escapeHtml(m.slug)}/">${escapeHtml(cleanModelName(m.name))} (${escapeHtml(fmtRate(m.blendedPer1M))}/1M)</a>`
        )
        .join('')}
      <a class="link-chip" href="/models/${escapeHtml(model.provider)}/">All ${escapeHtml(model.provider)} models →</a>
    </div>`
        : ''
    }

    ${renderPriceAlertBox({ compact: true, contextLabel: shortName, modelCount: catalog.stats.totalModels })}

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;">Add a Daily USD Circuit-Breaker on ${escapeHtml(shortName)} Calls</h3>
        <p>Stop runaway agent loops before they burn your API balance. Deploy our Cloudflare Worker daily spend circuit-breaker &amp; budget-model fallback router in 5 minutes ($19 one-time).</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="${escapeHtml(costGuardHref)}" target="_blank" rel="noopener sponsored">Get AI Cost Guard Kit ($19) →</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" data-full-calculator href="${escapeHtml(mainCalcCompareHref)}">Open in Full Calculator</a>
      </div>
    </div>
  `;

  const extraScript = `
    (function(){
      const model = ${JSON.stringify({
        inRate: model.promptPer1M,
        outRate: model.completionPer1M,
        cacheRate: model.cacheReadPer1M !== null ? model.cacheReadPer1M : model.promptPer1M,
      })};
      const reqEl = document.getElementById('smReq');
      const inEl = document.getElementById('smIn');
      const outEl = document.getElementById('smOut');
      const cacheEl = document.getElementById('smCache');
      function fmt(n, d){
        if (n > 0 && n < 0.01) return '$' + n.toFixed(4);
        return '$' + n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
      }
      function update(){
        const req = Math.max(1, Number(reqEl.value) || 0);
        const inTok = Math.max(1, Number(inEl.value) || 0);
        const outTok = Math.max(1, Number(outEl.value) || 0);
        const cache = Math.min(1, Math.max(0, (Number(cacheEl.value) || 0) / 100));
        const workload = { req, in: inTok, out: outTok, cache: Math.round(cache * 100) };
        document.querySelectorAll('a[data-full-calculator]').forEach(link => {
          const url = new URL(link.href);
          for (const [key, value] of Object.entries(workload)) url.searchParams.set(key, value);
          link.href = url.href;
        });
        document.getElementById('smReqOut').textContent = req.toLocaleString('en-US');
        document.getElementById('smInOut').textContent = inTok.toLocaleString('en-US');
        document.getElementById('smOutOut').textContent = outTok.toLocaleString('en-US');
        document.getElementById('smCacheOut').textContent = Math.round(cache * 100) + '%';

        const monthlyReqs = req * 30;
        const totalInM = (monthlyReqs * inTok) / 1e6;
        const totalOutM = (monthlyReqs * outTok) / 1e6;
        const inputUsd = totalInM * (1 - cache) * model.inRate + totalInM * cache * model.cacheRate;
        const outputUsd = totalOutM * model.outRate;
        const monthly = inputUsd + outputUsd;
        document.getElementById('smMonthly').textContent = fmt(monthly, 2);
        document.getElementById('smDaily').textContent = fmt(monthly / 30, 2) + '/day';
        document.getElementById('smAnnual').textContent = fmt(monthly * 12, 2);
        document.getElementById('smPer1k').textContent = fmt((monthly / monthlyReqs) * 1000, 3);
        document.getElementById('smMonthlyReqs').textContent = monthlyReqs.toLocaleString('en-US') + ' reqs/mo';
        document.getElementById('smSplit').textContent = fmt(inputUsd, 2) + ' / ' + fmt(outputUsd, 2);
      }
      [reqEl, inEl, outEl, cacheEl].forEach(el => el.addEventListener('input', update));
      update();
    })();
  `;

  return renderLayout({
    site,
    monetization,
    title: `${shortName} API Pricing & Cost Calculator (${year})`,
    description: `Live ${model.name} API pricing: ${fmtRate(model.promptPer1M)} input / ${fmtRate(model.completionPer1M)} output per 1M tokens. Interactive monthly calculator, cache savings, and cheaper alternatives.`,
    canonicalPath,
    activeNav: 'models',
    syncedAt: catalog.syncedAt,
    jsonLd,
    bodyHtml,
    extraScript,
  });
}

function makeShieldSvg(leftLabel, rightLabel, rightColor = '#059669') {
  const lw = Math.max(76, leftLabel.length * 6.8 + 18);
  const rw = Math.max(96, rightLabel.length * 6.8 + 18);
  const total = Math.round(lw + rw);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="22" role="img" aria-label="${escapeHtml(leftLabel)}: ${escapeHtml(rightLabel)}">
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#fff" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r"><rect width="${total}" height="22" rx="4" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${Math.round(lw)}" height="22" fill="#0f172a"/>
    <rect x="${Math.round(lw)}" width="${Math.round(rw)}" height="22" fill="${rightColor}"/>
    <rect width="${total}" height="22" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Verdana,sans-serif" font-size="11" font-weight="600">
    <text x="${Math.round(lw / 2)}" y="15">${escapeHtml(leftLabel)}</text>
    <text x="${Math.round(lw + rw / 2)}" y="15">${escapeHtml(rightLabel)}</text>
  </g>
</svg>`;
}

export function buildBadgesAndOgAssets(site, catalog) {
  const paidModels = selectCleanCanonicalPaidModels(catalog.models)
    .filter((m) => m.blendedPer1M > 0)
    .sort((a, b) => a.blendedPer1M - b.blendedPer1M);
  const cheapest = paidModels[0];
  const syncDate = (catalog.syncedAt || new Date().toISOString()).slice(0, 10);

  const modelsTrackedSvg = makeShieldSvg('CostOpsLab', `${catalog.stats.totalModels} Live LLM Prices`, '#2563eb');
  const cheapestLabel = cheapest
    ? `${cleanModelName(cheapest.name).slice(0, 22)} ${fmtRate(cheapest.blendedPer1M)}/1M`
    : 'Live Ranking';
  const cheapestLlmSvg = makeShieldSvg('Cheapest Paid LLM', cheapestLabel, '#059669');
  const n8nSavingsSvg = makeShieldSvg('Self-Host n8n', 'TCO Calculator', '#059669');

  const ogCardSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="acc" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#34d399"/>
      <stop offset="100%" stop-color="#059669"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <g transform="translate(64,64) scale(0.1328125)">
    <rect x="0" y="0" width="512" height="512" rx="112" fill="#0f172a" stroke="#334155" stroke-width="12"/>
    <path d="M 350 156 A 126 126 0 1 0 350 356" fill="none" stroke="#f8fafc" stroke-width="46" stroke-linecap="round"/>
    <circle cx="268" cy="256" r="46" fill="url(#acc)"/>
    <circle cx="268" cy="256" r="18" fill="#0f172a"/>
  </g>
  <text x="152" y="110" fill="#ffffff" font-family="-apple-system,Inter,sans-serif" font-size="36" font-weight="800">${escapeHtml(site.brandName)}</text>
  <rect x="850" y="72" width="286" height="44" rx="22" fill="#064e3b" stroke="#10b981" stroke-width="1.5"/>
  <text x="993" y="100" text-anchor="middle" fill="#a7f3d0" font-family="-apple-system,Inter,sans-serif" font-size="18" font-weight="700">Auto-Synced Daily • ${escapeHtml(syncDate)}</text>
  <text x="64" y="245" fill="#ffffff" font-family="-apple-system,Inter,sans-serif" font-size="56" font-weight="800">Live LLM API &amp; Automation</text>
  <text x="64" y="315" fill="#93c5fd" font-family="-apple-system,Inter,sans-serif" font-size="56" font-weight="800">Cost Calculators</text>
  <text x="64" y="378" fill="#cbd5e1" font-family="-apple-system,Inter,sans-serif" font-size="26">Compare ${catalog.stats.totalModels}+ AI models, Zapier vs Make vs Self-Hosted n8n TCO, and AI Voice Agents.</text>
  <g transform="translate(64,445)">
    <rect width="330" height="118" rx="16" fill="#1e293b" stroke="#334155"/>
    <text x="24" y="42" fill="#94a3b8" font-family="-apple-system,Inter,sans-serif" font-size="17" font-weight="700">MODELS TRACKED</text>
    <text x="24" y="92" fill="#ffffff" font-family="ui-monospace,Menlo,monospace" font-size="42" font-weight="800">${catalog.stats.totalModels}+</text>
  </g>
  <g transform="translate(434,445)">
    <rect width="330" height="118" rx="16" fill="#1e293b" stroke="#334155"/>
    <text x="24" y="42" fill="#94a3b8" font-family="-apple-system,Inter,sans-serif" font-size="17" font-weight="700">SELF-HOSTED N8N</text>
    <text x="24" y="92" fill="#34d399" font-family="ui-monospace,Menlo,monospace" font-size="42" font-weight="800">TCO Calc</text>
  </g>
  <g transform="translate(804,445)">
    <rect width="332" height="118" rx="16" fill="#1e293b" stroke="#334155"/>
    <text x="24" y="42" fill="#94a3b8" font-family="-apple-system,Inter,sans-serif" font-size="17" font-weight="700">OFFICIAL DOMAIN</text>
    <text x="24" y="90" fill="#60a5fa" font-family="ui-monospace,Menlo,monospace" font-size="28" font-weight="700">costopslab.com</text>
  </g>
</svg>`;

  return {
    'badges/models-tracked.svg': modelsTrackedSvg,
    'badges/cheapest-llm.svg': cheapestLlmSvg,
    'badges/n8n-vs-zapier.svg': n8nSavingsSvg,
    'assets/og-card.svg': ogCardSvg,
  };
}

export function buildBadgesPage(site, monetization, catalog) {
  const baseUrl = site.domain.replace(/\/$/, '');
  const items = [
    {
      title: 'Live Tracked LLM Count Badge',
      svg: '/badges/models-tracked.svg',
      target: `${baseUrl}/`,
      alt: 'CostOpsLab Live LLM Prices',
    },
    {
      title: 'Live Cheapest Paid LLM Badge',
      svg: '/badges/cheapest-llm.svg',
      target: `${baseUrl}/guides/cheapest-llm-apis-live-ranking/`,
      alt: 'Cheapest Paid LLM API',
    },
    {
      title: 'Self-Hosted n8n TCO Badge',
      svg: '/badges/n8n-vs-zapier.svg',
      target: `${baseUrl}/calculators/automation-cost/`,
      alt: 'Self-Host n8n TCO Calculator',
    },
  ];

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Free Embeddable SVG Badges • Auto-Updated Daily</div>
      <h1>Live AI Pricing &amp; Automation Badges for READMEs</h1>
      <p class="lead">Drop auto-updating SVG pricing badges into your GitHub README, engineering docs, or blog posts. Served from Cloudflare's edge CDN and refreshed daily from official public APIs.</p>
    </section>

    <div class="grid-3">
      ${items
        .map((it) => {
          const md = `[![${it.alt}](${baseUrl}${it.svg})](${it.target})`;
          return `<article class="card">
        <h3>${escapeHtml(it.title)}</h3>
        <div class="mt-2 mb-2"><img src="${escapeHtml(it.svg)}" alt="${escapeHtml(it.alt)}" /></div>
        <div class="stat-label" style="margin-bottom:6px;">Markdown Snippet</div>
        <div class="code-inline" style="width:100%;font-size:0.76rem;white-space:pre-wrap;word-break:break-all;">${escapeHtml(md)}</div>
      </article>`;
        })
        .join('')}
    </div>
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Embeddable Live LLM Pricing SVG Badges',
    description: 'Free auto-updated SVG badges for GitHub READMEs showing live LLM API pricing counts, cheapest paid models, and self-hosted n8n savings.',
    canonicalPath: '/badges/',
    activeNav: 'guides',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildLlmsFullTxt(site, catalog, platformsData, topModels, pairs) {
  const baseUrl = site.domain.replace(/\/$/, '');
  const paidCheapest = selectCleanCanonicalPaidModels(catalog.models)
    .filter((m) => m.blendedPer1M > 0)
    .sort((a, b) => a.blendedPer1M - b.blendedPer1M)
    .slice(0, 25);

  return `# ${site.brandName} — Full Live Pricing & TCO Reference (llms-full.txt)
> Canonical URL: ${baseUrl}/
> Last automated sync: ${catalog.syncedAt}
> Models tracked: ${catalog.stats.totalModels} across ${catalog.providers.length} providers
> License for citation: Free to cite with attribution link to ${baseUrl}

## 1. Core Interactive Tools
- Live LLM API Cost Calculator (${catalog.stats.totalModels} models): ${baseUrl}/
- AI Automation Project Profit & Client Retainer Margin Calculator: ${baseUrl}/calculators/ai-automation-profit/
- Zapier vs Make vs Self-Hosted n8n TCO Calculator: ${baseUrl}/calculators/automation-cost/
- AI Voice Agent Cost Estimator (TTS + STT + Telephony + LLM): ${baseUrl}/calculators/ai-voice-agent-cost/
- Free 18-Node n8n Multi-Provider AI Cost Guard Workflow (JSON): ${baseUrl}/templates/multi-provider-ai-cost-guard/
- Engineering Guides Directory: ${baseUrl}/guides/
- Live Cheapest LLM APIs Ranking: ${baseUrl}/guides/cheapest-llm-apis-live-ranking/
- 5 Counter-Intuitive LLM API Pricing Findings (Live Study): ${baseUrl}/guides/llm-api-pricing-findings/
- Daily LLM Price Change Radar & Historical Price Index: ${baseUrl}/price-changes/
- Open-Source MCP Server Directory (${catalog.mcpPackages.length} npm packages): ${baseUrl}/mcp-directory/
- Production Self-Hosted n8n & AI Spend-Guard Starter Packs: ${baseUrl}/packs/

## 2. Top ${topModels.length} Individual LLM API Pricing Pages (USD per 1M Tokens)
| Model | Provider | Input / 1M | Output / 1M | Cache Read / 1M | Context | Calculator URL |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- |
${topModels
  .map(
    (m) =>
      `| ${cleanModelName(m.name)} | ${m.provider} | ${fmtRate(m.promptPer1M)} | ${fmtRate(m.completionPer1M)} | ${m.cacheReadPer1M !== null ? fmtRate(m.cacheReadPer1M) : '—'} | ${m.contextLength || '—'} | ${baseUrl}/pricing/${m.slug}/ |`
  )
  .join('\n')}

## 3. Top 25 Cheapest Paid LLM APIs Right Now
${paidCheapest
  .map(
    (m, i) =>
      `${i + 1}. **${m.name}** (${m.id}): ${fmtRate(m.promptPer1M)} in / ${fmtRate(m.completionPer1M)} out per 1M tokens (blended ${fmtRate(m.blendedPer1M)}) — ${baseUrl}/models/${m.provider}/`
  )
  .join('\n')}

## 4. Workflow Automation Cost Benchmarks (Zapier vs Make vs Self-Hosted n8n)
${platformsData.platforms
  .map(
    (p) =>
      `- **${p.name}** (${p.billingUnit}): ${p.notes} — benchmark at ${baseUrl}/calculators/automation-cost/`
  )
  .join('\n')}

## 5. Top Head-to-Head Model Comparisons
${pairs
  .slice(0, 30)
  .map(
    (p) =>
      `- ${p.a.name} vs ${p.b.name}: ${fmtRate(p.a.promptPer1M)}/${fmtRate(p.a.completionPer1M)} vs ${fmtRate(p.b.promptPer1M)}/${fmtRate(p.b.completionPer1M)} per 1M tokens — ${baseUrl}/compare/${p.slug}/`
  )
  .join('\n')}
`;
}
