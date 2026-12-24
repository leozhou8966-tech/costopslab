import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { annotateModelAnomalies } from '../lib/catalog-quality.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

/**
 * Quality & Compliance Gate.
 * Prevents broken upstream API responses, empty datasets, duplicate slugs,
 * or sudden >35% catalog collapse from deploying to production.
 */
export function evaluateCatalogQuality(catalog, history = []) {
  const errors = [];
  const warnings = [];

  if (!catalog || typeof catalog !== 'object') {
    return { passed: false, errors: ['Catalog missing or invalid JSON'], warnings };
  }

  const models = Array.isArray(catalog.models) ? catalog.models : [];
  if (models.length < 50) {
    errors.push(`Model count too low (${models.length} < 50). Refusing to overwrite production.`);
  }

  const slugs = new Set();
  let invalidPriceCount = 0;
  for (const m of models) {
    if (!m.slug || slugs.has(m.slug)) {
      errors.push(`Duplicate or missing model slug: ${m.id}`);
      break;
    }
    slugs.add(m.slug);
    if (!Number.isFinite(m.promptPer1M) || !Number.isFinite(m.completionPer1M) || m.promptPer1M < 0 || m.completionPer1M < 0) {
      invalidPriceCount++;
    }
  }
  if (invalidPriceCount > 0) {
    errors.push(`Detected ${invalidPriceCount} models with negative or NaN pricing.`);
  }

  // Upstream pricing sanity check (flag anomalies as warnings so rankings/studies exclude them without blocking daily builds)
  const anomalyReport = annotateModelAnomalies(models);
  if (anomalyReport.suspectCount > 0) {
    warnings.push(
      `Flagged ${anomalyReport.suspectCount} suspect upstream model rates (${anomalyReport.errors.length} batch/cache mismatches, ${anomalyReport.warnings.length} ratio/modality warnings).`
    );
  }

  if (!Array.isArray(catalog.mcpPackages) || catalog.mcpPackages.length < 10) {
    warnings.push(`MCP package directory count low (${catalog.mcpPackages?.length || 0}).`);
  }

  // Sudden drop anomaly check against recent history
  if (Array.isArray(history) && history.length >= 2) {
    const prev = history[history.length - 2];
    if (prev?.totalModels > 0) {
      const dropRatio = (prev.totalModels - models.length) / prev.totalModels;
      if (dropRatio > 0.35) {
        errors.push(
          `Catalog anomaly: model count dropped by ${(dropRatio * 100).toFixed(1)}% (${prev.totalModels} -> ${models.length}).`
        );
      }
    }
  }

  // Freshness check
  const ageHours = (Date.now() - new Date(catalog.syncedAt || 0).getTime()) / 36e5;
  if (!Number.isFinite(ageHours) || ageHours > 48) {
    warnings.push(`Catalog timestamp is stale (${ageHours.toFixed(1)}h old).`);
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    summary: {
      models: models.length,
      suspectModels: anomalyReport.suspectCount,
      mcpPackages: catalog.mcpPackages?.length || 0,
      ageHours: Number.isFinite(ageHours) ? Number(ageHours.toFixed(2)) : null,
    },
  };
}

async function main() {
  const catalog = JSON.parse(await fs.readFile(path.join(ROOT, 'data/catalog.json'), 'utf8'));
  let history = [];
  try {
    history = JSON.parse(await fs.readFile(path.join(ROOT, 'data/sync-history.json'), 'utf8'));
  } catch {
    history = [];
  }

  const result = evaluateCatalogQuality(catalog, history);
  if (result.warnings.length > 0) {
    console.warn('[quality-gate] Warnings:\n - ' + result.warnings.join('\n - '));
  }
  if (!result.passed) {
    console.error('[quality-gate] FAILED:\n - ' + result.errors.join('\n - '));
    process.exit(1);
  }
  console.log(
    `[quality-gate] PASSED (${result.summary.models} models, ${result.summary.mcpPackages} MCP servers, age=${result.summary.ageHours}h).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[quality-gate] Error:', err);
    process.exit(1);
  });
}
