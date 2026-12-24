# Self-Hosted n8n Production Starter Pack

Deploy a production-ready, auto-HTTPS self-hosted n8n instance on a $5–$6/mo VPS in under 15 minutes—plus 3 importable operational workflows.

## What's Inside
1. `docker-compose.yml` — Hardened n8n (pinned configurable version, `N8N_PROXY_HOPS=1`, healthcheck, container log rotation) + PostgreSQL 16 + Caddy 2 automatic HTTPS reverse proxy.
2. `Caddyfile` — Zero-config Let's Encrypt HTTPS with security headers and streaming webhook support.
3. `.env.example` — Template for stack secrets and workflow environment variables (loaded automatically into n8n via `env_file`).
4. `scripts/backup-n8n.sh` — Daily gzipped PostgreSQL backup (`pg_dump --clean --if-exists --no-owner --no-privileges`, `umask 077`, `.sha256` integrity sidecar, 14-day retention pruning). Backups are gzip-compressed, not encrypted—store off-site copies in access-controlled storage.
5. `workflows/01-webhook-payment-fulfillment.json` — Creem / Lemon Squeezy webhook fulfillment with **constant-time HMAC-SHA256 signature verification**, HTTP 401 rejection on forged calls, **HMAC-signed license keys**, in-workflow retry deduplication, and refund/dispute escalation.
6. `workflows/02-daily-ai-cost-budget-guard.json` — Scheduled OpenRouter credit monitor (every 6h) with low-balance and API-error alerts.
7. `workflows/03-uptime-and-revenue-anomaly-sentinel.json` — Generic silent uptime, latency, and optional JSON health-check sentinel for any `TARGET_HEALTH_URL` (alerts only when down, slow, or failing JSON checks).

## Quickstart (15 Minutes)
1. Provision an Ubuntu 22.04 / 24.04 VPS (2 vCPU / 4 GB RAM recommended) and point an `A` DNS record (`n8n.yourdomain.com`) to your server IP.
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
7. Import any workflow from `workflows/*.json` via **n8n → Workflows → Import from File**. Because `docker-compose.yml` mounts `.env` via `env_file`, setting workflow variables in `.env` and running `docker compose up -d` makes them immediately available via `$env.*`.

## Tested Environment Matrix
- **OS**: Ubuntu 22.04 LTS & 24.04 LTS (`x86_64` and `arm64`, 2 vCPU / 4 GB RAM)
- **Container Runtime**: Docker Engine `26.x+`, Docker Compose `v2.27+`
- **Services**: `n8nio/n8n:1.72.1` (configurable via `N8N_VERSION`), `postgres:16.6-alpine`, `caddy:2.8-alpine`

## Full Backup & Restore Drill (Verify Before Going Live)
1. **Trigger an immediate backup**:
   ```bash
   ./scripts/backup-n8n.sh
   ls -lh ./backups/
   ```
2. **Restore from a `.sql.gz` snapshot** (dumps include `--clean --if-exists` so restoring over an existing database succeeds cleanly):
   ```bash
   set -a && source .env && set +a
   (cd ./backups && sha256sum -c n8n-db-<TIMESTAMP>.sql.gz.sha256)   # macOS: shasum -a 256 -c ...
   docker compose stop n8n
   gunzip -c ./backups/n8n-db-<TIMESTAMP>.sql.gz | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"
   docker compose start n8n
   ```
   > **Critical**: Your `.env` `N8N_ENCRYPTION_KEY` on the restored server MUST match the original server so n8n can decrypt saved API credentials.

## Safe Version Upgrade & Instant Rollback Playbook
1. Run `./scripts/backup-n8n.sh` **before** bumping `N8N_VERSION` in `.env`.
2. Update `N8N_VERSION` to the target release tag and run `docker compose pull n8n && docker compose up -d`.
3. If an upgrade fails database migrations:
   - Stop n8n (`docker compose stop n8n`)
   - Revert `N8N_VERSION` in `.env` to the previous working tag
   - Restore the pre-upgrade `.sql.gz` snapshot using the restore command above and run `docker compose up -d`.

## Troubleshooting FAQ
- **SSL certificate didn't issue?** Ensure ports `80` and `443` are open in your VPS firewall (`ufw allow 80,443/tcp`) and DNS propagation finished (`dig +short n8n.yourdomain.com`).
- **Webhook URLs show `http://localhost:5678`?** Verify `WEBHOOK_URL=https://n8n.yourdomain.com/` is set in `.env` and restart with `docker compose up -d`.
- **OOM / container restart on big JSON payloads?** Increase `N8N_MAX_OLD_SPACE_MB` in `.env` (e.g., `2048` on a 4 GB RAM VPS) and restart.
- **Support Scope**: Perpetual single-seat commercial license (unlimited internal & client deployments). Self-serve digital download; email `support@costopslab.com` (2–3 business days) for archive or reproducible template issues.
