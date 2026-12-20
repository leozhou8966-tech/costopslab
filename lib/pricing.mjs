/**
 * Shared deterministic pricing math for LLM APIs, workflow automation platforms,
 * and AI voice agents. Used identically in build-time SEO generation and tests.
 */

export function slugify(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

export function roundMoney(val, decimals = 2) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

export function formatUsd(val, decimals = 2) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '$0.00';
  if (num > 0 && num < 0.01 && decimals === 2) {
    return `$${num.toFixed(4)}`;
  }
  return `$${num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

/**
 * Compute monthly and annual LLM API cost in USD.
 * @param {object} model - normalized model with promptPer1M, completionPer1M, cacheReadPer1M
 * @param {object} usage - { requestsPerDay, inputTokens, outputTokens, cacheHitRate (0..1) }
 */
export function calculateLlmMonthlyCost(model, usage) {
  const requestsPerDay = Math.max(0, Number(usage.requestsPerDay || 0));
  const inputTokens = Math.max(0, Number(usage.inputTokens || 0));
  const outputTokens = Math.max(0, Number(usage.outputTokens || 0));
  const cacheHitRate = Math.min(1, Math.max(0, Number(usage.cacheHitRate || 0)));

  const monthlyRequests = requestsPerDay * 30;
  const totalInputTokens = monthlyRequests * inputTokens;
  const totalOutputTokens = monthlyRequests * outputTokens;

  const promptRate = Math.max(0, Number(model.promptPer1M || 0));
  const completionRate = Math.max(0, Number(model.completionPer1M || 0));
  const hasCacheRate =
    model.cacheReadPer1M !== null &&
    model.cacheReadPer1M !== undefined &&
    Number(model.cacheReadPer1M) >= 0;
  const effectiveCacheRate = hasCacheRate ? Number(model.cacheReadPer1M) : promptRate;

  const cachedInputTokens = totalInputTokens * cacheHitRate;
  const uncachedInputTokens = totalInputTokens - cachedInputTokens;

  const inputCost =
    (uncachedInputTokens / 1_000_000) * promptRate +
    (cachedInputTokens / 1_000_000) * effectiveCacheRate;
  const outputCost = (totalOutputTokens / 1_000_000) * completionRate;
  const monthlyUsd = inputCost + outputCost;

  return {
    monthlyRequests,
    totalInputMillions: roundMoney(totalInputTokens / 1_000_000, 3),
    totalOutputMillions: roundMoney(totalOutputTokens / 1_000_000, 3),
    inputCostUsd: roundMoney(inputCost, 4),
    outputCostUsd: roundMoney(outputCost, 4),
    monthlyUsd: roundMoney(monthlyUsd, 2),
    annualUsd: roundMoney(monthlyUsd * 12, 2),
    costPer1kRequestsUsd:
      monthlyRequests > 0 ? roundMoney((monthlyUsd / monthlyRequests) * 1000, 4) : 0,
  };
}

/**
 * Compute monthly cost for an automation platform given monthly workflow runs & steps/workflow.
 */
export function calculatePlatformTierCost(platform, monthlyExecutions, stepsPerWorkflow) {
  const execs = Math.max(0, Number(monthlyExecutions || 0));
  const steps = Math.max(1, Number(stepsPerWorkflow || 1));

  let billableUnits = execs;
  if (platform.id === 'zapier') {
    // Trigger doesn't count as a task; remaining steps count as tasks
    billableUnits = execs * Math.max(1, steps - 1);
  } else if (platform.id === 'make') {
    // Every module including trigger counts as an operation
    billableUnits = execs * steps;
  } else {
    // n8n Cloud & Self-Hosted count per execution (or unlimited on VPS)
    billableUnits = execs;
  }

  const tiers = platform.tiers || [];
  let matched = tiers.find((t) => billableUnits <= t.limit);
  let monthlyUsd = 0;

  if (matched) {
    monthlyUsd = matched.monthlyUsd;
  } else if (tiers.length > 0) {
    const highest = tiers[tiers.length - 1];
    const extraUnits = Math.max(0, billableUnits - highest.limit);
    const overage = (extraUnits / 10_000) * Number(platform.overagePer10kUsd || 0);
    monthlyUsd = highest.monthlyUsd + overage;
  }

  return {
    id: platform.id,
    name: platform.name,
    billingUnit: platform.billingUnit,
    billableUnits: Math.round(billableUnits),
    monthlyUsd: roundMoney(monthlyUsd, 2),
    annualUsd: roundMoney(monthlyUsd * 12, 2),
  };
}

export function calculateVoiceAgentMonthlyCost(model, voiceStack, monthlyMinutes) {
  const mins = Math.max(0, Number(monthlyMinutes || 0));
  const ttsUsd = mins * Number(voiceStack.elevenlabsPerMinUsd || 0.08);
  const telephonyUsd = mins * Number(voiceStack.telephonyPerMinUsd || 0.015);
  const sttUsd = mins * Number(voiceStack.sttPerMinUsd || 0.006);

  const inMillions = (mins * Number(voiceStack.avgTokensPerMinInput || 650)) / 1_000_000;
  const outMillions = (mins * Number(voiceStack.avgTokensPerMinOutput || 180)) / 1_000_000;
  const llmUsd =
    inMillions * Number(model.promptPer1M || 0) +
    outMillions * Number(model.completionPer1M || 0);

  const totalMonthlyUsd = ttsUsd + telephonyUsd + sttUsd + llmUsd;
  return {
    monthlyMinutes: mins,
    ttsUsd: roundMoney(ttsUsd, 2),
    telephonyUsd: roundMoney(telephonyUsd, 2),
    sttUsd: roundMoney(sttUsd, 2),
    llmUsd: roundMoney(llmUsd, 2),
    monthlyUsd: roundMoney(totalMonthlyUsd, 2),
    annualUsd: roundMoney(totalMonthlyUsd * 12, 2),
    costPerMinuteUsd: mins > 0 ? roundMoney(totalMonthlyUsd / mins, 4) : 0,
  };
}
