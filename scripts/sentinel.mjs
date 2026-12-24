import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

/**
 * Human-in-the-Loop Anomaly Sentinel.
 * Philosophy:
 * - Stay 100% SILENT when the system is healthy (zero notification fatigue).
 * - Alert immediately ONLY when human judgment is genuinely required:
 *   1. Live site unreachable or health check fails
 *   2. Data sync stale (>36h) or sudden catalog drop (>25%)
 *   3. All live upstream APIs failed (running on fallback)
 *   4. Revenue/traffic drops >40% over 3-day window OR spikes >300% (opportunity signal)
 * - Optional `--weekly` flag sends a calm 5-line Sunday digest.
 */

export function evaluateSentinelSignals({
  catalog,
  history = [],
  liveHealth = null,
  metrics = null,
  nowMs = Date.now(),
}) {
  const alerts = [];
  const opportunities = [];

  if (!catalog) {
    alerts.push('Local data/catalog.json missing.');
  } else {
    const ageHours = (nowMs - new Date(catalog.syncedAt || 0).getTime()) / 36e5;
    if (!Number.isFinite(ageHours) || ageHours > 36) {
      alerts.push(`Data sync is stale (${Number.isFinite(ageHours) ? ageHours.toFixed(1) : 'N/A'}h > 36h).`);
    }

    const statuses = Object.values(catalog.sourceStatus || {});
    if (statuses.length > 0 && statuses.every((s) => s !== 'live')) {
      alerts.push('All upstream public data sources failed and fell back to cached snapshots.');
    }

    if (Array.isArray(history) && history.length >= 2) {
      const prev = history[history.length - 2];
      if (prev?.totalModels > 0) {
        const dropPct = ((prev.totalModels - catalog.stats.totalModels) / prev.totalModels) * 100;
        if (dropPct > 25) {
          alerts.push(
            `Model catalog dropped by ${dropPct.toFixed(1)}% (${prev.totalModels} -> ${catalog.stats.totalModels}).`
          );
        }
      }
    }
  }

  if (liveHealth) {
    if (!liveHealth.ok) {
      alerts.push(`Live production endpoint unhealthy: ${liveHealth.error || `HTTP ${liveHealth.status}`}`);
    } else if (liveHealth.latencyMs > 4000) {
      alerts.push(`Live site latency high (${liveHealth.latencyMs}ms).`);
    }
  }

  // Optional 3-day rolling traffic/revenue check
  if (metrics && Number(metrics.baselineDailyUsd) > 0 && Number.isFinite(Number(metrics.recent3dAvgUsd))) {
    const ratio = Number(metrics.recent3dAvgUsd) / Number(metrics.baselineDailyUsd);
    if (ratio < 0.6) {
      alerts.push(
        `Revenue drop alert: 3-day avg ($${Number(metrics.recent3dAvgUsd).toFixed(2)}/d) is ${((1 - ratio) * 100).toFixed(0)}% below baseline ($${Number(metrics.baselineDailyUsd).toFixed(2)}/d).`
      );
    } else if (ratio >= 3.0) {
      opportunities.push(
        `Breakout spike detected: 3-day avg ($${Number(metrics.recent3dAvgUsd).toFixed(2)}/d) is ${ratio.toFixed(1)}x baseline! Consider doubling down on top converting page.`
      );
    }
  }

  const shouldNotify = alerts.length > 0 || opportunities.length > 0;
  return {
    healthy: alerts.length === 0,
    shouldNotify,
    alerts,
    opportunities,
  };
}

