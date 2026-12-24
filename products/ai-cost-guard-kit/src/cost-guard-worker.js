/**
 * AI API Circuit-Breaker Cost Guard & Multi-Model Fallback Router (Cloudflare Worker)
 * Practical circuit-breaker proxy that tracks cumulative daily USD spend in Cloudflare KV,
 * auto-downgrades to a budget model above your soft threshold, slows runaway retry loops
 * (HTTP 429 once recorded spend crosses the cap), deduplicates alerts per threshold/day,
 * and supports both standard JSON and SSE streaming (`stream: true`) completions.
 *
 * Known boundary: Cloudflare KV is eventually consistent (~60s global propagation), so concurrent
 * in-flight requests can exceed the configured threshold by an amount that scales with concurrency
 * and per-request cost before tripping. This is a damage-limitation layer, not a hard billing ceiling;
 * if BUDGET_KV is not bound the breaker never trips (fail-open).
 */

export const DEFAULT_RATES_PER_1M = {
  // OpenAI
  'openai/gpt-6.3-astra': { in: 8.0, out: 40.0 },
  'openai/gpt-6.2-sol': { in: 2.0, out: 10.0 },
  'openai/gpt-5.4': { in: 2.5, out: 15.0 },
  'openai/gpt-5.4-mini': { in: 0.75, out: 4.5 },
  'openai/gpt-5.4-nano': { in: 0.2, out: 1.25 },
  'openai/gpt-5': { in: 1.25, out: 10.0 },
  'openai/gpt-5-mini': { in: 0.25, out: 2.0 },
  'openai/gpt-4.1': { in: 2.0, out: 8.0 },
  'openai/gpt-4.1-mini': { in: 0.4, out: 1.6 },
  'openai/gpt-4o': { in: 2.5, out: 10.0 },
  'openai/gpt-4o-mini': { in: 0.15, out: 0.6 },
  // Anthropic
  'anthropic/claude-opus-5.6': { in: 4.0, out: 20.0 },
  'anthropic/claude-sonnet-5.6': { in: 2.0, out: 10.0 },
  'anthropic/claude-haiku-5.5': { in: 0.1, out: 0.5 },
  'anthropic/claude-opus-4.6': { in: 5.0, out: 25.0 },
  'anthropic/claude-sonnet-4.6': { in: 3.0, out: 15.0 },
  'anthropic/claude-haiku-4.5': { in: 1.0, out: 5.0 },
  // Google
  'google/gemini-4-carbon': { in: 4.0, out: 20.0 },
  'google/gemini-helium': { in: 1.5, out: 7.5 },
  'google/gemini-3.8-flash': { in: 0.825, out: 4.125 },
  'google/gemini-3.5-flash': { in: 1.5, out: 9.0 },
  'google/gemini-3.5-flash-lite': { in: 0.3, out: 2.5 },
  'google/gemini-2.5-flash-lite': { in: 0.1, out: 0.4 },
  // DeepSeek, Qwen, Mistral, xAI, Meta
  'deepseek/deepseek-v4.1-flash': { in: 0.05, out: 0.48 },
  'deepseek/deepseek-v3.2': { in: 0.26, out: 0.38 },
  'deepseek/deepseek-r1-0528': { in: 0.5, out: 2.15 },
  'qwen/qwen4-max': { in: 1.425, out: 4.275 },
  'qwen/qwen4-35b-a3b': { in: 0.02, out: 0.15 },
  'mistralai/mistral-large-4': { in: 0.7, out: 2.1 },
  'mistralai/mistral-5-flash': { in: 0.084, out: 0.24 },
  'x-ai/grok-4.7': { in: 2.0, out: 6.0 },
  'meta-llama/llama-4-maverick': { in: 0.35, out: 1.0 },
  'meta-llama/llama-4-scout': { in: 0.1, out: 0.3 },
};

function todayDateStr() {
  return new Date().toISOString().slice(0, 10);
}

function todayKey() {
  return `spend:${todayDateStr()}`;
}

export function resolveModelRates(env = {}) {
  const merged = { ...DEFAULT_RATES_PER_1M };
  if (env?.CUSTOM_RATES_JSON) {
    try {
      const custom = JSON.parse(env.CUSTOM_RATES_JSON);
      if (custom && typeof custom === 'object') {
        for (const [k, v] of Object.entries(custom)) {
          if (v && Number.isFinite(Number(v.in)) && Number.isFinite(Number(v.out))) {
            merged[k] = { in: Number(v.in), out: Number(v.out) };
          }
        }
      }
    } catch {
      // Ignore malformed CUSTOM_RATES_JSON; fall back to defaults
    }
  }
  return merged;
}

