import assert from 'node:assert/strict';
import test from 'node:test';
import { bundleLinesOf, bundleSavings, validBundle, validateAddonDraft, validateBundleDraft, type AddonDeal, type SetBundle } from '../lib/product/bundles';

const b = (id: string, productIds: string[], discountPerSet: number) => ({ id, title: id, productIds, discountPerSet });
const q = (units: Record<string, number>) => Object.entries(units).map(([productId, quantity]) => ({ productId, sku: 'S', quantity, price: 50000 }));
const line = (productId: string, sku: string, quantity: number, price: number) => ({ productId, sku, quantity, price });

// Same cases as functions/tests/test_bundles.py so both sides agree.
test('complete sets save per set', () => {
  assert.deepEqual(bundleSavings([b('x', ['A', 'B'], 10000)], q({ A: 3, B: 2 })), { total: 20000, applied: [{ id: 'x', title: 'x', sets: 2, saving: 20000 }] });
  assert.deepEqual(bundleSavings([b('x', ['A', 'B'], 10000)], q({ A: 3 })), { total: 0, applied: [] });
});

test('units count once, largest saving first, ties by id', () => {
  assert.deepEqual(bundleSavings([b('small', ['A', 'B'], 5000), b('big', ['A', 'C'], 15000)], q({ A: 1, B: 1, C: 1 })).applied.map((a) => a.id), ['big']);
  assert.deepEqual(bundleSavings([b('z', ['A', 'B'], 5000), b('a', ['A', 'C'], 5000)], q({ A: 1, B: 1, C: 1 })).applied.map((a) => a.id), ['a']);
});

test('only active well-formed bundles count', () => {
  const ok = { isActive: true, productIds: ['A', 'B'], discountPerSet: 1000, title: 'Paket' };
  assert.equal((validBundle('x', ok) as SetBundle).discountPerSet, 1000);
  assert.equal(validBundle('x', { ...ok, isActive: false }), null);
  assert.equal(validBundle('x', { ...ok, productIds: ['A', 'A'] }), null);
  assert.equal(validBundle('x', { ...ok, discountPerSet: 0 }), null);
});

test('owner form checks', () => {
  const prices = { A: 100000, B: 50000 };
  assert.equal(validateBundleDraft({ title: 'Paket', productIds: ['A', 'B'], discountPerSet: 20000 }, prices), null);
  assert.match(validateBundleDraft({ title: 'Paket', productIds: ['A'], discountPerSet: 20000 }, prices)!, /2 sampai 4/);
  assert.match(validateBundleDraft({ title: 'Paket', productIds: ['A', 'B'], discountPerSet: 150000 }, prices)!, /lebih kecil/);
});

test('flash sale units do not count toward bundles', () => {
  assert.deepEqual(bundleLinesOf([{ ...line('a', 'S', 2, 1), flashApplied: true }, line('a', 'M', 1, 5)]), [line('a', 'M', 1, 5)]);
});

test('a set may count only some variants', () => {
  const deal = { ...b('x', ['A', 'B'], 10000), skus: { A: ['M'] } };
  assert.equal(bundleSavings([deal], [line('A', 'S', 2, 1), line('B', 'K', 2, 1)]).total, 0);
  assert.equal(bundleSavings([deal], [line('A', 'S', 2, 1), line('A', 'M', 1, 1), line('B', 'K', 2, 1)]).total, 10000);
});

const ADDON = { isActive: true, kind: 'addon', title: 'Kombo', productIds: ['A', 'B', 'C'], maxAddons: 2, addonPrices: { B: { K: 30000 }, C: { R: 10000 } } };

test('each main unit unlocks add-ons, largest saving first', () => {
  const deal = validBundle('k', ADDON)!;
  const lines = [line('A', 'S', 1, 100000), line('B', 'K', 1, 35000), line('C', 'R', 2, 25000)];
  assert.deepEqual(bundleSavings([deal], lines), { total: 30000, applied: [{ id: 'k', title: 'Kombo', sets: 2, saving: 30000 }] });
  assert.equal(bundleSavings([deal], lines.slice(1)).total, 0);
  assert.equal(bundleSavings([deal], [line('A', 'S', 1, 100000), line('B', 'X', 1, 35000)]).total, 0);
  assert.equal(bundleSavings([deal], [line('A', 'S', 1, 100000), line('B', 'K', 1, 30000)]).total, 0);
});

test('sets run before add-ons and units count once', () => {
  const result = bundleSavings([validBundle('k', ADDON)!, b('x', ['A', 'B'], 1000)], [line('A', 'S', 1, 100000), line('B', 'K', 1, 35000), line('C', 'R', 1, 25000)]);
  assert.equal(result.total, 1000);
  assert.deepEqual(result.applied.map((a) => a.id), ['x']);
});

test('malformed add-on deals are ignored and the form explains problems', () => {
  for (const bad of [{ maxAddons: 0 }, { maxAddons: 21 }, { addonPrices: {} }, { addonPrices: { A: { S: 1 } } }, { productIds: ['A'] }]) assert.equal(validBundle('k', { ...ADDON, ...bad }), null);
  const draft = validBundle('k', ADDON) as AddonDeal;
  const regular = { B: { K: 35000 }, C: { R: 25000 } };
  const names = { B: 'Kerudung', C: 'Bros' };
  assert.equal(validateAddonDraft(draft, regular, names), null);
  assert.match(validateAddonDraft({ ...draft, addonPrices: { B: { K: 35000 }, C: { R: 1 } } }, regular, names)!, /Kerudung harus di bawah/);
  assert.match(validateAddonDraft({ ...draft, addonPrices: { B: { K: 1 } } }, regular, names)!, /varian Bros/);
});
