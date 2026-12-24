import { calculatePlatformTierCost, formatUsd } from './pricing.mjs';
import { selectCleanCanonicalPaidModels } from './catalog-quality.mjs';
import { escapeHtml, renderLayout, renderPriceAlertBox } from './templates.mjs';

// Update manually only when legal terms actually change (never tied to daily catalog build date).
const PRIVACY_LAST_UPDATED = 'December 24, 2026';

export function buildPrivacyPage(site, monetization, catalog) {
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Compliance &amp; Privacy • Last Updated ${PRIVACY_LAST_UPDATED}</div>
      <h1>Privacy Policy</h1>
      <p class="lead">${escapeHtml(site.brandName)} is built to be privacy-first. All cost calculators execute locally inside your browser with no login or advertising cookies required.</p>
    </section>
    <div class="card">
      <h2>1. Data We Collect</h2>
      <p><strong>Free Calculators &amp; Directories:</strong> When you use our LLM cost calculators, automation TCO benchmarks, or MCP directory, all calculations run locally in your browser. We do not collect, transmit, store, or sell your prompt volumes, token counts, or business workload numbers.</p>
      <p><strong>Digital Product Purchases:</strong> Checkout, payment processing, fraud prevention, and global tax (VAT/Sales Tax) collection are handled by our checkout and Merchant of Record partners (<strong>Creem</strong> and <strong>Gumroad</strong>). We only receive your order ID, product purchased, and email address so our automated fulfillment service can deliver your download link, commercial license key, and product updates.</p>
      <h2>2. Privacy-First Analytics &amp; Session Storage</h2>
      <p>We do not set advertising cookies or cross-site tracking pixels. To measure aggregate site usage (calculator interactions, CSV exports, free template downloads, and checkout link clicks), our page script sends lightweight event counters (event name, optional product/channel label, and a random per-session <code>eventId</code> stored in browser <code>sessionStorage</code> solely for deduplication) to our self-hosted Cloudflare Worker endpoint (<code>costopslab-fulfillment.leozhou8966.workers.dev/events</code>). No calculator inputs, personal identifiers, or persistent cookies are collected.</p>
      <h2>3. Data Retention &amp; Deletion</h2>
      <p>Order fulfillment records are retained solely for license verification, customer support, and statutory accounting compliance. You may request export or deletion of your support correspondence at any time by emailing <a href="mailto:${escapeHtml(site.contactEmail)}">${escapeHtml(site.contactEmail)}</a>.</p>
      <h2>4. Contact</h2>
      <p>Questions regarding privacy can be sent to <a href="mailto:${escapeHtml(site.contactEmail)}">${escapeHtml(site.contactEmail)}</a>.</p>
    </div>
  `;
  return renderLayout({
    site,
    monetization,
    title: 'Privacy Policy',
    description: `Privacy policy for ${site.brandName} calculators, live pricing directory, and digital starter kits.`,
    canonicalPath: '/privacy/',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildTermsPage(site, monetization, catalog) {
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Terms &amp; Commercial License</div>
      <h1>Terms of Service</h1>
      <p class="lead">Clear, plain-English terms governing your use of ${escapeHtml(site.brandName)} calculators, pricing data, and downloadable developer starter kits.</p>
    </section>
    <div class="card">
      <h2>1. Informational Pricing &amp; Calculators</h2>
      <p>Live AI model pricing and automation platform tiers are synced daily from public pricing feeds (OpenRouter Models API, with LiteLLM fallback) and published vendor rate cards for planning and benchmarking purposes. Aggregator routing rates may differ from direct vendor list prices or enterprise contracts—always verify final billing terms directly with your API or cloud vendor before committing production spend.</p>
      <h2>2. Digital Product Commercial License</h2>
      <p>When you purchase any ${escapeHtml(site.brandName)} starter pack, you receive a perpetual, non-exclusive, single-seat commercial license to:</p>
      <ul>
        <li>Deploy and modify the Docker configs, Cloudflare Worker scripts, and n8n JSON workflows for unlimited personal, internal business, and client projects;</li>
        <li>Keep full ownership of any applications or automations you build using the templates.</li>
      </ul>
      <p><strong>Restrictions:</strong> You may not redistribute, resell, or repackage the raw starter pack files as a competing template bundle or public download.</p>
      <h2>3. Checkout, Taxes &amp; Billing</h2>
      <p>All purchases are processed securely through our checkout and Merchant of Record partners (Creem and Gumroad), which handle payment security, global VAT/GST/sales tax compliance, and receipts.</p>
      <h2>4. Limitation of Liability</h2>
      <p>Software configurations and calculators are provided "as is" without warranty of uninterrupted uptime. ${escapeHtml(site.brandName)} is not liable for indirect damages or third-party cloud/API overages.</p>
      <h2>5. Support Contact</h2>
      <p>For licensing or technical support inquiries, contact <a href="mailto:${escapeHtml(site.contactEmail)}">${escapeHtml(site.contactEmail)}</a>.</p>
    </div>
  `;
  return renderLayout({
    site,
    monetization,
    title: 'Terms of Service & Commercial License',
    description: `Terms of service and commercial software license for ${site.brandName} digital starter packs.`,
    canonicalPath: '/terms/',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildRefundPolicyPage(site, monetization, catalog) {
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">14-Day Technical Refund Guarantee</div>
      <h1>Refund Policy</h1>
      <p class="lead">We stand behind the engineering quality of every starter kit we ship. If a pack does not work as documented, we make it right.</p>
    </section>
    <div class="card">
      <h2>14-Day Technical Refund Guarantee</h2>
      <p>Because our products are instant-download digital engineering kits (Docker configs, Cloudflare Workers, and n8n workflow JSONs), we offer a fair <strong>14-day conditional refund guarantee</strong> from your purchase date if:</p>
      <ul>
        <li>The included code, workflow JSON, or setup steps fail to function as documented and our support cannot resolve the issue;</li>
        <li>You made an accidental duplicate purchase; or</li>
        <li>The pack does not match the file list and capabilities described on the product page.</li>
      </ul>
      <h2>How to Request a Refund</h2>
      <p>Email <a href="mailto:${escapeHtml(site.contactEmail)}">${escapeHtml(site.contactEmail)}</a> with your Order ID and purchase email within 14 days. Refund requests are reviewed and processed within 2 business days through our checkout partner (Creem or Gumroad) back to your original payment method.</p>
    </div>
  `;
  return renderLayout({
    site,
    monetization,
    title: 'Refund Policy (14-Day Technical Guarantee)',
    description: `14-day technical refund policy for ${site.brandName} downloadable automation starter kits.`,
    canonicalPath: '/refund-policy/',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildAboutPage(site, monetization, catalog) {
  const syncDate = (catalog.syncedAt || '').slice(0, 10);
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Built by Leo Zhou • Open-Source Datasets • Synced Daily (${escapeHtml(syncDate)})</div>
      <h1>About ${escapeHtml(site.brandName)}</h1>
      <p class="lead">Built and maintained by <strong>Leo Zhou</strong> — an independent developer who got tired of outdated LLM pricing screenshots and broken spreadsheet math when sizing OpenRouter bills and deciding between Zapier, Make.com, and self-hosted n8n.</p>
    </section>

    <section class="card mb-2" aria-label="Maintainer profile and verifiable links">
      <div class="flex-row" style="justify-content:space-between;align-items:flex-start;gap:18px;">
        <div style="max-width:680px;">
          <span class="pill pill-green">Verified Maintainer</span>
          <h2 style="margin:8px 0 8px;">Who Runs ${escapeHtml(site.brandName)}?</h2>
          <p class="muted" style="margin:0 0 10px;font-size:0.92rem;">CostOpsLab is not an anonymous agency or drop-shipped template site. Every calculator, data pipeline, Docker config, and n8n workflow is maintained publicly by <strong>Leo Zhou</strong> (<code>@leozhou8966-tech</code>). You can inspect our daily automated commit history and free MIT repositories before ever spending a cent.</p>
          <div class="link-list">
            <a class="link-chip" href="https://github.com/leozhou8966-tech" target="_blank" rel="noopener">GitHub (@leozhou8966-tech) →</a>
            <a class="link-chip" href="https://github.com/leozhou8966-tech/llm-api-pricing-live/commits/main" target="_blank" rel="noopener">Live Daily Commit Log →</a>
            <a class="link-chip" href="https://dev.to/costopslab" target="_blank" rel="noopener">DEV.to Engineering Notes →</a>
            <a class="link-chip" href="https://costopslab.hashnode.dev/" target="_blank" rel="noopener">Hashnode Blog →</a>
            <a class="link-chip" href="https://costopslab.gumroad.com/" target="_blank" rel="noopener">Gumroad Storefront →</a>
          </div>
        </div>
        <div class="stat-box" style="min-width:250px;">
          <div class="stat-label">Direct Human Support</div>
          <div style="font-weight:700;margin-top:6px;"><a href="mailto:${escapeHtml(site.contactEmail)}">${escapeHtml(site.contactEmail)}</a></div>
          <div class="stat-sub" style="margin-top:6px;">Self-serve developer kits; human email replies within 2–3 business days (custom server installation/DevOps labor is not included).</div>
        </div>
      </div>
    </section>

    <div class="grid-2">
      <div class="card">
        <h2 style="margin-top:0;">How Data Is Synced &amp; Known Caveats</h2>
        <p class="muted" style="font-size:0.9rem;">Instead of hand-editing blog posts that go stale every few weeks, a GitHub Actions job rebuilds this static site daily:</p>
        <ul style="font-size:0.88rem;color:var(--muted);padding-left:18px;">
          <li><strong>${catalog.stats.totalModels} LLM Models</strong> pulled daily from OpenRouter's public models API (with LiteLLM's open pricing registry as automatic fallback).</li>
          <li><strong>${catalog.stats.totalMcpPackages} MCP Packages</strong> pulled daily from the public npm search API.</li>
          <li><strong>Automation TCO Tiers</strong> modeled against published public plans for Zapier, Make.com (credits), n8n Cloud, and a flat $6/mo 2vCPU VPS.</li>
        </ul>
        <p class="muted" style="font-size:0.84rem;margin-bottom:0;"><strong>Caveats:</strong> Public list prices only — enterprise committed-use discounts, regional VAT, and DevOps setup time are not included in default formulas.</p>
      </div>
      <div class="card">
        <h2 style="margin-top:0;">Open Source &amp; Safe MoR Checkout</h2>
        <p class="muted" style="font-size:0.9rem;">All calculators run 100% client-side with zero login walls. Judge our engineering quality through our free MIT repositories first:</p>
        <ul style="font-size:0.88rem;color:var(--muted);padding-left:18px;">
          <li><strong>Daily LLM Pricing CSV/JSON (MIT):</strong> <a href="https://github.com/leozhou8966-tech/llm-api-pricing-live" target="_blank" rel="noopener">github.com/leozhou8966-tech/llm-api-pricing-live</a></li>
          <li><strong>Free n8n + Postgres + Caddy Lite Repo (MIT):</strong> <a href="https://github.com/leozhou8966-tech/n8n-docker-caddy-starter" target="_blank" rel="noopener">github.com/leozhou8966-tech/n8n-docker-caddy-starter</a></li>
          <li><strong>Payment Security:</strong> Optional starter kits check out exclusively via <strong>Creem</strong> or <strong>Gumroad</strong> (Merchants of Record). Your card or PayPal details never touch our servers, and every order includes a <a href="/refund-policy/">14-day refund guarantee</a>.</li>
        </ul>
        <div class="flex-row mt-2">
          <a class="btn btn-primary" href="/packs/">Inspect Starter Kits &amp; Code Previews</a>
          <a class="btn btn-outline" href="/refund-policy/">14-Day Refund Policy</a>
        </div>
      </div>
    </div>
  `;
  return renderLayout({
    site,
    monetization,
    title: `About & Maintainer (Leo Zhou)`,
    description: `Meet Leo Zhou, the independent developer behind ${site.brandName}. Inspect our live GitHub commit history, MIT open-source repos, payment security, and 14-day refund guarantee.`,
    canonicalPath: '/about/',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildCheapestLlmsGuide(site, monetization, catalog) {
  const paid = selectCleanCanonicalPaidModels(catalog.models);
  const cheapest25 = [...paid].sort((a, b) => a.blendedPer1M - b.blendedPer1M).slice(0, 25);
  const bestCache = paid
    .filter((m) => m.cacheReadPer1M !== null && m.cacheReadPer1M < m.promptPer1M * 0.9)
    .sort((a, b) => a.cacheReadPer1M / a.promptPer1M - b.cacheReadPer1M / b.promptPer1M)
    .slice(0, 15);
  const largestCtx = [...paid].sort((a, b) => b.contextLength - a.contextLength).slice(0, 12);

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Auto-Ranked Live • ${catalog.stats.totalModels} Models Scanned Daily</div>
      <h1>Cheapest Production LLM APIs (Live Daily Ranking)</h1>
      <p class="lead">Automatically ranked from ${paid.length} verified canonical paid models (out of ${catalog.stats.totalModels} endpoints across ${catalog.stats.totalProviders} providers) using a standard 3:1 input-to-output blended token formula. Anomalous upstream rates and non-text endpoints are filtered out automatically.</p>
    </section>

    <h2>Top 25 Lowest-Cost Paid LLM APIs (Blended $/1M Tokens)</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>#</th><th>Model</th><th>Provider</th><th>Input / 1M</th><th>Output / 1M</th><th>Blended / 1M</th><th>Context</th></tr>
        </thead>
        <tbody>
          ${cheapest25
            .map(
              (m, idx) => `<tr>
            <td class="mono">${idx + 1}</td>
            <td><strong>${escapeHtml(m.name)}</strong><br /><span class="mono muted" style="font-size:0.78rem;">${escapeHtml(m.id)}</span></td>
            <td><a href="/models/${escapeHtml(m.provider)}/">${escapeHtml(m.provider)}</a></td>
            <td class="mono">$${m.promptPer1M}</td>
            <td class="mono">$${m.completionPer1M}</td>
            <td class="mono highlight-winner"><strong>$${m.blendedPer1M}</strong></td>
            <td class="mono">${m.contextLength.toLocaleString('en-US')}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <h2>Top 15 Best Prompt-Caching Discounts</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Model</th><th>Uncached Input / 1M</th><th>Cache Read / 1M</th><th>Cache Discount</th></tr>
        </thead>
        <tbody>
          ${bestCache
            .map((m) => {
              const disc = Math.round((1 - m.cacheReadPer1M / m.promptPer1M) * 100);
              return `<tr>
                <td><strong>${escapeHtml(m.name)}</strong></td>
                <td class="mono">$${m.promptPer1M}</td>
                <td class="mono">$${m.cacheReadPer1M}</td>
                <td class="mono" style="color:var(--emerald);font-weight:700;">-${disc}%</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>

    <h2>Top 12 Largest Context Window Models</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Model</th><th>Context Window</th><th>Input / 1M</th><th>Output / 1M</th></tr></thead>
        <tbody>
          ${largestCtx
            .map(
              (m) => `<tr>
            <td><strong>${escapeHtml(m.name)}</strong></td>
            <td class="mono"><strong>${m.contextLength.toLocaleString('en-US')} tokens</strong></td>
            <td class="mono">$${m.promptPer1M}</td>
            <td class="mono">$${m.completionPer1M}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;">Auto-Route High-Volume Prompts to Budget Models</h3>
        <p>Enforce configurable daily USD spend limits and automatically downgrade to low-cost fallback models when approaching your daily budget with our Cloudflare Worker kit.</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="/packs/#ai-cost-guard-kit">Explore AI Cost Guard Kit ($19)</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="/">Open Live Calculator</a>
      </div>
    </div>
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Cheapest LLM APIs Ranked Live (Daily Pricing Benchmark)',
    description:
      `Live daily ranking of the 25 cheapest production LLM APIs, biggest prompt-caching discounts, and largest context windows across ${catalog.stats.totalModels} models.`,
    canonicalPath: '/guides/cheapest-llm-apis-live-ranking/',
    activeNav: 'guides',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildSelfHostN8nGuide(site, monetization, catalog, platformsData) {
  const milestones = [1000, 5000, 15000, 50000, 150000].map((runs) => {
    const res = platformsData.platforms.map((p) => calculatePlatformTierCost(p, runs, 6));
    return { runs, z: res[0], m: res[1], nc: res[2], ns: res[3] };
  });

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Automation TCO Playbook • Data-Backed Break-Even</div>
      <h1>When Does Self-Hosted n8n Beat Zapier &amp; Make.com? (Exact Math)</h1>
      <p class="lead">At 1,000 runs/month, managed tools save time. Above 5,000 multi-step runs/month, per-task billing explodes while a $6 VPS running self-hosted n8n stays flat.</p>
    </section>

    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Monthly Runs (×6 Steps)</th><th>Zapier</th><th>Make.com</th><th>n8n Cloud</th><th>Self-Hosted n8n</th><th>12-Mo Savings vs Zapier</th></tr>
        </thead>
        <tbody>
          ${milestones
            .map(
              (r) => `<tr>
            <td class="mono"><strong>${r.runs.toLocaleString('en-US')}</strong></td>
            <td class="mono">${formatUsd(r.z.monthlyUsd)}/mo</td>
            <td class="mono">${formatUsd(r.m.monthlyUsd)}/mo</td>
            <td class="mono">${formatUsd(r.nc.monthlyUsd)}/mo</td>
            <td class="mono highlight-winner"><strong>${formatUsd(r.ns.monthlyUsd)}/mo</strong></td>
            <td class="mono" style="color:var(--emerald);font-weight:700;">${formatUsd((r.z.monthlyUsd - r.ns.monthlyUsd) * 12)}/yr</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <h2>Decision Framework</h2>
    <div class="grid-3">
      <div class="card">
        <h3>Under 1,500 Runs / Month</h3>
        <p class="muted" style="font-size:0.9rem;">Stay on <strong>Make.com</strong> (~$10.59/mo) or n8n Cloud. At very low volume, convenience beats server setup.</p>
        <a class="btn btn-outline mt-1" href="${escapeHtml(monetization.affiliates.make.url)}" target="_blank" rel="noopener sponsored">${escapeHtml(monetization.affiliates.make.cta)}</a>
      </div>
      <div class="card highlight-winner">
        <h3>5,000 – 200,000 Runs / Month</h3>
        <p class="muted" style="font-size:0.9rem;"><strong>Self-hosted n8n on a $6–$12 VPS</strong> cuts annual automation costs by 85%–98% with zero per-step penalty.</p>
        <a class="btn btn-emerald mt-1" href="/packs/#n8n-production-starter-pack">Deploy in 20 Min ($29 Pack)</a>
      </div>
      <div class="card">
        <h3>Production Safety Checklist</h3>
        <p class="muted" style="font-size:0.9rem;">Always pair self-hosted n8n with PostgreSQL (not SQLite), Caddy automatic HTTPS, daily gzipped DB backups with SHA-256 verification, and an external uptime sentinel.</p>
        <a class="btn btn-outline mt-1" href="/calculators/automation-cost/">Run Your Own Numbers →</a>
      </div>
    </div>
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Self-Hosted n8n vs Zapier vs Make.com Break-Even Guide',
    description:
      'Exact monthly and annual break-even math comparing Zapier tasks, Make operations, n8n Cloud, and $6/mo self-hosted n8n VPS deployments.',
    canonicalPath: '/guides/self-host-n8n-vs-zapier-make/',
    activeNav: 'guides',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildSpendCapGuide(site, monetization, catalog) {
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">AI Engineering Playbook • Runaway Loop Protection</div>
      <h1>How to Prevent $500 Overnight AI Agent Bills with Edge Circuit-Breakers</h1>
      <p class="lead">One stuck retry loop calling a frontier reasoning model can burn hundreds of dollars before sunrise. Implement a 3-layer circuit-breaker cost guard at the edge on Cloudflare Workers (free-tier eligibility depends on request and KV usage).</p>
    </section>

    <div class="grid-3">
      <div class="card">
        <h3>Layer 1: Edge Daily Circuit-Breaker</h3>
        <p class="muted" style="font-size:0.9rem;">Route SDK calls through a lightweight Cloudflare Worker proxy that tracks cumulative daily token spend in KV and trips HTTP 429 once recorded spend crosses your threshold.</p>
      </div>
      <div class="card">
        <h3>Layer 2: Soft-Threshold Auto-Fallback</h3>
        <p class="muted" style="font-size:0.9rem;">At 80% of daily budget, automatically downgrade non-critical calls from $8/$40 frontier models to sub-$0.50 models instead of breaking production UX.</p>
      </div>
      <div class="card">
        <h3>Layer 3: Silent Operator Alert</h3>
        <p class="muted" style="font-size:0.9rem;">Fire an instant Feishu, Slack, or Telegram webhook only when a threshold trips—staying completely silent on normal operating days.</p>
      </div>
    </div>

    <div class="honest-box">
      <h3 style="margin:0 0 6px;">Important Engineering Caveat: Circuit-Breaker vs. Penny-Exact Atomic Lock</h3>
      <p class="muted" style="margin:0;font-size:0.88rem;">Cloudflare KV is an eventually consistent global store (~60s propagation), and token usage is finalized when an API call returns (or estimated heuristically on <code>stream: true</code> SSE responses). Concurrent bursts can briefly overshoot your target by a small margin before tripping—so treat edge KV guards as a <strong>runaway-loop circuit breaker</strong> (stopping $500 overnight disasters) alongside provider-level monthly billing limits.</p>
    </div>

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;">Skip Writing Proxy Boilerplate From Scratch</h3>
        <p>Deploy our tested, OpenAI-compatible Cloudflare Worker circuit-breaker + fallback router (supports JSON &amp; SSE streaming) in 5 minutes.</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="/packs/#ai-cost-guard-kit">Get AI Cost Guard Kit ($19)</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="/templates/multi-provider-ai-cost-guard/">Free n8n Spend Alert Template</a>
      </div>
    </div>
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Prevent Runaway AI API Bills with Edge Circuit-Breakers & Fallback Routing',
    description:
      'Production architecture guide for guarding daily LLM API spend using a Cloudflare Worker circuit-breaker proxy, automatic budget model fallback, and silent anomaly alerts.',
    canonicalPath: '/guides/ai-api-spend-cap-playbook/',
    activeNav: 'guides',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildPriceChangesPage(site, monetization, catalog, priceIndexHistory = []) {
  const { newlyAdded = [], priceDrops = [], priceIncreases = [] } = catalog.changes || {};
  const latestIdx = priceIndexHistory[priceIndexHistory.length - 1] || null;
  const indexSectionHtml = latestIdx
    ? `
    <h2>CostOpsLab AI API Price Index (Standardized Workloads)</h2>
    <p class="muted" style="margin-top:-6px;font-size:0.9rem;">Tracked daily against fixed token &amp; cache benchmarks so model churn never masks true longitudinal cost trends:</p>
    <section class="grid-4 mb-2">
      <div class="stat-box highlight-winner">
        <div class="stat-label">Median Paid Model</div>
        <div class="stat-value">$${latestIdx.medianBlendedPer1M}/1M</div>
        <div class="stat-sub">${latestIdx.canonicalPaidModels} canonical paid models</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Support Bot Benchmark</div>
        <div class="stat-value">$${latestIdx.workloads?.supportBotMonthlyUsd}/mo</div>
        <div class="stat-sub">15k req/day • Top-15 ≥128K budget cohort</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Coding Agent Benchmark</div>
        <div class="stat-value">$${Number(latestIdx.workloads?.codingAgentMonthlyUsd || 0).toLocaleString('en-US')}/mo</div>
        <div class="stat-sub">2k req/day (8k/1.5k tok, 65% cache)</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Doc Extraction Benchmark</div>
        <div class="stat-value">$${latestIdx.workloads?.docExtractionMonthlyUsd}/mo</div>
        <div class="stat-sub">10k req/day (4k/500 tok, ≤$1/1M cohort)</div>
      </div>
    </section>`
    : '';

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Automated Daily Diff &amp; Price Index • ${escapeHtml((catalog.syncedAt || '').slice(0, 10))}</div>
      <h1>Live AI API Price Index &amp; Daily Rate-Cut Radar</h1>
      <p class="lead">Tracks standardized monthly AI workload costs over time and automatically flags newly listed LLM models and ≥3% API price adjustments across ${catalog.stats.totalModels} endpoints.</p>
    </section>

    ${indexSectionHtml}

    ${renderPriceAlertBox({ modelCount: catalog.stats.totalModels })}

    <h2>Recently Tracked / Newly Added Models</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Model</th><th>Model ID</th><th>Input / 1M</th><th>Output / 1M</th></tr></thead>
        <tbody>
          ${(newlyAdded.length ? newlyAdded : catalog.models.slice(0, 10))
            .map(
              (m) => `<tr>
            <td><strong>${escapeHtml(m.name)}</strong></td>
            <td class="mono muted" style="font-size:0.82rem;">${escapeHtml(m.id)}</td>
            <td class="mono">$${m.promptPer1M}</td>
            <td class="mono">$${m.completionPer1M}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    ${
      priceDrops.length || priceIncreases.length
        ? `<h2>Detected Price Changes</h2>
      <div class="table-wrap"><table><thead><tr><th>Model</th><th>Previous Blended</th><th>New Blended</th><th>Change</th></tr></thead><tbody>
      ${[...priceDrops, ...priceIncreases]
        .map(
          (c) => `<tr><td><strong>${escapeHtml(c.name)}</strong></td><td class="mono">$${c.oldBlended}</td><td class="mono">$${c.newBlended}</td><td class="mono">${c.deltaPct > 0 ? '+' : ''}${c.deltaPct}%</td></tr>`
        )
        .join('')}
      </tbody></table></div>`
        : `<div class="card mt-2"><p class="muted" style="margin:0;">No ≥3% token rate shifts detected on the latest daily diff. Subscribe via <a href="/feed.xml">RSS Feed</a> to monitor future drops automatically.</p></div>`
    }
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Live AI API Price Changes & New Model Radar',
    description:
      'Automated daily tracker of new AI model releases and API token price drops across Anthropic, OpenAI, Google, DeepSeek, Meta, and Qwen.',
    canonicalPath: '/price-changes/',
    activeNav: 'guides',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildPricingFindingsGuide(site, monetization, catalog, platformsData) {
  const paid = selectCleanCanonicalPaidModels(catalog.models);
  const sortedBlended = [...paid].sort((a, b) => a.blendedPer1M - b.blendedPer1M);
  const cheapest = sortedBlended[0];
  const priciest = sortedBlended[sortedBlended.length - 1];
  const medianBlended = sortedBlended[Math.floor(sortedBlended.length / 2)]?.blendedPer1M || 0;
  const spreadX = cheapest?.blendedPer1M > 0 ? Math.round(priciest.blendedPer1M / cheapest.blendedPer1M) : 0;
  const sub50 = paid.filter((m) => m.blendedPer1M <= 0.5);
  const sub50Pct = paid.length ? Math.round((sub50.length / paid.length) * 100) : 0;

  const byRatio = paid
    .map((m) => ({
      ...m,
      outInRatio: Number((m.completionPer1M / m.promptPer1M).toFixed(1)),
    }))
    .sort((a, b) => b.outInRatio - a.outInRatio);
  const medianRatio = byRatio[Math.floor(byRatio.length / 2)]?.outInRatio || 4;
  const topRatios = byRatio.slice(0, 6);

  const withCache = paid
    .filter((m) => m.cacheReadPer1M !== null && m.cacheReadPer1M < m.promptPer1M * 0.9)
    .map((m) => ({
      ...m,
      cacheDiscPct: Math.round((1 - m.cacheReadPer1M / m.promptPer1M) * 100),
    }))
    .sort((a, b) => b.cacheDiscPct - a.cacheDiscPct || b.promptPer1M - a.promptPer1M);
  const cacheSharePct = paid.length ? Math.round((withCache.length / paid.length) * 100) : 0;
  const topCache = withCache.slice(0, 6);

  const longCtx = paid
    .filter((m) => m.contextLength >= 500000)
    .sort((a, b) => a.blendedPer1M - b.blendedPer1M);
  const cheapestLongCtx = longCtx.slice(0, 5);

  // Automation break-even numbers at 15,000 runs x 6 steps
  const autoRows = platformsData.platforms.map((p) => calculatePlatformTierCost(p, 15000, 6));
  const zapierMo = autoRows.find((r) => r.id === 'zapier')?.monthlyUsd || 0;
  const makeMo = autoRows.find((r) => r.id === 'make')?.monthlyUsd || 0;
  const selfMo = autoRows.find((r) => r.id === 'n8n-self-hosted')?.monthlyUsd || 6;

  const syncDate = (catalog.syncedAt || new Date().toISOString()).slice(0, 10);
  const baseUrl = site.domain.replace(/\/$/, '');

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Live Data Report • Auto-Updated Daily (${escapeHtml(syncDate)}) • ${catalog.stats.totalModels} Models</div>
      <h1>I Analyzed ${catalog.stats.totalModels} LLM API Prices — 5 Counter-Intuitive Findings</h1>
      <p class="lead">Instead of relying on static blog screenshots that go stale in two weeks, we pull live routing rates from OpenRouter's public API across ${catalog.stats.totalProviders} providers every 24 hours and filter out upstream pricing anomalies. Here are five real pricing patterns that consistently surprise engineering teams.</p>
    </section>

    <section class="grid-4 mb-2">
      <div class="stat-box">
        <div class="stat-label">Verified Paid Models</div>
        <div class="stat-value">${paid.length}</div>
        <div class="stat-sub">Clean canonical endpoints of ${catalog.stats.totalModels}</div>
      </div>
      <div class="stat-box highlight-winner">
        <div class="stat-label">Median Blended Rate</div>
        <div class="stat-value">$${medianBlended}/1M</div>
        <div class="stat-sub">${sub50Pct}% (${sub50.length}) are ≤ $0.50/1M</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Price Spread</div>
        <div class="stat-value">${spreadX.toLocaleString('en-US')}×</div>
        <div class="stat-sub">$${cheapest.blendedPer1M} to $${priciest.blendedPer1M}/1M</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Prompt Caching Adoption</div>
        <div class="stat-value">${cacheSharePct}%</div>
        <div class="stat-sub">${withCache.length} models discount cache reads</div>
      </div>
    </section>

    <h2>1. A ${spreadX.toLocaleString('en-US')}× Price Spread — and ${sub50Pct}% of Paid Models Now Cost Under $0.50/1M</h2>
    <div class="card">
      <p style="margin-top:0;">Across ${paid.length} verified canonical paid endpoints, blended token rates (3:1 input/output) stretch from <strong>$${cheapest.blendedPer1M}/1M</strong> (${escapeHtml(cheapest.name)}) up to <strong>$${priciest.blendedPer1M}/1M</strong> (${escapeHtml(priciest.name)}). Yet the median paid model sits at just <strong>$${medianBlended}/1M</strong>, and <strong>${sub50.length} models (${sub50Pct}%)</strong> cost $0.50/1M or less.</p>
      <p class="muted" style="margin-bottom:0;"><strong>Practical takeaway:</strong> Routing simple classification, extraction, and Tier-1 support away from frontier models to a sub-$0.50 endpoint routinely cuts monthly API spend by 80%–95% with negligible quality loss. <a href="/guides/cheapest-llm-apis-live-ranking/">See the live Top 25 cheapest ranking →</a></p>
    </div>

    <h2>2. The Output-Token Multiplier Trap (Up to ${topRatios[0]?.outInRatio || 0}× Input Price)</h2>
    <div class="card mb-2">
      <p style="margin-top:0;">Most developers compare models by headline <em>input</em> price — even though the median paid model charges <strong>${medianRatio}×</strong> more for output tokens than input tokens. On reasoning and long-generation endpoints, that asymmetry gets steep:</p>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Model</th><th>Input / 1M</th><th>Output / 1M</th><th>Out / In Multiplier</th><th>Simulate</th></tr>
        </thead>
        <tbody>
          ${topRatios
            .map(
              (m) => `<tr>
            <td><strong>${escapeHtml(m.name)}</strong></td>
            <td class="mono">$${m.promptPer1M}</td>
            <td class="mono"><strong>$${m.completionPer1M}</strong></td>
            <td class="mono"><span class="pill pill-amber">${m.outInRatio}× output</span></td>
            <td><a href="/?a=${encodeURIComponent(m.id)}&amp;req=5000&amp;in=1500&amp;out=1200">Test long output →</a></td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
    <p class="muted mt-1" style="font-size:0.88rem;"><strong>Why it matters:</strong> A model advertised at a low headline input rate can easily outspend a balanced model if your agent produces long JSON payloads, code files, or hidden chain-of-thought reasoning tokens (which are billed at the output rate).</p>

    <h2>3. Prompt Caching Cuts Input Bills by Up to ${topCache[0]?.cacheDiscPct || 90}% — Flipping Model Rankings</h2>
    <div class="card mb-2">
      <p style="margin-top:0;"><strong>${withCache.length} of ${paid.length} verified paid models (${cacheSharePct}%)</strong> publish ≥10% discounted prompt-cache read rates. On agentic coding, RAG, or multi-turn support where 60%–85% of input tokens hit cache, a frontier model with a 90%+ cache-read discount can cost <em>less</em> on input than an uncached mid-tier model (note: providers like Anthropic also charge a cache-write surcharge on initial cache population):</p>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Model</th><th>Uncached Input / 1M</th><th>Cache Read / 1M</th><th>Output / 1M</th><th>Cache Discount</th></tr>
        </thead>
        <tbody>
          ${topCache
            .map(
              (m) => `<tr>
            <td><strong>${escapeHtml(m.name)}</strong></td>
            <td class="mono">$${m.promptPer1M}</td>
            <td class="mono highlight-winner"><strong>$${m.cacheReadPer1M}</strong></td>
            <td class="mono">$${m.completionPer1M}</td>
            <td class="mono" style="color:var(--emerald);font-weight:700;">-${m.cacheDiscPct}%</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <h2>4. 1M-Token Context Windows No Longer Carry a Luxury Tax</h2>
    <div class="card mb-2">
      <p style="margin-top:0;"><strong>${longCtx.length} paid models</strong> now support ≥500K token context windows, and the cheapest 1M-context models run at just <strong>$${cheapestLongCtx[0]?.blendedPer1M || 0.05}/1M blended</strong> — making whole-repository or full-PDF ingestion viable without complex chunking pipelines:</p>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Model</th><th>Context Window</th><th>Input / 1M</th><th>Output / 1M</th><th>Blended / 1M</th></tr>
        </thead>
        <tbody>
          ${cheapestLongCtx
            .map(
              (m) => `<tr>
            <td><strong>${escapeHtml(m.name)}</strong></td>
            <td class="mono"><strong>${m.contextLength.toLocaleString('en-US')} tokens</strong></td>
            <td class="mono">$${m.promptPer1M}</td>
            <td class="mono">$${m.completionPer1M}</td>
            <td class="mono highlight-winner"><strong>$${m.blendedPer1M}</strong></td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <h2>5. In Real Production Stacks, LLM Tokens Are Often NOT Your Biggest Bill</h2>
    <div class="grid-2">
      <div class="card">
        <h3>Workflow Orchestration (Zapier vs Make vs Self-Hosted n8n)</h3>
        <p class="muted" style="font-size:0.9rem;">At 15,000 workflow runs/month × 6 steps, per-task billing runs <strong>${formatUsd(zapierMo)}/mo on Zapier</strong> and <strong>${formatUsd(makeMo)}/mo on Make</strong> — compared to a flat <strong>${formatUsd(selfMo)}/mo</strong> VPS running self-hosted n8n. That is <strong>${formatUsd((zapierMo - selfMo) * 12)}/year</strong> saved before you touch a single LLM prompt.</p>
        <a class="btn btn-outline btn-sm" href="/calculators/automation-cost/?runs=15000&amp;steps=6">Run Automation TCO Math →</a>
      </div>
      <div class="card">
        <h3>AI Voice Agents (TTS Dominates 65%–80% of Spend)</h3>
        <p class="muted" style="font-size:0.9rem;">Teams routinely spend weeks shaving $0.0005/min off LLM tokens while voice synthesis (TTS) accounts for <strong>65%–80%</strong> of total per-minute phone-agent cost, and telephony + STT take another ~15%–20%.</p>
        <a class="btn btn-outline btn-sm" href="/calculators/ai-voice-agent-cost/">Open Voice Agent Estimator →</a>
      </div>
    </div>

    <div class="honest-box">
      <h3 style="margin:0 0 6px;">Methodology &amp; Raw Open-Source Data</h3>
      <p class="muted" style="margin:0;font-size:0.88rem;">All figures on this page are recomputed daily from OpenRouter's public models API (verified canonical paid text endpoints, excluding <code>:free</code>/<code>:batch</code>/alias duplicates, non-text audio/image models, and rows flagged by automated upstream sanity checks) using a 3:1 input-to-output blended rate. Tracks OpenRouter live routing rates (which may differ from direct vendor list prices or enterprise contracts). Download the raw daily CSV/JSON on <a href="https://github.com/leozhou8966-tech/llm-api-pricing-live" target="_blank" rel="noopener">GitHub (MIT)</a> or simulate your exact workload in our <a href="/">live ${catalog.stats.totalModels}-model calculator</a>.</p>
    </div>

    ${renderPriceAlertBox({ modelCount: catalog.stats.totalModels })}
  `;

  return renderLayout({
    site,
    monetization,
    title: `I Analyzed ${catalog.stats.totalModels} LLM API Prices — 5 Counter-Intuitive Findings`,
    description: `Live data study across ${catalog.stats.totalModels} LLM APIs: ${spreadX}x price spread, up to ${topRatios[0]?.outInRatio || 10}x output-to-input multipliers, ${topCache[0]?.cacheDiscPct || 90}% prompt-cache discounts, and sub-$0.06 1M-context models.`,
    canonicalPath: '/guides/llm-api-pricing-findings/',
    activeNav: 'guides',
    syncedAt: catalog.syncedAt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: `I Analyzed ${catalog.stats.totalModels} LLM API Prices — 5 Counter-Intuitive Findings`,
      dateModified: catalog.syncedAt,
      author: { '@type': 'Organization', name: site.brandName, url: baseUrl },
      mainEntityOfPage: `${baseUrl}/guides/llm-api-pricing-findings/`,
    },
    bodyHtml,
  });
}

export function buildFreeN8nTemplatePage(site, monetization, catalog) {
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Free MIT n8n Workflow JSON • 18 Nodes • No Email Gate</div>
      <h1>Free n8n Workflow: Multi-Provider AI Cost Guard (OpenRouter, OpenAI &amp; Anthropic)</h1>
      <p class="lead">Monitor live credits and 24-hour API burn across OpenRouter, OpenAI, and Anthropic in one automated n8n workflow. Evaluates Normal / Warning / Critical runway tiers, suppresses duplicate alerts for 6 hours, and routes notifications to Slack, Telegram, or any webhook.</p>
    </section>

    <section class="card mb-2">
      <div class="flex-row" style="justify-content:space-between;align-items:center;gap:16px;">
        <div style="max-width:650px;">
          <span class="pill pill-green">Verified JSON • n8n v1.40+</span>
          <h2 style="margin:8px 0 6px;">Download Importable Workflow JSON (Free)</h2>
          <p class="muted" style="margin:0;font-size:0.9rem;">Zero login wall. Download the JSON file, open your n8n canvas, and press <strong>Import from File</strong>. Disable any provider node you do not use—the normalizer handles partial setups cleanly.</p>
        </div>
        <div class="flex-row">
          <a class="btn btn-emerald" href="/downloads/multi-provider-ai-cost-guard-v2.json" download="multi-provider-ai-cost-guard-v2.json" data-evt="template_downloaded">Download Free n8n JSON →</a>
          <a class="btn btn-outline" href="https://github.com/leozhou8966-tech/n8n-docker-caddy-starter" target="_blank" rel="noopener">Free Docker Starter (MIT)</a>
        </div>
      </div>
    </section>

    <h2>How the 18-Node Architecture Works</h2>
    <div class="grid-3">
      <div class="card">
        <h3>1. Parallel Poll + Merge Gate</h3>
        <p class="muted" style="font-size:0.88rem;">Polls OpenRouter <code>/api/v1/credits</code>, OpenAI <code>/v1/organization/costs</code>, and Anthropic <code>/v1/organizations/cost_report</code> hourly with 10s timeouts, 2× retries, and a 3-input <strong>Merge</strong> barrier so downstream logic executes once.</p>
      </div>
      <div class="card">
        <h3>2. Runway Math &amp; 6h Cooldown</h3>
        <p class="muted" style="font-size:0.88rem;">Normalizes remaining balance &amp; 24h burn rate, flags <strong>Warning</strong> (&lt;$20) or <strong>Critical</strong> (&lt;$5 or &lt;48h estimated runway), and stores state in <code>$getWorkflowStaticData('global')</code> so your phone isn't spammed every hour.</p>
      </div>
      <div class="card">
        <h3>3. Error Trigger Fail-Safe</h3>
        <p class="muted" style="font-size:0.88rem;">Includes a dedicated <strong>Error Trigger</strong> branch so expired admin keys or upstream API outages notify you instead of failing silently.</p>
      </div>
    </div>

    <div class="honest-box">
      <h3 style="margin:0 0 6px;">Required API Keys &amp; Known Boundaries</h3>
      <ul style="margin:0;padding-left:18px;color:var(--muted);font-size:0.88rem;">
        <li><strong>OpenRouter:</strong> Standard API key with credit-read access (<code>OPENROUTER_API_KEY</code>).</li>
        <li><strong>OpenAI &amp; Anthropic:</strong> Organization billing endpoints require Admin API keys (<code>OPENAI_ADMIN_KEY</code>, <code>ANTHROPIC_ADMIN_KEY</code>). If you only use OpenRouter, simply disable the OpenAI and Anthropic HTTP nodes.</li>
        <li><strong>Polling vs. Mid-Flight Blocking:</strong> Because this n8n workflow polls hourly, it alerts shortly <em>after</em> spend spikes. If you also want an in-line request circuit-breaker that trips HTTP 429 and auto-downgrades models on the fly, pair it with our <a href="/packs/#ai-cost-guard-kit">$19 Cloudflare Worker Cost Guard Kit</a>.</li>
      </ul>
    </div>

    ${renderPriceAlertBox({ modelCount: catalog.stats.totalModels })}

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;">Need the Complete Self-Hosted n8n Production Stack?</h3>
        <p>Includes Docker Compose, PostgreSQL 16, Caddy 2 auto-HTTPS, a PostgreSQL backup script with gzip compression and 14-day retention (configure cron for daily backups; files are not encrypted by the script), and 3 importable n8n workflows ($29 one-time, or $39 bundled with the Worker Cost Guard).</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="/packs/#n8n-production-starter-pack">Inspect $29 Production Pack →</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="/calculators/ai-automation-profit/">Check Client Project Margin</a>
      </div>
    </div>
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Free n8n Workflow: Multi-Provider AI Cost Guard (OpenRouter, OpenAI, Anthropic)',
    description:
      'Download a free 18-node n8n workflow template to monitor OpenRouter, OpenAI, and Anthropic API spending with 48h runway alerts, 6-hour deduplication, and Slack/Telegram webhooks.',
    canonicalPath: '/templates/multi-provider-ai-cost-guard/',
    activeNav: 'guides',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

/**
 * Render a strictly client-facing proposal / quote HTML document for PDF printing.
 * SECURITY / COMMERCIAL BOUNDARY: Never accepts or renders internal LLM token costs,
 * retry waste, VPS/SaaS costs, labor hours, net profit USD, or agency margin percentages.
 */
export function renderClientQuoteDocumentHtml({
  agencyName = 'Your Agency',
  clientName = 'Client Company',
  projectTitle = 'Managed AI Automation Retainer',
  monthlyRetainerUsd = 0,
  oneTimeSetupUsd = 0,
  includedMonthlyRuns = 0,
  callsPerRun = 1,
  overagePolicy = '',
  quoteDate = new Date().toISOString().slice(0, 10),
  validDays = 30,
} = {}) {
  const esc = escapeHtml;
  const fmtMoney = (n) =>
    '$' +
    Math.max(0, Number(n || 0)).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const totalIncludedCalls = Math.max(0, Math.round(Number(includedMonthlyRuns || 0) * Number(callsPerRun || 1)));
  const validUntil = (() => {
    const d = new Date(quoteDate + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return `${validDays} days from issue`;
    d.setUTCDate(d.getUTCDate() + Number(validDays || 30));
    return d.toISOString().slice(0, 10);
  })();
  const defaultClause = `Includes up to ${Number(includedMonthlyRuns || 0).toLocaleString('en-US')} automated workflow runs/month (up to ${totalIncludedCalls.toLocaleString('en-US')} AI task executions). Automated daily spend safeguards and rate alerts are active. Sustained volume above 2x baseline triggers a mutual tier review before overage billing applies.`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(projectTitle)} — Client Proposal</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; color: #0f172a; margin: 0; padding: 36px; background: #fff; line-height: 1.55; }
    .sheet { max-width: 780px; margin: 0 auto; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 18px; margin-bottom: 24px; gap: 16px; }
    .agency { font-size: 1.35rem; font-weight: 800; letter-spacing: -0.02em; }
    .meta { text-align: right; font-size: 0.88rem; color: #475569; }
    h1 { font-size: 1.5rem; margin: 0 0 6px; }
    h2 { font-size: 1rem; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; margin: 24px 0 10px; border-bottom: 1px solid #e2e8f0; padding-bottom: 5px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 0.92rem; }
    th { background: #f8fafc; font-size: 0.78rem; text-transform: uppercase; color: #475569; }
    .num { text-align: right; font-family: ui-monospace, Menlo, monospace; font-weight: 700; }
    .total-row td { font-weight: 800; background: #f8fafc; border-top: 2px solid #0f172a; }
    .clause { background: #f8fafc; border: 1px solid #e2e8f0; border-left: 3px solid #0f172a; border-radius: 6px; padding: 12px 14px; font-size: 0.88rem; color: #334155; }
    .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-top: 40px; }
    .sign-line { border-top: 1px solid #94a3b8; padding-top: 6px; font-size: 0.84rem; color: #475569; margin-top: 38px; }
    .no-print { margin-bottom: 18px; padding: 10px 14px; background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; font-size: 0.86rem; }
    .print-btn { background: #0f172a; color: #fff; border: none; padding: 8px 14px; border-radius: 6px; font-weight: 600; cursor: pointer; }
    @media print { body { padding: 18px; } .no-print { display: none !important; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="no-print">
      <span><strong>Client-Ready Proposal View</strong> — Internal agency costs and margins are excluded.</span>
      <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
    </div>
    <div class="head">
      <div>
        <div class="agency">${esc(agencyName)}</div>
        <div style="color:#475569;font-size:0.9rem;margin-top:4px;">Prepared for: <strong>${esc(clientName)}</strong></div>
      </div>
      <div class="meta">
        <div><strong>Proposal Date:</strong> ${esc(quoteDate)}</div>
        <div><strong>Valid Until:</strong> ${esc(validUntil)}</div>
      </div>
    </div>

    <h1>${esc(projectTitle)}</h1>
    <p style="color:#475569;margin-top:4px;">Managed AI workflow automation, production infrastructure, monitoring, and reliability safeguards.</p>

    <h2>1. Included Service Scope &amp; Capacity</h2>
    <table>
      <thead>
        <tr><th>Deliverable / Capacity</th><th>Included Allowance</th></tr>
      </thead>
      <tbody>
        <tr><td>Automated Workflow Executions</td><td class="num">${Number(includedMonthlyRuns || 0).toLocaleString('en-US')} runs / month</td></tr>
        <tr><td>Included AI Task Executions</td><td class="num">Up to ${totalIncludedCalls.toLocaleString('en-US')} calls / month</td></tr>
        <tr><td>Hosting, Backups &amp; SSL</td><td class="num">Included (Managed)</td></tr>
        <tr><td>AI Spend Monitoring &amp; Alerts</td><td class="num">Included (Active Safeguards)</td></tr>
      </tbody>
    </table>

    <h2>2. Investment Summary</h2>
    <table>
      <thead>
        <tr><th>Item</th><th class="num">Amount (USD)</th></tr>
      </thead>
      <tbody>
        ${
          Number(oneTimeSetupUsd || 0) > 0
            ? `<tr><td>One-Time Implementation, Integration &amp; QA Setup</td><td class="num">${fmtMoney(oneTimeSetupUsd)}</td></tr>`
            : ''
        }
        <tr class="total-row">
          <td>Monthly Managed Retainer</td>
          <td class="num">${fmtMoney(monthlyRetainerUsd)} / month</td>
        </tr>
      </tbody>
    </table>

    <h2>3. Usage Protection &amp; Overage Terms</h2>
    <div class="clause">${esc(overagePolicy || defaultClause)}</div>

    <div class="sign">
      <div>
        <div style="font-weight:700;font-size:0.9rem;">Provider: ${esc(agencyName)}</div>
        <div class="sign-line">Signature &amp; Date</div>
      </div>
      <div>
        <div style="font-weight:700;font-size:0.9rem;">Client Acceptance: ${esc(clientName)}</div>
        <div class="sign-line">Signature &amp; Date</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function buildProfitCalculatorPage(site, monetization, catalog, flagshipModels) {
  const defaultModel =
    flagshipModels.find((m) => m.blendedPer1M >= 0.8 && m.blendedPer1M <= 4.0) || flagshipModels[0] || catalog.models[0];

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">For AI Agencies, n8n Freelancers &amp; Micro-SaaS • ${catalog.stats.totalModels} Live Models</div>
      <h1>AI Automation Project Profit &amp; Margin Calculator</h1>
      <p class="lead">Know what your client automations really cost before retry loops and usage spikes eat your profit. Model internal retainer margins privately, then generate a clean white-label client quote PDF with zero internal costs or margins exposed.</p>
    </section>

    <section class="card" aria-label="Interactive AI Automation Profit Calculator">
      <div class="flex-row" style="justify-content:space-between;margin-bottom:10px;">
        <span class="pill pill-dark">Internal View — Agency Profit &amp; Margin Analysis</span>
        <span class="muted" style="font-size:0.8rem;">Private math stays in your browser; client quote PDF below excludes internal margins.</span>
      </div>

      <div class="preset-row" aria-label="Client scenario presets">
        <span class="preset-label">Presets:</span>
        <button type="button" class="preset-btn active" data-p="support">AI Support Retainer ($299/mo)</button>
        <button type="button" class="preset-btn" data-p="leadgen">Lead-Gen Agent ($499/mo)</button>
        <button type="button" class="preset-btn" data-p="microsaas">Micro-SaaS Seat ($29/user × 50)</button>
      </div>

      <div class="controls-grid">
        <label class="field">
          <span class="field-title"><span>Monthly Client Retainer / Revenue ($)</span></span>
          <input id="pfRev" type="number" min="0" step="10" value="299" />
        </label>
        <label class="field">
          <span class="field-title"><span>Monthly Workflow Runs</span></span>
          <input id="pfRuns" type="number" min="10" step="500" value="15000" />
        </label>
        <label class="field">
          <span class="field-title"><span>AI API Calls per Workflow Run</span></span>
          <input id="pfCalls" type="number" min="1" max="50" step="1" value="2" />
        </label>
        <label class="field">
          LLM Model
          <select id="pfModel"></select>
        </label>
        <label class="field">
          Avg Input Tokens / AI Call
          <input id="pfIn" type="number" min="10" step="100" value="1200" />
        </label>
        <label class="field">
          Avg Output Tokens / AI Call
          <input id="pfOut" type="number" min="10" step="50" value="400" />
        </label>
        <label class="field">
          <span class="field-title"><span>Retry &amp; Error Loop Overhead</span><span id="pfRetryLbl" class="mono">15%</span></span>
          <input id="pfRetry" type="range" min="0" max="150" step="5" value="15" />
        </label>
        <label class="field">
          VPS + 3rd-Party SaaS ($/mo)
          <input id="pfInfra" type="number" min="0" step="5" value="31" />
        </label>
        <label class="field">
          Maint. Labor ($/mo, e.g. 1h × $40)
          <input id="pfLabor" type="number" min="0" step="10" value="40" />
        </label>
      </div>

      <div class="grid-4">
        <div class="stat-box highlight-winner" id="pfProfitBox">
          <div class="stat-label">Monthly Net Profit (Internal)</div>
          <div class="stat-value" id="pfProfit">$0.00</div>
          <div class="stat-sub" id="pfMarginSub">Net margin: 0%</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">LLM + Retry Spend (Internal)</div>
          <div class="stat-value" id="pfLlmCost">$0.00</div>
          <div class="stat-sub" id="pfRetryCostSub">Includes $0.00 retry waste</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Infra + Maintenance (Internal)</div>
          <div class="stat-value" id="pfFixedCost">$71.00</div>
          <div class="stat-sub">VPS/SaaS + monthly support time</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Recommended Min Quote (60% Margin)</div>
          <div class="stat-value" id="pfMinQuote">$0.00</div>
          <div class="stat-sub">To hold ≥60% net margin at 1× volume</div>
        </div>
      </div>

      <div class="cost-bars" aria-label="Revenue vs cost share">
        <div class="cost-bars-head">
          <span>Monthly Retainer Breakdown (Internal)</span>
          <span id="pfHealthLabel" class="mono"></span>
        </div>
        <div class="bar-row">
          <span class="bar-name">Total Costs (AI + Ops)</span>
          <div class="bar-track"><div class="bar-fill expensive" id="pfCostBar" style="width:40%"></div></div>
          <span class="bar-val" id="pfCostBarVal">$0</span>
        </div>
        <div class="bar-row">
          <span class="bar-name">Your Net Profit</span>
          <div class="bar-track"><div class="bar-fill winner" id="pfNetBar" style="width:60%"></div></div>
          <span class="bar-val winner-txt" id="pfNetBarVal">$0</span>
        </div>
      </div>

      <h3 style="margin:20px 0 8px;">Usage &amp; Retry Surge Stress Test (Internal)</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Client Usage Scenario</th>
              <th>Monthly AI Calls</th>
              <th>LLM + Retry Cost</th>
              <th>Total Cost (incl. Ops)</th>
              <th>Your Monthly Profit</th>
              <th>Net Margin</th>
            </tr>
          </thead>
          <tbody id="pfStressBody"></tbody>
        </table>
      </div>

      <div class="calc-toolbar">
        <div class="flex-row">
          <button type="button" class="btn btn-outline btn-sm" id="copyShareProfit" title="Internal team link only — includes cost and margin parameters in URL. Use Print / Save Client Quote PDF below for clients.">Copy Internal P&amp;L Link (Team Only)</button>
          <button type="button" class="btn btn-outline btn-sm" id="exportCsvProfit">Export Internal P&amp;L CSV</button>
          <a class="btn btn-outline btn-sm" href="/templates/multi-provider-ai-cost-guard/">Free n8n Spend Alert JSON →</a>
        </div>
        <div class="calc-note">Protect client retainers from runaway loops: <a href="/packs/#ai-cost-guard-kit">$19 Circuit-Breaker Spend Guard</a> • <a href="/packs/#solo-ops-automation-bundle">$39 Full Bundle</a>.</div>
      </div>
    </section>

    <section class="card mt-3" id="client-quote-builder" aria-label="Client-Facing Proposal and Quote PDF Generator">
      <div class="flex-row" style="justify-content:space-between;align-items:center;margin-bottom:10px;">
        <div>
          <span class="pill pill-green">Client-Facing Output • Internal Margins Strictly Excluded</span>
          <h2 style="margin:8px 0 4px;">Export White-Label Client Quote PDF</h2>
          <p class="muted" style="margin:0;font-size:0.88rem;">Generate a clean, printable proposal PDF for your client. Only service scope, monthly retainer price, optional setup fee, and fair-use terms appear — your LLM costs, VPS costs, labor hours, and profit margin are <strong>never</strong> exported.</p>
        </div>
      </div>

      <div class="controls-grid">
        <label class="field">
          Your Agency / Studio Name
          <input id="cqAgency" type="text" value="Your Automation Studio" />
        </label>
        <label class="field">
          Client / Company Name
          <input id="cqClient" type="text" value="Acme Corp" />
        </label>
        <label class="field">
          Proposal / Retainer Title
          <input id="cqTitle" type="text" value="Managed AI Automation Retainer" />
        </label>
        <label class="field">
          <span class="field-title"><span>Quoted Monthly Retainer ($)</span><button type="button" id="cqUseMinQuote" style="background:none;border:none;color:var(--link);font-size:0.76rem;cursor:pointer;padding:0;font-weight:600;">Use 60%-margin min</button></span>
          <input id="cqPrice" type="number" min="0" step="10" value="299" />
        </label>
        <label class="field">
          Optional One-Time Setup Fee ($)
          <input id="cqSetup" type="number" min="0" step="50" value="0" />
        </label>
        <label class="field">
          Quote Validity (Days)
          <input id="cqValidDays" type="number" min="7" max="90" value="30" />
        </label>
      </div>

      <label class="field mb-2">
        Fair-Use &amp; Usage Surge Clause (shown to client)
        <input id="cqOverage" type="text" value="" placeholder="Auto-filled from monthly run allowance — edit if needed..." />
      </label>

      <div class="flex-row">
        <button type="button" class="btn btn-primary" id="exportQuotePdf" data-evt="result_exported">Print / Save Client Quote PDF →</button>
        <span class="muted" style="font-size:0.82rem;">Opens a print-ready white-label sheet in your browser (choose "Save as PDF"). Zero internal costs or margins included.</span>
      </div>
    </section>

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;">Stop One Stuck Retry Loop From Wiping Out a Client's Monthly Retainer</h3>
        <p>Pair self-hosted n8n ($6/mo VPS instead of per-task SaaS markups) with our Cloudflare Worker spend circuit-breaker &amp; budget-model fallback router. Grab both kits bundled for $39 (save $9).</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="/packs/#solo-ops-automation-bundle">Inspect $39 Production Bundle →</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="/calculators/automation-cost/">Compare n8n vs Zapier/Make</a>
      </div>
    </div>
  `;

  const extraScript = `
    (async function(){
      const models = await (await fetch('/data/models-compact.json')).json();
      const sel = document.getElementById('pfModel');
      for (const m of models) sel.add(new Option(m.name + ' ($' + m.in + ' in / $' + m.out + ' out)', m.id));
      const byId = new Map(models.map(m => [m.id, m]));
      const qp = new URLSearchParams(location.search);
      sel.value = byId.has(qp.get('model')) ? qp.get('model') : ${JSON.stringify(defaultModel.id)};
      const mapQp = [['rev','pfRev'],['runs','pfRuns'],['calls','pfCalls'],['in','pfIn'],['out','pfOut'],['retry','pfRetry'],['infra','pfInfra'],['labor','pfLabor']];
      for (const [k, id] of mapQp) if (qp.get(k) !== null) document.getElementById(id).value = qp.get(k);

      const cqPriceInput = document.getElementById('cqPrice');
      let cqPriceDirty = false;
      cqPriceInput.addEventListener('input', () => { cqPriceDirty = true; });

      const presets = {
        support: { rev: 299, runs: 15000, calls: 2, inT: 1200, outT: 400, retry: 15, infra: 31, labor: 40 },
        leadgen: { rev: 499, runs: 25000, calls: 3, inT: 1800, outT: 600, retry: 20, infra: 35, labor: 60 },
        microsaas: { rev: 1450, runs: 90000, calls: 2, inT: 2000, outT: 550, retry: 15, infra: 45, labor: 120 }
      };
      document.querySelectorAll('.preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const p = presets[btn.dataset.p];
          if (!p) return;
          document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          document.getElementById('pfRev').value = p.rev;
          document.getElementById('pfRuns').value = p.runs;
          document.getElementById('pfCalls').value = p.calls;
          document.getElementById('pfIn').value = p.inT;
          document.getElementById('pfOut').value = p.outT;
          document.getElementById('pfRetry').value = p.retry;
          document.getElementById('pfInfra').value = p.infra;
          document.getElementById('pfLabor').value = p.labor;
          cqPriceDirty = false;
          update();
        });
      });

      function fmt(n){
        const sign = n < 0 ? '-' : '';
        return sign + '$' + Math.abs(Number(n)).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
      }
      function escHtml(s){
        return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
      }

      let state = {};
      function update(){
        const m = byId.get(sel.value) || models[0];
        const rev = Math.max(0, Number(document.getElementById('pfRev').value || 0));
        const runs = Math.max(1, Number(document.getElementById('pfRuns').value || 0));
        const calls = Math.max(1, Number(document.getElementById('pfCalls').value || 1));
        const inT = Math.max(1, Number(document.getElementById('pfIn').value || 0));
        const outT = Math.max(1, Number(document.getElementById('pfOut').value || 0));
        const retryPct = Math.max(0, Number(document.getElementById('pfRetry').value || 0));
        const infra = Math.max(0, Number(document.getElementById('pfInfra').value || 0));
        const labor = Math.max(0, Number(document.getElementById('pfLabor').value || 0));
        document.getElementById('pfRetryLbl').textContent = retryPct + '%';

        if (!cqPriceDirty) cqPriceInput.value = String(rev);

        const baseCalls = runs * calls;
        const baseLlm = ((baseCalls * inT) / 1e6) * m.in + ((baseCalls * outT) / 1e6) * m.out;
        const retryUsd = baseLlm * (retryPct / 100);
        const llmTotal = baseLlm + retryUsd;
        const fixedTotal = infra + labor;
        const totalCost = llmTotal + fixedTotal;
        const profit = rev - totalCost;
        const margin = rev > 0 ? (profit / rev) * 100 : null;
        const marginText = margin === null ? 'N/A' : margin.toFixed(1) + '%';
        const minQuote60 = totalCost / 0.4;

        document.getElementById('pfProfit').textContent = fmt(profit);
        document.getElementById('pfMarginSub').textContent = 'Net margin: ' + marginText;
        document.getElementById('pfProfitBox').className = 'stat-box ' + (profit > 0 ? 'highlight-winner' : '');
        document.getElementById('pfLlmCost').textContent = fmt(llmTotal);
        document.getElementById('pfRetryCostSub').textContent = 'Includes ' + fmt(retryUsd) + ' retry waste';
        document.getElementById('pfFixedCost').textContent = fmt(fixedTotal);
        document.getElementById('pfMinQuote').textContent = fmt(minQuote60) + '/mo';

        const denom = Math.max(rev, totalCost, 1);
        document.getElementById('pfCostBar').style.width = Math.min(100, Math.max(3, Math.round((totalCost / denom) * 100))) + '%';
        document.getElementById('pfCostBarVal').textContent = fmt(totalCost);
        document.getElementById('pfNetBar').style.width = profit > 0 ? Math.max(3, Math.round((profit / denom) * 100)) + '%' : '3%';
        document.getElementById('pfNetBar').className = 'bar-fill ' + (profit > 0 ? 'winner' : 'expensive');
        document.getElementById('pfNetBarVal').textContent = fmt(profit);
        document.getElementById('pfHealthLabel').textContent = profit < 0 ? 'LOSS ALERT — Underpriced Retainer' : (margin !== null && margin < 35 ? 'Thin Margin (<35%)' : 'Healthy Margin');

        const tiers = [
          { mult: 1, label: '1× Baseline Volume' },
          { mult: 2, label: '2× Client Usage Growth' },
          { mult: 3, label: '3× Usage + Retry Spike' },
          { mult: 5, label: '5× Uncapped Surge / Loop' }
        ];
        const tbody = document.getElementById('pfStressBody');
        tbody.innerHTML = tiers.map(t => {
          const cCalls = Math.round(baseCalls * t.mult * (1 + retryPct / 100));
          const cLlm = llmTotal * t.mult;
          const cTot = cLlm + fixedTotal;
          const cProf = rev - cTot;
          const cMargText = rev > 0 ? ((cProf / rev) * 100).toFixed(1) + '%' : 'N/A';
          const style = cProf < 0 ? 'color:#dc2626;font-weight:700;' : 'color:var(--emerald);font-weight:700;';
          return '<tr>' +
            '<td><strong>' + t.label + '</strong></td>' +
            '<td class="mono">' + cCalls.toLocaleString('en-US') + '</td>' +
            '<td class="mono">' + fmt(cLlm) + '</td>' +
            '<td class="mono">' + fmt(cTot) + '</td>' +
            '<td class="mono" style="' + style + '">' + fmt(cProf) + '</td>' +
            '<td class="mono" style="' + style + '">' + cMargText + '</td>' +
            '</tr>';
        }).join('');

        state = { m, rev, runs, calls, inT, outT, retryPct, infra, labor, baseLlm, retryUsd, llmTotal, fixedTotal, totalCost, profit, margin, marginText, minQuote60 };
      }

      document.getElementById('cqUseMinQuote').addEventListener('click', () => {
        if (!Number.isFinite(state.minQuote60)) return;
        cqPriceDirty = true;
        cqPriceInput.value = String(Math.ceil(state.minQuote60 / 10) * 10);
      });

      document.getElementById('exportQuotePdf').addEventListener('click', () => {
        // Strictly client-facing fields ONLY — never reads state.profit, state.margin, state.totalCost, state.llmTotal, state.infra, or state.labor
        const agencyName = (document.getElementById('cqAgency').value || 'Your Agency').trim();
        const clientName = (document.getElementById('cqClient').value || 'Client Company').trim();
        const projectTitle = (document.getElementById('cqTitle').value || 'Managed AI Automation Retainer').trim();
        const quotedMonthly = Math.max(0, Number(cqPriceInput.value || 0));
        const setupFee = Math.max(0, Number(document.getElementById('cqSetup').value || 0));
        const validDays = Math.min(90, Math.max(7, Number(document.getElementById('cqValidDays').value || 30)));
        const runs = state.runs || 15000;
        const calls = state.calls || 2;
        const totalCalls = Math.round(runs * calls);
        const quoteDate = new Date().toISOString().slice(0, 10);
        const validDt = new Date(Date.now() + validDays * 86400000).toISOString().slice(0, 10);
        const customClause = (document.getElementById('cqOverage').value || '').trim();
        const overageClause = customClause ||
          ('Includes up to ' + runs.toLocaleString('en-US') + ' automated workflow runs/month (up to ' + totalCalls.toLocaleString('en-US') + ' AI task executions). Automated daily spend safeguards and rate alerts are active. Sustained volume above 2x baseline triggers a mutual tier review before overage billing applies.');

        const html = '<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>' + escHtml(projectTitle) + ' — Client Proposal</title>' +
          '<style>*{box-sizing:border-box}body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif;color:#0f172a;margin:0;padding:36px;background:#fff;line-height:1.55}.sheet{max-width:780px;margin:0 auto}.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:18px;margin-bottom:24px;gap:16px}.agency{font-size:1.35rem;font-weight:800}.meta{text-align:right;font-size:0.88rem;color:#475569}h1{font-size:1.5rem;margin:0 0 6px}h2{font-size:1rem;text-transform:uppercase;letter-spacing:0.05em;color:#475569;margin:24px 0 10px;border-bottom:1px solid #e2e8f0;padding-bottom:5px}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{text-align:left;padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:0.92rem}th{background:#f8fafc;font-size:0.78rem;text-transform:uppercase;color:#475569}.num{text-align:right;font-family:ui-monospace,Menlo,monospace;font-weight:700}.total-row td{font-weight:800;background:#f8fafc;border-top:2px solid #0f172a}.clause{background:#f8fafc;border:1px solid #e2e8f0;border-left:3px solid #0f172a;border-radius:6px;padding:12px 14px;font-size:0.88rem;color:#334155}.sign{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:40px}.sign-line{border-top:1px solid #94a3b8;padding-top:6px;font-size:0.84rem;color:#475569;margin-top:38px}.no-print{margin-bottom:18px;padding:10px 14px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;display:flex;justify-content:space-between;align-items:center;font-size:0.86rem}.print-btn{background:#0f172a;color:#fff;border:none;padding:8px 14px;border-radius:6px;font-weight:600;cursor:pointer}@media print{body{padding:18px}.no-print{display:none!important}}</style>' +
          '</head><body><div class="sheet">' +
          '<div class="no-print"><span><strong>Client-Ready Proposal View</strong> — Internal agency costs and margins are excluded.</span><button class="print-btn" onclick="window.print()">Print / Save as PDF</button></div>' +
          '<div class="head"><div><div class="agency">' + escHtml(agencyName) + '</div><div style="color:#475569;font-size:0.9rem;margin-top:4px;">Prepared for: <strong>' + escHtml(clientName) + '</strong></div></div>' +
          '<div class="meta"><div><strong>Proposal Date:</strong> ' + escHtml(quoteDate) + '</div><div><strong>Valid Until:</strong> ' + escHtml(validDt) + '</div></div></div>' +
          '<h1>' + escHtml(projectTitle) + '</h1><p style="color:#475569;margin-top:4px;">Managed AI workflow automation, production infrastructure, monitoring, and reliability safeguards.</p>' +
          '<h2>1. Included Service Scope &amp; Capacity</h2><table><thead><tr><th>Deliverable / Capacity</th><th class="num">Included Allowance</th></tr></thead><tbody>' +
          '<tr><td>Automated Workflow Executions</td><td class="num">' + runs.toLocaleString('en-US') + ' runs / month</td></tr>' +
          '<tr><td>Included AI Task Executions</td><td class="num">Up to ' + totalCalls.toLocaleString('en-US') + ' calls / month</td></tr>' +
          '<tr><td>Hosting, Backups &amp; SSL</td><td class="num">Included (Managed)</td></tr>' +
          '<tr><td>AI Spend Monitoring &amp; Alerts</td><td class="num">Included (Active Safeguards)</td></tr></tbody></table>' +
          '<h2>2. Investment Summary</h2><table><thead><tr><th>Item</th><th class="num">Amount (USD)</th></tr></thead><tbody>' +
          (setupFee > 0 ? '<tr><td>One-Time Implementation, Integration &amp; QA Setup</td><td class="num">' + fmt(setupFee) + '</td></tr>' : '') +
          '<tr class="total-row"><td>Monthly Managed Retainer</td><td class="num">' + fmt(quotedMonthly) + ' / month</td></tr></tbody></table>' +
          '<h2>3. Usage Protection &amp; Overage Terms</h2><div class="clause">' + escHtml(overageClause) + '</div>' +
          '<div class="sign"><div><div style="font-weight:700;font-size:0.9rem;">Provider: ' + escHtml(agencyName) + '</div><div class="sign-line">Signature &amp; Date</div></div>' +
          '<div><div style="font-weight:700;font-size:0.9rem;">Client Acceptance: ' + escHtml(clientName) + '</div><div class="sign-line">Signature &amp; Date</div></div></div>' +
          '</div></body></html>';

        const win = window.open('', '_blank', 'width=860,height=920');
        if (win) {
          win.document.open();
          win.document.write(html);
          win.document.close();
          win.focus();
          setTimeout(() => { try { win.print(); } catch {} }, 250);
        } else {
          const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'client-proposal-quote.html';
          a.click();
        }
      });

      document.getElementById('copyShareProfit').addEventListener('click', async function(){
        const u = new URL(location.href);
        u.searchParams.set('model', state.m.id);
        u.searchParams.set('rev', String(state.rev));
        u.searchParams.set('runs', String(state.runs));
        u.searchParams.set('calls', String(state.calls));
        u.searchParams.set('in', String(state.inT));
        u.searchParams.set('out', String(state.outT));
        u.searchParams.set('retry', String(state.retryPct));
        u.searchParams.set('infra', String(state.infra));
        u.searchParams.set('labor', String(state.labor));
        history.replaceState(null, '', u.toString());
        try { await navigator.clipboard.writeText(u.toString()); } catch {}
        this.textContent = 'Internal Link Copied ✓';
        setTimeout(() => { this.textContent = 'Copy Internal P&L Link (Team Only)'; }, 1800);
      });

      document.getElementById('exportCsvProfit').addEventListener('click', () => {
        const s = state;
        const rows = [
          ['Line Item (Internal Agency P&L)', 'Assumptions', 'Monthly USD'],
          ['Client Monthly Retainer', s.runs.toLocaleString('en-US') + ' runs/mo × ' + s.calls + ' AI calls', s.rev.toFixed(2)],
          ['Base LLM Inference (' + s.m.name + ')', s.inT + ' in / ' + s.outT + ' out tokens', (-s.baseLlm).toFixed(2)],
          ['Retry & Error Overhead', s.retryPct + '% retry buffer', (-s.retryUsd).toFixed(2)],
          ['VPS & 3rd-Party SaaS', 'Fixed monthly infra', (-s.infra).toFixed(2)],
          ['Maintenance Labor', 'Monthly support allocation', (-s.labor).toFixed(2)],
          ['Estimated Monthly Net Profit', s.marginText + ' net margin', s.profit.toFixed(2)],
          ['Recommended 60%-Margin Quote', 'Target 60% net margin', s.minQuote60.toFixed(2)]
        ];
        const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'costopslab-internal-agency-pnl.csv';
        a.click();
      });

      ['pfModel','pfRev','pfRuns','pfCalls','pfIn','pfOut','pfRetry','pfInfra','pfLabor'].forEach(id => document.getElementById(id).addEventListener('input', update));
      update();
    })();
  `;

  return renderLayout({
    site,
    monetization,
    title: 'AI Automation Profit & Client Quote PDF Calculator',
    description:
      'Calculate internal monthly profit margins for client n8n & AI agent retainers, then export a white-label client quote PDF with zero internal costs or margins exposed.',
    canonicalPath: '/calculators/ai-automation-profit/',
    activeNav: 'profit',
    syncedAt: catalog.syncedAt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'CostOpsLab AI Automation Profit & Client Quote Calculator',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    bodyHtml,
    extraScript,
  });
}

export function buildGuidesIndexPage(site, monetization, catalog) {
  const syncDate = (catalog.syncedAt || new Date().toISOString()).slice(0, 10);
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Engineering Benchmarks &amp; Live Studies • Updated ${escapeHtml(syncDate)}</div>
      <h1>AI Cost &amp; Automation Engineering Guides</h1>
      <p class="lead">Data-backed pricing studies, daily model rankings, and self-hosting break-even playbooks rebuilt automatically from live public pricing feeds.</p>
    </section>

    <div class="grid-2">
      <article class="card card-featured">
        <span class="pill pill-dark">Live Data Report</span>
        <h2 style="margin:10px 0 8px;font-size:1.12rem;"><a href="/guides/llm-api-pricing-findings/">I Analyzed ${catalog.stats.totalModels} LLM API Prices — 5 Counter-Intuitive Findings</a></h2>
        <p class="muted" style="font-size:0.9rem;">Price spread across verified paid models, output-token multipliers, prompt-cache read discounts, 1M-context pricing, and why orchestration or TTS often dominates total bills.</p>
        <a class="btn btn-primary btn-sm" href="/guides/llm-api-pricing-findings/">Read Live Study →</a>
      </article>
      <article class="card">
        <span class="pill pill-green">Synced Daily</span>
        <h2 style="margin:10px 0 8px;font-size:1.12rem;"><a href="/guides/cheapest-llm-apis-live-ranking/">Cheapest LLM APIs Live Ranking</a></h2>
        <p class="muted" style="font-size:0.9rem;">Top 25 lowest-cost verified paid models (3:1 blended token formula), Top 15 prompt-caching discounts, and Top 12 largest context windows updated every 24 hours.</p>
        <a class="btn btn-outline btn-sm" href="/guides/cheapest-llm-apis-live-ranking/">View Live Ranking →</a>
      </article>
      <article class="card">
        <span class="pill">Break-Even Math</span>
        <h2 style="margin:10px 0 8px;font-size:1.12rem;"><a href="/guides/self-host-n8n-vs-zapier-make/">Self-Hosted n8n vs Zapier &amp; Make</a></h2>
        <p class="muted" style="font-size:0.9rem;">Where per-task pricing crosses the self-hosting threshold, real VPS maintenance trade-offs, and when staying on Make.com or n8n Cloud makes more sense.</p>
        <a class="btn btn-outline btn-sm" href="/guides/self-host-n8n-vs-zapier-make/">Read Break-Even Guide →</a>
      </article>
      <article class="card">
        <span class="pill">Cost Safety</span>
        <h2 style="margin:10px 0 8px;font-size:1.12rem;"><a href="/guides/ai-api-spend-cap-playbook/">Preventing Runaway AI API Bills</a></h2>
        <p class="muted" style="font-size:0.9rem;">Edge Cloudflare Worker architecture for daily USD budget guards, automatic fallback routing to budget models, and Slack/Telegram/Feishu alerts.</p>
        <a class="btn btn-outline btn-sm" href="/guides/ai-api-spend-cap-playbook/">Read Playbook →</a>
      </article>
    </div>

    <div class="card mt-3">
      <h2 style="margin-top:0;">Related Live Tools &amp; Feeds</h2>
      <div class="link-list">
        <a class="link-chip" href="/">LLM API Cost Calculator →</a>
        <a class="link-chip" href="/price-changes/">Daily Price Change Radar →</a>
        <a class="link-chip" href="/models/">All ${catalog.stats.totalModels} Live Models →</a>
        <a class="link-chip" href="/templates/multi-provider-ai-cost-guard/">Free 18-Node n8n Spend Guard JSON →</a>
        <a class="link-chip" href="/badges/">Embeddable Pricing Badges →</a>
      </div>
    </div>

    ${renderPriceAlertBox({ modelCount: catalog.stats.totalModels })}
  `;

  return renderLayout({
    site,
    monetization,
    title: 'AI API Pricing & Automation Engineering Guides',
    description: `Live LLM API pricing studies, daily cheapest-model rankings, Zapier vs Make vs n8n break-even math, and AI spend-cap playbooks across ${catalog.stats.totalModels} models.`,
    canonicalPath: '/guides/',
    activeNav: 'guides',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildNotFoundPage(site, monetization, catalog) {
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">HTTP 404 • Page Not Found</div>
      <h1>This page doesn&rsquo;t exist</h1>
      <p class="lead">The URL you requested could not be found on ${escapeHtml(site.brandName)}. Try one of our live calculators or directories below.</p>
    </section>

    <div class="card">
      <h2 style="margin-top:0;">Popular Destinations</h2>
      <div class="link-list">
        <a class="link-chip" href="/">LLM API Cost Calculator</a>
        <a class="link-chip" href="/models/">All ${catalog.stats.totalModels} Live Models</a>
        <a class="link-chip" href="/calculators/automation-cost/">Zapier vs Make vs n8n TCO</a>
        <a class="link-chip" href="/calculators/ai-automation-profit/">AI Profit &amp; Margin Calc</a>
        <a class="link-chip" href="/calculators/ai-voice-agent-cost/">Voice Agent Cost Calc</a>
        <a class="link-chip" href="/guides/">Engineering Guides</a>
        <a class="link-chip" href="/packs/">Starter Kits</a>
        <a class="link-chip" href="/about/">About &amp; Contact</a>
      </div>
    </div>
  `;

  return renderLayout({
    site,
    monetization,
    title: '404 — Page Not Found',
    description: `The requested page could not be found on ${site.brandName}.`,
    canonicalPath: '/404.html',
    syncedAt: catalog.syncedAt,
    noindex: true,
    bodyHtml,
  });
}

