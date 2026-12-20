import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function main() {
  const site = JSON.parse(await fs.readFile(path.join(ROOT, 'config/site.json'), 'utf8'));
  const key = process.env.INDEXNOW_KEY || site.indexNowKey;
  if (!key) {
    console.log('[indexnow] Skipped (set INDEXNOW_KEY in config/site.json or GitHub Secrets after domain setup).');
    return;
  }

  const sitemap = await fs.readFile(path.join(ROOT, 'dist/sitemap.xml'), 'utf8');
  const urlList = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
  const host = new URL(site.domain).host;

  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host,
      key,
      keyLocation: `https://${host}/${key}.txt`,
      urlList: urlList.slice(0, 500),
    }),
  });

  console.log(`[indexnow] Submitted ${urlList.length} URLs -> HTTP ${res.status}`);
}

main().catch((err) => {
  console.warn('[indexnow] Non-fatal error:', err.message);
});
