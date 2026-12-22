import assert from 'node:assert/strict';
import test from 'node:test';
import { bestVoucher, checkoutHref } from '../lib/cart/bar';
import { calcShippingDiscount } from '../lib/vouchers/discount';
import type { Voucher } from '../lib/types/voucher';

const voucher = (code: string, extra: Partial<Voucher>): Voucher => ({
  code, discountType: 'fixed', discountValue: 0, minSpend: 0, isActive: true, expiresAt: 0, createdAt: 0, updatedAt: 0, ...extra,
});

test('the voucher that saves most on this subtotal is preselected', () => {
  const list = [
    voucher('TEN', { discountType: 'percentage', discountValue: 10, maxDiscount: 20000 }),
    voucher('FLAT', { discountValue: 15000, minSpend: 100000 }),
    voucher('BIG', { discountValue: 50000, minSpend: 500000 }),
  ];
  assert.equal(bestVoucher(list, () => 300000)?.code, 'TEN');
  assert.equal(bestVoucher(list, () => 120000)?.code, 'FLAT');
  assert.equal(bestVoucher(list, () => 0), null);
});

test('a shipping voucher lowers only the shipping cost', () => {
  const voucher = { code: 'ONGKIR', kind: 'shipping', discountType: 'percentage', discountValue: 100, maxDiscount: 10000, minSpend: 50000 } as Parameters<typeof calcShippingDiscount>[0];
  assert.equal(calcShippingDiscount(voucher, 60000, 15000), 10000);
  assert.equal(calcShippingDiscount(voucher, 60000, 8000), 8000);
  assert.equal(calcShippingDiscount(voucher, 40000, 15000), 0);
  // It never takes the goods voucher's place in the cart.
  assert.equal(bestVoucher([{ ...voucher, isActive: true, expiresAt: Number.MAX_SAFE_INTEGER } as never], () => 60000), null);
});

test('checkout link carries the voucher and points choice', () => {
  assert.equal(checkoutHref(null, false), '/checkout?mode=cart');
  assert.equal(checkoutHref('HEMAT 10', true), '/checkout?mode=cart&voucher=HEMAT+10&points=1');
});
