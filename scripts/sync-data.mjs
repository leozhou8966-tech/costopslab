import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { roundMoney, slugify } from '../lib/pricing.mjs';
import {
  annotateModelAnomalies,
  normalizeModelDisplayName,
  selectCleanCanonicalPaidModels,
} from '../lib/catalog-quality.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');

const CURATED_POPULAR_PREFIXES = [
  'anthropic/claude',
  'openai/gpt-4o',
  'openai/gpt-5',
  'openai/o3',
  'openai/o4',
  'google/gemini-2.5',
  'google/gemini-3',
  'deepseek/deepseek',
  'meta-llama/llama-4',
  'meta-llama/llama-3.3',
  'x-ai/grok',
  'qwen/qwen',
  'mistralai/mistral',
];

async function fetchJsonWithRetry(url, label, attempts = 3) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CostOpsLab-SyncBot/1.0 (+https://costopslab.com)',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) {
        throw new Error(`${label} HTTP ${res.status}`);
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (i < attempts) {
        await new Promise((r) => setTimeout(r, 1200 * i));
      }
    }
  }
  throw lastErr;
}

function normalizeOpenRouterModels(rawData) {
  const seenSlugs = new Set();
  const normalized = [];

  for (const item of rawData || []) {
    if (!item?.id || !item?.pricing) continue;
    const promptPerToken = Number(item.pricing.prompt);
    const completionPerToken = Number(item.pricing.completion);
    if (!Number.isFinite(promptPerToken) || !Number.isFinite(completionPerToken)) continue;
    if (promptPerToken < 0 || completionPerToken < 0) continue;

    const cacheReadRaw = item.pricing.input_cache_read;
    const cacheReadPer1M =
      cacheReadRaw !== undefined && cacheReadRaw !== null && Number.isFinite(Number(cacheReadRaw))
        ? roundMoney(Number(cacheReadRaw) * 1_000_000, 4)
        : null;
    const cacheWriteRaw = item.pricing.input_cache_write;
    const cacheWritePer1M =
      cacheWriteRaw !== undefined && cacheWriteRaw !== null && Number.isFinite(Number(cacheWriteRaw))
        ? roundMoney(Number(cacheWriteRaw) * 1_000_000, 4)
        : null;

    const provider = item.id.includes('/') ? item.id.split('/')[0] : 'other';
    const baseSlug = slugify(item.id);
    if (!baseSlug || seenSlugs.has(baseSlug)) continue;
    seenSlugs.add(baseSlug);

    const promptPer1M = roundMoney(promptPerToken * 1_000_000, 4);
    const completionPer1M = roundMoney(completionPerToken * 1_000_000, 4);
    const blendedPer1M = roundMoney((promptPer1M * 3 + completionPer1M) / 4, 4);

    // Heuristic popularity boost for flagship model families so high-search comparisons float to top
    let flagshipRank = 0;
    const lowerId = item.id.toLowerCase();
    for (let idx = 0; idx < CURATED_POPULAR_PREFIXES.length; idx++) {
      if (lowerId.startsWith(CURATED_POPULAR_PREFIXES[idx]) && !lowerId.includes(':free')) {
        flagshipRank = 100 - idx * 4;
        break;
      }
    }
    if (item.created && Number(item.created) > 1735689600) {
      flagshipRank += 15;
    }

    normalized.push({
      id: item.id,
      slug: baseSlug,
      name: normalizeModelDisplayName(provider, item.name || item.id),
      provider,
      modality: String(item.architecture?.modality || '').trim() || undefined,
      description: String(item.description || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 260),
      contextLength: Number(item.context_length || 0),
      promptPer1M,
      completionPer1M,
      blendedPer1M,
      cacheReadPer1M,
      cacheWritePer1M,
      isFree: promptPer1M === 0 && completionPer1M === 0,
      created: Number(item.created || 0),
      flagshipRank,
    });
  }

  return normalized.sort((a, b) => {
    if (b.flagshipRank !== a.flagshipRank) return b.flagshipRank - a.flagshipRank;
    if (b.created !== a.created) return b.created - a.created;
    return a.id.localeCompare(b.id);
  });
}

