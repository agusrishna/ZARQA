import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { cleanPoint, parsePoint } from '../lib/shipping/point';
import { ALL_SERVICES, activeCodGroups, activeServices, couriersOf, groupOf, switchService } from '../lib/shipping/services';

test('the list matches the server and the Firestore rules', () => {
  const ids = (text: string) => [...text.matchAll(/'([a-z]+:[a-z_]+)'/g)].map((m) => m[1]);
  const server = readFileSync('functions/services/shipping_settings.py', 'utf8');
  assert.deepEqual(ids(server.slice(server.indexOf('SERVICE_GROUPS = {'), server.indexOf('GROUP_OF ='))), ALL_SERVICES);
  assert.deepEqual(ids(readFileSync('firestore.rules', 'utf8')), ALL_SERVICES);
  assert.equal(new Set(ALL_SERVICES).size, ALL_SERVICES.length);
});

test('couriers saved before the per-service list keep their services, without instant ones', () => {
  assert.deepEqual(activeServices({ couriers: ['jne', 'anteraja'] }), ['jne:yes', 'anteraja:reg', 'jne:reg', 'jne:jtr']);
  assert.ok(activeServices(undefined).includes('jnt:ez'));
  assert.deepEqual(activeServices({ couriers: ['jne'], services: ['gojek:instant', 'x:y'] }), ['gojek:instant']);
  assert.deepEqual(activeCodGroups({}), ['nextday', 'regular', 'cargo']);
  assert.deepEqual(activeCodGroups({ codGroups: [] }), []);
});

test('one switch updates services and couriers, and the last one stays on', () => {
  const next = switchService({ services: ['jne:reg'] }, 'gojek:instant', true);
  assert.deepEqual(next, { services: ['gojek:instant', 'jne:reg'], couriers: ['jne', 'gojek'] });
  assert.equal(switchService({ services: ['jne:reg'] }, 'jne:reg', false), null);
  assert.deepEqual(couriersOf(['jne:reg', 'jne:yes']), ['jne']);
  assert.equal(groupOf('gojek', 'same_day')?.id, 'sameday');
  assert.equal(groupOf('jne', 'new'), undefined);
});

test('points are read from a map and kept inside Indonesia', () => {
  assert.deepEqual(parsePoint(' -6.2443, 106.7835 '), { latitude: -6.2443, longitude: 106.7835 });
  assert.equal(parsePoint('106.7835, -6.2443'), null);
  assert.equal(parsePoint('Bogor'), null);
  assert.equal(cleanPoint({ latitude: 51.5, longitude: 0 }), null);
  assert.equal(cleanPoint({}), null);
});
