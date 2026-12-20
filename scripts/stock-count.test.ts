import assert from 'node:assert/strict';
import test from 'node:test';
import { previewCount } from '../lib/seller/stockCount';

const variants = [
  { sku: 'A', size: 'M', color: 'Hitam', stock: 10, reserved: 2 },
  { sku: 'B', size: 'L', color: 'Hitam', stock: 5, reserved: 0 },
  { sku: 'C', size: 'S', color: 'Navy', stock: 3, reserved: 3 },
];

test('counts only filled fields and lists the stock that changes', () => {
  const preview = previewCount(variants, { A: '8', B: '5', C: '' });
  assert.equal(preview.error, undefined);
  assert.deepEqual(preview.counts, [{ sku: 'A', counted: 8 }, { sku: 'B', counted: 5 }]);
  assert.deepEqual(preview.changes, [{ sku: 'A', before: 10, counted: 8, difference: -2 }]);
});

test('refuses counts below reserved units and non-integers', () => {
  assert.match(previewCount(variants, { A: '1' }).error ?? '', /sudah dipesan \(2\)/);
  for (const bad of ['-1', '2.5', 'abc', '100001']) {
    assert.match(previewCount(variants, { B: bad }).error ?? '', /angka bulat/);
  }
  assert.equal(previewCount(variants, { C: '3' }).error, undefined);
});

test('history CSV lists one row per changed SKU and defuses formulas', async () => {
  const { stockCountCsv, netDifference } = await import('../lib/seller/stockCount');
  const records = [
    { id: 'c1', productId: 'p1', productName: '=Gamis', createdAtSeconds: 1766300000, actorUid: 'wh-1', note: 'rak "B"', counted: 2,
      lines: [{ sku: 'A', before: 10, counted: 8, difference: -2 }, { sku: 'B', before: 5, counted: 6, difference: 1 }] },
    { id: 'c2', productId: 'p2', productName: 'Kerudung', actorUid: 'wh-1', note: '', counted: 1, lines: [] },
  ];
  assert.equal(netDifference(records[0]), -1);
  const rows = stockCountCsv(records).replace('\uFEFF', '').trim().split('\r\n');
  assert.equal(rows.length, 4);
  assert.match(rows[1], /"'=Gamis"/);
  assert.match(rows[1], /"rak ""B"""/);
  assert.match(rows[1], /"A",10,8,-2$/);
  assert.match(rows[3], /"Kerudung","wh-1","","",,,0$/);
});

test('suggests never-counted, stale, nearly-out and best-selling products first', async () => {
  const { countSuggestions } = await import('../lib/seller/stockCount');
  const now = 1_766_300_000;
  const day = 86400;
  const v = (stock: number, reserved = 0) => ({ stock, reserved });
  const list = countSuggestions([
    { id: 'fresh', name: 'Fresh', soldCount: 0, lastCountSeconds: now - 2 * day, variants: [v(10)] },
    { id: 'never', name: 'Never', soldCount: 0, variants: [v(10)] },
    { id: 'stale', name: 'Stale', soldCount: 0, lastCountSeconds: now - 45 * day, variants: [v(10)] },
    { id: 'low', name: 'Low', soldCount: 0, lastCountSeconds: now - 2 * day, variants: [v(4, 2)] },
    { id: 'empty', name: 'Empty', soldCount: 50, variants: [v(0)] },
  ], now);
  assert.deepEqual(list.map((p) => p.id), ['never', 'stale', 'low']);
  assert.deepEqual(list[1].reasons, ['Terakhir dihitung 45 hari lalu']);
});
