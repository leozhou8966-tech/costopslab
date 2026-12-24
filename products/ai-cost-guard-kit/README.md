# AI API Cost Guard & Multi-Model Fallback Router Kit

A daily spend circuit-breaker for AI APIs on Cloudflare Workers: it downgrades to a budget model at your soft threshold, deduplicates alerts per threshold/day, and returns HTTP 429 once *recorded* spend crosses your daily cap. It is a damage-limitation layer, not a hard billing ceiling — concurrent or streaming requests can overshoot the cap before the breaker trips, so keep your upstream provider's hard billing limit enabled as the final backstop.

## What's Inside
1. `src/cost-guard-worker.js` — Production Cloudflare Worker proxy with 30+ built-in model rates, `CUSTOM_RATES_JSON` override, KV alert deduplication, CORS, safe non-JSON error passthrough, `ctx.waitUntil()` async KV writes, and SSE streaming (`stream: true`) support.
2. `wrangler.toml` — Ready-to-deploy Wrangler configuration template.
3. `test-local.mjs` — Zero-dependency local verification script (`node test-local.mjs`) covering auth, custom rates, 502 error handling, soft downgrade, 429 hard cap, alert deduplication, and SSE streaming.

## Features
- **Circuit-Breaker Daily USD Spend Guard**: Returns `HTTP 429` once cumulative recorded daily spend crosses `DAILY_CAP_USD`.
- **Deduplicated Alerts (Zero Flood)**: Fires at most 1 webhook alert per UTC day for the soft threshold and 1 for the hard cap (compatible with Slack, Discord, Feishu, and webhook relays).
- **Automatic Budget-Model Downgrade**: Above `SOFT_CAP_RATIO` (default 80%), requests route to `FALLBACK_MODEL` instead of breaking your app.
- **Customizable Rate Table**: Ships with 30+ OpenAI, Anthropic, Google, DeepSeek, Qwen, Mistral, xAI, and Meta rates, plus `CUSTOM_RATES_JSON` override and conservative fallback defaults (`$5/$20` per 1M) so unknown frontier models cannot silently bypass your budget.
- **Standard JSON + SSE Streaming (`stream: true`)**: Passes SSE streams through cleanly (`X-CostGuard-Estimate-Mode: stream-heuristic`) without buffering.

## Known Technical Boundary (Defense in Depth)
Cloudflare KV is **non-atomic and eventually consistent** (~60 seconds across global edge PoPs): concurrent read-modify-write requests can overwrite each other and undercount spend during high-concurrency bursts, and streaming requests without `max_tokens` use a 512-token output estimate. Treat this Worker as a **budget alerting and request-level routing circuit-breaker**, not a strict transactional billing ledger. Always keep a hard monthly spending limit enabled in your upstream provider dashboard (OpenRouter / OpenAI / Anthropic); if you need strict atomic accounting under high concurrency, move the spend counter from KV to a Cloudflare Durable Object.

## 5-Minute Deployment
1. Run the local test first (Node 18+):
   ```bash
   node test-local.mjs
   ```
2. Install Wrangler (`v3+`): `npm install -g wrangler` and run `wrangler login`.
3. Create the KV namespace: `wrangler kv namespace create BUDGET_KV` and uncomment/paste the ID into `wrangler.toml`.
4. Set secrets:
   ```bash
   wrangler secret put UPSTREAM_API_KEY
   wrangler secret put PROXY_CLIENT_TOKEN
   wrangler secret put ALERT_WEBHOOK_URL
   ```
5. Deploy: `wrangler deploy`.
6. Verify health:
   ```bash
   curl https://ai-cost-guard-router.<your-subdomain>.workers.dev/health
   ```
   Confirm `"kvBound": true`. If `"kvBound": false`, `BUDGET_KV` is not bound and the breaker will fail open—fix `wrangler.toml` and redeploy before relying on it.

## Support & License
- **License**: Perpetual single-seat commercial license (unlimited internal & client deployments; no reselling raw template files).
- **Self-Serve Support**: Email `support@costopslab.com` (2–3 business days response for delivery or reproducible Worker bugs; excludes custom hands-on installation).
