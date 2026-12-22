import assert from 'node:assert/strict';
import test from 'node:test';
import { financeCsv, financeCsvName, orderUnits, wibTimestamp } from '../lib/seller/financeCsv';

const HEADER = 'order_id,paid_at_wib,status,voucher_code,courier,units,subtotal,discount,bundle_discount,points_discount,shipping_fee,total,shipping_discount,shipping_voucher_code,payment_method,cod_fee';
const row = { orderId: 'FIN-2', paidAtSeconds: Date.parse('2026-12-19T16:59:00Z') / 1000, status: 'shipped',
  voucherCode: 'HEMAT20', courier: 'jne reg', units: 3,
  subtotal: 100000, discount: 20000, bundleDiscount: 5000, pointsDiscount: 2000, shippingFee: 10000, total: 83000 };

test('writes a header and plain rupiah amounts with Jakarta time', () => {
  const lines = financeCsv([row]).replace(/^\uFEFF/, '').split('\r\n');
  assert.equal(lines[0], HEADER);
  assert.equal(lines[1], '"FIN-2","2026-12-19 23:59:00","shipped","HEMAT20","jne reg",3,100000,20000,5000,2000,10000,83000,0,"","",0');
  assert.equal(lines[2], '');
});

test('amounts reconcile: subtotal minus every discount plus shipping is the total', () => {
  assert.equal(row.subtotal - row.discount - row.bundleDiscount - row.pointsDiscount + row.shippingFee, row.total);
});

test('starts with a BOM and handles an empty export', () => {
  assert.equal(financeCsv([]), `\uFEFF${HEADER}\r\n`);
});

test('leaves optional cells empty and defuses formulas and quotes', () => {
  const line = financeCsv([{ ...row, orderId: '=HYPERLINK("x")', status: '+1', paidAtSeconds: undefined, discount: 1.5,
    voucherCode: undefined, courier: '@cmd' }]).split('\r\n')[1];
  assert.equal(line, '"\'=HYPERLINK(""x"")","","\'+1","","\'@cmd",3,100000,0,5000,2000,10000,83000,0,"","",0');
});

test('counts units across lines and ignores malformed quantities', () => {
  assert.equal(orderUnits([{ quantity: 2 }, { quantity: 1 }]), 3);
  assert.equal(orderUnits([{ quantity: -1 }, { quantity: 1.5 }, { quantity: '2' }, {}]), 0);
  assert.equal(orderUnits(undefined), 0);
});

test('names the file after the period', () => {
  assert.equal(financeCsvName({ from: '2026-12-01', to: '2026-12-21' }), 'zarqa-keuangan-2026-12-01_2026-12-21.csv');
  assert.equal(wibTimestamp(Date.parse('2026-12-19T17:01:00Z') / 1000), '2026-12-20 00:01:00');
});
