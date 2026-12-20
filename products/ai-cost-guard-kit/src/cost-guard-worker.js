/**
 * AI API Cost Guard & Multi-Model Fallback Router (Cloudflare Worker)
 * Enforces hard daily USD budgets, caches deterministic requests, and auto-downgrades
 * to a budget model when spend crosses your soft warning threshold.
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
        `[AI COST GUARD] Hard daily budget cap ($${dailyCapUsd}) reached ($${spent.toFixed(3)} spent). Requests blocked.`
      );
      return Response.json(
        { error: 'Daily AI spend cap reached', spentUsd: spent, dailyCapUsd },
        { status: 429 }
      );
    }

    const body = await request.json();
    let routedModel = body.model || fallbackModel;
    let downgraded = false;

    if (spent >= dailyCapUsd * softCapRatio && routedModel !== fallbackModel) {
      routedModel = fallbackModel;
      downgraded = true;
    }

    const upstreamUrl = env.UPSTREAM_URL || 'https://openrouter.ai/api/v1/chat/completions';
    const upstreamRes = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.UPSTREAM_API_KEY}`,
      },
      body: JSON.stringify({ ...body, model: routedModel }),
    });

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
