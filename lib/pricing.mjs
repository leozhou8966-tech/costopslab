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
 * Compute monthly (30-day cycle) and annual (365-day) LLM API cost in USD.
 * @param {object} model - normalized model with promptPer1M, completionPer1M, cacheReadPer1M, optional cacheWritePer1M
 * @param {object} usage - { requestsPerDay, inputTokens, outputTokens, cacheHitRate (0..1), cacheWriteShare (0..1, default 0.1 of misses) }
 */
export function calculateLlmMonthlyCost(model, usage) {
  const requestsPerDay = Math.max(0, Number(usage.requestsPerDay || 0));
  const inputTokens = Math.max(0, Number(usage.inputTokens || 0));
  const outputTokens = Math.max(0, Number(usage.outputTokens || 0));
  const cacheHitRate = Math.min(1, Math.max(0, Number(usage.cacheHitRate || 0)));
  const cacheWriteShare = Math.min(
    1,
    Math.max(0, usage.cacheWriteShare !== undefined ? Number(usage.cacheWriteShare) : 0.1)
  );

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
  const hasCacheWriteRate =
    model.cacheWritePer1M !== null &&
    model.cacheWritePer1M !== undefined &&
    Number(model.cacheWritePer1M) >= 0;
  const effectiveCacheWriteRate = hasCacheWriteRate ? Number(model.cacheWritePer1M) : promptRate;

  const cachedInputTokens = totalInputTokens * cacheHitRate;
  const uncachedInputTokens = totalInputTokens - cachedInputTokens;
  const cacheWriteTokens = cacheHitRate > 0 ? uncachedInputTokens * cacheWriteShare : 0;
  const freshInputTokens = uncachedInputTokens - cacheWriteTokens;

  const inputCost =
    (freshInputTokens / 1_000_000) * promptRate +
    (cacheWriteTokens / 1_000_000) * effectiveCacheWriteRate +
    (cachedInputTokens / 1_000_000) * effectiveCacheRate;
  const outputCost = (totalOutputTokens / 1_000_000) * completionRate;
  const monthlyUsd = inputCost + outputCost;
  const annualUsd = (monthlyUsd / 30) * 365;

  return {
    monthlyRequests,
    totalInputMillions: roundMoney(totalInputTokens / 1_000_000, 3),
    totalOutputMillions: roundMoney(totalOutputTokens / 1_000_000, 3),
    inputCostUsd: roundMoney(inputCost, 4),
    outputCostUsd: roundMoney(outputCost, 4),
    rawMonthlyUsd: monthlyUsd,
    monthlyUsd: roundMoney(monthlyUsd, 2),
    annualUsd: roundMoney(annualUsd, 2),
    costPer1kRequestsUsd:
      monthlyRequests > 0 ? roundMoney((monthlyUsd / monthlyRequests) * 1000, 4) : 0,
  };
}

/**
 * Compute monthly cost for an automation platform given monthly workflow runs & steps/workflow.
 *
 * Make free-tier handling: when billable credits fit the platform's declared free tier
 * (data/platforms.json `freeTier`), monthlyUsd is the Free-plan cost ($0) and
 * `paidAlternativeMonthlyUsd` reports the first paid tier the workload would otherwise
 * require, so UIs can show conditional results instead of guessing eligibility.
 * Free-tier eligibility also depends on scheduling interval and module mix (see
 * freeTier.note); this function only models credit volume.
 */
