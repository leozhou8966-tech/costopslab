/**
 * Production Serverless Auto-Fulfillment Worker (Cloudflare Workers)
 * Supports Creem.io (Alipay-friendly for China individuals) & Lemon Squeezy webhooks.
 * - Verifies HMAC-SHA256 signature with constant-time compare
 * - Auto-generates deterministic signed license keys & emails buyer via Resend
 * - Idempotent via KV (retries never double-email)
 * - Escalates ONLY refunds, disputes, chargebacks, or fulfillment errors to human operator
 */

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function computeHmacSha256Hex(secret, payloadText) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payloadText));
  return toHex(sig);
}

export async function verifyWebhookSignature(rawBody, signatureHeader, secret) {
  if (!secret || !signatureHeader) return false;
  const cleanSig = signatureHeader.replace(/^sha256=/i, '').trim().toLowerCase();
  const expected = await computeHmacSha256Hex(secret, rawBody);
  return timingSafeEqualStr(cleanSig, expected);
}

export async function generateLicenseKey(orderId, email, signingSecret) {
  const hash = await computeHmacSha256Hex(signingSecret || 'default-key', `${orderId}:${email}`);
  const upper = hash.toUpperCase();
  return `COL-${upper.slice(0, 4)}-${upper.slice(4, 8)}-${upper.slice(8, 12)}-${upper.slice(12, 16)}`;
}

/**
 * Normalize Creem & Lemon Squeezy webhook payloads into a single clean order object.
 */
export function normalizeWebhookEvent(provider, payload) {
  if (provider === 'creem') {
    const eventType = String(payload?.eventType || payload?.type || '');
    const obj = payload?.object || payload?.data || {};
    const orderId = String(obj?.order?.id || obj?.id || '');
    const email = String(obj?.customer?.email || obj?.customer_email || '');
    const productId = String(obj?.product?.id || obj?.product_id || '');
    const productName = String(obj?.product?.name || 'Automation Starter Pack');
    const amountCents = Number(obj?.order?.amount || obj?.amount || 0);
    return {
      provider: 'creem',
      eventType,
      orderId,
      email,
      productId,
      productName,
      amountUsd: amountCents / 100,
      isOrderComplete: /^(checkout\.completed|order\.paid|order\.created)$/i.test(eventType),
      isHumanEscalation: /(refund|dispute|chargeback|cancel)/i.test(eventType),
    };
  }

  // Lemon Squeezy format
  const eventType = String(payload?.meta?.event_name || '');
  const attrs = payload?.data?.attributes || {};
  const orderId = String(payload?.data?.id || '');
  const email = String(attrs?.user_email || '');
  const item = attrs?.first_order_item || {};
  return {
    provider: 'lemonsqueezy',
    eventType,
    orderId,
    email,
    productId: String(item.product_id || ''),
    productName: String(item.product_name || 'Automation Starter Pack'),
    amountUsd: Number(attrs?.total || 0) / 100,
    isOrderComplete: /^order_created$/i.test(eventType),
    isHumanEscalation: /(refund|dispute|chargeback|subscription_payment_failed)/i.test(eventType),
  };
}

export async function notifyHumanOperator(env, title, details) {
  const text = `[CostOpsLab Operator Alert] ${title}\n${details}`;
  const tasks = [];

  if (env.FEISHU_WEBHOOK_URL) {
    tasks.push(
      fetch(env.FEISHU_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msg_type: 'text', content: { text } }),
      })
    );
  }

  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    tasks.push(
      fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
      })
    );
  }

  await Promise.allSettled(tasks);
}

