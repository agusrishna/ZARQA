import assert from 'node:assert/strict';
import test from 'node:test';
import { effectivePrice, liveFlash, priceTag, toMs, validateFlashDraft } from '../lib/product/flashSale';

const now = Date.UTC(2026, 11, 20, 5);
const hour = 3600_000;
const product = (flash = {}) => ({
  price: 100000, compareAtPrice: 120000,
  flashSale: { id: 'f1', price: 80000, startsAt: now - hour, endsAt: now + hour, quota: 3, sold: 1, ...flash },
});

test('live inside the window with quota left', () => {
  assert.deepEqual(liveFlash(product(), now), { price: 80000, endsAtMs: now + hour, remaining: 2 });
  assert.equal(liveFlash(product({ sold: 3 }), now), null);
  assert.equal(liveFlash(product({ endsAt: now }), now), null);
  assert.equal(liveFlash(product({ price: 100000 }), now), null);
  assert.equal(effectivePrice({ price: 100000 }, now), 100000);
});

test('timestamps from Firestore and plain numbers both work', () => {
  assert.equal(toMs({ toMillis: () => 5 }), 5);
  assert.equal(toMs({ seconds: 2 }), 2000);
  assert.equal(liveFlash(product({ startsAt: { seconds: (now - hour) / 1000 }, endsAt: { toMillis: () => now + hour } }), now)?.price, 80000);
});

test('price tag strikes the higher of regular and compare-at', () => {
  assert.deepEqual(priceTag(product(), now), { price: 80000, strike: 120000, discountPct: 33, flash: { price: 80000, endsAtMs: now + hour, remaining: 2 } });
  assert.deepEqual(priceTag({ price: 100000 }, now), { price: 100000, strike: undefined, discountPct: null, flash: null });
});

test('owner form validation', () => {
  const ok = { price: 80000, startsAtMs: now, endsAtMs: now + hour, quota: 10 };
  assert.equal(validateFlashDraft(ok, 100000), null);
  assert.match(validateFlashDraft({ ...ok, price: 100000 }, 100000)!, /di bawah harga jual/);
  assert.match(validateFlashDraft({ ...ok, endsAtMs: now }, 100000)!, /setelah waktu mulai/);
  assert.match(validateFlashDraft({ ...ok, endsAtMs: now + 8 * 24 * hour }, 100000)!, /7 hari/);
  assert.match(validateFlashDraft({ ...ok, quota: 0 }, 100000)!, /Kuota/);
});
