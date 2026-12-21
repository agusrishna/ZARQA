import assert from 'node:assert/strict';
import test from 'node:test';
import { ORDER_KINDS, UPDATE_TABS, isOrderNotice, noticeTime } from '../lib/notifications/inbox';

test('today shows the time, older days the date, in Jakarta time', () => {
  const now = new Date('2026-12-21T03:00:00Z'); // 10:00 WIB
  assert.equal(noticeTime(new Date('2026-12-20T18:30:00Z'), now), '01:30'); // 01:30 WIB today
  assert.equal(noticeTime(new Date('2026-12-19T10:46:00Z'), now), '19-12-2026 17:46');
});

test('every notice kind has exactly one home', () => {
  const update = new Set(UPDATE_TABS.find(tab => tab.id === 'top')!.kinds);
  for (const kind of ORDER_KINDS) assert.ok(isOrderNotice(kind) && !update.has(kind));
  for (const tab of UPDATE_TABS) for (const kind of tab.kinds) assert.ok(update.has(kind));
});
