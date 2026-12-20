# Self-Hosted n8n Production Starter Pack

Deploy a production-grade, auto-HTTPS self-hosted n8n instance on a $5–$6/mo VPS in under 15 minutes—plus 3 importable operational workflows.

## What's Inside
1. `docker-compose.yml` — Hardened n8n + PostgreSQL 16 + Caddy automatic TLS reverse proxy.
2. `Caddyfile` — Zero-config HTTPS with security headers and streaming webhook support.
3. `scripts/backup-n8n.sh` — Daily gzipped PostgreSQL backup with automatic 14-day retention pruning.
4. `workflows/01-webhook-payment-fulfillment.json` — Creem / Lemon Squeezy automated order delivery + instant dispute escalation.
5. `workflows/02-daily-ai-cost-budget-guard.json` — Scheduled OpenRouter/LLM credit monitor with threshold alert.
6. `workflows/03-uptime-and-revenue-anomaly-sentinel.json` — Silent uptime & data-freshness sentinel that only messages you on anomalies.

## Quickstart (15 Minutes)
1. Provision any Ubuntu 24.04 VPS (2 vCPU / 4 GB RAM recommended, ~$5–$6/mo) and point an `A` DNS record (`n8n.yourdomain.com`) to the server IP.
2. Install Docker & Docker Compose:
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```
3. Copy `.env.example` to `.env` and fill in strong random passwords (`openssl rand -hex 24`):
   ```bash
   cp .env.example .env
   nano .env
   ```
4. Launch the stack:
   ```bash
   docker compose up -d
   ```
5. Open `https://n8n.yourdomain.com` (Caddy provisions the Let's Encrypt certificate automatically in ~20 seconds).
6. Schedule automated daily backups:
   ```bash
   chmod +x scripts/backup-n8n.sh
   (crontab -l 2>/dev/null; echo "0 3 * * * $(pwd)/scripts/backup-n8n.sh >> /var/log/n8n-backup.log 2>&1") | crontab -
   ```
7. Import any workflow from `workflows/*.json` via **n8n → Workflows → Import from File** and set environment variables (`RESEND_API_KEY`, `HUMAN_ALERT_WEBHOOK_URL`, `OPENROUTER_API_KEY`).

## Troubleshooting FAQ
- **SSL certificate didn't issue?** Ensure ports `80` and `443` are open in your VPS firewall and DNS propagation finished (`dig +short n8n.yourdomain.com`).
- **Keep your `N8N_ENCRYPTION_KEY` safe:** Store a copy in your password manager—you need it to restore encrypted credentials from PostgreSQL backups.
