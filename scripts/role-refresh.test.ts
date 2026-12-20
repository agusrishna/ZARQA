import assert from 'node:assert/strict';
import test from 'node:test';
import { profileRolesChanged } from '../lib/auth/roleClaim';

test('refreshes only when the profile lists other staff roles than the token', () => {
  assert.equal(profileRolesChanged(['marketing', 'finance'], ['finance', 'marketing']), false);
  assert.equal(profileRolesChanged(['marketing'], ['finance', 'marketing']), true);
  assert.equal(profileRolesChanged([], ['marketing']), true);
  assert.equal(profileRolesChanged(['finance'], []), true);
  // Profiles without a roles list (customers, legacy) are not compared.
  assert.equal(profileRolesChanged(undefined, ['marketing']), false);
  // Unknown values in the profile are ignored, as for claims.
  assert.equal(profileRolesChanged(['marketing', 'hacker', 7], ['marketing']), false);
});
