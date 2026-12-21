import assert from 'node:assert/strict';
import test from 'node:test';
import { clockLabel, dayLabel, daySeparators, productIds, productShareText, seenByStaff } from '../lib/chat/room';

const NOW = Date.parse('2026-12-21T03:00:00Z'); // 10:00 WIB

test('days read like Shopee, in Jakarta time', () => {
  assert.equal(dayLabel(Date.parse('2026-12-20T18:00:00Z'), NOW), 'Hari ini'); // 01:00 WIB
  assert.equal(dayLabel(Date.parse('2026-12-20T03:00:00Z'), NOW), 'Kemarin');
  assert.equal(dayLabel(Date.parse('2026-12-01T03:00:00Z'), NOW), '01 Des');
  assert.equal(dayLabel(Date.parse('2025-12-01T03:00:00Z'), NOW), '01 Des 2025');
  assert.equal(clockLabel(Date.parse('2026-12-21T08:10:00Z')), '15:10');
});

test('a separator opens each new day', () => {
  const t = [Date.parse('2026-12-01T03:00:00Z'), Date.parse('2026-12-01T04:00:00Z'), Date.parse('2026-12-21T03:00:00Z')];
  assert.deepEqual(daySeparators(t), [true, false, true]);
});

test('buyer messages before a staff reply count as seen', () => {
  const seen = seenByStaff([{ sender: 'buyer', at: 1 }, { sender: 'staff', at: 2 }, { sender: 'buyer', at: 3 }]);
  assert.deepEqual(seen, [true, false, false]);
});

test('shared products are found in message text', () => {
  const text = productShareText('Gamis Luna', 'https://store-zarqa.web.app', 'abc_123');
  assert.deepEqual(productIds(text), ['abc_123']);
  assert.deepEqual(productIds('lihat /product/x/../y dan /product/'), ['x']);
});
