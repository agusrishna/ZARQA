import assert from 'node:assert/strict';
import test from 'node:test';
import { refundEstimate, returnDeadline } from '../lib/returns/claim';
import { cleanReturnSettings, RETURN_DEFAULTS, validReturnSettings } from '../lib/returns/settings';
import type { Order } from '../lib/types/order';

const order = {
  items: [{ quantity: 2, price_at_purchase: 100000 }, { quantity: 1, price_at_purchase: 50000 }],
  financials: { subtotal: 250000, discount: 50000, shipping_fee: 10000, total: 210000 },
  shipping: { history: [{ status: 'in_transit', provider_status: '', at: 5 }, { status: 'delivered', provider_status: '', at: 100 }] },
} as unknown as Order;
const every = [{ index: 0, quantity: 2 }, { index: 1, quantity: 1 }];

// Same numbers as test_amount_follows_items_discounts_and_fault in functions/tests/test_refunds.py.
test('the estimate a buyer sees equals what the server approves', () => {
  assert.equal(refundEstimate(order, every, 'changed_mind'), 200000);
  assert.equal(refundEstimate(order, every, 'damaged'), 210000);
  assert.equal(refundEstimate(order, [every[1]], 'damaged'), 40000);
  assert.equal(refundEstimate(order, [{ index: 0, quantity: 1 }], 'size'), 80000);
  assert.equal(refundEstimate(order, [], 'size'), 0);
});

test('the return deadline counts from arrival and stays open when that is unknown', () => {
  assert.equal(returnDeadline(order, 7), 100 + 7 * 86400);
  assert.equal(returnDeadline({ shipping: { ...order.shipping, delivered_at: 200 } }, 1), 200 + 86400);
  assert.equal(returnDeadline({ shipping: { ...order.shipping, history: undefined } }, 7), undefined);
});

test('return settings fall back to safe values', () => {
  assert.deepEqual(cleanReturnSettings({ days: 99, autoApproveDays: '1', autoRefund: 'no' }), RETURN_DEFAULTS);
  assert.deepEqual(cleanReturnSettings({ days: 14, autoApproveDays: 0, autoRefund: false }), { days: 14, autoApproveDays: 0, autoRefund: false });
  assert.equal(validReturnSettings({ ...RETURN_DEFAULTS, days: 0 }), false);
});
