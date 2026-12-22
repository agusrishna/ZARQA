import assert from 'node:assert/strict';
import test from 'node:test';
import { BUYER_MESSAGES_PER_HOUR, LIMIT_WINDOW_MS, decideBuyerMessage, formatRetry, remainingMessages } from '../lib/chat/messageLimit';

const start = Date.UTC(2026, 11, 20, 3, 0); // 10:00 WIB

test('the first message opens a window', () => {
  assert.deepEqual(decideBuyerMessage(null, start), { allowed: true, reset: true, count: 1 });
  assert.equal(remainingMessages(null, start), BUYER_MESSAGES_PER_HOUR);
});

test('counts within the window and blocks at the limit until it ends', () => {
  assert.deepEqual(decideBuyerMessage({ windowStartMs: start, count: 3 }, start + 60_000), { allowed: true, reset: false, count: 4 });
  const full = { windowStartMs: start, count: BUYER_MESSAGES_PER_HOUR };
  assert.deepEqual(decideBuyerMessage(full, start + LIMIT_WINDOW_MS - 1), { allowed: false, retryAtMs: start + LIMIT_WINDOW_MS });
  assert.equal(remainingMessages(full, start + 5), 0);
  assert.equal(remainingMessages({ windowStartMs: start, count: BUYER_MESSAGES_PER_HOUR - 3 }, start + 5), 3);
});

test('a new window starts once an hour has passed', () => {
  const full = { windowStartMs: start, count: BUYER_MESSAGES_PER_HOUR };
  assert.deepEqual(decideBuyerMessage(full, start + LIMIT_WINDOW_MS), { allowed: true, reset: true, count: 1 });
  assert.equal(remainingMessages(full, start + LIMIT_WINDOW_MS), BUYER_MESSAGES_PER_HOUR);
});

test('retry time reads in WIB', () => {
  assert.match(formatRetry(start + LIMIT_WINDOW_MS), /^11[.:]00 WIB$/);
});
