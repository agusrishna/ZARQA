import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CANCEL_REASONS, PAYMENT_CHANNELS, formatDeadline, paymentGuide, formatCountdown, lastPaymentChannel, paymentChannel, paymentSteps, rememberPaymentChannel, secondsLeft,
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

test('payment guide has a section per place to pay from', () => {
  const va = paymentGuide({ bank: 'bca', va_number: '123' }, 'bca_va');
  assert.deepEqual(va.map(s => s.title), ['m-Banking BCA', 'Internet Banking BCA', 'ATM BCA']);
  assert.equal(paymentGuide({ qr_string: '0002' }, 'qris')[0].title, 'Scan QRIS');
  assert.equal(paymentGuide({ deeplink: 'gojek://x' }, 'shopeepay')[0].title, 'Bayar dengan ShopeePay');
  assert.deepEqual(paymentGuide({}, 'credit_card'), []);
});

test('deadline reads in Jakarta time whichever form it comes in', () => {
  const fromText = formatDeadline('2026-12-22 21:03:00');
  assert.equal(fromText, formatDeadline(Date.parse('2026-12-22T14:03:00Z') / 1000));
  assert.match(fromText ?? '', /22 Des 2026/);
  assert.match(fromText ?? '', /21[.:]03/);
  assert.equal(formatDeadline(undefined), null);
});

test('cancel reasons match the server list', () => {
  assert.deepEqual(CANCEL_REASONS.map(r => r.id),
    ['change_address', 'change_items', 'change_payment', 'voucher', 'not_needed', 'other']);
});
