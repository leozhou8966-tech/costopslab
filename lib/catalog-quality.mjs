/**
 * Shared catalog data quality checks and provider display normalization.
 * Used identically during daily API sync, quality gate, and static site build
 * so anomalous upstream prices are flagged visibly and excluded from rankings/studies.
 */

const PROVIDER_DISPLAY_PREFIX = {
  'x-ai': 'xAI',
  qwen: 'Qwen',
  amazon: 'Amazon',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google',
  deepseek: 'DeepSeek',
  mistralai: 'Mistral',
  'meta-llama': 'Meta',
  meta: 'Meta',
  moonshotai: 'MoonshotAI',
  'z-ai': 'Z.ai',
  cohere: 'Cohere',
  perplexity: 'Perplexity',
  nvidia: 'NVIDIA',
};

const MAX_OUT_IN_RATIO = 15;
const CACHE_NEAR_INPUT_RATIO = 0.9;
const MAX_DAILY_SWING = 0.5;

const NON_TEXT_ID_RE =
  /(lyria|dall-e|imagen|whisper|tts|audio|image|vision-only|embedding|embed|moderation|guard)/i;

/**
 * Normalize inconsistent provider display prefixes (e.g. "SpaceXSI: Grok 4.7" -> "xAI: Grok 4.7",
 * unprefixed "Amazon Ergo" -> "Amazon: Ergo", unprefixed "Qwen2.5 ..." -> "Qwen: Qwen2.5 ...").
 */
export function normalizeModelDisplayName(provider, rawName) {
  const clean = String(rawName || '').trim();
  if (!clean) return clean;
  const canonicalPrefix = PROVIDER_DISPLAY_PREFIX[String(provider || '').toLowerCase()];
  if (!canonicalPrefix) return clean;

  if (clean.includes(':')) {
    const idx = clean.indexOf(':');
    const rest = clean.slice(idx + 1).trim();
    if (!rest) return clean;
    return `${canonicalPrefix}: ${rest}`;
  }

  // Handle names like "Amazon Ergo" without colon
  const leadingRe = new RegExp(`^${canonicalPrefix}\\s+`, 'i');
  if (leadingRe.test(clean) && !clean.toLowerCase().startsWith(`${canonicalPrefix.toLowerCase()}2`) && !clean.toLowerCase().startsWith(`${canonicalPrefix.toLowerCase()}3`) && !clean.toLowerCase().startsWith(`${canonicalPrefix.toLowerCase()}4`)) {
    return `${canonicalPrefix}: ${clean.replace(leadingRe, '').trim()}`;
  }

  return `${canonicalPrefix}: ${clean}`;
}

export function isExplicitFreeModel(model) {
  const id = String(model?.id || '');
  const name = String(model?.name || '');
  return /:free$/i.test(id) || /\(free\)|free models router/i.test(name);
}

export function isNonTextOrNonTokenModel(model) {
  const id = String(model?.id || '');
  const modality = String(model?.modality || '').toLowerCase();
  if (modality && modality.includes('->')) {
    const outPart = modality.split('->')[1] || '';
    if (!outPart.includes('text')) return true;
  }
  if (NON_TEXT_ID_RE.test(id)) return true;
  const p = Number(model?.promptPer1M ?? 0);
  const c = Number(model?.completionPer1M ?? 0);
  if (p === 0 && c === 0 && !isExplicitFreeModel(model)) return true;
  if ((p === 0) !== (c === 0)) return true;
  return false;
}

/**
 * Inspect normalized catalog models for upstream pricing anomalies.
 * Returns a cloned array with normalized names plus `suspect` / `suspectReasons` metadata.
 */
