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

export function buildWeeklyCommunityDraft(catalog, site) {
  const baseUrl = (site?.domain || 'https://costopslab.com').replace(/\/$/, '');
  const paid = (catalog?.models || []).filter(
    (m) =>
      !m.isFree &&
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
    return `Title: Ran the numbers on newly listed ${top.name} ($${top.promptPer1M} in / $${top.completionPer1M} out per 1M)\nBody: Just synced ${top.name} into our daily 470-model open pricing tracker. At 5,000 reqs/day (2k in / 600 out), worth checking how its output-to-input ratio stacks up against existing alternatives. Full live table + calculator: ${baseUrl}/guides/470-llm-api-pricing-findings/`;
  }

  if (paid.length === 0) return '';
  const sorted = [...paid].sort((a, b) => a.blendedPer1M - b.blendedPer1M);
  const median = sorted[Math.floor(sorted.length / 2)]?.blendedPer1M || 0;
  const sub50Pct = Math.round((paid.filter((m) => m.blendedPer1M <= 0.5).length / paid.length) * 100);
  const maxRatioModel = [...paid].sort((a, b) => b.completionPer1M / b.promptPer1M - a.completionPer1M / a.promptPer1M)[0];
  const maxRatio = maxRatioModel ? (maxRatioModel.completionPer1M / maxRatioModel.promptPer1M).toFixed(1) : '4.0';

  return `Title: Analyzed ${catalog.stats.totalModels} LLM API prices this week — median is now $${median}/1M, but output multipliers hit ${maxRatio}x\nBody: Pulls daily from OpenRouter across ${paid.length} canonical paid models: ${sub50Pct}% now sit under $0.50/1M blended, yet models like ${maxRatioModel?.name || 'frontier reasoning endpoints'} charge ${maxRatio}x more for output than input. Full live breakdown + MIT CSV: ${baseUrl}/guides/470-llm-api-pricing-findings/`;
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

  if (!evalResult.shouldNotify && !isWeekly) {
    console.log('[sentinel] System 100% healthy. Staying silent (no operator interruption).');
    return;
  }

  const lines = [];
  if (evalResult.alerts.length > 0) {
    lines.push(`[URGENT — HUMAN DECISION NEEDED] ${site.brandName}`);
    for (const a of evalResult.alerts) lines.push(`- ${a}`);
  } else if (evalResult.opportunities.length > 0) {
    lines.push(`[OPPORTUNITY SIGNAL] ${site.brandName}`);
    for (const o of evalResult.opportunities) lines.push(`- ${o}`);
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
    lines.push(
      `5. 提示：Cloudflare 访客量与 Google 搜索词受登录权限保护，满 30 天或随时想看时在 Antigravity 喊我一键拉取复盘即可。`
    );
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
