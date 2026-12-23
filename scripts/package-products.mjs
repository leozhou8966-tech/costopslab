import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PRODUCTS_DIR = path.join(ROOT, 'products');
const RELEASES_DIR = path.join(ROOT, 'releases');

// Pure-Node PKZIP writer (zero dependency on OS `zip` binary — works on Cloudflare Pages, Linux, macOS, Windows)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function collectFiles(baseDir, relPrefix = '') {
  const entries = (await fs.readdir(baseDir, { withFileTypes: true })).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const out = [];
  for (const ent of entries) {
    const full = path.join(baseDir, ent.name);
    const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      out.push(...(await collectFiles(full, rel)));
    } else if (ent.isFile()) {
      out.push({ full, rel });
    }
  }
  return out;
}

async function sha256File(filePath) {
  const buf = await fs.readFile(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function zipFolder(sourceDir, outZipPath) {
  await fs.rm(outZipPath, { force: true });
  const files = await collectFiles(sourceDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const f of files) {
    const raw = await fs.readFile(f.full);
    const compressed = zlib.deflateRawSync(raw, { level: 9 });
    const nameBuf = Buffer.from(f.rel.replace(/\\/g, '/'), 'utf8');
    const sum = crc32(raw);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x5421, 12);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x5421, 14);
    central.writeUInt32LE(sum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, compressed);
    centralParts.push(central);
    offset += local.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  await fs.writeFile(outZipPath, Buffer.concat([...localParts, centralBuf, eocd]));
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
