import assert from 'node:assert/strict';
import test from 'node:test';
import { lowestMarginPercent, voucherDiscount, voucherRisk, worstCase } from '../lib/seller/voucherMargin';

const gamis = { id: 'g', name: 'Gamis', price: 200_000, hpp: 150_000 }; // 25% margin
const kerudung = { id: 'k', name: 'Kerudung', price: 50_000, hpp: 20_000 }; // 60% margin

test('discount follows the checkout rules', () => {
  assert.equal(voucherDiscount({ discountType: 'percentage', discountValue: 30, minSpend: 0, maxDiscount: 40_000 }, 200_000), 40_000);
  assert.equal(voucherDiscount({ discountType: 'fixed', discountValue: 80_000, minSpend: 0 }, 50_000), 50_000);
});

test('percentage above the margin loses money', () => {
  const loss = worstCase({ discountType: 'percentage', discountValue: 30, minSpend: 0 }, gamis);
  assert.deepEqual(loss, { id: 'g', name: 'Gamis', units: 1, subtotal: 200_000, discount: 60_000, margin: 50_000, loss: 10_000 });
  assert.equal(worstCase({ discountType: 'percentage', discountValue: 25, minSpend: 0 }, gamis), null);
  // A cap below the margin of the smallest qualifying cart keeps it safe.
  assert.equal(worstCase({ discountType: 'percentage', discountValue: 50, minSpend: 0, maxDiscount: 50_000 }, gamis), null);
});

test('fixed discount uses the smallest cart that meets the minimum spend', () => {
  const terms = { discountType: 'fixed' as const, discountValue: 40_000, minSpend: 120_000 };
  assert.equal(worstCase(terms, gamis), null);
  // Three kerudung (150k) meet the minimum: margin 90k > 40k discount.
  assert.equal(worstCase(terms, kerudung), null);
  const loss = worstCase({ ...terms, discountValue: 100_000 }, kerudung);
  assert.equal(loss?.units, 3);
  assert.equal(loss?.loss, 10_000);
});

test('risk lists losses and products without cost price', () => {
  const risk = voucherRisk({ discountType: 'percentage', discountValue: 30, minSpend: 0 }, [gamis, kerudung, { id: 'x', name: 'Baru', price: 10_000, hpp: null }]);
  assert.deepEqual(risk.losses.map((l) => l.id), ['g']);
  assert.deepEqual(risk.missingCost, ['Baru']);
  assert.equal(lowestMarginPercent([gamis, kerudung]), 25);
  assert.equal(lowestMarginPercent([]), null);
});
