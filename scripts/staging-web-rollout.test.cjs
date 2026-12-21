const assert = require('node:assert/strict');
const test = require('node:test');
const {target} = require('./staging-web-rollout.cjs');

const sha = 'a'.repeat(40);
const env = {
  FIREBASE_STAGING_PROJECT: 'zarqa-erp-system',
  FIREBASE_STAGING_WEB_BACKEND: 'zarqa-staging',
  GITHUB_REPOSITORY: 'agusrishna/ZARQA',
  GITHUB_REF: 'refs/heads/main',
};

test('targets one build and rollout for the verified ZARQA commit', () => {
  const value = target(sha, env);
  assert.equal(value.build, `projects/zarqa-erp-system/locations/asia-southeast1/backends/zarqa-staging/builds/ci-${sha.slice(0, 24)}`);
  assert.equal(value.archive, `gs://zarqa-erp-system-staging-web-source/ci/${sha}.tar.gz`);
  assert.equal(value.rollout, `projects/zarqa-erp-system/locations/asia-southeast1/backends/zarqa-staging/rollouts/ci-${sha.slice(0, 24)}`);
});

test('rejects another project, backend, repository, branch, or invalid commit', () => {
  for (const change of [
    {FIREBASE_STAGING_PROJECT: 'other-project'},
    {FIREBASE_STAGING_WEB_BACKEND: 'other-backend'},
    {GITHUB_REPOSITORY: 'agusrishna/ZARQA-List-Order'},
    {GITHUB_REF: 'refs/heads/feature'},
  ]) assert.throws(() => target(sha, {...env, ...change}));
  assert.throws(() => target('invalid', env));
});
