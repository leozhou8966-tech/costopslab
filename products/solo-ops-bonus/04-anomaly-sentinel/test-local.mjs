#!/usr/bin/env node
// Local zero-dependency end-to-end test using a real local HTTP server (run with: node test-local.mjs)
import assert from 'node:assert/strict';
import http from 'node:http';
import { runSentinel } from './sentinel.mjs';

const server = http.createServer((req, res) => {
  if (req.url === '/ok') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', syncedAt: new Date().toISOString() }));
    return;
  }
  if (req.url === '/stale') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', syncedAt: '2020-01-01T00:00:00Z' }));
    return;
  }
  res.writeHead(503, { 'Content-Type': 'text/plain' });
  res.end('Service Unavailable');
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

try {
  // 1. Healthy endpoint -> silent
  const okRun = await runSentinel({}, { TARGET_URLS: `${base}/ok` });
  assert.equal(okRun.healthy, true);
  assert.equal(okRun.failing.length, 0);

  // 2. Failing 503 endpoint -> detected
  const badRun = await runSentinel({}, { TARGET_URLS: `${base}/down` });
  assert.equal(badRun.healthy, false);
  assert.equal(badRun.failing.length, 1);
  assert.ok(badRun.failing[0].issues[0].includes('503'));

  // 3. Stale timestamp detection
  const fs = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const tmpCfg = path.join(os.tmpdir(), `sentinel-test-${Date.now()}.json`);
  await fs.writeFile(
    tmpCfg,
    JSON.stringify({
      serviceName: 'Test',
      targets: [
        { name: 'Stale API', url: `${base}/stale`, expectJsonKey: 'status', expectJsonValue: 'ok', freshnessJsonKey: 'syncedAt', maxStaleHours: 24 },
      ],
    })
  );
  const staleRun = await runSentinel({ configPath: tmpCfg });
  await fs.rm(tmpCfg, { force: true });
  assert.equal(staleRun.healthy, false);
  assert.ok(staleRun.failing[0].issues.some((i) => i.includes('Stale timestamp')));

  console.log('ALL STANDALONE SENTINEL LOCAL TESTS PASSED ✓');
} finally {
  server.close();
}
