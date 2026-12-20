import assert from 'node:assert/strict';
import test from 'node:test';
import { roleClaimForEnvironment } from '../lib/auth/roleClaim';

test('staging and production use separate staff claims', () => {
  assert.equal(roleClaimForEnvironment('staging'), 'zarqa_staging_role');
  assert.equal(roleClaimForEnvironment(undefined), 'zarqa_role');
});
