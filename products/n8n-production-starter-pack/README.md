# Self-Hosted n8n Production Starter Pack

Deploy a production-grade, auto-HTTPS self-hosted n8n instance on a $5–$6/mo VPS in under 15 minutes—plus 3 importable operational workflows.

## What's Inside
1. `docker-compose.yml` — Hardened n8n + PostgreSQL 16 + Caddy automatic TLS reverse proxy.
2. `Caddyfile` — Zero-config HTTPS with security headers and streaming webhook support.
3. `scripts/backup-n8n.sh` — Daily gzipped PostgreSQL backup with a `.sha256` checksum sidecar and automatic 14-day retention pruning. Backups are gzip-compressed, not encrypted — store copies somewhere access-controlled (and off-server) if the data is sensitive.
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

## Tested Environment Matrix (Verified Dec 2026)
- **OS**: Ubuntu 22.04 LTS & 24.04 LTS (`x86_64` and `arm64`, 2 vCPU / 4 GB RAM)
- **Container Runtime**: Docker Engine `26.x+`, Docker Compose `v2.27+`
- **Services**: `n8nio/n8n:1.40+`, `postgres:16-alpine`, `caddy:2.8-alpine`

## Full Backup & Restore Drill (Verify Before Going Live)
1. **Trigger an immediate backup**:
   ```bash
   ./scripts/backup-n8n.sh
   ls -lh ./backups/
   ```
2. **Restore from a `.sql.gz` snapshot** (e.g., migrating servers or recovering from a bad upgrade):
   ```bash
   # Verify integrity first (filename matches backup-n8n.sh output: n8n-db-<UTC timestamp>.sql.gz)
   (cd ./backups && sha256sum -c n8n-db-<TIMESTAMP>.sql.gz.sha256)   # macOS: shasum -a 256 -c ...
   docker compose stop n8n
   gunzip -c ./backups/n8n-db-<TIMESTAMP>.sql.gz | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"
   docker compose start n8n
   ```
   > **Critical**: Your `.env` `N8N_ENCRYPTION_KEY` on the restored server MUST match the original server so n8n can decrypt saved API credentials.

## Safe Version Upgrade & Instant Rollback Playbook
1. Run `./scripts/backup-n8n.sh` **before** pulling a new n8n image.
2. Pin a specific release tag in `docker-compose.yml` (e.g., `n8nio/n8n:1.70.1`) rather than unpinned `:latest` in critical client environments.
3. If an n8n upgrade fails database migrations:
   - Stop n8n (`docker compose stop n8n`)
   - Revert the image tag in `docker-compose.yml` to your previous working version
   - Drop & recreate the DB (`docker compose exec -T postgres psql -U "$POSTGRES_USER" -c "DROP DATABASE n8n; CREATE DATABASE n8n;"`), restore the pre-upgrade `.sql.gz` dump above, and run `docker compose up -d`.

## Troubleshooting FAQ
- **SSL certificate didn't issue?** Ensure ports `80` and `443` are open in your VPS firewall (`ufw allow 80,443/tcp`) and DNS propagation finished (`dig +short n8n.yourdomain.com`).
- **Webhook URLs show `http://localhost:5678`?** Verify `WEBHOOK_URL=https://n8n.yourdomain.com/` is set in `.env` and restart with `docker compose up -d`.
- ** OOM / container restart on big JSON payloads?** Add `NODE_OPTIONS=--max-old-space-size=2048` under n8n environment in `docker-compose.yml`.
- **Support Scope**: Perpetual single-seat commercial license (unlimited internal & client deployments). Self-serve digital download; email `support@costopslab.com` (2–3 business days) for archive or reproducible template issues.
