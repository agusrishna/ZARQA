// Build a fail-closed IAM plan from live resources in the shared Firebase project.
const {readFileSync, writeFileSync} = require('node:fs');

const PROJECT = 'zarqa-erp-system';
const REGION = 'us-central1';
const PREFIX = 'zarqa-staging-';
const RUNTIME = 'zarqa-staging-functions@zarqa-erp-system.iam.gserviceaccount.com';

function plan(functions, jobs, services) {
  if (![functions, jobs, services].every(Array.isArray)) throw new Error('Expected three JSON inventories.');
  const staging = functions.filter(fn => fn?.name?.split('/').pop()?.startsWith(PREFIX));
  if (staging.length !== 44) throw new Error(`Expected 44 staging Functions; found ${staging.length}.`);
  const serviceNames = services.map(service => service?.metadata?.name || service?.name?.split('/').pop());
  const stagingServices = serviceNames.filter(name => name?.startsWith(PREFIX));
  if (stagingServices.length !== 44 || new Set(stagingServices).size !== 44) {
    throw new Error('Cloud Run staging service inventory is incomplete or duplicated.');
  }

  const result = {public: [], scheduled: [], event: []};
  for (const fn of staging) {
    const short = fn.name.split('/').pop();
    const service = short.replaceAll('_', '-');
    if (fn.name !== `projects/${PROJECT}/locations/${REGION}/functions/${short}` ||
        fn.labels?.['firebase-functions-codebase'] !== 'zarqa-staging' ||
        fn.state !== 'ACTIVE' || fn.serviceConfig?.serviceAccountEmail !== RUNTIME ||
        !stagingServices.includes(service)) {
      throw new Error(`Invalid staging Function target: ${short}`);
    }
    const uri = fn.serviceConfig?.uri;
    if (typeof uri !== 'string' || !uri.startsWith('https://')) throw new Error(`Missing HTTPS URI: ${short}`);
    if (fn.eventTrigger) {
      if (!fn.eventTrigger.eventFilters?.some(f => f.attribute === 'database' && f.value === 'zarqa-staging') ||
          fn.eventTrigger.serviceAccountEmail !== RUNTIME) {
        throw new Error(`Event trigger is not isolated: ${short}`);
      }
      result.event.push(service);
    } else if (fn.labels?.['deployment-scheduled'] === 'true') {
      const expectedJob = `projects/${PROJECT}/locations/${REGION}/jobs/firebase-schedule-${short}-${REGION}`;
      const job = jobs.find(item => item?.name === expectedJob);
      if (!job || job.httpTarget?.oidcToken?.serviceAccountEmail !== RUNTIME ||
          job.httpTarget?.uri?.replace(/\/$/, '') !== uri.replace(/\/$/, '')) {
        throw new Error(`Scheduler target is not isolated: ${short}`);
      }
      result.scheduled.push(service);
    } else {
      result.public.push(service);
    }
  }
  if (result.public.length !== 24 || result.scheduled.length !== 4 || result.event.length !== 16) {
    throw new Error('Unexpected staging trigger mix.');
  }
  for (const key of Object.keys(result)) result[key].sort();
  return result;
}

module.exports = {plan};

if (require.main === module) {
  try {
    const [functionsFile, jobsFile, servicesFile, outputFile] = process.argv.slice(2);
    if (![functionsFile, jobsFile, servicesFile, outputFile].every(Boolean)) {
      throw new Error('Usage: node staging-invoker-plan.cjs functions.json jobs.json services.json plan.json');
    }
    const value = plan(...[functionsFile, jobsFile, servicesFile].map(file => JSON.parse(readFileSync(file, 'utf8'))));
    writeFileSync(outputFile, JSON.stringify(value), {flag: 'wx', mode: 0o600});
    console.log(`Validated ${value.public.length} public, ${value.scheduled.length} scheduled, ${value.event.length} event services.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
