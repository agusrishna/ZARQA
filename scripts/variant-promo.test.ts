import assert from 'node:assert/strict';
import test from 'node:test';
import type { Product } from '../lib/types/product';
import { checkPromo, fillRows, promoGroups, promoMaps, promoRows, promoTaken } from '../lib/seller/variantPromo';

const now = Date.UTC(2026, 11, 23);
const day = 86_400_000;
const product = (id: string, extra: object = {}) => ({
  id, name: id, price: 100000,
  variants: [{ sku: 'M', size: 'M', color: 'Hitam', stock: 5, reserved: 1 }, { sku: 'XL', size: 'XL', color: 'Putih', stock: 0, reserved: 0, price: 130000 }],
  ...extra,
}) as unknown as Product;
const form = { name: 'Diskon', startsAtMs: now, endsAtMs: now + day };
const names = { a: 'Gamis' };

test('rows start from stock and the normal price of each variant', () => {
  const [m, xl] = promoRows(product('a'), 'flash');
  assert.deepEqual([m.regular, m.stock, m.quota, m.on], [100000, 4, 4, true]);
  assert.deepEqual([xl.label, xl.regular, xl.quota], ['Putih, XL', 130000, NaN]);
});

test('bulk fill leaves switched-off variants alone and rounds down', () => {
  const rows = promoRows(product('a', { price: 99900 }), 'flash').map((row) => ({ ...row, on: row.sku === 'M' }));
  const [m, xl] = fillRows(rows, 15, 3);
  assert.deepEqual([m.price, m.quota], [84900, 3]);
  assert.ok(Number.isNaN(xl.price));
});

test('only variants that take part are stored', () => {
  const rows = fillRows(promoRows(product('a'), 'flash').map((row) => ({ ...row, on: row.sku === 'M' })), 20, 2);
  assert.deepEqual(promoMaps(rows), { prices: { M: 80000 }, quotas: { M: 2 }, lowest: 80000, total: 2 });
});

test('the form explains what to fix', () => {
  const rows = fillRows(promoRows(product('a'), 'flash'), 20, 2);
  const check = (list: typeof rows, extra = {}) => checkPromo('flash', { ...form, ...extra }, { a: list }, names);
  assert.equal(check(rows), null);
  assert.match(check(rows, { endsAtMs: now })!, /setelah waktu mulai/);
  assert.match(check(rows, { endsAtMs: now + 8 * day })!, /7 hari/);
  assert.match(check(rows.map((r) => ({ ...r, on: false })))!, /paling sedikit satu varian Gamis/);
  assert.match(check(rows.map((r) => ({ ...r, price: r.regular })))!, /Gamis \(Hitam, M\) harus di bawah/);
  assert.match(check(rows.map((r) => ({ ...r, quota: NaN })))!, /Isi kuota/);
  assert.match(check(rows.map((r) => ({ ...r, sold: 3 })))!, /di bawah 3/);
  assert.equal(checkPromo('discount', form, { a: rows }, names), null);
  assert.match(checkPromo('discount', { ...form, name: ' ' }, { a: rows }, names)!, /nama diskon/);
  assert.match(checkPromo('flash', form, {}, names)!, /satu produk/);
});

test('an older sale opens per variant and running ones come first', () => {
  const flash = (id: string, from: number, to: number) => ({ flashSale: { id, price: 80000, startsAt: from, endsAt: to, quota: 9, sold: 7 } });
  assert.deepEqual(promoRows(product('a', flash('f', now, now + day)), 'flash', true).map((r) => [r.price, r.quota]), [[80000, 2], [80000, NaN]]);
  const list = [product('a', flash('old', now - 2 * day, now - day)), product('b', flash('next', now + day, now + 2 * day)), product('c', flash('live', now - day, now + day)), product('d', flash('live', now - day, now + day))];
  assert.deepEqual(promoGroups(list, 'flash', now).map((g) => [g.id, g.state, g.products.length]), [['live', 'live', 2], ['next', 'scheduled', 1], ['old', 'ended', 1]]);
  assert.equal(promoTaken(list[0], 'flash', null, now), false);
  assert.equal(promoTaken(list[2], 'flash', null, now), true);
  assert.equal(promoTaken(list[2], 'flash', 'live', now), false);
});