export function calculatePlatformTierCost(platform, monthlyExecutions, stepsPerWorkflow, options = {}) {
  const execs = Math.max(0, Number(monthlyExecutions || 0));
  const steps = Math.max(1, Number(stepsPerWorkflow || 1));

  let billableUnits = execs;
  if (platform.id === 'zapier') {
    // Trigger doesn't count as a task; remaining steps count as tasks
    billableUnits = execs * Math.max(1, steps - 1);
  } else if (platform.id === 'make') {
    // Every executed module counts 1 credit; Router & Filter modules are free and not counted
    billableUnits = Math.ceil(execs * Math.max(0, Number(options.makeCredits ?? steps)));
  } else {
    // n8n Cloud & Self-Hosted count per execution (or unlimited on VPS)
    billableUnits = execs;
  }

  const tiers = platform.tiers || [];
  const freeTier = platform.freeTier || null;
  const freeTierFits =
    freeTier !== null && options.makeMode !== 'paid' && billableUnits <= Number(freeTier.monthlyCredits);

  let matched = tiers.find((t) => billableUnits <= t.limit);
  let monthlyUsd = 0;
  let paidAlternativeMonthlyUsd = null;

  if (freeTierFits) {
    // Conditional free-plan result: credits fit the 1,000/mo free tier. Eligibility
    // (>=15-min schedules, no premium-only modules) is disclosed by the caller.
    monthlyUsd = 0;
    paidAlternativeMonthlyUsd = tiers.length > 0 ? tiers[0].monthlyUsd : null;
  } else if (matched) {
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
    freePlan: freeTierFits,
    freeTierMonthlyCredits: freeTier ? Number(freeTier.monthlyCredits) : null,
    paidAlternativeMonthlyUsd:
      paidAlternativeMonthlyUsd === null ? null : roundMoney(paidAlternativeMonthlyUsd, 2),
  };
}

/**
 * Estimated self-hosting TCO / net savings vs a hosted automation platform.
 *
 *   monthlyNetSavings    = platformMonthlyFee - vpsMonthly
 *                          - backupAndExtraServicesMonthly
 *                          - maintenanceHoursPerMonth * hourlyRateUsd
 *   firstYearNetSavings  = 12 * monthlyNetSavings
 *                          - oneTimeMigrationFeeUsd - optionalToolkitFeeUsd
 *   paybackMonths        = (oneTimeMigrationFeeUsd + optionalToolkitFeeUsd)
 *                          / monthlyNetSavings
 *
 * This is an estimate, not an exact TCO: platform/VPS prices and the user's own
 * maintenance time vary. When monthlyNetSavings <= 0 there is no payback, so
 * `paybackMonths` is null and `canPayBack` is false (never a positive number).
 * Explicit zeros are honored (e.g. optionalToolkitFeeUsd: 0 excludes the $29
 * default toolkit); negative cost inputs are clamped to 0.
 */
export function calculateSelfHostingTco(input = {}) {
  const nonNegative = (value, fallback) => {
    const num = Number(value ?? fallback);
    return Number.isFinite(num) ? Math.max(0, num) : fallback;
  };
  const platformMonthlyFeeUsd = nonNegative(input.platformMonthlyFeeUsd, 0);
  const vpsMonthlyUsd = nonNegative(input.vpsMonthlyUsd, 0);
  const backupAndExtraServicesMonthlyUsd = nonNegative(
    input.backupAndExtraServicesMonthlyUsd,
    0
  );
  const maintenanceHoursPerMonth = nonNegative(input.maintenanceHoursPerMonth, 2);
  const hourlyRateUsd = nonNegative(input.hourlyRateUsd, 25);
  const oneTimeMigrationFeeUsd = nonNegative(input.oneTimeMigrationFeeUsd, 0);
  const optionalToolkitFeeUsd = nonNegative(input.optionalToolkitFeeUsd, 29);

  const maintenanceMonthlyUsd = maintenanceHoursPerMonth * hourlyRateUsd;
  const monthlyNetSavings =
    platformMonthlyFeeUsd -
    vpsMonthlyUsd -
    backupAndExtraServicesMonthlyUsd -
    maintenanceMonthlyUsd;
  const oneTimeCostsUsd = oneTimeMigrationFeeUsd + optionalToolkitFeeUsd;
  const firstYearNetSavings = 12 * monthlyNetSavings - oneTimeCostsUsd;
  const canPayBack = monthlyNetSavings > 0;

  return {
    estimated: true,
    platformMonthlyFeeUsd: roundMoney(platformMonthlyFeeUsd, 2),
    vpsMonthlyUsd: roundMoney(vpsMonthlyUsd, 2),
    backupAndExtraServicesMonthlyUsd: roundMoney(backupAndExtraServicesMonthlyUsd, 2),
    maintenanceHoursPerMonth,
    hourlyRateUsd: roundMoney(hourlyRateUsd, 2),
    maintenanceMonthlyUsd: roundMoney(maintenanceMonthlyUsd, 2),
    oneTimeMigrationFeeUsd: roundMoney(oneTimeMigrationFeeUsd, 2),
    optionalToolkitFeeUsd: roundMoney(optionalToolkitFeeUsd, 2),
    oneTimeCostsUsd: roundMoney(oneTimeCostsUsd, 2),
    monthlyNetSavingsUsd: roundMoney(monthlyNetSavings, 2),
    firstYearNetSavingsUsd: roundMoney(firstYearNetSavings, 2),
    canPayBack,
    paybackMonths: canPayBack ? roundMoney(oneTimeCostsUsd / monthlyNetSavings, 2) : null,
  };
}

