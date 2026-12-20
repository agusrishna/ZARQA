import assert from 'node:assert/strict';
import test from 'node:test';
import { storedTouch, touchFrom, TOUCH_MAX_AGE_MS } from '../lib/analytics/attribution';
import { lastUtcDates, mergeCells, totalsOf } from '../lib/seller/attribution';

const NOW = Date.UTC(2026, 11, 20, 5);

test('touch comes from utm or an outside referrer only', () => {
  assert.deepEqual(touchFrom('https://l.instagram.com/x', '?utm_source=ig&utm_campaign=Lebaran', 'zarqa.id', NOW),
    { referrer: 'l.instagram.com', utmSource: 'ig', utmMedium: '', utmCampaign: 'Lebaran', at: NOW });
  assert.equal(touchFrom('https://zarqa.id/kategori', '', 'zarqa.id', NOW), null);
  assert.equal(touchFrom('', '', 'zarqa.id', NOW), null);
});

test('stored touch expires after 30 days and survives junk', () => {
  const raw = JSON.stringify({ referrer: 'google.com', utmSource: '', utmMedium: '', utmCampaign: '', at: NOW - 1000 });
  assert.equal(storedTouch(raw, NOW)?.referrer, 'google.com');
  assert.equal(storedTouch(raw, NOW + TOUCH_MAX_AGE_MS), null);
  assert.equal(storedTouch('{bad', NOW), null);
  assert.equal(storedTouch(null, NOW), null);
});

test('report merges days', () => {
  const days = [
    { orders: 2, revenue: 300, channels: { social: { orders: 1, revenue: 200 }, direct: { orders: 1, revenue: 100 } } },
    { orders: 1, revenue: 50, channels: { direct: { orders: 1, revenue: 50 }, bad: { orders: 'x' } } },
    undefined,
  ];
  assert.deepEqual(mergeCells(days, 'channels'), [{ key: 'social', orders: 1, revenue: 200 }, { key: 'direct', orders: 2, revenue: 150 }]);
  assert.deepEqual(totalsOf(days), { orders: 3, revenue: 350 });
  assert.deepEqual(lastUtcDates(2, NOW), ['2026-12-19', '2026-12-20']);
});
