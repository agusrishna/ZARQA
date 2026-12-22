import assert from 'node:assert/strict';
import test from 'node:test';
import { basePrice, effectivePrice, liveFlash, livePromo, payRange, priceTag, toMs } from '../lib/product/flashSale';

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

const variants = ['S', 'M', 'XL'].map((sku) => ({ sku, size: sku, color: 'Hitam', stock: 5, reserved: 0, ...(sku === 'XL' ? { price: 130000 } : {}) }));
const perVariant = {
  price: 100000, variants,
  flashSale: { id: 'f1', price: 70000, startsAt: now - hour, endsAt: now + hour, quota: 5, sold: 1, variantPrices: { M: 70000, XL: 110000 }, variantQuotas: { M: 2, XL: 3 }, variantSold: { M: 1 } },
  promo: { id: 'pd1', name: 'Diskon', startsAt: now - hour, endsAt: now + hour, prices: { S: 90000, M: 95000 } },
};
const [s, m, xl] = variants;

test('each variant has its own flash price, quota and discount', () => {
  assert.deepEqual(liveFlash(perVariant, now, m), { price: 70000, endsAtMs: now + hour, remaining: 1 });
  assert.equal(liveFlash(perVariant, now, s), null);
  assert.equal(livePromo(perVariant, now, s)?.price, 90000);
  assert.deepEqual([s, m, xl].map((v) => effectivePrice(perVariant, now, v)), [90000, 70000, 110000]);
  assert.deepEqual([s, m, xl].map((v) => basePrice(perVariant, now, v)), [90000, 95000, 130000]);
  const soldOut = { ...perVariant, flashSale: { ...perVariant.flashSale, variantSold: { M: 2 } } };
  assert.equal(effectivePrice(soldOut, now, m), 95000);
});

test('without a variant the tag shows the cheapest one', () => {
  assert.deepEqual(payRange(perVariant, now), { min: 70000, max: 110000 });
  assert.deepEqual(priceTag(perVariant, now), { price: 70000, strike: 100000, discountPct: 30, flash: { price: 70000, endsAtMs: now + hour, remaining: 1 } });
  assert.deepEqual(priceTag(perVariant, now, xl).strike, 130000);
  assert.equal(liveFlash(perVariant, now)?.remaining, 4);
});