export function annotateModelAnomalies(models, previousModels = null) {
  const list = (Array.isArray(models) ? models : []).map((m) => ({
    ...m,
    name: normalizeModelDisplayName(m.provider, m.name),
    suspect: false,
    suspectReasons: [],
    isNonText: isNonTextOrNonTokenModel(m),
  }));

  const byId = new Map(list.map((m) => [m.id, m]));
  const prevById = Array.isArray(previousModels)
    ? new Map(previousModels.map((m) => [m.id, m]))
    : null;

  const errors = [];
  const warnings = [];

  const flag = (m, level, reason) => {
    if (!m) return;
    m.suspect = true;
    if (!m.suspectReasons.includes(reason)) {
      m.suspectReasons.push(reason);
    }
    const line = `${m.name} [${m.id}]: ${reason}`;
    if (level === 'ERROR') errors.push(line);
    else warnings.push(line);
  };

  for (const m of list) {
    const inp = Number(m.promptPer1M);
    const out = Number(m.completionPer1M);
    const cache =
      m.cacheReadPer1M !== null && m.cacheReadPer1M !== undefined
        ? Number(m.cacheReadPer1M)
        : null;

    if (!Number.isFinite(inp) || !Number.isFinite(out) || inp < 0 || out < 0) {
      flag(m, 'ERROR', `Invalid negative or non-finite rate (in=${inp}, out=${out})`);
      continue;
    }

    // 1) Batch tier more expensive than standard tier -> upstream field/routing mismatch
    if (m.id.endsWith(':batch')) {
      const baseId = m.id.replace(/:batch$/, '');
      const std = byId.get(baseId);
      if (std && (inp > std.promptPer1M * 1.001 || out > std.completionPer1M * 1.001)) {
        flag(
          m,
          'ERROR',
          `Batch rate ($${inp}/$${out}) exceeds standard rate ($${std.promptPer1M}/$${std.completionPer1M})`
        );
        flag(
          std,
          'ERROR',
          `Standard rate ($${std.promptPer1M}/$${std.completionPer1M}) is below its own batch rate ($${inp}/$${out})`
        );
      }
    }

    // 2) Cache read rate higher than or nearly identical to uncached input rate
    if (cache !== null && Number.isFinite(cache) && inp > 0) {
      if (cache > inp * 1.001) {
        flag(m, 'ERROR', `Cache read rate ($${cache}) exceeds input rate ($${inp})`);
      } else if (cache >= inp * CACHE_NEAR_INPUT_RATIO && !isExplicitFreeModel(m)) {
        flag(
          m,
          'WARN',
          `Cache read rate ($${cache}) is >=90% of input rate ($${inp}); upstream cache mapping may be inaccurate`
        );
      }
    }

    // 3) One-sided pricing (e.g. $0.04 input / $0 output)
    if ((inp === 0) !== (out === 0)) {
      flag(m, 'WARN', `One-sided token rate ($${inp} in / $${out} out); unsuitable for standard token benchmarks`);
    }

    // 4) Zero price on a non-free model (typically audio/music or non-token billing)
    if (inp === 0 && out === 0 && !isExplicitFreeModel(m)) {
      flag(m, 'WARN', 'Zero token price without free tier label (likely non-token billing)');
    }

    // 5) Extreme output-to-input multiplier
    if (inp > 0 && out / inp > MAX_OUT_IN_RATIO) {
      flag(
        m,
        'WARN',
        `Output/input ratio is ${(out / inp).toFixed(1)}x (>${MAX_OUT_IN_RATIO}x threshold); verify upstream rate`
      );
    }

    // 6) Large single-day swing against previous snapshot
    if (prevById) {
      const prev = prevById.get(m.id);
      if (prev) {
        if (prev.promptPer1M > 0 && Math.abs(inp - prev.promptPer1M) / prev.promptPer1M > MAX_DAILY_SWING) {
          warnings.push(`${m.name} [${m.id}]: input moved >50% in 1 day ($${prev.promptPer1M} -> $${inp})`);
        }
        if (
          prev.completionPer1M > 0 &&
          Math.abs(out - prev.completionPer1M) / prev.completionPer1M > MAX_DAILY_SWING
        ) {
          warnings.push(
            `${m.name} [${m.id}]: output moved >50% in 1 day ($${prev.completionPer1M} -> $${out})`
          );
        }
      }
    }
  }

  // Strip empty suspectReasons array on clean rows to keep catalog JSON compact
  for (const m of list) {
    if (!m.suspect) {
      delete m.suspect;
      delete m.suspectReasons;
    }
    if (!m.isNonText) {
      delete m.isNonText;
    }
  }

  return {
    models: list,
    errors,
    warnings,
    suspectCount: list.filter((m) => m.suspect).length,
  };
}

/**
 * Canonical paid LLM models suitable for rankings, studies, and price index math:
 * excludes variants (:free/:batch/:tee), aliases (~), non-text models, and flagged anomalies.
 */
export function selectCleanCanonicalPaidModels(models) {
  return (Array.isArray(models) ? models : []).filter(
    (m) =>
      m &&
      !m.isFree &&
      !m.suspect &&
      !m.isNonText &&
      !m.id.includes(':') &&
      !m.id.startsWith('~') &&
      m.promptPer1M > 0 &&
      m.completionPer1M > 0
  );
}
