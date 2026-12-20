import assert from 'node:assert/strict';
import test from 'node:test';
import { bundleQuantitiesOf, bundleSavings, quantitiesOf, validBundle, validateBundleDraft } from '../lib/product/bundles';

const b = (id: string, productIds: string[], discountPerSet: number) => ({ id, title: id, productIds, discountPerSet });

// Same cases as functions/tests/test_bundles.py so both sides agree.
test('complete sets save per set', () => {
  assert.deepEqual(bundleSavings([b('x', ['A', 'B'], 10000)], { A: 3, B: 2 }), { total: 20000, applied: [{ id: 'x', title: 'x', sets: 2, saving: 20000 }] });
  assert.deepEqual(bundleSavings([b('x', ['A', 'B'], 10000)], { A: 3 }), { total: 0, applied: [] });
});

test('units count once, largest saving first, ties by id', () => {
  assert.deepEqual(bundleSavings([b('small', ['A', 'B'], 5000), b('big', ['A', 'C'], 15000)], { A: 1, B: 1, C: 1 }).applied.map((a) => a.id), ['big']);
  assert.deepEqual(bundleSavings([b('z', ['A', 'B'], 5000), b('a', ['A', 'C'], 5000)], { A: 1, B: 1, C: 1 }).applied.map((a) => a.id), ['a']);
});

test('only active well-formed bundles count', () => {
  const ok = { isActive: true, productIds: ['A', 'B'], discountPerSet: 1000, title: 'Paket' };
  assert.equal(validBundle('x', ok)?.discountPerSet, 1000);
  assert.equal(validBundle('x', { ...ok, isActive: false }), null);
  assert.equal(validBundle('x', { ...ok, productIds: ['A', 'A'] }), null);
  assert.equal(validBundle('x', { ...ok, discountPerSet: 0 }), null);
});

test('quantities and owner form checks', () => {
  assert.deepEqual(quantitiesOf([{ productId: 'A', quantity: 1 }, { productId: 'A', quantity: 2 }]), { A: 3 });
  const prices = { A: 100000, B: 50000 };
  assert.equal(validateBundleDraft({ title: 'Paket', productIds: ['A', 'B'], discountPerSet: 20000 }, prices), null);
  assert.match(validateBundleDraft({ title: 'Paket', productIds: ['A'], discountPerSet: 20000 }, prices)!, /2 sampai 4/);
  assert.match(validateBundleDraft({ title: 'Paket', productIds: ['A', 'B'], discountPerSet: 150000 }, prices)!, /lebih kecil/);
});

test('flash sale units do not count toward bundles', () => {
  const lines = [{ productId: 'a', quantity: 2, flashApplied: true }, { productId: 'a', quantity: 1 }, { productId: 'b', quantity: 1 }];
  assert.deepEqual(bundleQuantitiesOf(lines), { a: 1, b: 1 });
  assert.equal(bundleSavings([b('x', ['a', 'b'], 5000)], bundleQuantitiesOf([{ productId: 'a', quantity: 1, flashApplied: true }, { productId: 'b', quantity: 1 }])).total, 0);
});
