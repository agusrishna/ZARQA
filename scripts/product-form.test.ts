import assert from 'node:assert/strict';
import test from 'node:test';
import { attributeRows, cleanAttributes } from '../lib/product/attributes';
import { preorderDays, shipWithinSeconds } from '../lib/product/preorder';
import { needsPreparationReview } from '../lib/seller/orderAttention';
import { orderNote } from '../lib/seller/orderTabs';
import { addCombinations, draftFrom, listingGaps, movePhoto, splitPrices, suggestSku } from '../lib/seller/productDraft';
import { bestSellers, flashState, productHint, selectProducts, tabOf } from '../lib/seller/productList';
import { reconcileVariants } from '../lib/seller/reconcileVariants';
import { validateProductForSale } from '../lib/seller/validateProduct';
import type { Order } from '../lib/types/order';
import type { Product } from '../lib/types/product';

const product = (over: Partial<Product> = {}): Product => ({
  id: 'p', name: 'ZARQA Luna Gamis', slug: 'luna', description: 'x'.repeat(120), sizeGuide: 'S', category: 'Gamis', price: 100, weight_grams: 700,
  variants: [
    { sku: 'A', color: 'Hitam', size: 'S', stock: 20, reserved: 1 },
    { sku: 'B', color: 'Hitam', size: 'L', stock: 20, reserved: 0, price: 120 },
  ],
  images: ['1', '2', '3'], attributes: { material: 'Sabrina' }, isActive: true, soldCount: 0, createdAt: 0, updatedAt: 0, ...over,
});

test('a draft round trip keeps prices; the lowest becomes the product price', () => {
  const draft = draftFrom(product());
  assert.deepEqual(draft.variants.map((v) => v.price), [100, 120]);
  assert.deepEqual(splitPrices(draft.variants), { price: 100, variants: product().variants });
  const cheaper = draft.variants.map((v) => (v.sku === 'B' ? { ...v, price: 90 } : v));
  const split = splitPrices(cheaper);
  assert.equal(split.price, 90);
  assert.deepEqual(split.variants.map((v) => v.price), [100, undefined]);
  assert.equal('isNew' in splitPrices([{ ...draft.variants[0], isNew: true }]).variants[0], false);
});

test('new colours and sizes make the missing pairs with unique SKUs', () => {
  const next = addCombinations(draftFrom(product()), ['Khaki'], ['S', 'L']);
  assert.deepEqual(next.slice(2).map((v) => [v.color, v.size, v.price, v.stock, v.isNew]), [['Khaki', 'S', 100, 0, true], ['Khaki', 'L', 120, 0, true]]);
  assert.equal(new Set(next.map((v) => v.sku)).size, 4);
  assert.equal(addCombinations(draftFrom(product()), ['Hitam'], ['S']).length, 2);
  assert.equal(suggestSku('ZARQA - Luna Gamis', 'Hitam', 'S (Non Hijab)', new Set(['LUNA-GAMIS-HITAM-S-NON-HIJAB'])), 'LUNA-GAMIS-HITAM-S-NON-HIJAB-2');
});

test('saving keeps or clears a size weight and refuses the same pair twice', () => {
  const initial = [{ ...product().variants[0], weight_grams: 900 }];
  assert.equal(reconcileVariants(initial, initial, initial)[0].weight_grams, 900);
  assert.equal('weight_grams' in reconcileVariants(initial, [{ ...initial[0], weight_grams: undefined }], initial)[0], false);
  const base = { name: 'a', category: 'b', price: 100, compareAtPrice: 0, weight: 1, variants: product().variants };
  assert.equal(validateProductForSale(base), null);
  assert.match(validateProductForSale({ ...base, variants: [base.variants[0], { ...base.variants[0], sku: 'C' }] }) ?? '', /dua kali/);
  assert.match(validateProductForSale({ ...base, minPerOrder: 5, maxPerOrder: 4 }) ?? '', /Minimal pembelian/);
  assert.match(validateProductForSale({ ...base, preorderDays: 2 }) ?? '', /Pre-Order/);
  assert.equal(validateProductForSale({ ...base, preorderDays: 14 }), null);
});

test('photos move within bounds', () => {
  assert.deepEqual(movePhoto(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(movePhoto(['a', 'b'], 0, -1), ['a', 'b']);
});

test('attributes drop unknown and empty fields', () => {
  assert.deepEqual(cleanAttributes({ material: ' Sabrina ', brand: '', other: 'x', fit: 3 }), { material: 'Sabrina' });
  assert.deepEqual(attributeRows({ material: 'Sabrina' }), [{ label: 'Bahan', value: 'Sabrina' }]);
  assert.deepEqual(listingGaps(product()), []);
});

test('a pre-order is late only after its own period', () => {
  assert.equal(preorderDays({ preorderDays: 7 }), 7);
  for (const bad of [2, 31, 7.5]) assert.equal(preorderDays({ preorderDays: bad }), 0);
  const day = 86_400;
  const order = { status: 'paid', payment: { status: 'paid', paid_at: 1_000_000 }, shipping: { status: 'pending' } } as unknown as Order;
  const pre = { ...order, preorder_days: 7 };
  assert.equal(shipWithinSeconds(order), day);
  assert.equal(needsPreparationReview(order, 1_000_000 + 2 * day), true);
  assert.equal(needsPreparationReview(pre, 1_000_000 + 2 * day), false);
  assert.equal(needsPreparationReview(pre, 1_000_000 + 7 * day), true);
  assert.equal(orderNote(pre, 1_000_000 + 2 * day).urgent, false);
  assert.match(orderNote(pre, 1_000_000 + 2 * day).text, /^Pre-Order\./);
});

test('tabs, chips, search and sort pick the right products', () => {
  const list = [product({ id: 'a' }), product({ id: 'b', name: 'Khimar', preorderDays: 7, soldCount: 9 }),
    product({ id: 'c', isActive: false }), product({ id: 'd', variants: [{ ...product().variants[0], stock: 1 }] })];
  assert.deepEqual(list.map(tabOf), ['live', 'live', 'inactive', 'sold_out']);
  const query = { tab: 'live', chip: null, sort: 'newest', category: '', search: '' } as const;
  const ids = (over: object) => selectProducts(list, { ...query, ...over }, 3, 0).map((p) => p.id);
  assert.deepEqual(ids({}), ['a', 'b']);
  assert.deepEqual(ids({ chip: 'preorder' }), ['b']);
  assert.deepEqual(ids({ search: 'gamis luna' }), ['a']);
  assert.deepEqual(ids({ sort: 'best' }), ['b', 'a']);
  assert.deepEqual(bestSellers(list), ['b']);
  assert.equal(productHint(list[3], [], 3, true)?.text, 'Stok habis');
  assert.equal(productHint(list[1], ['b'], 3, true)?.action, 'Buat flash sale');
  assert.equal(productHint(list[1], ['b'], 3, false), null);
  const flash = { id: 'x', price: 50, startsAt: 10, endsAt: 20, quota: 1, sold: 0 };
  assert.deepEqual([5, 15, 25].map((now) => flashState(product({ flashSale: flash }), now)), ['scheduled', 'live', null]);
});
