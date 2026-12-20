const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function works(binary) {
  const result = spawnSync(binary, ['-version'], { stdio: 'ignore', windowsHide: true, timeout: 5000 });
  return result.status === 0;
}

function localJdks() {
  const roots = [
    process.env.JAVA_HOME,
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Java'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Eclipse Adoptium'),
  ].filter(Boolean);
  const found = [];
  for (const root of roots) {
    found.push(path.join(root, 'bin', 'java.exe'));
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory()) found.push(path.join(root, entry.name, 'bin', 'java.exe'));
      }
    } catch { /* Optional installation path. */ }
  }
  return found;
}

const env = { ...process.env };
if (process.platform === 'win32' && !works('java')) {
  const java = localJdks().find((candidate) => fs.existsSync(candidate) && works(candidate));
  if (!java) {
    console.error('Java tidak berjalan. Pasang JDK atau perbaiki PATH sebelum menjalankan Firebase Emulator.');
    process.exit(1);
  }
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') || 'PATH';
  env[pathKey] = `${path.dirname(java)}${path.delimiter}${env[pathKey] || ''}`;
  env.JAVA_HOME = path.dirname(path.dirname(java));
  console.log(`Firebase Emulator memakai JDK lokal: ${env.JAVA_HOME}`);
}

const cli = path.join(path.dirname(require.resolve('concurrently/package.json')), 'dist', 'bin', 'index.js');
const child = spawn(process.execPath, [cli, '-k', '-n', 'NEXT,FIREBASE', 'npm:dev', 'npm:dev:emulators'], {
  env, stdio: 'inherit', windowsHide: true,
});
child.on('error', (error) => { console.error(error); process.exitCode = 1; });
child.on('exit', (code) => { process.exitCode = code ?? 1; });
