import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_PERIOD_DAYS,
  formatPeriod,
  jakartaDate,
  parsePeriod,
  periodBounds,
  periodDayList,
  periodDays,
  presetPeriod,
} from '../lib/seller/financePeriod';

// 20 Dec 2026, 18:30 UTC = 21 Dec 2026, 01:30 in Jakarta.
const lateEvening = new Date('2026-12-20T18:30:00Z');
const params = (search: string) => new URLSearchParams(search);

test('days follow Jakarta, not UTC', () => {
  assert.equal(jakartaDate(lateEvening), '2026-12-21');
  const { start, end } = periodBounds({ from: '2026-12-21', to: '2026-12-21' });
  assert.equal(start.toISOString(), '2026-12-20T17:00:00.000Z');
  assert.equal(end.toISOString(), '2026-12-21T17:00:00.000Z');
});

test('presets', () => {
  assert.deepEqual(presetPeriod('today', lateEvening), { from: '2026-12-21', to: '2026-12-21' });
  assert.deepEqual(presetPeriod('7d', lateEvening), { from: '2026-12-15', to: '2026-12-21' });
  assert.deepEqual(presetPeriod('month', lateEvening), { from: '2026-12-01', to: '2026-12-21' });
  assert.deepEqual(presetPeriod('last_month', lateEvening), { from: '2026-11-01', to: '2026-11-30' });
  assert.deepEqual(presetPeriod('last_month', new Date('2027-01-05T00:00:00Z')), { from: '2026-12-01', to: '2026-12-31' });
});

test('custom periods are validated', () => {
  assert.deepEqual(parsePeriod(params('from=2026-12-01&to=2026-12-10'), lateEvening), { from: '2026-12-01', to: '2026-12-10' });
  for (const bad of ['from=2026-12-10&to=2026-12-01', 'from=2026-02-30&to=2026-03-01', 'from=x&to=y',
    'from=2026-12-01', 'from=2026-12-21&to=2026-12-22', 'from=2026-01-01&to=2026-12-01']) {
    assert.equal(parsePeriod(params(bad), lateEvening), null, bad);
  }
  assert.equal(periodDays({ from: '2026-09-20', to: '2026-12-21' }), MAX_PERIOD_DAYS + 1);
});

test('day list and labels', () => {
  assert.deepEqual(periodDayList({ from: '2026-12-30', to: '2027-01-01' }), ['2026-12-30', '2026-12-31', '2027-01-01']);
  assert.equal(formatPeriod({ from: '2026-12-01', to: '2026-12-01' }), '1 Des 2026');
  assert.equal(formatPeriod({ from: '2026-12-01', to: '2026-12-21' }), '1 Des 2026 – 21 Des 2026');
});
