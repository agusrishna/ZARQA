import assert from 'node:assert/strict';
import test from 'node:test';
import { bundleBelowCost, flashBelowCost } from '../lib/product/margin';

test('warns when a flash price is under the recorded cost', () => {
  assert.match(flashBelowCost(80000, 90000) ?? '', /rugi/);
  assert.equal(flashBelowCost(90000, 90000), null);
  assert.equal(flashBelowCost(80000, 0), null);
  assert.equal(flashBelowCost(0, 90000), null);
});

test('warns when a bundle saving takes the set under its cost', () => {
  const prices = { a: 100000, b: 50000 };
  const result = bundleBelowCost(['a', 'b'], prices, { a: 80000, b: 40000 }, 40000);
  assert.equal(result?.loss, 10000);
  assert.match(result?.text ?? '', /rugi/);
  assert.equal(bundleBelowCost(['a', 'b'], prices, { a: 80000, b: 40000 }, 30000)?.text, null);
  assert.deepEqual(bundleBelowCost(['a', 'b'], prices, { a: 80000 }, 10000)?.missing, ['b']);
  assert.equal(bundleBelowCost(['a'], prices, {}, 10000), null);
});
