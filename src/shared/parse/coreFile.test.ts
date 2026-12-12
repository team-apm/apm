import { describe, expect, it } from 'vitest';
import { parseCoreFile } from './coreFile';

const program = () => ({
  latestVersion: '1.10',
  files: [{ filename: 'aviutl.exe' }, { filename: 'aviutl.ini' }],
  releases: [
    {
      version: '1.10',
      url: 'http://example.com/aviutl110.zip',
      integrity: {
        archive: 'sha384-x',
        file: [{ target: 'aviutl.exe', hash: 'sha384-y' }],
      },
    },
  ],
});
const core = () => ({ version: 3, aviutl: program(), exedit: program() });

describe('parseCoreFile', () => {
  it('正しい core.json はそのまま返す', () => {
    expect(parseCoreFile(core())).toEqual(core());
  });

  it.each([
    [
      'プログラムが欠けている',
      (c: ReturnType<typeof core>) => delete (c as Partial<typeof c>).exedit,
    ],
    [
      'files の filename が外へ出る',
      (c: ReturnType<typeof core>) =>
        (c.aviutl.files[1].filename = '../aviutl.ini'),
    ],
    [
      'url が http(s) でない',
      (c: ReturnType<typeof core>) =>
        (c.aviutl.releases[0].url = 'file:///etc/passwd'),
    ],
    [
      'integrity の target が絶対パス',
      (c: ReturnType<typeof core>) =>
        (c.exedit.releases[0].integrity.file[0].target = 'C:\\Windows\\a.exe'),
    ],
  ])('%s ならファイルごと拒否する', (_, breakIt) => {
    const c = core();
    breakIt(c);
    expect(() => parseCoreFile(c)).toThrow(TypeError);
  });
});
