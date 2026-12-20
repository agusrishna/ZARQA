import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

// A shell on Windows can turn "/seller/x" into "C:/Program Files/Git/seller/x".
// Such a path in app code is always a bug.
const HOST_PATH = /[A-Za-z]:[\\/](Program Files|Users|Windows)[\\/]/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test('app code has no machine-specific absolute paths', () => {
  const offenders = ['app', 'components', 'lib'].flatMap(files)
    .filter((path) => HOST_PATH.test(readFileSync(path, 'utf8')));
  assert.deepEqual(offenders, []);
});
