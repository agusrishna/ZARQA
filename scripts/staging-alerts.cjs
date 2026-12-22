// Create or update the ZARQA staging alert policies in ops/staging-alerts.json.
// Dry run by default; --apply writes. The owner runs it with their own gcloud
// login after creating a notification channel. Policies of other apps in the
// shared project are never touched: only the exact names in the file are.
const {execSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');

const PROJECT = 'zarqa-erp-system';
const API = 'https://monitoring.googleapis.com/v3/';

function checkPolicies(policies) {
  for (const policy of policies) {
    const filters = policy.conditions.map(condition => condition.conditionMatchedLog?.filter ?? '');
    if (!policy.displayName.startsWith('ZARQA staging: ') || policy.userLabels?.environment !== 'staging' ||
        filters.length === 0 || filters.some(filter => !filter.includes('zarqa-staging'))) {
      throw new Error(`Refusing an alert that is not limited to ZARQA staging: ${policy.displayName}`);
    }
  }
  if (new Set(policies.map(policy => policy.displayName)).size !== policies.length) throw new Error('Alert names must be unique.');
  return policies;
}

function plan(policies, existing, channel) {
  if (!new RegExp(`^projects/${PROJECT}/notificationChannels/\\d+$`).test(channel ?? '')) {
    throw new Error(`Give the channel as projects/${PROJECT}/notificationChannels/<number>.`);
  }
  return checkPolicies(policies).map(policy => {
    const matches = existing.filter(other => other.displayName === policy.displayName);
    if (matches.length > 1) throw new Error(`More than one policy is named ${policy.displayName}.`);
    return {method: matches.length ? 'PATCH' : 'POST', name: matches[0]?.name, body: {...policy, notificationChannels: [channel]}};
  });
}

async function main() {
  const args = process.argv.slice(2);
  const channel = args.find(arg => !arg.startsWith('--'));
  const policies = JSON.parse(readFileSync(resolve(__dirname, '..', 'ops', 'staging-alerts.json'), 'utf8'));
  const token = execSync('gcloud auth print-access-token', {encoding: 'utf8'}).trim();
  const call = async (path, method = 'GET', body) => {
    const response = await fetch(API + path, {
      method, body: body && JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
    });
    const value = await response.json();
    if (!response.ok) throw new Error(`Monitoring ${method} failed: HTTP ${response.status}: ${value.error?.message ?? 'unknown error'}`);
    return value;
  };
  const filter = encodeURIComponent('user_labels.app="zarqa"');
  const {alertPolicies = []} = await call(`projects/${PROJECT}/alertPolicies?pageSize=100&filter=${filter}`);
  for (const step of plan(policies, alertPolicies, channel)) {
    if (args.includes('--apply')) await call(step.name ?? `projects/${PROJECT}/alertPolicies`, step.method, step.body);
    console.log(`${args.includes('--apply') ? 'Applied' : 'Would apply'}: ${step.method === 'POST' ? 'create' : 'update'} ${step.body.displayName}`);
  }
}

module.exports = {checkPolicies, plan};
if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