export async function fetchCloudflareTraffic({ apiToken, accountId, siteTag, nowMs = Date.now() }) {
  if (!apiToken || !accountId || !siteTag) return null;
  const until = new Date(nowMs).toISOString();
  const since = new Date(nowMs - 8 * 86400000).toISOString();
  const query = `query ($accountTag: string!, $siteTag: string!, $since: Time!, $until: Time!) {
    viewer {
      accounts(filter: { accountTag: $accountTag }) {
        daily: rumPageloadEventsAdaptiveGroups(
          filter: { siteTag: $siteTag, datetime_geq: $since, datetime_leq: $until }
          limit: 14
          orderBy: [date_DESC]
        ) {
          count
          sum { visits }
          dimensions { date }
        }
        topPaths: rumPageloadEventsAdaptiveGroups(
          filter: { siteTag: $siteTag, datetime_geq: $since, datetime_leq: $until }
          limit: 6
          orderBy: [sum_visits_DESC]
        ) {
          count
          sum { visits }
          dimensions { requestPath }
        }
        topRefs: rumPageloadEventsAdaptiveGroups(
          filter: { siteTag: $siteTag, datetime_geq: $since, datetime_leq: $until }
          limit: 6
          orderBy: [sum_visits_DESC]
        ) {
          count
          sum { visits }
          dimensions { refererHost }
        }
      }
    }
  }`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        variables: { accountTag: accountId, siteTag, since, until },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const json = await res.json();
    if (json.errors?.length) return { ok: false, error: json.errors[0].message };
    const acct = json?.data?.viewer?.accounts?.[0];
    if (!acct) return { ok: false, error: 'No Cloudflare account data returned' };
    return {
      ok: true,
      daily: (acct.daily || []).map((d) => ({
        date: d.dimensions?.date,
        visits: Number(d.sum?.visits || 0),
        pageViews: Number(d.count || 0),
      })),
      topPaths: (acct.topPaths || []).map((p) => ({
        path: p.dimensions?.requestPath || '/',
        visits: Number(p.sum?.visits || 0),
        pageViews: Number(p.count || 0),
      })),
      topRefs: (acct.topRefs || [])
        .filter((r) => (r.dimensions?.refererHost || '') !== 'costopslab.com')
        .map((r) => ({
          host: r.dimensions?.refererHost || 'Direct',
          visits: Number(r.sum?.visits || 0),
          pageViews: Number(r.count || 0),
        })),
    };
  } catch (err) {
    clearTimeout(timer);
    return { ok: false, error: err.message };
  }
}

