const {test} = require('node:test');
const assert = require('node:assert/strict');
const {plan} = require('./staging-invoker-plan.cjs');

const runtime = 'zarqa-staging-functions@zarqa-erp-system.iam.gserviceaccount.com';

function inventory() {
  const functions = [], jobs = [], services = [];
  for (let i = 0; i < 45; i++) {
    const short = `zarqa-staging-${i < 24 ? 'http' : i < 28 ? 'schedule' : 'event'}_${i}`;
    const service = short.replaceAll('_', '-');
    const uri = `https://${service}.example.run.app`;
    const fn = {
      name: `projects/zarqa-erp-system/locations/us-central1/functions/${short}`,
      state: 'ACTIVE',
      labels: {'firebase-functions-codebase': 'zarqa-staging'},
      serviceConfig: {serviceAccountEmail: runtime, uri},
    };
    if (i >= 28) fn.eventTrigger = {
      eventFilters: [{attribute: 'database', value: 'zarqa-staging'}],
      serviceAccountEmail: runtime,
    };
    if (i >= 24 && i < 28) {
      fn.labels['deployment-scheduled'] = 'true';
      jobs.push({
        name: `projects/zarqa-erp-system/locations/us-central1/jobs/firebase-schedule-${short}-us-central1`,
        httpTarget: {uri: `${uri}/`, oidcToken: {serviceAccountEmail: runtime}},
      });
    }
    functions.push(fn);
    services.push({metadata: {name: service}});
  }
  functions.push({name: 'projects/zarqa-erp-system/locations/us-central1/functions/other-app'});
  services.push({metadata: {name: 'other-app'}});
  return {functions, jobs, services};
}

test('only ZARQA HTTPS services become public', () => {
  const {functions, jobs, services} = inventory();
  const result = plan(functions, jobs, services);
  assert.equal(result.public.length, 24);
  assert.equal(result.scheduled.length, 4);
  assert.equal(result.event.length, 17);
  assert.ok(result.public.every(name => name.startsWith('zarqa-staging-http-')));
  assert.ok(result.scheduled.every(name => name.startsWith('zarqa-staging-schedule-')));
});

test('refuses a scheduler that targets another identity', () => {
  const {functions, jobs, services} = inventory();
  jobs[0].httpTarget.oidcToken.serviceAccountEmail = 'other-app@zarqa-erp-system.iam.gserviceaccount.com';
  assert.throws(() => plan(functions, jobs, services), /Scheduler target is not isolated/);
});

test('refuses an event trigger on the default Firestore database', () => {
  const {functions, jobs, services} = inventory();
  functions[28].eventTrigger.eventFilters[0].value = '(default)';
  assert.throws(() => plan(functions, jobs, services), /Event trigger is not isolated/);
});

test('refuses a function that runs as the shared compute identity', () => {
  const {functions, jobs, services} = inventory();
  functions[0].serviceConfig.serviceAccountEmail = '1035955203879-compute@developer.gserviceaccount.com';
  assert.throws(() => plan(functions, jobs, services), /Invalid staging Function target/);
});
