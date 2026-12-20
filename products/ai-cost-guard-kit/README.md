# AI API Cost Guard & Multi-Model Fallback Router Kit

Protect your production apps and AI agents from accidental infinite loops and $500 overnight API bills using a free-tier Cloudflare Worker.

## Features
- **Hard Daily USD Cap**: Automatically returns `429` and fires a webhook alert (Slack/Telegram/Feishu) if daily spend hits `DAILY_CAP_USD`.
- **Automatic Budget Downgrade**: When daily spend crosses `SOFT_CAP_RATIO` (default 80%), requests seamlessly route to `FALLBACK_MODEL` instead of breaking your app.
- **Drop-In OpenAI-Compatible Endpoint**: Point your SDK's `baseURL` to your Worker URL—zero app refactor required.

## 5-Minute Deployment
1. Install Wrangler: `npm install -g wrangler` and run `wrangler login`.
2. Create the KV namespace: `wrangler kv namespace create BUDGET_KV` and paste the ID into `wrangler.toml`.
3. Set secrets:
   ```bash
   wrangler secret put UPSTREAM_API_KEY
   wrangler secret put PROXY_CLIENT_TOKEN
   wrangler secret put ALERT_WEBHOOK_URL
   ```
4. Deploy: `wrangler deploy`.
5. Verify health: `curl https://ai-cost-guard-router.<your-subdomain>.workers.dev/health`.