export async function fetchFunnelEventsSummary(
  endpoint = 'https://costopslab-fulfillment.leozhou8966.workers.dev/events/summary'
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(endpoint, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = await res.json();
    return json?.ok && Array.isArray(json.days) ? json : null;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

export function formatDailyTrafficDigest(
  site,
  traffic,
  catalog,
  nowMs = Date.now(),
  funnelSummary = null
) {
  const yesterdayStr = new Date(nowMs - 86400000).toISOString().slice(0, 10);
  const todayStr = new Date(nowMs).toISOString().slice(0, 10);
  if (!traffic || !traffic.ok) {
    return `📈 【${site.brandName} 每日流量晨报 (${yesterdayStr})】\n⚠️ 暂未拉取到 Cloudflare 流量数据：${traffic?.error || '未配置 CF_API_TOKEN'}`;
  }

  const daily = traffic.daily || [];
  const yRow = daily.find((d) => d.date === yesterdayStr) || { date: yesterdayStr, visits: 0, pageViews: 0 };
  const tRow = daily.find((d) => d.date === todayStr) || { date: todayStr, visits: 0, pageViews: 0 };
  const last7 = daily.slice(0, 7);
  const sum7Visits = last7.reduce((a, b) => a + b.visits, 0);
  const sum7Pv = last7.reduce((a, b) => a + b.pageViews, 0);
  const prevRow = daily.find((d) => d.date < yesterdayStr) || null;
  const deltaText = prevRow
    ? yRow.visits >= prevRow.visits
      ? `较前日 +${yRow.visits - prevRow.visits}`
      : `较前日 ${yRow.visits - prevRow.visits}`
    : '首日基准';

  const topPathsStr =
    (traffic.topPaths || [])
      .slice(0, 4)
      .map((p) => `${p.path} (${p.visits})`)
      .join(' · ') || '暂无';

  const topRefsStr =
    (traffic.topRefs || [])
      .filter((r) => r.visits > 0)
      .slice(0, 4)
      .map((r) => `${r.host} (${r.visits})`)
      .join(' · ') || '暂无';

  let funnelLine = null;
  if (funnelSummary && Array.isArray(funnelSummary.days)) {
    const sum7 = {};
    for (const d of funnelSummary.days.slice(0, 7)) {
      for (const [k, v] of Object.entries(d.counts || {})) {
        if (typeof v === 'number') {
          sum7[k] = Number(((sum7[k] || 0) + v).toFixed(2));
        }
      }
    }
    const yCounts = funnelSummary.days.find((d) => d.date === yesterdayStr)?.counts || {};
    funnelLine = `5. 转化漏斗(昨/7日)：算账 ${yCounts.calculator_used || 0}/${sum7.calculator_used || 0} · 导出 ${yCounts.result_exported || 0}/${sum7.result_exported || 0} · 模板下载 ${yCounts.template_downloaded || 0}/${sum7.template_downloaded || 0} · 商品页 ${yCounts.product_viewed || 0}/${sum7.product_viewed || 0} · 联盟点击 ${yCounts.affiliate_clicked || 0}/${sum7.affiliate_clicked || 0} · 结账 ${yCounts.checkout_started || 0}/${sum7.checkout_started || 0} · 成交 ${yCounts.order_completed || 0}/${sum7.order_completed || 0} ($${Number(yCounts.revenueUsd || 0).toFixed(0)}/$${Number(sum7.revenueUsd || 0).toFixed(0)}) · 退款 ${yCounts.order_refunded || 0}/${sum7.order_refunded || 0} · 询价 ${yCounts.setup_inquiry_clicked || 0}/${sum7.setup_inquiry_clicked || 0}`;
  }

  // Rule-based optimization hint
  const packsHits = (traffic.topPaths || []).find((p) => p.path.startsWith('/packs'))?.visits || 0;
  const searchHits = (traffic.topRefs || [])
    .filter((r) => /google|bing|duckduckgo|baidu|perplexity/i.test(r.host))
    .reduce((a, b) => a + b.visits, 0);

  let advice = '';
  if (yRow.visits >= 50 && prevRow && prevRow.visits > 0 && yRow.visits >= prevRow.visits * 2.5) {
    advice = '🚀 检测到流量跃升！建议立即打开 Antigravity 复盘爆量来源页，顺势加推相关对比页或内容。';
  } else if (searchHits > 0 && packsHits === 0) {
    advice = `已有 ${searchHits} 次自然搜索来访，但尚未导流至 /packs/，可重点优化热门着陆页的 CTA 转化。`;
  } else if (searchHits > 0) {
    advice = `搜索引擎已带来 ${searchHits} 次自然点击，/packs/ 已有 ${packsHits} 次访问，继续保持每日同步让收录爬坡。`;
  } else if (sum7Visits < 30) {
    advice = '当前仍处新站冷启动期（自然搜索刚起步），优先看 45 天验证漏斗（免费 n8n 模板下载、利润计算器使用与自然搜索），勿盲目堆新页面。';
  } else {
    advice = '流量平稳运行中；满 30 天或想做深度 SEO 调优时在 Antigravity 喊我拉取全量分析即可。';
  }

  const out = [
    `📈 【${site.brandName} 每日流量晨报 (${yesterdayStr})】`,
    `1. 昨日访问：${yRow.visits} Visits / ${yRow.pageViews} PV（${deltaText}）| 今日截至目前：${tRow.visits} Visits`,
    `2. 近 7 天累计：${sum7Visits} Visits / ${sum7Pv} PV | 线上模型：${catalog?.stats?.totalModels || '?'} 个`,
    `3. 热门页面：${topPathsStr}`,
    `4. 流量来源：${topRefsStr}`,
  ];
  if (funnelLine) out.push(funnelLine);
  out.push(`${funnelLine ? '6' : '5'}. 💡 曝光与优化建议：${advice}`);
  return out.join('\n');
}

export function buildWeeklyCommunityDraft(catalog, site) {
  const baseUrl = (site?.domain || 'https://costopslab.com').replace(/\/$/, '');
  const paid = (catalog?.models || []).filter(
    (m) =>
      !m.isFree &&
      !m.suspect &&
      !m.isNonText &&
      !m.id.includes(':') &&
      !m.id.startsWith('~') &&
      m.promptPer1M > 0 &&
      m.completionPer1M > 0
  );
  const drops = catalog?.changes?.priceDrops || [];
  const added = catalog?.changes?.newlyAdded || [];

  if (drops.length > 0) {
    const top = drops[0];
    return `Title: Quick API pricing note: ${top.name} dropped ${Math.abs(top.deltaPct)}% ($${top.oldBlended} -> $${top.newBlended}/1M blended)\nBody: Spotted this in our daily OpenRouter pricing diff — ${top.name} moved from $${top.oldBlended} to $${top.newBlended}/1M blended. Full live diff & open-source CSV: ${baseUrl}/price-changes/ (public list rates only, no login).`;
  }

  if (added.length > 0) {
    const top = added[0];
    return `Title: Ran the numbers on newly listed ${top.name} ($${top.promptPer1M} in / $${top.completionPer1M} out per 1M)\nBody: Just synced ${top.name} into our daily ${catalog?.stats?.totalModels || 480}-model open pricing tracker. At 5,000 reqs/day (2k in / 600 out), worth checking how its output-to-input ratio stacks up against existing alternatives. Full live table + calculator: ${baseUrl}/guides/llm-api-pricing-findings/`;
  }

  if (paid.length === 0) return '';
  const sorted = [...paid].sort((a, b) => a.blendedPer1M - b.blendedPer1M);
  const median = sorted[Math.floor(sorted.length / 2)]?.blendedPer1M || 0;
  const sub50Pct = Math.round((paid.filter((m) => m.blendedPer1M <= 0.5).length / paid.length) * 100);
  const maxRatioModel = [...paid].sort((a, b) => b.completionPer1M / b.promptPer1M - a.completionPer1M / a.promptPer1M)[0];
  const maxRatio = maxRatioModel ? (maxRatioModel.completionPer1M / maxRatioModel.promptPer1M).toFixed(1) : '4.0';

  return `Title: Analyzed ${catalog.stats.totalModels} LLM API prices this week — median is now $${median}/1M, but output multipliers hit ${maxRatio}x\nBody: Pulls daily from OpenRouter across ${paid.length} verified canonical paid models: ${sub50Pct}% now sit under $0.50/1M blended, yet models like ${maxRatioModel?.name || 'frontier reasoning endpoints'} charge ${maxRatio}x more for output than input. Full live breakdown + MIT CSV: ${baseUrl}/guides/llm-api-pricing-findings/`;
}

async function checkLiveSite(domain) {
  if (!domain || domain.includes('example.com')) return null;
  const base = domain.replace(/\/$/, '');
  const target = `${base}/data/health.json`;
  const start = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const [healthRes, packsRes, sitemapRes] = await Promise.all([
      fetch(target, { signal: controller.signal }),
      fetch(`${base}/packs/`, { signal: controller.signal }),
      fetch(`${base}/sitemap.xml`, { signal: controller.signal }),
    ]);
    clearTimeout(timer);
    const latencyMs = Date.now() - start;
    if (!healthRes.ok) return { ok: false, status: healthRes.status, latencyMs };
    if (!packsRes.ok) return { ok: false, error: `/packs/ HTTP ${packsRes.status}`, latencyMs };
    if (!sitemapRes.ok) return { ok: false, error: `/sitemap.xml HTTP ${sitemapRes.status}`, latencyMs };
    const json = await healthRes.json();
    return { ok: json?.status === 'ok', status: healthRes.status, latencyMs, data: json };
  } catch (err) {
    return { ok: false, error: err.message, latencyMs: Date.now() - start };
  }
}

async function checkWeeklyGrowthAndLinks(monetization) {
  const ua = { 'User-Agent': 'CostOpsLab-Sentinel/1.0' };
  const safeJson = async (url) => {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 8000);
      const r = await fetch(url, { headers: ua, signal: c.signal });
      clearTimeout(t);
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  };
  const checkHttp = async (url) => {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 8000);
      const r = await fetch(url, { method: 'GET', redirect: 'follow', headers: ua, signal: c.signal });
      clearTimeout(t);
      return r.status;
    } catch {
      return 0;
    }
  };

  const [n8nRel, pricingRepo, starterRepo, pr91, workerStatus, gumroadStatus] = await Promise.all([
    safeJson('https://api.github.com/repos/n8n-io/n8n/releases/latest'),
    safeJson('https://api.github.com/repos/leozhou8966-tech/llm-api-pricing-live'),
    safeJson('https://api.github.com/repos/leozhou8966-tech/n8n-docker-caddy-starter'),
    safeJson('https://api.github.com/repos/restyler/awesome-n8n/pulls/91'),
    checkHttp('https://costopslab-fulfillment.leozhou8966.workers.dev/health'),
    checkHttp('https://costopslab.gumroad.com/'),
  ]);

  const brokenLinks = [];
  if (workerStatus !== 200) brokenLinks.push(`订单Worker异常(HTTP ${workerStatus})`);
  // Only flag 404/5xx/network failure (ignore 403 WAF bot challenges from datacenter IPs)
  if (gumroadStatus === 404 || gumroadStatus >= 500 || gumroadStatus === 0) {
    brokenLinks.push(`Gumroad店异常(HTTP ${gumroadStatus})`);
  }

  for (const p of monetization?.products || []) {
    if (p.checkoutUrl && /^https?:\/\//i.test(p.checkoutUrl)) {
      const code = await checkHttp(p.checkoutUrl);
      if (code === 404 || code >= 500 || code === 0) {
        brokenLinks.push(`Creem商品(${p.slug})异常(HTTP ${code})`);
      }
    }
  }

  return {
    n8nTag: n8nRel?.tag_name || 'unknown',
    pricingStars: pricingRepo?.stargazers_count ?? '?',
    pricingForks: pricingRepo?.forks_count ?? '?',
    starterStars: starterRepo?.stargazers_count ?? '?',
    starterForks: starterRepo?.forks_count ?? '?',
    pr91State: pr91?.merged ? '已合并 ✅' : pr91?.state === 'open' ? '审核中(open)' : pr91?.state || '未知',
    workerOk: workerStatus === 200,
    brokenLinks,
  };
}

