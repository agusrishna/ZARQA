const test = require('node:test');
const assert = require('node:assert/strict');
const {inventory, compare} = require('./staging-functions-inventory.cjs');

const foreignFunction = {name: 'projects/p/locations/us-central1/functions/invoiceReminderDaily', updateTime: '1'};
const foreignJob = {name: 'projects/p/locations/us-central1/jobs/firebase-schedule-invoiceReminderDaily-us-central1', state: 'ENABLED'};
const stagingFunction = {name: 'projects/p/locations/us-central1/functions/zarqa-staging-healthcheck', labels: {'firebase-functions-codebase': 'zarqa-staging'}};
const stagingJob = {name: 'projects/p/locations/us-central1/jobs/firebase-schedule-zarqa-staging-remind_idle_carts-us-central1'};

test('staging resources may change while other apps remain identical', () => {
  const before = inventory([foreignFunction], [foreignJob]);
  const after = inventory([foreignFunction, stagingFunction], [foreignJob, stagingJob]);
  assert.deepEqual(before, after);
  assert.doesNotThrow(() => compare(before, after));
});

test('other app function updates and Scheduler pauses fail the gate', () => {
  const before = inventory([foreignFunction], [foreignJob]);
  assert.throws(() => compare(before, inventory([{...foreignFunction, updateTime: '2'}], [foreignJob])), /invoiceReminderDaily/);
  assert.throws(() => compare(before, inventory([foreignFunction], [{...foreignJob, state: 'PAUSED'}])), /invoiceReminderDaily/);
});

test('staging name and codebase mismatch fails before deployment', () => {
  assert.throws(() => inventory([{...stagingFunction, labels: {}}], []), /tidak cocok/);
  assert.throws(() => inventory([{...foreignFunction, labels: {'firebase-functions-codebase': 'zarqa-staging'}}], []), /tidak cocok/);
});
