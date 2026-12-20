import assert from 'node:assert/strict';
import test from 'node:test';
import { Timestamp } from 'firebase/firestore';
import { toEpochSeconds } from '../lib/firestoreTime';

test('reads a Firestore Timestamp as written by Cloud Functions', () => {
  assert.equal(toEpochSeconds(Timestamp.fromMillis(1_797_750_000_000)), 1_797_750_000);
});

test('keeps epoch seconds from fixtures', () => {
  assert.equal(toEpochSeconds(1_797_750_000), 1_797_750_000);
});

test('rejects missing or unusable values', () => {
  for (const value of [undefined, null, 0, -5, Number.NaN, 'yesterday', {}, { seconds: '1' }]) {
    assert.equal(toEpochSeconds(value), undefined, String(value));
  }
});