export function estimateRequestCostUsd(
  model,
  promptTokens,
  completionTokens,
  rates = DEFAULT_RATES_PER_1M,
  fallbackRate = { in: 5.0, out: 20.0 }
) {
  const key = String(model || '').trim();
  let r = rates[key];
  if (!r && key && !key.includes('/')) {
    // Allow direct model IDs like "gpt-4o" or "claude-sonnet-5.6" to match provider-prefixed entries
    const suffix = `/${key}`;
    const matchedKey = Object.keys(rates).find((k) => k.endsWith(suffix));
    if (matchedKey) r = rates[matchedKey];
  }
  const effective = r || fallbackRate;
  return (promptTokens / 1_000_000) * effective.in + (completionTokens / 1_000_000) * effective.out;
}

function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': env?.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

/**
 * Send a webhook alert at most once per UTC day per alertType ("soft" or "hard")
 * so runaway retry loops cannot flood Slack / Telegram / Feishu channels.
 */
async function sendDedupedBudgetAlert(env, alertType, message) {
  if (!env?.ALERT_WEBHOOK_URL) return false;
  const dedupeKey = `alerted:${alertType}:${todayDateStr()}`;
  if (env.BUDGET_KV) {
    try {
      const already = await env.BUDGET_KV.get(dedupeKey);
      if (already) return false;
      await env.BUDGET_KV.put(dedupeKey, new Date().toISOString(), { expirationTtl: 172800 });
    } catch {
      // Proceed best-effort if KV throws
    }
  }
  try {
    await fetch(env.ALERT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: message, content: message, msg_type: 'text' }),
    });
    return true;
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env = {}, ctx = null) {
    const url = new URL(request.url);
    const cors = corsHeaders(env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === '/health') {
      const kvBound = Boolean(env.BUDGET_KV);
      const spent = kvBound ? Number((await env.BUDGET_KV.get(todayKey())) || 0) : 0;
      const body = {
        status: 'ok',
        date: todayDateStr(),
        kvBound,
        spentTodayUsd: Number(spent.toFixed(4)),
        dailyCapUsd: Number(env.DAILY_CAP_USD || 10),
        softCapRatio: Number(env.SOFT_CAP_RATIO || 0.8),
        fallbackModel: env.FALLBACK_MODEL || 'deepseek/deepseek-v4.1-flash',
      };
      if (!kvBound) {
        body.warning = 'BUDGET_KV is not bound; spend tracking and circuit-breaker are inactive (fail-open).';
      }
      return Response.json(body, { headers: cors });
    }

    if (request.method !== 'POST' || url.pathname !== '/v1/chat/completions') {
      return Response.json(
        { error: 'Use POST /v1/chat/completions or GET /health' },
        { status: 404, headers: cors }
      );
    }

    const authHeader = request.headers.get('Authorization') || '';
    if (env.PROXY_CLIENT_TOKEN && authHeader !== `Bearer ${env.PROXY_CLIENT_TOKEN}`) {
      return Response.json({ error: 'Unauthorized proxy token' }, { status: 401, headers: cors });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'Invalid JSON request body' }, { status: 400, headers: cors });
    }

    const dailyCapUsd = Number(env.DAILY_CAP_USD || 10);
    const softCapRatio = Number(env.SOFT_CAP_RATIO || 0.8);
    const fallbackModel = env.FALLBACK_MODEL || 'deepseek/deepseek-v4.1-flash';
    const rates = resolveModelRates(env);
    const fallbackRate = {
      in: Number(env.DEFAULT_FALLBACK_IN_PER_1M || 5.0),
      out: Number(env.DEFAULT_FALLBACK_OUT_PER_1M || 20.0),
    };
    const key = todayKey();
    const spent = env.BUDGET_KV ? Number((await env.BUDGET_KV.get(key)) || 0) : 0;

    if (spent >= dailyCapUsd) {
      const alertTask = sendDedupedBudgetAlert(
        env,
        'hard',
        `[AI COST GUARD] Daily circuit-breaker threshold ($${dailyCapUsd}) tripped ($${spent.toFixed(3)} recorded); new requests observing the counter are returning HTTP 429.`
      );
      if (ctx?.waitUntil) ctx.waitUntil(alertTask);
      else await alertTask;

      return Response.json(
        { error: 'Daily AI spend circuit-breaker tripped', spentUsd: Number(spent.toFixed(4)), dailyCapUsd },
        { status: 429, headers: cors }
      );
    }

    const isStream = Boolean(body?.stream);
    let routedModel = body.model || fallbackModel;
    let downgraded = false;

    if (spent >= dailyCapUsd * softCapRatio && routedModel !== fallbackModel) {
      routedModel = fallbackModel;
      downgraded = true;
      const softTask = sendDedupedBudgetAlert(
        env,
        'soft',
        `[AI COST GUARD] Soft cap (${Math.round(softCapRatio * 100)}% of $${dailyCapUsd}) reached ($${spent.toFixed(3)} recorded). Routing requests to fallback model ${fallbackModel}.`
      );
      if (ctx?.waitUntil) ctx.waitUntil(softTask);
      else await softTask;
    }

    const upstreamUrl = env.UPSTREAM_URL || 'https://openrouter.ai/api/v1/chat/completions';
    const upstreamPayload = isStream
      ? { ...body, model: routedModel, stream_options: { ...(body.stream_options || {}), include_usage: true } }
      : { ...body, model: routedModel };

    let upstreamRes;
    try {
      upstreamRes = await fetch(upstreamUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.UPSTREAM_API_KEY}`,
        },
        body: JSON.stringify(upstreamPayload),
      });
    } catch (err) {
      return Response.json(
        { error: 'Upstream AI provider unreachable', detail: err?.message || String(err) },
        { status: 502, headers: cors }
      );
    }

    // SSE streaming mode: pass stream straight through without buffering/crashing; update KV asynchronously
    if (isStream) {
      let newSpent = spent;
      if (upstreamRes.ok) {
        const approxPromptChars = JSON.stringify(body.messages || '').length;
        const approxPromptTokens = Math.ceil(approxPromptChars / 4);
        const estCost = estimateRequestCostUsd(
          routedModel,
          approxPromptTokens,
          Number(body.max_tokens || 512),
          rates,
          fallbackRate
        );
        newSpent = spent + estCost;
        if (env.BUDGET_KV) {
          const putTask = env.BUDGET_KV.put(key, String(newSpent), { expirationTtl: 172800 });
          if (ctx?.waitUntil) ctx.waitUntil(putTask);
          else await putTask;
        }
      }
      const headers = new Headers(upstreamRes.headers);
      for (const [hk, hv] of Object.entries(cors)) headers.set(hk, hv);
      headers.set('X-CostGuard-Model', routedModel);
      headers.set('X-CostGuard-Downgraded', String(downgraded));
      headers.set('X-CostGuard-Daily-Spend-USD', newSpent.toFixed(4));
      headers.set('X-CostGuard-Estimate-Mode', 'stream-heuristic');
      return new Response(upstreamRes.body, { status: upstreamRes.status, headers });
    }

    // Non-streaming: safely handle non-JSON upstream errors (e.g. 502 HTML gateway pages)
    const rawText = await upstreamRes.text();
    let data = null;
    try {
      data = JSON.parse(rawText);
    } catch {
      const headers = new Headers(cors);
      headers.set('Content-Type', upstreamRes.headers.get('content-type') || 'text/plain; charset=utf-8');
      headers.set('X-CostGuard-Model', routedModel);
      headers.set('X-CostGuard-Downgraded', String(downgraded));
      return new Response(rawText, { status: upstreamRes.status, headers });
    }

    let newSpent = spent;
    if (upstreamRes.ok) {
      const usage = data?.usage || {};
      const reqCost = estimateRequestCostUsd(
        routedModel,
        Number(usage.prompt_tokens || 0),
        Number(usage.completion_tokens || 0),
        rates,
        fallbackRate
      );
      newSpent = spent + reqCost;
      if (env.BUDGET_KV) {
        const putTask = env.BUDGET_KV.put(key, String(newSpent), { expirationTtl: 172800 });
        if (ctx?.waitUntil) ctx.waitUntil(putTask);
        else await putTask;
      }
    }

    return Response.json(data, {
      status: upstreamRes.status,
      headers: {
        ...cors,
        'X-CostGuard-Model': routedModel,
        'X-CostGuard-Downgraded': String(downgraded),
        'X-CostGuard-Daily-Spend-USD': newSpent.toFixed(4),
      },
    });
  },
};
