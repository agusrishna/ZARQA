import assert from 'node:assert/strict';
import test from 'node:test';
import { durationText } from '../lib/shipping/durationText';

test('courier delivery times read in Indonesian', () => {
  assert.equal(durationText('1 - 1 days'), '1 hari');
  assert.equal(durationText('2 - 3 days'), '2 - 3 hari');
  assert.equal(durationText('1 - 3 hours'), '1 - 3 jam');
  assert.equal(durationText('1 - 12 days'), '1 - 12 hari');
  assert.equal(durationText('2-3 hari'), '2-3 hari');
});
