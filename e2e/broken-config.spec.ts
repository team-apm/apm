import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, packagedExecutablePath, test } from './helpers';

test('Squirrel のイベントで始まったプロセスは、壊れた config.json を動かさずに終わる', ({
  cleanup,
}) => {
  test.skip(
    process.platform !== 'win32',
    'Squirrel のイベントは Windows でだけ処理する',
  );
  const userDataDir = mkdtempSync(path.join(tmpdir(), 'apm-e2e-userdata-'));
  cleanup(() =>
    rmSync(userDataDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    }),
  );
  writeFileSync(path.join(userDataDir, 'config.json'), '{"installationPath":');

  execFileSync(
    packagedExecutablePath(),
    ['--squirrel-obsolete', '1.0.0', `--user-data-dir=${userDataDir}`],
    { timeout: 60_000 },
  );

  expect(
    readdirSync(userDataDir).filter((name) => name.startsWith('config.json')),
  ).toEqual(['config.json']);
});
