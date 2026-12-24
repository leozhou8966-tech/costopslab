# Digital Product Webhook Fulfillment Worker

A zero-dependency Cloudflare Worker that verifies payment webhooks from **Creem**, **Lemon Squeezy**, or **Gumroad**, generates HMAC-signed license keys, prevents duplicate delivery emails on webhook retries, sends download links via Resend, and alerts you immediately on refunds or disputes.

## Endpoints
- `GET /health` — Returns `{ status: "ok", kvBound: true|false }`
- `POST /webhooks/creem` — Verifies `creem-signature` (HMAC-SHA256)
- `POST /webhooks/lemonsqueezy` — Verifies `x-signature` (HMAC-SHA256)
- `POST /webhooks/gumroad?secret=<GUMROAD_WEBHOOK_SECRET>` — Verifies shared secret token (JSON or URL-encoded form payload)

## Quickstart
1. Run local tests (Node 18+):
   ```bash
   node test-local.mjs
   ```
2. Create a KV namespace for idempotency:
   ```bash
   npx wrangler kv namespace create ORDERS_KV
   ```
   Uncomment `[[kv_namespaces]]` in `wrangler.toml` and paste the returned ID.
3. Update `BRAND_NAME`, `FROM_EMAIL`, and `DEFAULT_DOWNLOAD_URL` in `wrangler.toml`.
4. Add secrets:
   ```bash
   wrangler secret put LICENSE_SIGNING_SECRET
   wrangler secret put RESEND_API_KEY
   # Set whichever checkout provider(s) you use:
   wrangler secret put CREEM_WEBHOOK_SECRET
   wrangler secret put LEMONSQUEEZY_WEBHOOK_SECRET
   wrangler secret put GUMROAD_WEBHOOK_SECRET
   # Optional instant alerts:
   wrangler secret put ALERT_WEBHOOK_URL
   ```
5. Deploy:
   ```bash
   wrangler deploy
   ```
