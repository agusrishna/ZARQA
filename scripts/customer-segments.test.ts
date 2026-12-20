import assert from 'node:assert/strict';
import test from 'node:test';
import { averageOrder, parseSegment, segmentCutoff, segmentOf } from '../lib/seller/customerSegments';

const now = Date.UTC(2026, 11, 20);
const day = 24 * 60 * 60 * 1000;

test('segments follow first, count and last payment', () => {
  assert.equal(segmentOf({ paidOrders: 1, firstPaidMs: now - 5 * day, lastPaidMs: now - 5 * day }, now), 'new');
  assert.equal(segmentOf({ paidOrders: 3, firstPaidMs: now - 10 * day, lastPaidMs: now - day }, now), 'loyal');
  assert.equal(segmentOf({ paidOrders: 5, firstPaidMs: now - 400 * day, lastPaidMs: now - 90 * day }, now), 'dormant');
  assert.equal(segmentOf({ paidOrders: 2, firstPaidMs: now - 60 * day, lastPaidMs: now - 20 * day }, now), 'regular');
  assert.equal(segmentOf({ paidOrders: 0 }, now), 'regular');
});

test('segment cutoffs match the segment rules', () => {
  assert.deepEqual(segmentCutoff('new', now), { field: 'firstPaidAt', op: '>', ms: now - 30 * day });
  assert.deepEqual(segmentCutoff('dormant', now), { field: 'lastPaidAt', op: '<=', ms: now - 90 * day });
  assert.equal(segmentCutoff('loyal', now), null);
});

test('parsing and averages', () => {
  assert.equal(parseSegment('loyal'), 'loyal');
  assert.equal(parseSegment('vip'), null);
  assert.equal(averageOrder(300000, 2), 150000);
  assert.equal(averageOrder(0, 0), 0);
});
