#!/usr/bin/env node
/**
 * Standalone Silent Uptime, Latency & JSON Health Sentinel (Zero Dependencies, Node 18+)
 * - Stays silent when all configured endpoints are healthy (zero notification fatigue)
 * - Alerts Slack / Discord / Feishu / Telegram / Resend ONLY when an endpoint is down,
 *   exceeds maxLatencyMs, fails an expected JSON field check, or reports stale data.
 *
 * Usage:
 *   node sentinel.mjs --config config.json
 *   TARGET_URLS="https://example.com,https://api.example.com/health" node sentinel.mjs
 *   node sentinel.mjs --config config.json --dry-run --fail-on-alert
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function parseArgs(argv) {
  const opts = {
    configPath: '',
    dryRun: argv.includes('--dry-run'),
    failOnAlert: argv.includes('--fail-on-alert'),
  };
  const cfgIdx = argv.indexOf('--config');
  if (cfgIdx >= 0 && argv[cfgIdx + 1]) {
    opts.configPath = argv[cfgIdx + 1];
  }
  return opts;
}

export async function loadTargets(opts = {}, env = process.env) {
  if (opts.configPath) {
    const raw = JSON.parse(await fs.readFile(opts.configPath, 'utf8'));
    return {
      serviceName: raw.serviceName || 'Production Monitor',
      defaultMaxLatencyMs: Number(raw.defaultMaxLatencyMs || 3000),
      defaultTimeoutMs: Number(raw.defaultTimeoutMs || 10000),
      targets: Array.isArray(raw.targets) ? raw.targets : [],
    };
  }
  const envUrls = String(env.TARGET_URLS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    serviceName: env.SERVICE_NAME || 'Production Monitor',
    defaultMaxLatencyMs: Number(env.MAX_LATENCY_MS || 3000),
    defaultTimeoutMs: Number(env.TIMEOUT_MS || 10000),
    targets: envUrls.map((url) => ({ name: url, url })),
  };
}

export async function probeEndpoint(target, defaults = {}) {
  const url = String(target?.url || '').trim();
  const name = target?.name || url;
  const maxLatencyMs = Number(target?.maxLatencyMs ?? defaults.defaultMaxLatencyMs ?? 3000);
  const timeoutMs = Number(target?.timeoutMs ?? defaults.defaultTimeoutMs ?? 10000);
  const expectedStatus = target?.expectedStatus ? Number(target.expectedStatus) : null;
  const issues = [];
  const started = Date.now();
  let statusCode = 0;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, {
      method: target?.method || 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': 'Standalone-Uptime-Sentinel/1.0' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    statusCode = res.status;
    const latencyMs = Date.now() - started;

    if (expectedStatus !== null) {
      if (statusCode !== expectedStatus) {
        issues.push(`HTTP ${statusCode} (expected ${expectedStatus})`);
      }
    } else if (statusCode < 200 || statusCode >= 300) {
      issues.push(`Unexpected HTTP status ${statusCode}`);
    }

    if (latencyMs > maxLatencyMs) {
      issues.push(`High latency ${latencyMs}ms (> ${maxLatencyMs}ms)`);
    }

    if (target?.expectJsonKey || target?.freshnessJsonKey) {
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        issues.push('Response body is not valid JSON');
      }
      if (json && target.expectJsonKey) {
        const actual = json[target.expectJsonKey];
        if (target.expectJsonValue !== undefined && String(actual) !== String(target.expectJsonValue)) {
          issues.push(
            `JSON "${target.expectJsonKey}" was "${String(actual)}" (expected "${String(target.expectJsonValue)}")`
          );
        } else if (target.expectJsonValue === undefined && actual === undefined) {
          issues.push(`Missing JSON field "${target.expectJsonKey}"`);
        }
      }
      if (json && target.freshnessJsonKey) {
        const ts = new Date(json[target.freshnessJsonKey] || 0).getTime();
        const maxAgeHours = Number(target.maxStaleHours || 36);
        const ageHours = Number.isFinite(ts) && ts > 0 ? (Date.now() - ts) / 36e5 : Infinity;
        if (!Number.isFinite(ageHours) || ageHours > maxAgeHours) {
          issues.push(
            `Stale timestamp "${target.freshnessJsonKey}" (${Number.isFinite(ageHours) ? ageHours.toFixed(1) + 'h' : 'missing'} > ${maxAgeHours}h)`
          );
        }
      }
    }

    return { name, url, healthy: issues.length === 0, statusCode, latencyMs, issues };
  } catch (err) {
    return {
      name,
      url,
      healthy: false,
      statusCode,
      latencyMs: Date.now() - started,
      issues: [`Request failed: ${err?.message || String(err)}`],
    };
  }
}

export async function dispatchAlerts(message, env = process.env) {
  const sentTo = [];
  if (env.ALERT_WEBHOOK_URL) {
    const r = await fetch(env.ALERT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: message, content: message, msg_type: 'text' }),
    });
    if (r.ok) sentTo.push('webhook');
  }
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: message }),
    });
    if (r.ok) sentTo.push('telegram');
  }
  if (env.RESEND_API_KEY && env.ALERT_TO_EMAIL) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.FROM_EMAIL || 'Sentinel <alerts@yourdomain.com>',
        to: [env.ALERT_TO_EMAIL],
        subject: '[Uptime Sentinel] Endpoint Alert',
        text: message,
      }),
    });
    if (r.ok) sentTo.push('email');
  }
  return sentTo;
}

export async function runSentinel(opts = {}, env = process.env) {
  const cfg = await loadTargets(opts, env);
  if (cfg.targets.length === 0) {
    throw new Error('No targets configured. Pass --config config.json or set TARGET_URLS env var.');
  }
  const results = await Promise.all(cfg.targets.map((t) => probeEndpoint(t, cfg)));
  const failing = results.filter((r) => !r.healthy);
  return {
    serviceName: cfg.serviceName,
    healthy: failing.length === 0,
    checkedCount: results.length,
    results,
    failing,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const summary = await runSentinel(opts, process.env);

  if (summary.healthy) {
    console.log(
      `[sentinel] All ${summary.checkedCount} endpoint(s) healthy. Staying silent.`
    );
    return;
  }

  const lines = [`[ALERT] ${summary.serviceName} — ${summary.failing.length}/${summary.checkedCount} endpoint(s) unhealthy:`];
  for (const r of summary.failing) {
    lines.push(`- ${r.name} (${r.url}, ${r.latencyMs}ms): ${r.issues.join('; ')}`);
  }
  const message = lines.join('\n');
  console.error(message);

  if (!opts.dryRun) {
    const channels = await dispatchAlerts(message, process.env);
    console.log(
      channels.length > 0
        ? `[sentinel] Alert delivered via: ${channels.join(', ')}`
        : '[sentinel] No alert channels configured (logged to stderr only).'
    );
  }

  if (opts.failOnAlert) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[sentinel] Fatal:', err.message || err);
    process.exit(1);
  });
}
