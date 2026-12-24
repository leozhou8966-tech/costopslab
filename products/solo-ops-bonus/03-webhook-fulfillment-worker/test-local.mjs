#!/usr/bin/env node
// Local zero-dependency test for fulfillment-worker.js (run with: node test-local.mjs)
import assert from 'node:assert/strict';
import { computeHmacSha256Hex, handleFulfillmentRequest } from './fulfillment-worker.js';

const kv = new Map();
const env = {
  BRAND_NAME: 'AcmeTools',
  LICENSE_PREFIX: 'ACME',
  CREEM_WEBHOOK_SECRET: 'creem_sec_123',
  GUMROAD_WEBHOOK_SECRET: 'gum_sec_456',
  LICENSE_SIGNING_SECRET: 'lic_sec_789',
  ORDERS_KV: {
    get: async (k) => kv.get(k) ?? null,
    put: async (k, v) => kv.set(k, v),
  },
};

// 1. Health check
const health = await (await handleFulfillmentRequest(new Request('https://w.example/health'), env)).json();
assert.equal(health.kvBound, true);

// 2. Reject forged Creem signature
const bad = await handleFulfillmentRequest(
  new Request('https://w.example/webhooks/creem', {
    method: 'POST',
    headers: { 'creem-signature': 'deadbeef' },
    body: JSON.stringify({ eventType: 'checkout.completed' }),
  }),
  env
);
assert.equal(bad.status, 401);

// 3. Valid Creem sale -> fulfilled + idempotent duplicate ignore
const body = JSON.stringify({
  eventType: 'checkout.completed',
  object: {
    order: { id: 'ord_100', amount: 3900 },
    customer: { email: 'buyer@example.com' },
    product: { id: 'prod_bundle', name: 'Automation Bundle' },
  },
});
const sig = await computeHmacSha256Hex(env.CREEM_WEBHOOK_SECRET, body);
const ok1 = await (
  await handleFulfillmentRequest(
    new Request('https://w.example/webhooks/creem', {
      method: 'POST',
      headers: { 'creem-signature': sig },
      body,
    }),
    env
  )
).json();
assert.equal(ok1.action, 'fulfilled');
assert.match(ok1.licenseKey, /^ACME-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);

const dup = await (
  await handleFulfillmentRequest(
    new Request('https://w.example/webhooks/creem', {
      method: 'POST',
      headers: { 'creem-signature': sig },
      body,
    }),
    env
  )
).json();
assert.equal(dup.action, 'duplicate_ignored');

// 4. Gumroad form-encoded sale & refund
const gumSale = await (
  await handleFulfillmentRequest(
    new Request('https://w.example/webhooks/gumroad?secret=gum_sec_456', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'sale_id=gum_1&email=buyer2@example.com&product_name=Starter+Pack&price=2900',
    }),
    env
  )
).json();
assert.equal(gumSale.action, 'fulfilled');

const gumRefund = await (
  await handleFulfillmentRequest(
    new Request('https://w.example/webhooks/gumroad?secret=gum_sec_456', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'sale_id=gum_1&email=buyer2@example.com&product_name=Starter+Pack&price=2900&refunded=true',
    }),
    env
  )
).json();
assert.equal(gumRefund.action, 'escalated_to_human');

console.log('ALL FULFILLMENT WORKER LOCAL TESTS PASSED ✓');
