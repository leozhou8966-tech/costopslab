import { calculatePlatformTierCost, formatUsd } from './pricing.mjs';
import { escapeHtml, renderLayout, renderPriceAlertBox } from './templates.mjs';

export function buildPrivacyPage(site, monetization, catalog) {
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Compliance &amp; Privacy • Effective ${escapeHtml((catalog.syncedAt || '').slice(0, 10))}</div>
      <h1>Privacy Policy</h1>
      <p class="lead">${escapeHtml(site.brandName)} is built to be privacy-first. All cost calculators execute locally inside your browser with zero user tracking required.</p>
    </section>
    <div class="card">
      <h2>1. Data We Collect</h2>
      <p><strong>Free Calculators &amp; Directories:</strong> When you use our LLM cost calculators, automation TCO benchmarks, or MCP directory, your inputs stay in your browser. We do not collect, store, or sell your prompt volumes or workload numbers.</p>
      <p><strong>Digital Product Purchases:</strong> Checkout, payment processing, fraud prevention, and global tax (VAT/Sales Tax) collection are handled by our Merchant of Record (MoR) payment partner (Creem / Lemon Squeezy). We only receive your order ID, product purchased, and email address so our automated fulfillment service can deliver your download link, commercial license key, and product updates.</p>
      <h2>2. Cookies &amp; Analytics</h2>
      <p>We do not set intrusive third-party advertising trackers unless explicitly disclosed. Standard server-level CDN logs (Cloudflare) are used strictly for DDoS protection and uptime monitoring.</p>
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
      <p>Live AI model pricing and automation platform tiers are synced daily from official public APIs and published vendor rate cards for planning and benchmarking purposes. Always verify final billing terms directly with your API or cloud vendor before committing production spend.</p>
      <h2>2. Digital Product Commercial License</h2>
      <p>When you purchase any ${escapeHtml(site.brandName)} starter pack, you receive a perpetual, non-exclusive, single-seat commercial license to:</p>
      <ul>
        <li>Deploy and modify the Docker configs, Cloudflare Worker scripts, and n8n JSON workflows for unlimited personal, internal business, and client projects;</li>
        <li>Keep full ownership of any applications or automations you build using the templates.</li>
      </ul>
      <p><strong>Restrictions:</strong> You may not redistribute, resell, or repackage the raw starter pack files as a competing template bundle or public download.</p>
      <h2>3. Merchant of Record &amp; Billing</h2>
      <p>All purchases are processed securely through our Merchant of Record partner, which handles global VAT/GST/sales tax compliance and official invoicing.</p>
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
      <div class="hero-badge">14-Day Fair Refund Guarantee</div>
      <h1>Refund Policy</h1>
      <p class="lead">We stand behind the engineering quality of every starter kit we ship. If a pack does not work as documented, we make it right.</p>
    </section>
    <div class="card">
      <h2>14-Day No-Hassle Refund Window</h2>
      <p>Because our products are instant-download digital engineering kits (Docker configs, Cloudflare Workers, and n8n workflow JSONs), we offer a fair <strong>14-day refund guarantee</strong> from your purchase date if:</p>
      <ul>
        <li>The included code, workflow JSON, or setup steps fail to function as documented and our support team cannot resolve the issue;</li>
        <li>You made an accidental duplicate purchase; or</li>
        <li>The pack does not match the file list and capabilities described on the product page.</li>
      </ul>
      <h2>How to Request a Refund</h2>
      <p>Email <a href="mailto:${escapeHtml(site.contactEmail)}">${escapeHtml(site.contactEmail)}</a> with your Order ID and purchase email within 14 days. Refund requests are reviewed and processed within 2 business days through our Merchant of Record payment processor back to your original payment method.</p>
    </div>
  `;
  return renderLayout({
    site,
    monetization,
    title: 'Refund Policy (14-Day Guarantee)',
    description: `14-day fair refund policy for ${site.brandName} downloadable automation starter kits.`,
    canonicalPath: '/refund-policy/',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildAboutPage(site, monetization, catalog) {
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Independent Side Project • Static Build • Synced Daily</div>
      <h1>About ${escapeHtml(site.brandName)}</h1>
      <p class="lead">Built by an independent developer who got tired of outdated LLM pricing tables and spreadsheet math whenever deciding between Zapier, Make.com, and self-hosted n8n.</p>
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
        <h2 style="margin-top:0;">Open Source, Support &amp; Contact</h2>
        <p class="muted" style="font-size:0.9rem;">All calculators run 100% client-side in your browser with zero login walls. The raw datasets and lite self-hosting config are open-sourced under MIT:</p>
        <ul style="font-size:0.88rem;color:var(--muted);padding-left:18px;">
          <li><strong>Daily LLM Pricing CSV/JSON:</strong> <a href="https://github.com/leozhou8966-tech/llm-api-pricing-live" target="_blank" rel="noopener">github.com/leozhou8966-tech/llm-api-pricing-live</a></li>
          <li><strong>Free n8n + Postgres + Caddy Lite Repo:</strong> <a href="https://github.com/leozhou8966-tech/n8n-docker-caddy-starter" target="_blank" rel="noopener">github.com/leozhou8966-tech/n8n-docker-caddy-starter</a></li>
          <li><strong>Support &amp; Data Corrections:</strong> <a href="mailto:${escapeHtml(site.contactEmail)}">${escapeHtml(site.contactEmail)}</a> (replies within 24–48 business hours)</li>
        </ul>
        <div class="flex-row mt-2">
          <a class="btn btn-primary" href="/packs/">Inspect Starter Kits</a>
          <a class="btn btn-outline" href="/refund-policy/">14-Day Refund Policy</a>
        </div>
      </div>
    </div>
  `;
  return renderLayout({
    site,
    monetization,
    title: `About & Contact`,
    description: `About ${site.brandName}, our daily live API pricing methodology, and customer support contact information.`,
    canonicalPath: '/about/',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildCheapestLlmsGuide(site, monetization, catalog) {
  const paid = catalog.models.filter((m) => !m.isFree && m.promptPer1M > 0 && !m.id.includes(':'));
  const cheapest25 = [...paid].sort((a, b) => a.blendedPer1M - b.blendedPer1M).slice(0, 25);
  const bestCache = paid
    .filter((m) => m.cacheReadPer1M !== null && m.cacheReadPer1M < m.promptPer1M)
    .sort((a, b) => a.cacheReadPer1M / a.promptPer1M - b.cacheReadPer1M / b.promptPer1M)
    .slice(0, 15);
  const largestCtx = [...paid].sort((a, b) => b.contextLength - a.contextLength).slice(0, 12);

  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Auto-Ranked Live • ${catalog.stats.totalModels} Models Scanned Daily</div>
      <h1>Cheapest Production LLM APIs (Live Daily Ranking)</h1>
      <p class="lead">Automatically ranked from ${catalog.stats.totalModels} live models across ${catalog.stats.totalProviders} providers using a standard 3:1 input-to-output blended token formula. Zero manual guesswork—rebuilt every 24 hours.</p>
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
        <p>Enforce hard daily USD caps and automatically downgrade to low-cost fallback models when approaching your daily budget with our free-tier Cloudflare Worker kit.</p>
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
      'Live daily ranking of the 25 cheapest production LLM APIs, biggest prompt-caching discounts, and largest context windows across 470+ models.',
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
        <p class="muted" style="font-size:0.9rem;">Always pair self-hosted n8n with PostgreSQL (not SQLite), Caddy automatic HTTPS, encrypted daily DB backups, and an external uptime sentinel.</p>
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
      <div class="hero-badge">AI Engineering Playbook • Zero Runaway Bills</div>
      <h1>How to Prevent $500 Overnight AI Agent Bills with Hard Spend Caps</h1>
      <p class="lead">One stuck retry loop calling a frontier reasoning model can burn hundreds of dollars before sunrise. Implement a 3-layer cost guard at the edge for $0/month.</p>
    </section>

    <div class="grid-3">
      <div class="card">
        <h3>Layer 1: Hard Daily Cap at Edge</h3>
        <p class="muted" style="font-size:0.9rem;">Route SDK calls through a lightweight Cloudflare Worker proxy that tracks cumulative token cost in KV and returns HTTP 429 the instant spend hits your daily ceiling.</p>
      </div>
      <div class="card">
        <h3>Layer 2: Soft-Threshold Auto-Fallback</h3>
        <p class="muted" style="font-size:0.9rem;">At 80% of daily budget, automatically downgrade non-critical calls from $8/$40 frontier models to sub-$0.50 models instead of breaking production UX.</p>
      </div>
      <div class="card">
        <h3>Layer 3: Silent Operator Alert</h3>
        <p class="muted" style="font-size:0.9rem;">Fire an instant Feishu, Slack, or Telegram webhook only when a cap triggers—staying completely silent on normal operating days.</p>
      </div>
    </div>

    <div class="cta-banner">
      <div>
        <h3 style="margin:0;color:#fff;">Skip Writing Proxy Boilerplate From Scratch</h3>
        <p>Deploy our tested, OpenAI-compatible Cloudflare Worker cost guard + fallback router in 5 minutes.</p>
      </div>
      <div class="flex-row">
        <a class="btn btn-emerald" href="/packs/#ai-cost-guard-kit">Get AI Cost Guard Kit ($19)</a>
        <a class="btn btn-outline" style="background:transparent;color:#fff;border-color:#475569;" href="/guides/cheapest-llm-apis-live-ranking/">Pick a Cheap Fallback Model</a>
      </div>
    </div>
  `;

  return renderLayout({
    site,
    monetization,
    title: 'Prevent Runaway AI API Bills with Hard Spend Caps & Fallback Routing',
    description:
      'Production architecture guide for capping daily LLM API spend using a zero-cost Cloudflare Worker proxy, automatic budget model fallback, and silent anomaly alerts.',
    canonicalPath: '/guides/ai-api-spend-cap-playbook/',
    activeNav: 'guides',
    syncedAt: catalog.syncedAt,
    bodyHtml,
  });
}

export function buildPriceChangesPage(site, monetization, catalog) {
  const { newlyAdded = [], priceDrops = [], priceIncreases = [] } = catalog.changes || {};
  const bodyHtml = `
    <section class="hero">
      <div class="hero-badge">Automated Daily Diff • ${escapeHtml((catalog.syncedAt || '').slice(0, 10))}</div>
      <h1>Live AI Model Releases &amp; Price Change Radar</h1>
      <p class="lead">Automatically detects newly listed LLM models and ≥3% API price adjustments across 470+ tracked endpoints on every daily sync.</p>
    </section>

    ${renderPriceAlertBox()}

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
