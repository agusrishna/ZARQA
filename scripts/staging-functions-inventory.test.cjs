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

test('a scheduled run of another app during deploy is not a change, a config edit is', () => {
  const job = {...foreignJob, schedule: 'every 15 minutes', userUpdateTime: '1', lastAttemptTime: '1', scheduleTime: '2', status: {}};
  const before = inventory([], [job]);
  assert.doesNotThrow(() => compare(before, inventory([], [{...job, lastAttemptTime: '2', scheduleTime: '3', status: {code: 13}}])));
  for (const edit of [{schedule: 'every 5 minutes'}, {userUpdateTime: '2'}, {httpTarget: {uri: 'x'}}, {state: 'PAUSED'}]) {
    assert.throws(() => compare(before, inventory([], [{...job, ...edit}])), /invoiceReminderDaily/);
  }
});
