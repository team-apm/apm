import * as fse from 'fs-extra';
import { mkdtemp, rename as nodeRename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';

const ROUNDS = 200;
const WIDTH = 4;

type Rename = (src: string, dest: string) => Promise<void>;

/**
 *
 * @param label
 * @param rename
 * @param opts
 * @param opts.serial
 * @param opts.destExists
 */
async function probe(
  label: string,
  rename: Rename,
  opts: { serial: boolean; destExists: boolean },
) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'repro-'));
  const dest = path.join(dir, 'list.json');
  const codes: Record<string, number> = {};
  let failedRounds = 0;
  for (let r = 0; r < ROUNDS; r++) {
    await fse.remove(dest);
    if (opts.destExists) await writeFile(dest, 'old');
    const parts = await Promise.all(
      Array.from({ length: WIDTH }, async (_, i) => {
        const p = path.join(dir, `list.json.${r}-${i}.part`);
        await writeFile(p, 'x'.repeat(1000));
        return p;
      }),
    );
    let failed = false;
    const run = async (p: string) => {
      try {
        await rename(p, dest);
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code ?? String(e);
        codes[code] = (codes[code] ?? 0) + 1;
        failed = true;
        await fse.remove(p);
      }
    };
    if (opts.serial) for (const p of parts) await run(p);
    else await Promise.all(parts.map(run));
    if (failed) failedRounds++;
  }
  await fse.remove(dir);
  console.log(
    `[repro] ${process.platform} ${label} serial=${opts.serial} destExists=${opts.destExists}: failedRounds=${failedRounds}/${ROUNDS} codes=${JSON.stringify(codes)}`,
  );
  return failedRounds;
}

it(
  'rename の重なりで EPERM が出る条件を数える',
  { timeout: 300_000 },
  async () => {
    const results = [];
    for (const destExists of [false, true]) {
      results.push(
        await probe('node:fs', nodeRename, { serial: false, destExists }),
      );
      results.push(
        await probe('fs-extra', fse.rename, { serial: false, destExists }),
      );
      results.push(
        await probe('fs-extra', fse.rename, { serial: true, destExists }),
      );
    }
    expect(results).toBeDefined();
  },
);