async function dispatchNotification(message) {
  const sentTo = [];

  if (process.env.FEISHU_WEBHOOK_URL) {
    const r = await fetch(process.env.FEISHU_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ msg_type: 'text', content: { text: message } }),
    });
    if (r.ok) sentTo.push('feishu');
  }

  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    const r = await fetch(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text: message }),
      }
    );
    if (r.ok) sentTo.push('telegram');
  }

  if (process.env.RESEND_API_KEY && process.env.ALERT_TO_EMAIL) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.FROM_EMAIL || 'Sentinel <alerts@costopslab.com>',
        to: [process.env.ALERT_TO_EMAIL],
        subject: '[CostOpsLab Sentinel] Action / Digest Notice',
        text: message,
      }),
    });
    if (r.ok) sentTo.push('email');
  }

  return sentTo;
}

async function main() {
  const isWeekly = process.argv.includes('--weekly');
  const isDailyTraffic = process.argv.includes('--daily-traffic');
  const checkLive = process.argv.includes('--check-live');

  const site = JSON.parse(await fs.readFile(path.join(ROOT, 'config/site.json'), 'utf8'));
  const catalog = JSON.parse(await fs.readFile(path.join(ROOT, 'data/catalog.json'), 'utf8'));
  let history = [];
  try {
    history = JSON.parse(await fs.readFile(path.join(ROOT, 'data/sync-history.json'), 'utf8'));
  } catch {
    history = [];
  }

  let metrics = null;
  try {
    metrics = JSON.parse(await fs.readFile(path.join(ROOT, 'data/metrics.json'), 'utf8'));
  } catch {
    metrics = null;
  }

  const liveHealth = checkLive ? await checkLiveSite(process.env.SITE_URL || site.domain) : null;
  const evalResult = evaluateSentinelSignals({ catalog, history, liveHealth, metrics });

  if (!evalResult.shouldNotify && !isWeekly && !isDailyTraffic) {
    console.log('[sentinel] System 100% healthy. Staying silent (no operator interruption).');
    return;
  }

  const [cfTraffic, funnelSummary] = await Promise.all([
    (isDailyTraffic || isWeekly) && process.env.CF_API_TOKEN
      ? fetchCloudflareTraffic({
          apiToken: process.env.CF_API_TOKEN,
          accountId: process.env.CF_ACCOUNT_ID || '292ea20d8fdb2f7f0949da6780a8df62',
          siteTag: process.env.CF_SITE_TAG || 'ef10ce4536e24279838c17574b1a906a',
        })
      : Promise.resolve(null),
    isDailyTraffic || isWeekly ? fetchFunnelEventsSummary() : Promise.resolve(null),
  ]);

  const lines = [];
  if (evalResult.alerts.length > 0) {
    lines.push(`[URGENT — HUMAN DECISION NEEDED] ${site.brandName}`);
    for (const a of evalResult.alerts) lines.push(`- ${a}`);
  } else if (evalResult.opportunities.length > 0) {
    lines.push(`[OPPORTUNITY SIGNAL] ${site.brandName}`);
    for (const o of evalResult.opportunities) lines.push(`- ${o}`);
  } else if (isDailyTraffic) {
    lines.push(formatDailyTrafficDigest(site, cfTraffic, catalog, Date.now(), funnelSummary));
  } else if (isWeekly) {
    let monetization = null;
    try {
      monetization = JSON.parse(await fs.readFile(path.join(ROOT, 'config/monetization.json'), 'utf8'));
    } catch {
      monetization = null;
    }
    const diag = await checkWeeklyGrowthAndLinks(monetization);
    const findings = [];
    if (diag.brokenLinks.length > 0) {
      findings.push(`收款/外链异常：${diag.brokenLinks.join('、')}`);
    }
    if (catalog.sourceStatus?.openRouter && catalog.sourceStatus.openRouter !== 'live') {
      findings.push(`主数据源降级运行中(${catalog.sourceStatus.openRouter})，建议排查 OpenRouter 接口`);
    }
    if (liveHealth && liveHealth.latencyMs > 2500) {
      findings.push(`主站响应偏慢(${liveHealth.latencyMs}ms)`);
    }

    lines.push(`📊 【${site.brandName} 周度巡检与诊断周报】`);
    lines.push(
      `1. 站点与订单引擎：主站 ${liveHealth?.ok ? `正常 (${liveHealth.latencyMs}ms)` : '需检查'} | 订单Worker ${diag.workerOk ? '正常' : '异常'} | 模型 ${catalog.stats.totalModels} 个 (${catalog.sourceStatus?.openRouter || 'live'})`
    );
    lines.push(
      `2. 开源引流资产：llm-api-pricing-live (⭐${diag.pricingStars} / 🍴${diag.pricingForks}) | n8n-starter (⭐${diag.starterStars} / 🍴${diag.starterForks}) | awesome-n8n PR#91: ${diag.pr91State}`
    );
    lines.push(
      `3. 变现外链与版本：Creem/Gumroad 链接 ${diag.brokenLinks.length === 0 ? '全部存活 ✅' : `发现 ${diag.brokenLinks.length} 处异常 ⚠️`} | 上游最新 n8n: ${diag.n8nTag}`
    );
    if (findings.length > 0) {
      lines.push(`4. 🚨 硬伤诊断（需你决策）：${findings.join('；')}`);
    } else {
      lines.push(`4. ✅ 硬伤诊断：本周零紧急硬伤，继续全自动静跑，无需人工干预。`);
    }
    if (cfTraffic?.ok) {
      const sum7V = (cfTraffic.daily || []).slice(0, 7).reduce((a, b) => a + b.visits, 0);
      const sum7P = (cfTraffic.daily || []).slice(0, 7).reduce((a, b) => a + b.pageViews, 0);
      const topP = (cfTraffic.topPaths || []).slice(0, 3).map((p) => `${p.path}(${p.visits})`).join(' · ') || '暂无';
      lines.push(`5. 📈 近 7 天真实流量：${sum7V} Visits / ${sum7P} PV | 热门页：${topP}`);
    } else {
      lines.push(
        `5. 提示：Cloudflare 访客量待配置 CF_API_TOKEN 后自动拉取；Google 搜索词满 30 天喊我一键拉取复盘即可。`
      );
    }
    const weeklyDraft = buildWeeklyCommunityDraft(catalog, site);
    if (weeklyDraft) {
      lines.push(
        `6. 📝 本周社区英文干货草稿（仅建议，按需手动复制发 Reddit/Dev.to/X，绝不自动发帖防封号）：\n${weeklyDraft}`
      );
    }
  }

  const message = lines.join('\n');
  console.log('[sentinel] Dispatch payload:\n' + message);
  const channels = await dispatchNotification(message);
  console.log(
    channels.length > 0
      ? `[sentinel] Delivered via: ${channels.join(', ')}`
      : '[sentinel] No webhook secrets configured yet (dry-run log only).'
  );

  if (!evalResult.healthy && process.argv.includes('--fail-on-alert')) {
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[sentinel] Fatal:', err);
    process.exit(1);
  });
}
