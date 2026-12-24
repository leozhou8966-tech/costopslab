/**
 * Standalone Serverless Digital Product Fulfillment Worker (Cloudflare Workers)
 * Supports Creem.io, Lemon Squeezy, and Gumroad webhooks out of the box.
 * - Constant-time HMAC-SHA256 verification (Creem & Lemon Squeezy) + shared-secret check (Gumroad)
 * - Deterministic HMAC-signed license keys (no plaintext encoding)
 * - Idempotent KV order deduplication (retries never double-email buyers)
 * - Resend auto-delivery emails + Slack/Discord/Feishu/Telegram alerts on sales & refunds
 */

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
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

export async function generateLicenseKey(orderId, email, signingSecret, prefix = 'LIC') {
  const hash = await computeHmacSha256Hex(signingSecret, `${orderId}:${email}`);
  const upper = hash.toUpperCase();
  return `${prefix}-${upper.slice(0, 4)}-${upper.slice(4, 8)}-${upper.slice(8, 12)}-${upper.slice(12, 16)}`;
}

export function normalizeWebhookEvent(provider, payload) {
  if (provider === 'creem') {
    const eventType = String(payload?.eventType || payload?.type || '');
    const obj = payload?.object || payload?.data || {};
    return {
      provider: 'creem',
      eventType,
      orderId: String(obj?.order?.id || obj?.id || ''),
      email: String(obj?.customer?.email || obj?.customer_email || '').trim(),
      productId: String(obj?.product?.id || obj?.product_id || ''),
      productName: String(obj?.product?.name || 'Digital Product'),
      amountUsd: Number(obj?.order?.amount || obj?.amount || 0) / 100,
      isOrderComplete: /^(checkout\.completed|order\.paid|order\.created)$/i.test(eventType),
      isHumanEscalation: /(refund|dispute|chargeback|cancel)/i.test(eventType),
    };
  }

  if (provider === 'gumroad') {
    const refunded = String(payload?.refunded || '').toLowerCase() === 'true';
    const disputed = String(payload?.disputed || '').toLowerCase() === 'true';
    const eventType = disputed ? 'dispute' : refunded ? 'refund' : 'sale';
    return {
      provider: 'gumroad',
      eventType,
      orderId: String(payload?.sale_id || payload?.order_number || ''),
      email: String(payload?.email || '').trim(),
      productId: String(payload?.product_id || payload?.permalink || ''),
      productName: String(payload?.product_name || 'Digital Product'),
      amountUsd: Number(payload?.price || 0) / 100,
      isOrderComplete: !refunded && !disputed && Boolean(payload?.sale_id || payload?.order_number),
      isHumanEscalation: refunded || disputed,
    };
  }

  // Lemon Squeezy format
  const eventType = String(payload?.meta?.event_name || '');
  const attrs = payload?.data?.attributes || {};
  const item = attrs?.first_order_item || {};
  return {
    provider: 'lemonsqueezy',
    eventType,
    orderId: String(payload?.data?.id || ''),
    email: String(attrs?.user_email || '').trim(),
    productId: String(item.product_id || ''),
    productName: String(item.product_name || 'Digital Product'),
    amountUsd: Number(attrs?.total || 0) / 100,
    isOrderComplete: /^order_created$/i.test(eventType),
    isHumanEscalation: /(refund|dispute|chargeback|subscription_payment_failed)/i.test(eventType),
  };
}

