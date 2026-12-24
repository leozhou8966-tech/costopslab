# Standalone Uptime, Latency & Health Sentinel

A zero-dependency Node.js (18+) monitoring script designed for cron jobs or GitHub Actions. It stays **completely silent** when all endpoints are healthy and fires alerts only when a service goes down, slows past your latency threshold, fails a JSON field assertion, or reports stale data.

## Quickstart
1. Run the included local self-test (Node 18+):
   ```bash
   node test-local.mjs
   ```
2. Copy `config.example.json` to `config.json` and replace the sample URLs with your real endpoints:
   ```bash
   cp config.example.json config.json
   ```
3. Test locally without sending alerts:
   ```bash
   node sentinel.mjs --config config.json --dry-run
   ```
4. Or run with environment variables only (no config file needed):
   ```bash
   TARGET_URLS="https://yourdomain.com/,https://n8n.yourdomain.com/healthz" \
   ALERT_WEBHOOK_URL="https://hooks.slack.com/services/..." \
   node sentinel.mjs --fail-on-alert
   ```

## Supported Alert Channels (Optional Environment Variables)
- `ALERT_WEBHOOK_URL` — Slack, Discord, Feishu, or any JSON webhook accepting `text`/`content`
- `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` — Direct Telegram bot notifications
- `RESEND_API_KEY` + `ALERT_TO_EMAIL` + `FROM_EMAIL` — Email alerts via Resend

## Cron Example (Every 15 Minutes)
```bash
*/15 * * * * ALERT_WEBHOOK_URL="https://..." node /opt/sentinel/sentinel.mjs --config /opt/sentinel/config.json >> /var/log/sentinel.log 2>&1
```
