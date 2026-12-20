import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PRODUCTS_DIR = path.join(ROOT, 'products');
const RELEASES_DIR = path.join(ROOT, 'releases');

async function sha256File(filePath) {
  const buf = await fs.readFile(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function zipFolder(sourceDir, outZipPath) {
  await fs.rm(outZipPath, { force: true });
  await execFileAsync('zip', ['-rq', outZipPath, '.'], { cwd: sourceDir });
}

async function copyRecursive(src, dst) {
  const stat = await fs.stat(src);
  if (stat.isDirectory()) {
    await fs.mkdir(dst, { recursive: true });
    for (const entry of await fs.readdir(src)) {
      await copyRecursive(path.join(src, entry), path.join(dst, entry));
    }
  } else {
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.copyFile(src, dst);
  }
}

async function main() {
  await fs.mkdir(RELEASES_DIR, { recursive: true });

  // Assemble the all-in-one Solo-Ops Bundle cleanly in a staging folder
  const bundleStage = path.join(RELEASES_DIR, '_bundle_stage');
  await fs.rm(bundleStage, { recursive: true, force: true });
  await copyRecursive(
    path.join(PRODUCTS_DIR, 'n8n-production-starter-pack'),
    path.join(bundleStage, '01-n8n-production-starter-pack')
  );
  await copyRecursive(
    path.join(PRODUCTS_DIR, 'ai-cost-guard-kit'),
    path.join(bundleStage, '02-ai-cost-guard-kit')
  );
  await copyRecursive(
    path.join(ROOT, 'worker'),
    path.join(bundleStage, '03-webhook-fulfillment-worker')
  );
  await fs.copyFile(
    path.join(ROOT, 'scripts/sentinel.mjs'),
    path.join(bundleStage, '04-anomaly-sentinel/sentinel.mjs')
  ).catch(async () => {
    await fs.mkdir(path.join(bundleStage, '04-anomaly-sentinel'), { recursive: true });
    await fs.copyFile(
      path.join(ROOT, 'scripts/sentinel.mjs'),
      path.join(bundleStage, '04-anomaly-sentinel/sentinel.mjs')
    );
  });

  const targets = [
    {
      id: 'n8n-production-starter-pack',
      dir: path.join(PRODUCTS_DIR, 'n8n-production-starter-pack'),
      zip: path.join(RELEASES_DIR, 'n8n-production-starter-pack.zip'),
    },
    {
      id: 'ai-cost-guard-kit',
      dir: path.join(PRODUCTS_DIR, 'ai-cost-guard-kit'),
      zip: path.join(RELEASES_DIR, 'ai-cost-guard-kit.zip'),
    },
    {
      id: 'solo-ops-automation-bundle',
      dir: bundleStage,
      zip: path.join(RELEASES_DIR, 'solo-ops-automation-bundle.zip'),
    },
  ];

  const manifest = [];
  for (const t of targets) {
    await zipFolder(t.dir, t.zip);
    const stat = await fs.stat(t.zip);
    const sha256 = await sha256File(t.zip);
    manifest.push({
      id: t.id,
      file: path.basename(t.zip),
      bytes: stat.size,
      sha256,
      builtAt: new Date().toISOString(),
    });
  }

  await fs.rm(bundleStage, { recursive: true, force: true });
  await fs.writeFile(
    path.join(RELEASES_DIR, 'manifest.json'),
    JSON.stringify({ packages: manifest }, null, 2),
    'utf8'
  );

  console.log(
    '[package-products] Packaged ' +
      manifest.map((m) => `${m.file} (${(m.bytes / 1024).toFixed(1)} KB)`).join(', ')
  );
}

main().catch((err) => {
  console.error('[package-products] Error:', err);
  process.exit(1);
});
