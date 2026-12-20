import assert from 'node:assert/strict';
import test from 'node:test';
import { validateProductForSale } from '../lib/seller/validateProduct';

const valid = {
  name: 'ZARQA Dress', category: 'Dress', price: 150000,
  compareAtPrice: 200000, weight: 400, baseHpp: 70000,
  variants: [{ sku: 'DRESS-S', size: 'S', color: 'Black', stock: 3, reserved: 0 }],
};

test('valid catalog product is publishable', () => {
  assert.equal(validateProductForSale(valid), null);
});

test('checkout-required price and weight must be positive integers', () => {
  for (const price of [0, -1, 1.5, Number.NaN]) {
    assert.match(validateProductForSale({ ...valid, price }) ?? '', /Harga jual/);
  }
  for (const weight of [0, -1, 1.5]) {
    assert.match(validateProductForSale({ ...valid, weight }) ?? '', /Berat/);
  }
});

test('product needs category and distinct complete variants', () => {
  assert.match(validateProductForSale({ ...valid, category: ' ' }) ?? '', /kategori/);
  assert.match(validateProductForSale({ ...valid, variants: [valid.variants[0], valid.variants[0]] }) ?? '', /SKU unik/);
  assert.match(validateProductForSale({ ...valid, variants: [{ ...valid.variants[0], size: '' }] }) ?? '', /ukuran/);
});

test('price comparison and stock cannot mislead or oversell', () => {
  assert.match(validateProductForSale({ ...valid, compareAtPrice: 150000 }) ?? '', /Harga coret/);
  assert.match(validateProductForSale({ ...valid, variants: [{ ...valid.variants[0], stock: -1 }] }) ?? '', /Stok/);
});

test('purchase limit is a whole number from 1 to 99 or absent', () => {
  assert.equal(validateProductForSale({ ...valid, maxPerOrder: 2 }), null);
  assert.equal(validateProductForSale({ ...valid, maxPerBuyer: 5 }), null);
  for (const maxPerBuyer of [0, 100, 1.5]) {
    assert.match(validateProductForSale({ ...valid, maxPerBuyer }) ?? '', /per pembeli/);
  }
  for (const maxPerOrder of [0, 100, 1.5]) {
    assert.match(validateProductForSale({ ...valid, maxPerOrder }) ?? '', /Batas beli/);
  }
});
