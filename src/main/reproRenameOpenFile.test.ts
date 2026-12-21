import { path7za } from '7zip-bin';
import { extractFull } from 'node-7z';
import { spawnSync } from 'node:child_process';
import { chmodSync } from 'node:fs';
import { mkdtemp, open, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import win7zip from 'win-7zip';

const bin = process.platform === 'win32' ? win7zip['7z'] : path7za;
if (process.platform !== 'win32') chmodSync(bin, 0o755);

const tally = (codes: Record<string, number>, e: unknown) => {
  const code = e ? ((e as NodeJS.ErrnoException).code ?? String(e)) : 'ok';
  codes[code] = (codes[code] ?? 0) + 1;
};

it('開いているファイルへの rename を数える', { timeout: 300_000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'repro-open-'));
  const dest = path.join(dir, 'a.zip');
  let n = 0;
  const part = async () => {
    const p = path.join(dir, `a.zip.${n++}.part`);
    await writeFile(p, 'new');
    return p;
  };

  // 1. Node の fs.open で読み取り用に開いたまま置き換える
  const nodeCodes: Record<string, number> = {};
  for (let i = 0; i < 20; i++) {
    await writeFile(dest, 'old');
    const fh = await open(dest, 'r');
    try {
      await rename(await part(), dest);
      tally(nodeCodes, null);
    } catch (e) {
      tally(nodeCodes, e);
    } finally {
      await fh.close();
    }
  }
  console.log(
    `[repro] ${process.platform} node-open: ${JSON.stringify(nodeCodes)}`,
  );

  // 2. 7-Zip が展開しているあいだに置き換える
  const payload = path.join(dir, 'payload.bin');
  await writeFile(payload, Buffer.alloc(300 * 1024 * 1024, 1));
  const zipCodes: Record<string, number> = {};
  let extractErrors = 0;
  for (let round = 0; round < 3; round++) {
    await rm(dest, { force: true });
    const made = spawnSync(bin, ['a', '-tzip', '-mx0', dest, payload]);
    expect(made.status).toBe(0);
    const out = path.join(dir, `out${round}`);
    let done = false;
    const extraction = new Promise<void>((resolve) => {
      const s = extractFull(dest, out, { $bin: bin });
      s.on('end', () => resolve());
      s.on('error', () => {
        extractErrors++;
        resolve();
      });
    }).finally(() => (done = true));
    await new Promise((r) => setTimeout(r, 50));
    while (!done) {
      try {
        await rename(await part(), dest);
        tally(zipCodes, null);
        break;
      } catch (e) {
        tally(zipCodes, e);
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    await extraction;
  }
  console.log(
    `[repro] ${process.platform} 7zip-extracting: ${JSON.stringify(zipCodes)} extractErrors=${extractErrors}`,
  );
  await rm(dir, { recursive: true, force: true });
});
