import assert from 'node:assert/strict';
import test from 'node:test';
import { orderedCouriers, validateShippingSettings } from '../lib/seller/shippingSettings';

const ok = { originName: 'Gudang ZARQA', originPhone: '0812-3456-789', originAddress: 'Jl. Mawar 1', originAreaId: 'IDNP6', originAreaLabel: 'Bogor', couriers: ['jne'] };

test('valid settings pass and each field is checked', () => {
  assert.equal(validateShippingSettings(ok), null);
  assert.match(validateShippingSettings({ ...ok, originName: ' ' })!, /nama kontak/);
  assert.match(validateShippingSettings({ ...ok, originPhone: 'abc' })!, /telepon/);
  assert.match(validateShippingSettings({ ...ok, originAreaId: '' })!, /area gudang/);
  assert.match(validateShippingSettings({ ...ok, couriers: [] })!, /satu kurir/);
  assert.match(validateShippingSettings({ ...ok, couriers: ['ups'] })!, /tidak dikenal/);
});

test('couriers keep the list order', () => {
  assert.deepEqual(orderedCouriers(['sicepat', 'jne', 'x']), ['jne', 'sicepat']);
});
