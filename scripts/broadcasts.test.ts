import assert from 'node:assert/strict';
import test from 'node:test';
import { BROADCAST_GAP_MS, nextAllowedAt, validateBroadcast } from '../lib/content/broadcasts';

test('broadcast validation', () => {
  const ok = { title: 'Koleksi baru', body: 'Lihat koleksi Ramadan.', link: '/kategori' };
  assert.equal(validateBroadcast(ok), null);
  assert.equal(validateBroadcast({ ...ok, link: '' }), null);
  assert.match(validateBroadcast({ ...ok, title: ' ' })!, /judul/);
  assert.match(validateBroadcast({ ...ok, body: 'x'.repeat(301) })!, /pesan/);
  assert.match(validateBroadcast({ ...ok, link: 'https://evil.example' })!, /halaman ZARQA/);
  assert.match(validateBroadcast({ ...ok, link: '//evil.example' })!, /halaman ZARQA/);
  assert.match(validateBroadcast({ ...ok, link: '//evil' })!, /halaman ZARQA/);
  assert.equal(validateBroadcast({ ...ok, link: '/' }), null);
});

test('gap between broadcasts', () => {
  assert.equal(nextAllowedAt(null), 0);
  assert.equal(nextAllowedAt(1000), 1000 + BROADCAST_GAP_MS);
});