export function calculateVoiceAgentMonthlyCost(model, voiceStack, monthlyMinutes) {
  const mins = Math.max(0, Number(monthlyMinutes || 0));
  const ttsUsd = mins * Number(voiceStack.elevenlabsPerMinUsd ?? 0.08);
  const telephonyUsd = mins * Number(voiceStack.telephonyPerMinUsd ?? 0.015);
  const sttUsd = mins * Number(voiceStack.sttPerMinUsd ?? 0.006);

  const inMillions = (mins * Number(voiceStack.avgTokensPerMinInput ?? 650)) / 1_000_000;
  const outMillions = (mins * Number(voiceStack.avgTokensPerMinOutput ?? 180)) / 1_000_000;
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

/**
 * Convert a positive USD amount to integer cents; returns null for missing, NaN, or <= 0.
 */
export function toUsdCents(amount) {
  if (amount === null || amount === undefined || amount === '') return null;
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

/**
 * Format integer USD cents cleanly ($29 for whole dollars, $29.50 otherwise).
 */
export function formatUsdCents(cents) {
  if (!Number.isInteger(cents) || cents < 0) return '';
  const dollars = cents / 100;
  if (cents % 100 === 0) {
    return `$${dollars.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }
  return `$${dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Compute bundle separate-purchase sum, savings, and delta vs reference kit in integer cents.
 * Returns safe boolean flags so callers hide promotional lines whenever data is missing,
 * non-positive, or yields no positive savings (never renders NaN or false discounts).
 */
export function computeBundlePricing(products, bundleId = 'solo-ops-automation-bundle') {
  const list = Array.isArray(products) ? products : [];
  const byId = new Map(list.filter((p) => p && p.id).map((p) => [p.id, p]));
  const bundle = byId.get(bundleId);
  const bundlePriceCents = bundle ? toUsdCents(bundle.priceUsd) : null;

  const includedIds = Array.isArray(bundle?.includedProductIds) ? bundle.includedProductIds : [];
  let separateTotalCents = null;
  if (includedIds.length >= 2) {
    const partCents = includedIds.map((id) => toUsdCents(byId.get(id)?.priceUsd));
    if (partCents.every((c) => c !== null)) {
      separateTotalCents = partCents.reduce((sum, c) => sum + c, 0);
    }
  }

  const savingsCents =
    bundlePriceCents !== null && separateTotalCents !== null && separateTotalCents > bundlePriceCents
      ? separateTotalCents - bundlePriceCents
      : null;

  const refId = bundle?.referenceProductId || includedIds[0] || null;
  const refProduct = refId ? byId.get(refId) : null;
  const refPriceCents = refProduct ? toUsdCents(refProduct.priceUsd) : null;
  const deltaVsReferenceCents =
    bundlePriceCents !== null && refPriceCents !== null && bundlePriceCents > refPriceCents
      ? bundlePriceCents - refPriceCents
      : null;

  return {
    bundleId,
    bundlePriceCents,
    bundlePriceText: bundlePriceCents !== null ? formatUsdCents(bundlePriceCents) : '',
    separateTotalCents,
    separateTotalText: separateTotalCents !== null ? formatUsdCents(separateTotalCents) : '',
    savingsCents,
    savingsText: savingsCents !== null ? formatUsdCents(savingsCents) : '',
    hasValidSavings: savingsCents !== null && savingsCents > 0,
    referenceProductId: refId,
    deltaVsReferenceCents,
    deltaVsReferenceText: deltaVsReferenceCents !== null ? formatUsdCents(deltaVsReferenceCents) : '',
    hasValidDelta: deltaVsReferenceCents !== null && deltaVsReferenceCents > 0,
  };
}
