// Detect changes to other apps in the shared Firebase project during staging deploy.
const {createHash} = require('node:crypto');
const {readFileSync, writeFileSync} = require('node:fs');

const PREFIX = 'zarqa-staging-';
const CODEBASE = 'zarqa-staging';
// Scheduler rewrites these each time a job runs; configuration edits also move userUpdateTime.
const JOB_RUN_FIELDS = ['lastAttemptTime', 'scheduleTime', 'status'];

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  }
  return value;
}

function inventory(functions, jobs) {
  if (!Array.isArray(functions) || !Array.isArray(jobs)) {
    throw new Error('Inventaris Functions dan Scheduler harus berupa daftar JSON.');
  }
  const result = {functions: {}, jobs: {}};
  for (const fn of functions) {
    const name = fn?.name;
    if (typeof name !== 'string' || !name) throw new Error('Function tanpa nama dalam inventaris.');
    const short = name.split('/').pop();
    const namedStaging = short.startsWith(PREFIX);
    const labeledStaging = fn.labels?.['firebase-functions-codebase'] === CODEBASE;
    if (namedStaging !== labeledStaging) {
      throw new Error(`Function ${short} memiliki prefix dan codebase staging yang tidak cocok.`);
    }
    if (!namedStaging) result.functions[name] = digest(fn);
  }
  for (const job of jobs) {
    const name = job?.name;
    if (typeof name !== 'string' || !name) throw new Error('Job Scheduler tanpa nama dalam inventaris.');
    if (!name.split('/').pop().startsWith(`firebase-schedule-${PREFIX}`)) {
      result.jobs[name] = digest(Object.fromEntries(Object.entries(job).filter(([key]) => !JOB_RUN_FIELDS.includes(key))));
    }
  }
  return result;
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
}

function compare(before, after) {
  for (const kind of ['functions', 'jobs']) {
    const previous = before?.[kind];
    const current = after?.[kind];
    if (!previous || !current || Array.isArray(previous) || Array.isArray(current)) {
      throw new Error(`Inventaris ${kind} tidak valid.`);
    }
    const changed = new Set([...Object.keys(previous), ...Object.keys(current)]);
    const differences = [...changed].filter(name => previous[name] !== current[name]).sort();
    if (differences.length) {
      throw new Error(`${kind} aplikasi lain berubah saat deploy: ${differences.join(', ')}`);
    }
  }
}

module.exports = {inventory, compare};

if (require.main === module) {
  try {
    const [mode, functionsFile, jobsFile, baselineFile] = process.argv.slice(2);
    if (!['before', 'after'].includes(mode) || !functionsFile || !jobsFile || !baselineFile) {
      throw new Error('Pakai: node scripts/staging-functions-inventory.cjs before|after functions.json jobs.json baseline.json');
    }
    const current = inventory(
      JSON.parse(readFileSync(functionsFile, 'utf8')),
      JSON.parse(readFileSync(jobsFile, 'utf8')),
    );
    if (mode === 'before') {
      writeFileSync(baselineFile, JSON.stringify(current), {flag: 'wx', mode: 0o600});
      console.log('Inventaris aplikasi lain disimpan untuk pemeriksaan pascadeploy.');
    } else {
      compare(JSON.parse(readFileSync(baselineFile, 'utf8')), current);
      console.log('Functions dan job Scheduler aplikasi lain tidak berubah.');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
