import assert from 'node:assert/strict';
import test from 'node:test';
import { orderIncome, type RecordedEntry } from '../lib/seller/orderIncome';
import { sizeNote } from '../lib/product/sizeNote';
import { cleanColorImages } from '../lib/product/colorImages';

const order = { financials: { subtotal: 100_000, shipping_fee: 12_000, total: 112_000 } };
const entry = (kind: RecordedEntry['kind'], amount: number, voided = false): RecordedEntry =>
  ({ kind, amount, date: '2026-12-23', orderId: 'A', note: '', ...(voided ? { voidedAt: 1 } : {}) });

test('order income takes off only what is recorded, and voided costs do not count', () => {
  assert.deepEqual(orderIncome(order, []), { courier: null, gatewayFee: null, income: 112_000, adjustment: 0, final: 112_000 });
  assert.deepEqual(orderIncome(order, [entry('courier', 11_000), entry('courier', 9_000, true), entry('gateway_fee', 4_000), entry('refund', 50_000), entry('topup', 1)]),
    { courier: 11_000, gatewayFee: 4_000, income: 97_000, adjustment: -50_000, final: 47_000 });
});

test('the size note is the guide line of that size only', () => {
  const guide = 'XL: Lingkar dada 110 cm\nXXL = Lingkar dada 116 cm\nBahan adem';
  assert.equal(sizeNote(guide, 'XL'), 'Lingkar dada 110 cm');
  assert.equal(sizeNote(guide, 'xxl'), 'Lingkar dada 116 cm');
  assert.equal(sizeNote(guide, 'M'), null);
  assert.equal(sizeNote(undefined, 'M'), null);
});

test('colour photos keep only addresses of colours that exist', () => {
  assert.deepEqual(cleanColorImages({ Hitam: 'a', Putih: '', Lama: 'b' }, ['Hitam', 'Putih']), { Hitam: 'a' });
  assert.equal(cleanColorImages({}, []), undefined);
  assert.equal(cleanColorImages('x'), undefined);
});