async function sendDeliveryEmail(env, order, licenseKey) {
  const downloadMap = (() => {
    try {
      return JSON.parse(env.PRODUCT_DOWNLOAD_MAP_JSON || '{}');
    } catch {
      return {};
    }
  })();
  const downloadUrl =
    downloadMap[order.productId] || env.DEFAULT_DOWNLOAD_URL || 'https://costopslab.com/packs/';

  if (!env.RESEND_API_KEY) {
    return { skipped: true, reason: 'RESEND_API_KEY not set' };
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.FROM_EMAIL || 'CostOpsLab <downloads@costopslab.com>',
      to: [order.email],
      subject: `Your Download & License Key: ${order.productName}`,
      text: [
        `Thank you for purchasing ${order.productName}!`,
        ``,
        `Order ID: ${order.orderId}`,
        `License Key: ${licenseKey}`,
        `Download Link: ${downloadUrl}`,
        ``,
        `Quickstart documentation is included inside the ZIP package (README.md).`,
        `Need help? Reply directly to this email.`,
      ].join('\n'),
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Resend HTTP ${res.status}: ${errText}`);
  }
  return { sent: true };
}

export const ALLOWED_FUNNEL_EVENTS = new Set([
  'calculator_used',
  'result_exported',
  'template_downloaded',
  'product_viewed',
  'checkout_started',
  'affiliate_clicked',
  'setup_inquiry_clicked',
]);

export const ALLOWED_FUNNEL_PRODUCTS = new Set([
  'n8n-production-starter-pack',
  'ai-cost-guard-kit',
  'solo-ops-automation-bundle',
]);

export const ALLOWED_FUNNEL_CHANNELS = new Set(['creem', 'gumroad', 'lemonsqueezy']);

export const ALLOWED_AFFILIATE_PARTNERS = new Set([
  'hostinger',
  'elevenlabs',
  'make',
  'n8n_cloud',
  'digitalocean',
]);

// Only the production site may post funnel events. localhost, preview hosts,
// missing Origin, and third-party origins are ignored (never counted).
export const ALLOWED_EVENT_ORIGINS = new Set([
  'https://costopslab.com',
  'https://www.costopslab.com',
]);

function corsHeaders(request) {
  const origin = String(request?.headers?.get('origin') || '');
  return {
    // Reflect an allowlisted origin (apex or www); otherwise apex, so a
    // non-allowlisted browser origin cannot read the response cross-origin.
    'Access-Control-Allow-Origin': ALLOWED_EVENT_ORIGINS.has(origin)
      ? origin
      : 'https://costopslab.com',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

/**
 * Record verified server-side payment / refund metrics into the daily funnel bucket.
 * Never callable from browser /events (only invoked after webhook signature verification).
 */
async function recordVerifiedWebhookMetric(env, kind, order) {
  if (!env?.ORDERS_KV) return;
  const dateStr = new Date().toISOString().slice(0, 10);
  const kvKey = `events:${dateStr}`;
  let counts = {};
  try {
    counts = JSON.parse((await env.ORDERS_KV.get(kvKey)) || '{}');
  } catch {
    counts = {};
  }
  const amount = Number.isFinite(Number(order?.amountUsd)) ? Number(order.amountUsd) : 0;
  const chan = String(order?.provider || 'unknown').toLowerCase();

  if (kind === 'order_completed') {
    counts.order_completed = Number(counts.order_completed || 0) + 1;
    counts.revenueUsd = Number((Number(counts.revenueUsd || 0) + amount).toFixed(2));
    counts.ordersByChannel =
      counts.ordersByChannel && typeof counts.ordersByChannel === 'object' ? counts.ordersByChannel : {};
    counts.ordersByChannel[chan] = Number(counts.ordersByChannel[chan] || 0) + 1;
  } else if (kind === 'order_refunded') {
    counts.order_refunded = Number(counts.order_refunded || 0) + 1;
    counts.refundedUsd = Number((Number(counts.refundedUsd || 0) + amount).toFixed(2));
    counts.refundsByChannel =
      counts.refundsByChannel && typeof counts.refundsByChannel === 'object' ? counts.refundsByChannel : {};
    counts.refundsByChannel[chan] = Number(counts.refundsByChannel[chan] || 0) + 1;
  }
  await env.ORDERS_KV.put(kvKey, JSON.stringify(counts), { expirationTtl: 90 * 86400 });
}

export async function handleFunnelEvent(request, env) {
  const CORS_HEADERS = corsHeaders(request);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const url = new URL(request.url);

  if (request.method === 'GET' && url.pathname === '/events/summary') {
    const days = [];
    const now = Date.now();
    for (let i = 0; i < 7; i++) {
      const dateStr = new Date(now - i * 86400000).toISOString().slice(0, 10);
      let counts = {};
      if (env?.ORDERS_KV) {
        try {
          counts = JSON.parse((await env.ORDERS_KV.get(`events:${dateStr}`)) || '{}');
        } catch {
          counts = {};
        }
      }
      days.push({ date: dateStr, counts });
    }
    return Response.json({ ok: true, days }, { headers: CORS_HEADERS });
  }

  if (request.method === 'POST' && url.pathname === '/events') {
    let body = {};
    try {
      body = await request.json();
    } catch {
      return Response.json({ ok: false, error: 'invalid_json' }, { status: 400, headers: CORS_HEADERS });
    }
    const evt = String(body?.event || '').trim();
    if (!ALLOWED_FUNNEL_EVENTS.has(evt)) {
      return Response.json({ ok: false, error: 'unsupported_event' }, { status: 400, headers: CORS_HEADERS });
    }
    // Ignore localhost / preview / automated test noise and anything that is
    // not the production site. Referer is not trusted as a fallback: a missing
    // or non-allowlisted Origin is not counted. (Origin can still be spoofed by
    // a non-browser client; this stops accidental/test traffic, not abuse.)
    const origin = String(request.headers.get('origin') || '');
    if (!ALLOWED_EVENT_ORIGINS.has(origin) || body?.isTest) {
      return Response.json({ ok: true, ignored: 'test_traffic' }, { headers: CORS_HEADERS });
    }

    // Idempotency: a replayed/retried beacon with the same eventId counts once.
    // Clients without an eventId (older cached pages) are still accepted, but
    // cannot be deduplicated server-side.
    const eventId = String(body?.eventId || '').trim();
    const dedupeKey =
      /^[A-Za-z0-9-]{16,64}$/.test(eventId) && env?.ORDERS_KV
        ? `event-id:${eventId}`
        : null;
    if (dedupeKey && (await env.ORDERS_KV.get(dedupeKey))) {
      return Response.json(
        { ok: true, ignored: 'duplicate_event', event: evt },
        { headers: CORS_HEADERS }
      );
    }

    const dateStr = new Date().toISOString().slice(0, 10);
    const kvKey = `events:${dateStr}`;
    let counts = {};
    if (env?.ORDERS_KV) {
      try {
        counts = JSON.parse((await env.ORDERS_KV.get(kvKey)) || '{}');
      } catch {
        counts = {};
      }
      counts[evt] = Number(counts[evt] || 0) + 1;
      if (evt === 'checkout_started') {
        const prod = String(body?.product || '').trim();
        const chan = String(body?.channel || '').trim().toLowerCase();
        if (ALLOWED_FUNNEL_PRODUCTS.has(prod)) {
          counts.byProduct = counts.byProduct && typeof counts.byProduct === 'object' ? counts.byProduct : {};
          counts.byProduct[prod] = Number(counts.byProduct[prod] || 0) + 1;
        }
        if (ALLOWED_FUNNEL_CHANNELS.has(chan)) {
          counts.byChannel = counts.byChannel && typeof counts.byChannel === 'object' ? counts.byChannel : {};
          counts.byChannel[chan] = Number(counts.byChannel[chan] || 0) + 1;
        }
        if (ALLOWED_FUNNEL_PRODUCTS.has(prod) && ALLOWED_FUNNEL_CHANNELS.has(chan)) {
          counts.byProductChannel =
            counts.byProductChannel && typeof counts.byProductChannel === 'object'
              ? counts.byProductChannel
              : {};
          const pcKey = `${prod}:${chan}`;
          counts.byProductChannel[pcKey] = Number(counts.byProductChannel[pcKey] || 0) + 1;
        }
      } else if (evt === 'affiliate_clicked') {
        const partner = String(body?.partner || '').trim().toLowerCase();
        if (ALLOWED_AFFILIATE_PARTNERS.has(partner)) {
          counts.byPartner = counts.byPartner && typeof counts.byPartner === 'object' ? counts.byPartner : {};
          counts.byPartner[partner] = Number(counts.byPartner[partner] || 0) + 1;
        }
      }
      await env.ORDERS_KV.put(kvKey, JSON.stringify(counts), { expirationTtl: 90 * 86400 });
      if (dedupeKey) {
        await env.ORDERS_KV.put(dedupeKey, evt, { expirationTtl: 2 * 86400 });
      }
    }
    return Response.json({ ok: true, date: dateStr, event: evt, count: counts[evt] || 1 }, { headers: CORS_HEADERS });
  }

  return Response.json({ error: 'Method not allowed' }, { status: 405, headers: CORS_HEADERS });
}

function normalizeGumroadPayload(payload) {
  const refunded = String(payload?.refunded || '').toLowerCase() === 'true';
  const disputed = String(payload?.disputed || '').toLowerCase() === 'true';
  const eventType = disputed ? 'dispute' : refunded ? 'refund' : 'sale';
  return {
    provider: 'gumroad',
    eventType,
    orderId: String(payload?.sale_id || payload?.order_number || ''),
    email: String(payload?.email || '').trim(),
    productId: String(payload?.product_id || payload?.permalink || ''),
    productName: String(payload?.product_name || 'Automation Starter Pack'),
    amountUsd: Number(payload?.price || 0) / 100,
    isOrderComplete: !refunded && !disputed && Boolean(payload?.sale_id || payload?.order_number),
    isHumanEscalation: refunded || disputed,
  };
}

export async function handleFulfillmentRequest(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/health') {
    return Response.json({ status: 'ok', service: 'costopslab-fulfillment-worker' });
  }

  if (url.pathname === '/events' || url.pathname === '/events/summary') {
    return handleFunnelEvent(request, env);
  }

  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  const provider = url.pathname.includes('creem')
    ? 'creem'
    : url.pathname.includes('lemonsqueezy')
      ? 'lemonsqueezy'
      : url.pathname.includes('gumroad')
        ? 'gumroad'
        : null;

  if (!provider) {
    return Response.json(
      { error: 'Use POST /webhooks/creem, /webhooks/lemonsqueezy, or /webhooks/gumroad' },
      { status: 404 }
    );
  }

  const rawBody = await request.text();
  let secret = '';
  if (provider === 'gumroad') {
    secret = env.GUMROAD_WEBHOOK_SECRET || '';
    const supplied = url.searchParams.get('secret') || request.headers.get('x-gumroad-secret') || '';
    if (!secret || !timingSafeEqualStr(supplied, secret)) {
      return Response.json({ error: 'Invalid webhook signature' }, { status: 401 });
    }
  } else {
    const sigHeader =
      provider === 'creem'
        ? request.headers.get('creem-signature') || request.headers.get('x-creem-signature')
        : request.headers.get('x-signature');
    secret =
      provider === 'creem' ? env.CREEM_WEBHOOK_SECRET : env.LEMONSQUEEZY_WEBHOOK_SECRET;

    const valid = await verifyWebhookSignature(rawBody, sigHeader, secret);
    if (!valid) {
      return Response.json({ error: 'Invalid webhook signature' }, { status: 401 });
    }
  }

  let payload;
  if (provider === 'gumroad' && !String(request.headers.get('content-type') || '').includes('application/json')) {
    payload = Object.fromEntries(new URLSearchParams(rawBody).entries());
  } else {
    payload = JSON.parse(rawBody);
  }
  const order =
    provider === 'gumroad' ? normalizeGumroadPayload(payload) : normalizeWebhookEvent(provider, payload);

  // Special case 1: Refund / dispute / chargeback -> record refund metric (idempotently) & escalate to human
  if (order.isHumanEscalation) {
    const refundKvKey = `refund:${provider}:${order.orderId}`;
    const alreadyRefunded = env.ORDERS_KV ? await env.ORDERS_KV.get(refundKvKey) : null;
    if (!alreadyRefunded) {
      await recordVerifiedWebhookMetric(env, 'order_refunded', order);
      if (env.ORDERS_KV && order.orderId) {
        await env.ORDERS_KV.put(
          refundKvKey,
          JSON.stringify({ ...order, refundedAt: new Date().toISOString() })
        );
      }
    }
    await notifyHumanOperator(
      env,
      `Refund/Dispute (${provider}: ${order.eventType})`,
      `Order: ${order.orderId}\nBuyer: ${order.email}\nProduct: ${order.productName}\nAmount: $${order.amountUsd.toFixed(2)}\nAction required: Review in ${provider} dashboard.`
    );
    return Response.json({ ok: true, action: 'escalated_to_human', orderId: order.orderId });
  }

  // Normal path: Completed order -> idempotent zero-touch fulfillment + verified funnel metric
  if (order.isOrderComplete) {
    const kvKey = `order:${provider}:${order.orderId}`;
    if (env.ORDERS_KV) {
      const existing = await env.ORDERS_KV.get(kvKey);
      if (existing) {
        return Response.json({ ok: true, action: 'duplicate_ignored', orderId: order.orderId });
      }
    }

    const licenseKey = await generateLicenseKey(
      order.orderId,
      order.email,
      env.LICENSE_SIGNING_SECRET || secret
    );

    try {
      await sendDeliveryEmail(env, order, licenseKey);
    } catch (err) {
      await notifyHumanOperator(
        env,
        `Delivery Email Failed (${order.orderId})`,
        `Buyer: ${order.email}\nLicense: ${licenseKey}\nError: ${err.message}`
      );
      return Response.json({ ok: false, error: 'delivery_failed_escalated' }, { status: 502 });
    }

    if (env.ORDERS_KV) {
      await env.ORDERS_KV.put(
        kvKey,
        JSON.stringify({
          ...order,
          licenseKey,
          fulfilledAt: new Date().toISOString(),
        })
      );
    }
    await recordVerifiedWebhookMetric(env, 'order_completed', order);

    // Instant live sale notification to Feishu / Telegram (silent if webhook secrets unset)
    await notifyHumanOperator(
      env,
      `🎉 New Sale (+$${order.amountUsd.toFixed(2)} USD via ${provider})`,
      `Product: ${order.productName}\nOrder: ${order.orderId}\nBuyer: ${order.email}\nLicense: ${licenseKey}`
    );

    return Response.json({
      ok: true,
      action: 'fulfilled',
      orderId: order.orderId,
      licenseKey,
    });
  }

  return Response.json({ ok: true, action: 'ignored_event', eventType: order.eventType });
}

export function extractEmailPreview(rawText, maxLen = 500) {
  const raw = String(rawText || '');
  // Split headers from body
  const splitIdx = raw.search(/\r?\n\r?\n/);
  let body = splitIdx >= 0 ? raw.slice(splitIdx + 2) : raw;

  // Prefer text/plain part if multipart
  const plainMatch = body.match(/Content-Type:\s*text\/plain[^\r\n]*(?:\r?\n[^\r\n]*)*?\r?\n\r?\n([\s\S]*?)(?:\r?\n--|$)/i);
  if (plainMatch && plainMatch[1]) {
    body = plainMatch[1];
  }

  // Decode basic quoted-printable soft breaks and common hex escapes
  body = body
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!body) return '(空正文或纯附件邮件，请在 Gmail 查看原件)';
  return body.length > maxLen ? `${body.slice(0, maxLen)}…` : body;
}

async function readStreamHead(readable, maxBytes = 65536) {
  if (!readable) return '';
  if (typeof readable === 'string') return readable.slice(0, maxBytes);
  const reader = readable.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength || value.length || 0;
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore cancel error
    }
  }
  const merged = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const c of chunks) {
    const slice = c.subarray(0, merged.length - offset);
    merged.set(slice, offset);
    offset += slice.length;
    if (offset >= merged.length) break;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

export async function handleInboundEmail(message, env) {
  const forwardTo = env?.SUPPORT_FORWARD_EMAIL || 'leozhou8966@gmail.com';
  const from = String(message?.from || 'unknown');
  const to = String(message?.to || 'support@costopslab.com');
  const subject = String(message?.headers?.get?.('subject') || '(无主题)');

  // 1. Always forward full untouched email to Gmail backup first
  let forwarded = false;
  let forwardErr = '';
  try {
    if (typeof message?.forward === 'function') {
      await message.forward(forwardTo);
      forwarded = true;
    }
  } catch (err) {
    forwardErr = err?.message || String(err);
  }

  // 2. Extract readable preview from first 64KB
  let preview = '';
  try {
    const rawHead = await readStreamHead(message?.raw, 65536);
    preview = extractEmailPreview(rawHead, 480);
  } catch {
    preview = '(正文解析失败，请在 Gmail 查看原件)';
  }

  // 3. Push instant summary to Feishu (and Telegram if configured)
  const text = [
    `📩 【CostOpsLab 客服新邮件】`,
    `发件人: ${from}`,
    `收件人: ${to}`,
    `主题: ${subject}`,
    `正文预览: ${preview}`,
    `---`,
    forwarded
      ? `✅ 已同步转发至 ${forwardTo} 存档（平时不用盯邮箱；要回复直接把这段发给 Antigravity 拟英文稿）。`
      : `⚠️ 转发至 ${forwardTo} 异常: ${forwardErr || 'forward unavailable'}`,
  ].join('\n');

  const tasks = [];
  if (env?.FEISHU_WEBHOOK_URL) {
    tasks.push(
      fetch(env.FEISHU_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msg_type: 'text', content: { text } }),
      })
    );
  }
  if (env?.TELEGRAM_BOT_TOKEN && env?.TELEGRAM_CHAT_ID) {
    tasks.push(
      fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
      })
    );
  }
  await Promise.allSettled(tasks);

  return { ok: true, forwarded, from, to, subject, preview };
}

export default {
  async fetch(request, env) {
    return handleFulfillmentRequest(request, env);
  },
  async email(message, env) {
    return handleInboundEmail(message, env);
  },
};