function normalizeLiteLlmModels(rawObj) {
  const seenSlugs = new Set();
  const normalized = [];
  for (const [key, item] of Object.entries(rawObj || {})) {
    if (!item || typeof item !== 'object' || key === 'sample_spec') continue;
    if (item.mode && item.mode !== 'chat') continue;
    const promptPerToken = Number(item.input_cost_per_token);
    const completionPerToken = Number(item.output_cost_per_token);
    if (!Number.isFinite(promptPerToken) || !Number.isFinite(completionPerToken)) continue;
    if (promptPerToken <= 0 || completionPerToken <= 0) continue;

    const provider = String(item.litellm_provider || (key.includes('/') ? key.split('/')[0] : 'other')).toLowerCase();
    const id = key.includes('/') ? key : `${provider}/${key}`;
    const baseSlug = slugify(id);
    if (!baseSlug || seenSlugs.has(baseSlug)) continue;
    seenSlugs.add(baseSlug);

    const promptPer1M = roundMoney(promptPerToken * 1_000_000, 4);
    const completionPer1M = roundMoney(completionPerToken * 1_000_000, 4);
    if (promptPer1M > 5000 || completionPer1M > 5000) continue;
    const blendedPer1M = roundMoney((promptPer1M * 3 + completionPer1M) / 4, 4);
    const cacheReadRaw = item.cache_read_input_token_cost;
    const cacheReadPer1M =
      cacheReadRaw !== undefined && cacheReadRaw !== null && Number.isFinite(Number(cacheReadRaw))
        ? roundMoney(Number(cacheReadRaw) * 1_000_000, 4)
        : null;
    const cacheWriteRaw = item.cache_creation_input_token_cost;
    const cacheWritePer1M =
      cacheWriteRaw !== undefined && cacheWriteRaw !== null && Number.isFinite(Number(cacheWriteRaw))
        ? roundMoney(Number(cacheWriteRaw) * 1_000_000, 4)
        : null;

    let flagshipRank = 0;
    const lowerId = id.toLowerCase();
    for (let idx = 0; idx < CURATED_POPULAR_PREFIXES.length; idx++) {
      if (lowerId.startsWith(CURATED_POPULAR_PREFIXES[idx])) {
        flagshipRank = 100 - idx * 4;
        break;
      }
    }

    normalized.push({
      id,
      slug: baseSlug,
      name: normalizeModelDisplayName(provider, `${provider}: ${key.split('/').pop()}`),
      provider,
      description: `Live API token pricing for ${id} (synced from LiteLLM open pricing registry fallback).`,
      contextLength: Number(item.max_input_tokens || item.max_tokens || 0),
      promptPer1M,
      completionPer1M,
      blendedPer1M,
      cacheReadPer1M,
      cacheWritePer1M,
      isFree: false,
      created: 0,
      flagshipRank,
    });
  }
  return normalized.sort((a, b) => b.flagshipRank - a.flagshipRank || a.id.localeCompare(b.id)).slice(0, 600);
}

function normalizeNpmMcpPackages(rawObjects, limit = 50) {
  const items = [];
  for (const entry of rawObjects || []) {
    const pkg = entry?.package;
    if (!pkg?.name) continue;
    items.push({
      name: pkg.name,
      slug: slugify(pkg.name),
      version: pkg.version || '0.0.0',
      description: String(pkg.description || 'Open-source Model Context Protocol (MCP) server package.')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220),
      npmUrl: pkg.links?.npm || `https://www.npmjs.com/package/${encodeURIComponent(pkg.name)}`,
      repoUrl: pkg.links?.repository || pkg.links?.homepage || '',
      updatedAt: pkg.date || '',
      score: roundMoney((entry.score?.final || 0) * 100, 1),
      quality: roundMoney((entry.score?.detail?.quality || 0) * 100, 1),
      maintenance: roundMoney((entry.score?.detail?.maintenance || 0) * 100, 1),
      installCmd: `npx -y ${pkg.name}`,
    });
  }
  return items
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function normalizeN8nTemplates(rawWorkflows) {
  return (rawWorkflows || [])
    .filter((w) => w?.id && w?.name)
    .slice(0, 24)
    .map((w) => ({
      id: w.id,
      name: String(w.name).trim(),
      totalViews: Number(w.totalViews || 0),
      nodeCount: Array.isArray(w.nodes) ? w.nodes.length : 0,
      nodes: Array.isArray(w.nodes)
        ? w.nodes.slice(0, 6).map((n) => n.displayName || n.name).filter(Boolean)
        : [],
      url: `https://n8n.io/workflows/${w.id}/`,
    }));
}

