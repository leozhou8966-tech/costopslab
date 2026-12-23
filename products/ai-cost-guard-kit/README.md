# AI API Cost Guard & Multi-Model Fallback Router Kit

A daily spend circuit-breaker for AI APIs on a free-tier Cloudflare Worker: it downgrades to a budget model at your soft threshold and returns HTTP 429 once *recorded* spend crosses your daily cap. It is a damage-limitation layer, not a hard billing ceiling — concurrent or streaming requests can overshoot the cap before the breaker trips, so keep your upstream provider's hard billing limit enabled as the final backstop.

## Features
- **Circuit-Breaker Daily USD Spend Guard**: Automatically returns `HTTP 429` and fires a webhook alert (Slack/Telegram/Feishu) once cumulative recorded daily spend crosses `DAILY_CAP_USD`.
- **Automatic Budget-Model Downgrade**: When daily spend crosses `SOFT_CAP_RATIO` (default 80%), requests seamlessly route to `FALLBACK_MODEL` instead of breaking your app.
- **Standard JSON + SSE Streaming (`stream: true`)**: Works out-of-the-box with standard completions and streaming chat UIs/agents (`X-CostGuard-Estimate-Mode: stream-heuristic`).
- **Drop-In OpenAI-Compatible Endpoint**: Point your SDK or n8n OpenAI node `baseURL` to your Worker URL—zero app refactor required.

## Known Technical Boundary (Defense in Depth)
Cloudflare KV is eventually consistent (~60 seconds across global edge PoPs), and streaming/concurrent requests record spend asynchronously. Overshoot scales with concurrency × per-request cost during the ~60s KV propagation window (e.g. 100 concurrent $0.50 requests against a $10 cap can spend ~$50 before 429s begin); streaming requests without `max_tokens` are recorded at a 512-token estimate and can under-record long outputs several-fold, so set `max_tokens` on client requests to tighten the estimate. Always keep a monthly hard billing ceiling enabled in your upstream provider dashboard (OpenRouter / OpenAI / Anthropic) alongside this daily circuit-breaker.

## 5-Minute Deployment
1. Install Wrangler (`v3+`): `npm install -g wrangler` and run `wrangler login`.
2. Create the KV namespace: `wrangler kv namespace create BUDGET_KV` and paste the ID into `wrangler.toml`.
3. Set secrets:
   ```bash
   wrangler secret put UPSTREAM_API_KEY
   wrangler secret put PROXY_CLIENT_TOKEN
   wrangler secret put ALERT_WEBHOOK_URL
   ```
4. Deploy: `wrangler deploy`.
5. Verify health: `curl https://ai-cost-guard-router.<your-subdomain>.workers.dev/health`, then send a test request and confirm `spentTodayUsd` changes. If it stays at 0, the `BUDGET_KV` binding is missing and the breaker will not trip (fail-open) — fix the binding before relying on it.

## Support & License
- **License**: Perpetual single-seat commercial license (unlimited internal & client deployments; no reselling raw template files).
- **Self-Serve Support**: Email `support@costopslab.com` (2–3 business days response for delivery or reproducible Worker bugs; excludes custom hands-on installation).