export async function notifyOperator(env, title, details) {
  const brand = env.BRAND_NAME || 'Fulfillment';
  const text = `[${brand}] ${title}\n${details}`;
  const tasks = [];

  if (env.ALERT_WEBHOOK_URL) {
    tasks.push(
      fetch(env.ALERT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, content: text, msg_type: 'text' }),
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
  let downloadMap = {};
  try {
    downloadMap = JSON.parse(env.PRODUCT_DOWNLOAD_MAP_JSON || '{}');
  } catch {
    downloadMap = {};
  }
  const downloadUrl = downloadMap[order.productId] || env.DEFAULT_DOWNLOAD_URL || 'https://yourdomain.com/downloads/';
  if (!env.RESEND_API_KEY) return { skipped: true, reason: 'RESEND_API_KEY not configured' };

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.FROM_EMAIL || 'YourBrand <downloads@yourdomain.com>',
      to: [order.email],
      subject: `Your Download & License Key: ${order.productName}`,
      text: [
        `Thank you for purchasing ${order.productName}!`,
        ``,
        `Order ID: ${order.orderId}`,
        `License Key: ${licenseKey}`,
        `Download Link: ${downloadUrl}`,
        ``,
        `Setup instructions are included in README.md inside your archive.`,
        `Need help? Reply directly to this email.`,
      ].join('\n'),
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend HTTP ${res.status}: ${await res.text()}`);
  }
  return { sent: true };
}

function parseGumroadBody(rawBody, contentType) {
  if (String(contentType || '').includes('application/json')) {
    return JSON.parse(rawBody);
  }
  const params = new URLSearchParams(rawBody);
  return Object.fromEntries(params.entries());
}

export async function handleFulfillmentRequest(request, env = {}) {
  const url = new URL(request.url);
  if (url.pathname === '/health') {
    return Response.json({
      status: 'ok',
      service: 'digital-product-fulfillment',
      kvBound: Boolean(env.ORDERS_KV),
    });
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
  if (provider === 'gumroad') {
    const expectedToken = env.GUMROAD_WEBHOOK_SECRET || '';
    const suppliedToken =
      url.searchParams.get('secret') || request.headers.get('x-gumroad-secret') || '';
    if (!expectedToken || !timingSafeEqualStr(suppliedToken, expectedToken)) {
      return Response.json({ error: 'Invalid Gumroad webhook secret' }, { status: 401 });
    }
  } else {
    const sigHeader =
      provider === 'creem'
        ? request.headers.get('creem-signature') || request.headers.get('x-creem-signature')
        : request.headers.get('x-signature');
    const secret =
      provider === 'creem' ? env.CREEM_WEBHOOK_SECRET : env.LEMONSQUEEZY_WEBHOOK_SECRET;
    if (!(await verifyWebhookSignature(rawBody, sigHeader, secret))) {
      return Response.json({ error: 'Invalid webhook signature' }, { status: 401 });
    }
  }

  let payload;
  try {
    payload =
      provider === 'gumroad'
        ? parseGumroadBody(rawBody, request.headers.get('content-type'))
        : JSON.parse(rawBody);
  } catch {
    return Response.json({ error: 'Invalid payload format' }, { status: 400 });
  }

  const order = normalizeWebhookEvent(provider, payload);
  if (order.isHumanEscalation) {
    await notifyOperator(
      env,
      `Refund/Dispute (${provider}: ${order.eventType})`,
      `Order: ${order.orderId}\nBuyer: ${order.email}\nProduct: ${order.productName}\nAmount: $${order.amountUsd.toFixed(2)}`
    );
    return Response.json({ ok: true, action: 'escalated_to_human', orderId: order.orderId });
  }

  if (order.isOrderComplete) {
    if (!order.orderId || !order.email) {
      return Response.json({ ok: false, error: 'Missing orderId or buyer email' }, { status: 400 });
    }
    const kvKey = `order:${provider}:${order.orderId}`;
    if (env.ORDERS_KV && (await env.ORDERS_KV.get(kvKey))) {
      return Response.json({ ok: true, action: 'duplicate_ignored', orderId: order.orderId });
    }

    const signingSecret =
      env.LICENSE_SIGNING_SECRET ||
      env.CREEM_WEBHOOK_SECRET ||
      env.LEMONSQUEEZY_WEBHOOK_SECRET ||
      env.GUMROAD_WEBHOOK_SECRET;
    const licenseKey = await generateLicenseKey(
      order.orderId,
      order.email,
      signingSecret,
      env.LICENSE_PREFIX || 'LIC'
    );

    try {
      await sendDeliveryEmail(env, order, licenseKey);
    } catch (err) {
      await notifyOperator(
        env,
        `Delivery Email Failed (${order.orderId})`,
        `Buyer: ${order.email}\nLicense: ${licenseKey}\nError: ${err.message}`
      );
      return Response.json({ ok: false, error: 'delivery_failed_escalated' }, { status: 502 });
    }

    if (env.ORDERS_KV) {
      await env.ORDERS_KV.put(
        kvKey,
        JSON.stringify({ ...order, licenseKey, fulfilledAt: new Date().toISOString() })
      );
    }

    await notifyOperator(
      env,
      `New Sale (+$${order.amountUsd.toFixed(2)} via ${provider})`,
      `Product: ${order.productName}\nOrder: ${order.orderId}\nBuyer: ${order.email}\nLicense: ${licenseKey}`
    );

    return Response.json({ ok: true, action: 'fulfilled', orderId: order.orderId, licenseKey });
  }

  return Response.json({ ok: true, action: 'ignored_event', eventType: order.eventType });
}

export default {
  async fetch(request, env) {
    return handleFulfillmentRequest(request, env);
  },
};