function computePriceChanges(previousCatalog, currentModels) {
  if (!previousCatalog?.models?.length) {
    return { newlyAdded: currentModels.slice(0, 8).map((m) => ({ id: m.id, name: m.name, promptPer1M: m.promptPer1M, completionPer1M: m.completionPer1M })), priceDrops: [], priceIncreases: [] };
  }
  const prevMap = new Map(previousCatalog.models.map((m) => [m.id, m]));
  const newlyAdded = [];
  const priceDrops = [];
  const priceIncreases = [];

  for (const m of currentModels) {
    const old = prevMap.get(m.id);
    if (!old) {
      newlyAdded.push({ id: m.id, name: m.name, promptPer1M: m.promptPer1M, completionPer1M: m.completionPer1M });
      continue;
    }
    if (old.blendedPer1M > 0 && Math.abs(m.blendedPer1M - old.blendedPer1M) / old.blendedPer1M >= 0.03) {
      const entry = {
        id: m.id,
        name: m.name,
        oldBlended: old.blendedPer1M,
        newBlended: m.blendedPer1M,
        deltaPct: roundMoney(((m.blendedPer1M - old.blendedPer1M) / old.blendedPer1M) * 100, 1),
      };
      if (m.blendedPer1M < old.blendedPer1M) priceDrops.push(entry);
      else priceIncreases.push(entry);
    }
  }
  return {
    newlyAdded: newlyAdded.slice(0, 12),
    priceDrops: priceDrops.slice(0, 10),
    priceIncreases: priceIncreases.slice(0, 10),
  };
}

