// App Hosting targets. Staging is the default; production needs ZARQA_DEPLOY_TARGET.
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {stagingProject} = require('./staging-preflight.cjs');
const {productionProject} = require('./production-preflight.cjs');

const TARGETS = Object.freeze({
  staging: {
    label: 'staging',
    project: 'zarqa-erp-system',
    location: 'asia-southeast1',
    backend: 'zarqa-staging',
    database: 'zarqa-staging',
    backendInput: 'FIREBASE_STAGING_WEB_BACKEND',
    // Private bucket, deleted after 14 days. CI may only create objects; the
    // runtime account may only read them.
    sourceBucket: 'zarqa-erp-system-staging-web-source',
    checkProject: env => stagingProject(
      JSON.parse(readFileSync(resolve(__dirname, '..', '.firebaserc'), 'utf8')), env, {ci: true}),
  },
  production: {
    label: 'production',
    project: 'zarqa-webshop',
    location: 'asia-southeast1',
    backend: 'zarqa-web',
    database: '(default)',
    backendInput: 'FIREBASE_PRODUCTION_WEB_BACKEND',
    sourceBucket: 'zarqa-webshop-web-source',
    checkProject: productionProject,
  },
});

function webTarget(env) {
  const name = env.ZARQA_DEPLOY_TARGET || 'staging';
  if (!Object.hasOwn(TARGETS, name)) throw new Error('ZARQA_DEPLOY_TARGET must be staging or production.');
  return TARGETS[name];
}

module.exports = {webTarget};
