import { mkdtemp, outputFile, readdir, readJson, writeFile } from 'fs-extra';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeJsonAtomic } from './writeJsonAtomic';

describe('writeJsonAtomic', () => {
  it('既存のファイルを新しい内容に置き換え、一時ファイルを残さない', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'apm-atomic-'));
    const file = path.join(dir, 'packages.json');
    await writeFile(file, '{"version":2}');

    await writeJsonAtomic(file, { version: 3 });

    expect(await readJson(file)).toEqual({ version: 3 });
    expect(await readdir(dir)).toEqual(['packages.json']);
  });

  it('置き換えられなかったときは元の中身を残し、一時ファイルを消す', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'apm-atomic-'));
    // 中身のあるディレクトリには rename で上書きできない
    const target = path.join(dir, 'packages.json');
    await outputFile(path.join(target, 'keep'), 'x');

    await expect(writeJsonAtomic(target, { version: 3 })).rejects.toThrow();

    expect(await readdir(dir)).toEqual(['packages.json']);
    expect(await readdir(target)).toEqual(['keep']);
  });
});
