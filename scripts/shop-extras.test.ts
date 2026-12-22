import assert from 'node:assert/strict';
import test from 'node:test';
import { chatPhotoPath } from '../lib/chat/photo';
import { fitWithin } from '../lib/photos/prepare';
import { parsePayout, payoutTotals, type Payout, type PayoutForm } from '../lib/seller/payouts';
import { MAX_TOP_PICKS, movePickUp, parseTopPicks, togglePick } from '../lib/storefront/topPicks';

test('chat photos shrink to the longest edge and never grow', () => {
  assert.deepEqual(fitWithin(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(3000, 4000), { width: 1200, height: 1600 });
  assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(10000, 1), { width: 1600, height: 1 });
  assert.equal(chatPhotoPath('u1', 'o1', 'm1'), 'chat_photos/u1/o1/m1.jpg');
});

test('top picks ignore bad data, repeats and extra products', () => {
  assert.deepEqual(parseTopPicks(undefined), { title: 'Pilihan ZARQA', productIds: [] });
  const ids = Array.from({ length: 12 }, (_, i) => `p${i}`);
  assert.equal(parseTopPicks({ title: ' Favorit ', productIds: ['p0', ...ids] }).productIds.length, MAX_TOP_PICKS);
  assert.deepEqual(parseTopPicks({ title: ' Favorit ', productIds: ['a', 'a', 3, 'x/y', ''] }), { title: 'Favorit', productIds: ['a'] });
});

test('picks keep their order when added, removed and moved', () => {
  assert.deepEqual(togglePick(['a', 'b'], 'c'), ['a', 'b', 'c']);
  assert.deepEqual(togglePick(['a', 'b'], 'a'), ['b']);
  assert.deepEqual(movePickUp(['a', 'b', 'c'], 'c'), ['a', 'c', 'b']);
  assert.deepEqual(movePickUp(['a', 'b'], 'a'), ['a', 'b']);
  const full = Array.from({ length: MAX_TOP_PICKS }, (_, i) => `p${i}`);
  assert.equal(togglePick(full, 'new'), full);
});

const form: PayoutForm = { date: '2026-12-20', amount: '1.500.000', fee: '', reference: ' R-1 ', note: '' };

test('a payout reads rupiah and refuses unclear input', () => {
  assert.deepEqual(parsePayout(form, '2026-12-22'), { entry: { date: '2026-12-20', amount: 1500000, fee: 0, reference: 'R-1', note: '' } });
  assert.ok('entry' in parsePayout({ ...form, amount: 'Rp 2500', fee: '4.000' }, '2026-12-22'));
  for (const change of [{ amount: '0' }, { amount: '1,5 juta' }, { amount: '1.50' }, { amount: '-5' }, { fee: 'x' }, { reference: ' ' }, { date: '2026-12-23' }, { date: '' }]) {
    assert.ok('error' in parsePayout({ ...form, ...change }, '2026-12-22'), JSON.stringify(change));
  }
});

test('cancelled payouts do not count', () => {
  const row = (amount: number, voided: boolean): Payout => ({ id: 'x', date: '2026-12-20', amount, fee: 1000, reference: 'r', note: '', createdBy: 'u', voided });
  assert.deepEqual(payoutTotals([row(5000, false), row(9000, true), row(2000, false)]), { count: 2, amount: 7000, fee: 2000 });
});
