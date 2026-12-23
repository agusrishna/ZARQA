import assert from 'node:assert/strict';
import test from 'node:test';
import { feeForm, parseFees } from '../lib/seller/feeRates';
import { costTotal, entryTotals } from '../lib/seller/financeEntries';

test('fee rates keep percent in hundredths and drop empty types', () => {
  const form = feeForm({ qris: { flat: 0, percent: 70 }, bank_transfer: { flat: 4440, percent: 0 } });
  assert.equal(form.qris.percent, '0,7');
  assert.deepEqual(parseFees(form), { rates: { bank_transfer: { flat: 4440, percent: 0 }, qris: { flat: 0, percent: 70 } } });
  assert.ok('error' in parseFees({ ...form, qris: { flat: '', percent: '100' } }));
  assert.ok('error' in parseFees({ ...form, cod: { flat: '-5', percent: '' } }));
});

test('a Biteship top-up is not counted as a cost', () => {
  const entry = { id: 'a', date: '2026-12-01', orderId: '', note: '', voided: false };
  assert.equal(costTotal(entryTotals([{ ...entry, kind: 'topup', amount: 500000 }, { ...entry, id: 'b', kind: 'courier', amount: 15000 }])), 15000);
});
