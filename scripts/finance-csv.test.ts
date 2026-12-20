import assert from 'node:assert/strict';
import test from 'node:test';
import { financeCsv, financeCsvName, wibTimestamp } from '../lib/seller/financeCsv';

const row = { orderId: 'FIN-2', paidAtSeconds: Date.parse('2026-12-19T16:59:00Z') / 1000, status: 'shipped',
  subtotal: 100000, discount: 20000, shippingFee: 10000, total: 90000 };

test('writes a header and plain rupiah amounts with Jakarta time', () => {
  const lines = financeCsv([row]).replace(/^\uFEFF/, '').split('\r\n');
  assert.equal(lines[0], 'order_id,paid_at_wib,status,subtotal,discount,shipping_fee,total');
  assert.equal(lines[1], '"FIN-2","2026-12-19 23:59:00","shipped",100000,20000,10000,90000');
  assert.equal(lines[2], '');
});

test('starts with a BOM and handles an empty export', () => {
  assert.equal(financeCsv([]), '\uFEFForder_id,paid_at_wib,status,subtotal,discount,shipping_fee,total\r\n');
});

test('defuses formulas and quotes', () => {
  const line = financeCsv([{ ...row, orderId: '=HYPERLINK("x")', status: '+1', paidAtSeconds: undefined, discount: 1.5 }])
    .split('\r\n')[1];
  assert.equal(line, '"\'=HYPERLINK(""x"")","","\'+1",100000,0,10000,90000');
});

test('names the file after the period', () => {
  assert.equal(financeCsvName({ from: '2026-12-01', to: '2026-12-21' }), 'zarqa-keuangan-2026-12-01_2026-12-21.csv');
  assert.equal(wibTimestamp(Date.parse('2026-12-19T17:01:00Z') / 1000), '2026-12-20 00:01:00');
});
