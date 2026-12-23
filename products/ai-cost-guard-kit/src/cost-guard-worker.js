/**
 * AI API Circuit-Breaker Cost Guard & Multi-Model Fallback Router (Cloudflare Worker)
 * Practical circuit-breaker proxy that checks cumulative daily USD spend in Cloudflare KV,
 * auto-downgrades to a budget model above your soft threshold, slows runaway retry loops (HTTP 429 once recorded spend crosses the cap),
 * and supports both standard JSON and SSE streaming (`stream: true`) completions.
 *
 * Known boundary: Cloudflare KV is eventually consistent (~60s global propagation), so concurrent
 * in-flight requests can exceed the configured threshold by an amount that scales with concurrency
 * and per-request cost before tripping. This is a damage-limitation layer, not a hard billing ceiling;
 * if BUDGET_KV is not bound the breaker never trips (fail-open).
 */

const DEFAULT_RATES_PER_1M = {
  'openai/gpt-4o': { in: 2.5, out: 10 },
  'anthropic/claude-sonnet-5.5': { in: 2.0, out: 10 },
  'deepseek/deepseek-v4.1-flash': { in: 0.05, out: 0.48 },
  'google/gemini-helium': { in: 1.5, out: 7.5 },
};

function todayKey() {
  return `spend:${new Date().toISOString().slice(0, 10)}`;
}

export function estimateRequestCostUsd(model, promptTokens, completionTokens, rates = DEFAULT_RATES_PER_1M) {
  const r = rates[model] || { in: 1.0, out: 3.0 };
  return (promptTokens / 1_000_000) * r.in + (completionTokens / 1_000_000) * r.out;
}

async function sendBudgetAlert(env, message) {
  if (!env.ALERT_WEBHOOK_URL) return;
  try {
    await fetch(env.ALERT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: message, msg_type: 'text', content: { text: message } }),
    });
  } catch {
    // Non-blocking alert failure
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      const spent = Number((await env.BUDGET_KV?.get(todayKey())) || 0);
      return Response.json({
        status: 'ok',
        date: new Date().toISOString().slice(0, 10),
        spentTodayUsd: Number(spent.toFixed(4)),
        dailyCapUsd: Number(env.DAILY_CAP_USD || 10),
      });
    }

    if (request.method !== 'POST' || url.pathname !== '/v1/chat/completions') {
      return Response.json({ error: 'Use POST /v1/chat/completions or GET /health' }, { status: 404 });
    }

    const authHeader = request.headers.get('Authorization') || '';
    if (env.PROXY_CLIENT_TOKEN && authHeader !== `Bearer ${env.PROXY_CLIENT_TOKEN}`) {
      return Response.json({ error: 'Unauthorized proxy token' }, { status: 401 });
    }

    const dailyCapUsd = Number(env.DAILY_CAP_USD || 10);
    const softCapRatio = Number(env.SOFT_CAP_RATIO || 0.8);
    const fallbackModel = env.FALLBACK_MODEL || 'deepseek/deepseek-v4.1-flash';
    const key = todayKey();
    const spent = Number((await env.BUDGET_KV?.get(key)) || 0);

    if (spent >= dailyCapUsd) {
      await sendBudgetAlert(
        env,
        `[AI COST GUARD] Daily circuit-breaker threshold ($${dailyCapUsd}) tripped ($${spent.toFixed(3)} recorded); new requests that observe the updated counter will be paused (in-flight requests may still complete and add cost).`
      );
      return Response.json(
        { error: 'Daily AI spend circuit-breaker tripped', spentUsd: spent, dailyCapUsd },
        { status: 429 }
      );
    }

    const body = await request.json();
    const isStream = Boolean(body?.stream);
    let routedModel = body.model || fallbackModel;
    let downgraded = false;

    if (spent >= dailyCapUsd * softCapRatio && routedModel !== fallbackModel) {
      routedModel = fallbackModel;
      downgraded = true;
    }

    const upstreamUrl = env.UPSTREAM_URL || 'https://openrouter.ai/api/v1/chat/completions';
    const upstreamPayload = isStream
      ? { ...body, model: routedModel, stream_options: { ...(body.stream_options || {}), include_usage: true } }
      : { ...body, model: routedModel };

    const upstreamRes = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.UPSTREAM_API_KEY}`,
      },
      body: JSON.stringify(upstreamPayload),
    });

    // SSE streaming mode: pass stream straight through without buffering/crashing, estimate minimum prompt spend
    if (isStream) {
      const approxPromptChars = JSON.stringify(body.messages || '').length;
      const approxPromptTokens = Math.ceil(approxPromptChars / 4);
      const estCost = estimateRequestCostUsd(routedModel, approxPromptTokens, Number(body.max_tokens || 512));
      const newSpent = spent + estCost;
      if (env.BUDGET_KV && upstreamRes.ok) {
        await env.BUDGET_KV.put(key, String(newSpent), { expirationTtl: 172800 });
      }
      const headers = new Headers(upstreamRes.headers);
      headers.set('X-CostGuard-Model', routedModel);
      headers.set('X-CostGuard-Downgraded', String(downgraded));
      headers.set('X-CostGuard-Daily-Spend-USD', newSpent.toFixed(4));
      headers.set('X-CostGuard-Estimate-Mode', 'stream-heuristic');
      return new Response(upstreamRes.body, { status: upstreamRes.status, headers });
    }

    const data = await upstreamRes.json();
    const usage = data.usage || {};
    const reqCost = estimateRequestCostUsd(
      routedModel,
      Number(usage.prompt_tokens || 0),
      Number(usage.completion_tokens || 0)
    );
    const newSpent = spent + reqCost;
    if (env.BUDGET_KV) {
      await env.BUDGET_KV.put(key, String(newSpent), { expirationTtl: 172800 });
    }

    return Response.json(data, {
      status: upstreamRes.status,
      headers: {
        'X-CostGuard-Model': routedModel,
        'X-CostGuard-Downgraded': String(downgraded),
        'X-CostGuard-Daily-Spend-USD': newSpent.toFixed(4),
      },
    });
  },
};
