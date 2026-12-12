import { describe, expect, it } from 'vitest';
import { parsePackagesFile } from './packagesFile';

const valid = {
  id: 'author/valid',
  name: '正常',
  files: [{ filename: 'plugins/valid.auf' }],
};

describe('parsePackagesFile', () => {
  it('不変条件を破るエントリだけを id と理由つきで落とす', () => {
    const { packages, rejected } = parsePackagesFile({
      version: 3,
      packages: [
        valid,
        { ...valid, id: 'author/escape', files: [{ filename: '../evil.auf' }] },
        { ...valid, id: '../escape' },
        null,
      ],
    });

    expect(packages).toEqual([valid]);
    expect(rejected).toEqual([
      { id: 'author/escape', reason: expect.stringMatching(/unsafe filename/) },
      { id: '../escape', reason: expect.stringMatching(/unsafe id/) },
      { id: undefined, reason: expect.any(String) },
    ]);
  });

  it('packages が配列でなければファイルごと拒否する', () => {
    expect(() => parsePackagesFile({ version: 3 })).toThrow(TypeError);
    expect(() => parsePackagesFile('not a json object')).toThrow(TypeError);
  });
});
