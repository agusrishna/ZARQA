const assert = require('node:assert/strict');
const test = require('node:test');
const policies = require('../ops/staging-alerts.json');
const {checkPolicies, plan} = require('./staging-alerts.cjs');

const channel = 'projects/zarqa-erp-system/notificationChannels/123';

test('every alert in the repository watches ZARQA staging only', () => {
  assert.equal(checkPolicies(policies).length, 3);
  const [first] = policies;
  assert.throws(() => checkPolicies([{...first, conditions: [{conditionMatchedLog: {filter: 'severity>=ERROR'}}]}]));
  assert.throws(() => checkPolicies([{...first, displayName: 'Other app'}]));
  assert.throws(() => checkPolicies([first, first]));
});

test('creates missing alerts, updates its own, and leaves others alone', () => {
  const steps = plan(policies, [
    {name: 'projects/zarqa-erp-system/alertPolicies/1', displayName: policies[0].displayName},
    {name: 'projects/zarqa-erp-system/alertPolicies/2', displayName: 'Another app'},
  ], channel);
  assert.deepEqual(steps.map(step => step.method), ['PATCH', 'POST', 'POST']);
  assert.equal(steps[0].name, 'projects/zarqa-erp-system/alertPolicies/1');
  assert.ok(steps.every(step => step.body.notificationChannels[0] === channel));
});

test('requires a channel in this project', () => {
  for (const bad of [undefined, 'owner@example.com', 'projects/other/notificationChannels/1']) {
    assert.throws(() => plan(policies, [], bad));
  }
});
