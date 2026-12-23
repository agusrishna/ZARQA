import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order } from '../lib/types/order';
import { balancePeriod, balanceRows, cleanBalanceStart, parseBalanceStart, shopBalance } from '../lib/seller/shopBalance';

const order = (id: string, status: string, total: number, extra: object = {}) => ({
  id, status, financials: { total }, payment: { method: 'midtrans', status: 'paid', paid_at: { seconds: 1_800_000_000 } }, ...extra,
}) as unknown as Order;
const payout = (id: string, amount: number, fee: number, voided = false) => ({ id, date: '2027-01-20', amount, fee, reference: id, note: '', createdBy: 'u', voided });

test('the balance follows orders, refunds, fees and payouts', () => {
  const orders = [
    order('A', 'completed', 100_000), order('B', 'shipped', 50_000), order('C', 'cancelled', 30_000),
    // Paid back from the shop's own bank account, so Midtrans still pays this order out.
    order('D', 'cancelled', 20_000, { refund: { method: 'transfer', sent_at: 1_800_000_500 } }),
  ];
  const entry = { date: '2027-01-20', orderId: 'A', note: '', voided: false };
  const rows = balanceRows(orders, [
    { ...entry, id: 'refund-A', kind: 'refund', amount: 10_000, method: 'midtrans' },
    { ...entry, id: 'refund-X', kind: 'refund', amount: 9_000, method: 'transfer' },
    { ...entry, id: 'm', kind: 'refund', amount: 7_000 },
    { ...entry, id: 'f', kind: 'gateway_fee', amount: 1_000 },
    { ...entry, id: 'c', kind: 'courier', amount: 5_000 },
    { ...entry, id: 'v', kind: 'gateway_fee', amount: 8_000, voided: true },
  ], [payout('P1', 60_000, 500), payout('P2', 90_000, 0, true)]);
  const balance = shopBalance({ date: '2027-01-01', amount: 5_000 }, rows, orders);
  assert.deepEqual(balance, { total: 5_000 + 200_000 - 40_000 - 1_500 - 60_000, sales: 200_000, returned: -40_000, fees: -1_500, paidOut: -60_000, topups: 0, open: 50_000 });
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
  assert.ok(rows.every((row, i) => i === 0 || rows[i - 1].at >= row.at));
});

test('the start is a finished day and a whole amount', () => {
  assert.deepEqual(parseBalanceStart({ date: '2026-12-21', amount: '1.500.000' }, '2026-12-22'), { start: { date: '2026-12-21', amount: 1_500_000 } });
  assert.deepEqual(parseBalanceStart({ date: '2026-12-21', amount: '0' }, '2026-12-22'), { start: { date: '2026-12-21', amount: 0 } });
  assert.ok('error' in parseBalanceStart({ date: '2026-12-22', amount: '0' }, '2026-12-22'));
  assert.ok('error' in parseBalanceStart({ date: '2026-12-21', amount: '' }, '2026-12-22'));
  assert.equal(cleanBalanceStart({ date: '2026-12-21', amount: -1 }), null);
  assert.equal(cleanBalanceStart(undefined), null);
});

test('counting starts the day after, for as long as one report can read', () => {
  assert.deepEqual(balancePeriod({ date: '2026-12-21', amount: 0 }, '2026-12-22'), { from: '2026-12-22', to: '2026-12-22' });
  assert.equal(balancePeriod({ date: '2026-08-01', amount: 0 }, '2026-12-22'), null);
});
