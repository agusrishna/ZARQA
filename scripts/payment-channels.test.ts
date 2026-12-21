import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PAYMENT_CHANNELS, formatCountdown, lastPaymentChannel, paymentChannel, paymentSteps, rememberPaymentChannel, secondsLeft,
} from '../lib/payment/channels';
import { cheapestCourier } from '../lib/shipping/cheapest';
import type { CourierOption } from '../lib/functions/callable';

test('every channel has a unique id the server knows', () => {
  const ids = PAYMENT_CHANNELS.map(channel => channel.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, ['bca_va', 'bni_va', 'bri_va', 'mandiri_bill', 'permata_va', 'qris', 'gopay',
    'shopeepay', 'credit_card', 'indomaret', 'alfamart']);
  assert.equal(paymentChannel('bitcoin'), null);
});

test('the last channel is remembered and unknown values are ignored', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.equal(lastPaymentChannel(storage), null);
  rememberPaymentChannel(storage, 'bni_va');
  assert.equal(lastPaymentChannel(storage), 'bni_va');
  store.set('zarqa:last-payment-channel', 'evil');
  assert.equal(lastPaymentChannel(storage), null);
  assert.equal(lastPaymentChannel({ getItem: () => { throw new Error('blocked'); } }), null);
});

test('countdown reads Midtrans Jakarta time and epoch seconds', () => {
  const now = Date.parse('2026-12-21T10:00:00Z');
  assert.equal(secondsLeft('2026-12-21 17:00:30', now), 30);
  assert.equal(secondsLeft(now / 1000 + 90, now), 90);
  assert.equal(secondsLeft('2026-12-21 16:00:00', now), 0);
  assert.equal(secondsLeft('nonsense', now), null);
  assert.equal(formatCountdown(3725), '01:02:05');
});

test('steps follow the kind of payment code', () => {
  assert.match(paymentSteps({ va_number: '123', bank: 'bca' })[0], /ATM BCA/);
  assert.match(paymentSteps({ bill_key: '1' }).join(' '), /Kode Perusahaan/);
  assert.match(paymentSteps({ payment_code: '1' }).join(' '), /kasir/);
  assert.equal(paymentSteps({}).length, 1);
});

test('the cheapest rate is preselected', () => {
  const rate = (price: number, code: string) => ({ price, courier_code: code } as CourierOption);
  assert.equal(cheapestCourier([rate(9000, 'jne'), rate(6400, 'sicepat'), rate(6400, 'anteraja')])?.courier_code, 'sicepat');
  assert.equal(cheapestCourier([]), null);
});