async function main() {
  const siteConfig = JSON.parse(await fs.readFile(path.join(ROOT, 'config/site.json'), 'utf8'));
  await fs.mkdir(DATA_DIR, { recursive: true });

  const catalogPath = path.join(DATA_DIR, 'catalog.json');
  let previousCatalog = null;
  try {
    previousCatalog = JSON.parse(await fs.readFile(catalogPath, 'utf8'));
  } catch {
    previousCatalog = null;
  }

  console.log('[sync] Fetching official public data sources...');
  const [orRes, npmRes, n8nRes] = await Promise.allSettled([
    fetchJsonWithRetry(siteConfig.dataSources.openRouterModelsUrl, 'OpenRouter Models'),
    fetchJsonWithRetry(siteConfig.dataSources.npmMcpSearchUrl, 'npm MCP Registry'),
    fetchJsonWithRetry(siteConfig.dataSources.n8nTemplatesUrl, 'n8n Community Templates'),
  ]);

  let models = previousCatalog?.models || [];
  let sourceStatus = {
    openRouter: 'fallback',
    npmMcp: 'fallback',
    n8nTemplates: 'fallback',
  };

  if (orRes.status === 'fulfilled' && Array.isArray(orRes.value?.data) && orRes.value.data.length > 0) {
    models = normalizeOpenRouterModels(orRes.value.data);
    sourceStatus.openRouter = 'live';
  } else {
    console.warn('[sync] OpenRouter fetch failed; trying LiteLLM secondary open registry:', orRes.reason?.message);
    try {
      const liteUrl =
        siteConfig.dataSources.liteLlmFallbackUrl ||
        'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json';
      const liteRaw = await fetchJsonWithRetry(liteUrl, 'LiteLLM Pricing Registry', 2);
      const liteModels = normalizeLiteLlmModels(liteRaw);
      if (liteModels.length >= 150) {
        models = liteModels;
        sourceStatus.openRouter = 'litellm_fallback';
        console.log(`[sync] Secondary LiteLLM mirror succeeded (${liteModels.length} models).`);
      }
    } catch (liteErr) {
      console.warn('[sync] LiteLLM secondary fallback also failed; keeping previous snapshot:', liteErr.message);
    }
  }

  let mcpPackages = previousCatalog?.mcpPackages || [];
  if (npmRes.status === 'fulfilled' && Array.isArray(npmRes.value?.objects) && npmRes.value.objects.length > 0) {
    mcpPackages = normalizeNpmMcpPackages(npmRes.value.objects, siteConfig.seo.maxMcpPackages);
    sourceStatus.npmMcp = 'live';
  } else {
    console.warn('[sync] npm MCP fetch failed; keeping previous snapshot:', npmRes.reason?.message);
  }

  let n8nTemplates = previousCatalog?.n8nTemplates || [];
  if (n8nRes.status === 'fulfilled' && Array.isArray(n8nRes.value?.workflows) && n8nRes.value.workflows.length > 0) {
    n8nTemplates = normalizeN8nTemplates(n8nRes.value.workflows);
    sourceStatus.n8nTemplates = 'live';
  } else {
    console.warn('[sync] n8n Templates fetch failed; keeping previous snapshot:', n8nRes.reason?.message);
  }

  if (models.length === 0) {
    throw new Error('Fatal: Zero models available from both live API and previous snapshot.');
  }

  const anomalyReport = annotateModelAnomalies(models, previousCatalog?.models || null);
  models = anomalyReport.models;
  if (anomalyReport.suspectCount > 0) {
    console.warn(
      `[sync] Flagged ${anomalyReport.suspectCount} suspect model rows (${anomalyReport.errors.length} errors, ${anomalyReport.warnings.length} warnings) — excluded from rankings & studies.`
    );
  }

  const changes = computePriceChanges(previousCatalog, models);
  const providers = Array.from(
    models.reduce((acc, m) => {
      const existing = acc.get(m.provider) || { id: m.provider, count: 0, paidCount: 0, cheapestBlended: Infinity };
      existing.count += 1;
      if (!m.isFree && !m.suspect && !m.isNonText) {
        existing.paidCount += 1;
        existing.cheapestBlended = Math.min(existing.cheapestBlended, m.blendedPer1M);
      }
      acc.set(m.provider, existing);
      return acc;
    }, new Map()).values()
  )
    .map((p) => ({
      ...p,
      cheapestBlended: Number.isFinite(p.cheapestBlended) ? p.cheapestBlended : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const catalog = {
    schemaVersion: 1,
    syncedAt: new Date().toISOString(),
    sourceStatus,
    stats: {
      totalModels: models.length,
      paidModels: models.filter((m) => !m.isFree).length,
      freeModels: models.filter((m) => m.isFree).length,
      suspectModels: anomalyReport.suspectCount,
      totalProviders: providers.length,
      totalMcpPackages: mcpPackages.length,
      totalN8nTemplates: n8nTemplates.length,
    },
    changes,
    providers,
    models,
    mcpPackages,
    n8nTemplates,
  };

  await fs.writeFile(catalogPath, JSON.stringify(catalog, null, 2), 'utf8');

  // Append lightweight rolling history (last 90 syncs) for sentinel trend tracking
  const historyPath = path.join(DATA_DIR, 'sync-history.json');
  let history = [];
  try {
    history = JSON.parse(await fs.readFile(historyPath, 'utf8'));
  } catch {
    history = [];
  }
  history.push({
    syncedAt: catalog.syncedAt,
    totalModels: catalog.stats.totalModels,
    totalMcpPackages: catalog.stats.totalMcpPackages,
    sourceStatus,
    newlyAddedCount: changes.newlyAdded.length,
    priceDropsCount: changes.priceDrops.length,
  });
  history = history.slice(-90);
  await fs.writeFile(historyPath, JSON.stringify(history, null, 2), 'utf8');

  // 1) Persist daily AI API Price Index (fixed-workload longitudinal benchmark, deduplicated per UTC day)
  const todayDate = catalog.syncedAt.slice(0, 10);
  const canonicalPaid = selectCleanCanonicalPaidModels(models);
  const medianOf = (arr) => {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    return roundMoney(s[Math.floor(s.length / 2)], 4);
  };
  const calcMonthly = (m, reqDay, inTok, outTok, cacheHit) => {
    const mr = reqDay * 30;
    const cRate = m.cacheReadPer1M !== null ? m.cacheReadPer1M : m.promptPer1M;
    return (
      ((mr * inTok * (1 - cacheHit)) / 1e6) * m.promptPer1M +
      ((mr * inTok * cacheHit) / 1e6) * cRate +
      ((mr * outTok) / 1e6) * m.completionPer1M
    );
  };

  const budget128k = [...canonicalPaid]
    .filter((m) => m.contextLength >= 128000)
    .sort((a, b) => a.blendedPer1M - b.blendedPer1M)
    .slice(0, 15);
  const frontierLabs = canonicalPaid.filter(
    (m) => ['openai', 'anthropic', 'google', 'deepseek'].includes(m.provider) && m.blendedPer1M >= 1.0
  );
  const midExtraction = canonicalPaid.filter((m) => m.blendedPer1M <= 1.0 && m.contextLength >= 64000);
  const longCtxModels = [...canonicalPaid].filter((m) => m.contextLength >= 1000000).sort((a, b) => a.blendedPer1M - b.blendedPer1M);
  const withCacheCount = canonicalPaid.filter((m) => m.cacheReadPer1M !== null && m.cacheReadPer1M < m.promptPer1M).length;

  const indexEntry = {
    date: todayDate,
    syncedAt: catalog.syncedAt,
    totalModels: models.length,
    canonicalPaidModels: canonicalPaid.length,
    medianBlendedPer1M: medianOf(canonicalPaid.map((m) => m.blendedPer1M)),
    cheapest1MCtxBlended: longCtxModels[0]?.blendedPer1M || 0,
    cacheAdoptionPct: canonicalPaid.length ? roundMoney((withCacheCount / canonicalPaid.length) * 100, 1) : 0,
    workloads: {
      supportBotMonthlyUsd: roundMoney(medianOf(budget128k.map((m) => calcMonthly(m, 15000, 1200, 350, 0.5))), 2),
      codingAgentMonthlyUsd: roundMoney(medianOf(frontierLabs.map((m) => calcMonthly(m, 2000, 8000, 1500, 0.65))), 2),
      docExtractionMonthlyUsd: roundMoney(medianOf(midExtraction.map((m) => calcMonthly(m, 10000, 4000, 500, 0.25))), 2),
    },
  };

  const indexPath = path.join(DATA_DIR, 'price-index-history.json');
  let indexHistory = [];
  try {
    indexHistory = JSON.parse(await fs.readFile(indexPath, 'utf8'));
  } catch {
    indexHistory = [];
  }
  const filteredIdx = indexHistory.filter((row) => row.date !== todayDate);
  filteredIdx.push(indexEntry);
  await fs.writeFile(indexPath, JSON.stringify(filteredIdx.slice(-730), null, 2), 'utf8');

  // 2) Persist historical model lifecycle & price change ledger (firstSeen, delisted, rate cuts/hikes)
  const changelogPath = path.join(DATA_DIR, 'price-changelog.json');
  let ledger = { updatedAt: catalog.syncedAt, lifecycle: {}, events: [] };
  try {
    const parsed = JSON.parse(await fs.readFile(changelogPath, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      ledger = {
        updatedAt: catalog.syncedAt,
        lifecycle: parsed.lifecycle || {},
        events: Array.isArray(parsed.events) ? parsed.events : [],
      };
    }
  } catch {
    // Initialize fresh ledger
  }

  const currentIds = new Set(models.map((m) => m.id));
  const hadLifecycleBefore = Object.keys(ledger.lifecycle).length > 0;

  for (const m of models) {
    if (!ledger.lifecycle[m.id]) {
      ledger.lifecycle[m.id] = {
        name: m.name,
        provider: m.provider,
        firstSeen: todayDate,
        lastSeen: todayDate,
        status: 'active',
        initialBlendedPer1M: m.blendedPer1M,
        latestBlendedPer1M: m.blendedPer1M,
      };
      if (hadLifecycleBefore && !m.id.includes(':')) {
        ledger.events.unshift({
          date: todayDate,
          type: 'added',
          id: m.id,
          name: m.name,
          newBlended: m.blendedPer1M,
          promptPer1M: m.promptPer1M,
          completionPer1M: m.completionPer1M,
        });
      }
    } else {
      const rec = ledger.lifecycle[m.id];
      rec.lastSeen = todayDate;
      rec.status = 'active';
      rec.latestBlendedPer1M = m.blendedPer1M;
    }
  }

  for (const [id, rec] of Object.entries(ledger.lifecycle)) {
    if (!currentIds.has(id) && rec.status === 'active') {
      rec.status = 'delisted';
      rec.delistedAt = todayDate;
      if (!id.includes(':')) {
        ledger.events.unshift({
          date: todayDate,
          type: 'delisted',
          id,
          name: rec.name,
          oldBlended: rec.latestBlendedPer1M,
        });
      }
    }
  }

  for (const d of changes.priceDrops || []) {
    ledger.events.unshift({ date: todayDate, type: 'price_drop', ...d });
  }
  for (const inc of changes.priceIncreases || []) {
    ledger.events.unshift({ date: todayDate, type: 'price_increase', ...inc });
  }
  ledger.events = ledger.events.slice(0, 500);
  await fs.writeFile(changelogPath, JSON.stringify(ledger, null, 2), 'utf8');

  console.log(
    `[sync] Success: ${catalog.stats.totalModels} LLM models (${catalog.stats.totalProviders} providers), ${catalog.stats.totalMcpPackages} MCP packages, ${catalog.stats.totalN8nTemplates} n8n workflows.`
  );
}

main().catch((err) => {
  console.error('[sync] Error:', err);
  process.exit(1);
});
