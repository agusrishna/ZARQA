import assert from 'node:assert/strict';
import test from 'node:test';
import { appCheckSiteKey } from '../lib/firebase/appCheck';

test('staging uses its registered reCAPTCHA key', () => {
  assert.equal(appCheckSiteKey({ environment: 'staging', siteKey: ' site-key ' }), 'site-key');
});

test('staging refuses to start without a key', () => {
  assert.throws(() => appCheckSiteKey({ environment: 'staging' }), /APP_CHECK_SITE_KEY/);
  assert.throws(() => appCheckSiteKey({ environment: 'staging', siteKey: '  ' }), /APP_CHECK_SITE_KEY/);
});

test('emulators skip App Check even when a key is set', () => {
  assert.equal(appCheckSiteKey({ environment: 'staging', useEmulator: 'true', siteKey: 'site-key' }), null);
  assert.equal(appCheckSiteKey({ useEmulator: 'true' }), null);
});

test('other environments use a key only when one is configured', () => {
  assert.equal(appCheckSiteKey({}), null);
  assert.equal(appCheckSiteKey({ environment: 'production', siteKey: 'prod-key' }), 'prod-key');
});
