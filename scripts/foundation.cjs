// npm run test:foundation — the whole Grandplan 1 check on this computer:
// an emulator build of the web, the order journeys, then every screen on a phone.
// Payments, couriers and refunds are simulated; no provider or cloud is contacted.
const {execFileSync, spawnSync} = require('node:child_process');
const {existsSync, mkdirSync} = require('node:fs');
const {join} = require('node:path');

const root = join(__dirname, '..');
const project = 'demo-zarqa';
const env = {
  ...process.env,
  GCLOUD_PROJECT: project,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: project,
  NEXT_PUBLIC_FIREBASE_API_KEY: 'demo-key',
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: project + '.appspot.com',
  NEXT_PUBLIC_USE_EMULATOR: 'true',
  // Empty keys keep both providers simulated even when a local file has test keys.
  MIDTRANS_SERVER_KEY: '', BITESHIP_API_KEY: '', MIDTRANS_IS_PRODUCTION: 'false', BITESHIP_AUTO_RECONCILE: 'false',
  BITESHIP_WEBHOOK_SECRET: 'demo-zarqa-biteship-secret',
};
if (process.platform === 'win32') {
  // Java's local sockets fail when the temporary folder has a space in its path.
  mkdirSync(join(root, '.next'), {recursive: true});
  env.JAVA_TOOL_OPTIONS ??= '-Djdk.net.unixdomain.tmpdir=' + join(root, '.next');
}
if (!existsSync(join(root, 'functions', 'venv'))) throw new Error('Create functions/venv first; the Functions emulator runs from it.');
if (!process.argv.includes('--no-build')) {
  execFileSync(process.execPath, [require.resolve('next/dist/bin/next'), 'build', '--webpack'], {cwd: root, env, stdio: 'inherit'});
}
const {status} = spawnSync(process.execPath, [
  '-r', join(__dirname, 'emulator-ports.cjs'), join(root, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js'),
  'emulators:exec', '--only', 'auth,firestore,functions,storage,pubsub', '--project', project,
  'node scripts/foundation-e2e.cjs && node scripts/foundation-browser.cjs',
], {cwd: root, env, stdio: 'inherit'});
if (process.platform === 'win32') {
  // The emulator leaves its Python workers running on Windows; stop the ones from this folder.
  const venv = join(root, 'functions', 'venv').replace(/'/g, "''");
  spawnSync('powershell.exe', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like '*${venv}*functions_framework*' } | ForEach-Object { taskkill /T /F /PID $_.ProcessId } | Out-Null`], {stdio: 'ignore'});
}
process.exit(status ?? 1);
