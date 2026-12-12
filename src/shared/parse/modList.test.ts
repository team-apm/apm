import { describe, expect, it } from 'vitest';
import { parseModList } from './modList';

const MODIFIED = '2026-08-23T13:20:49.752Z';
const list = () => ({
  core: { path: 'core.json', modified: MODIFIED },
  convert: { path: 'convert.json', modified: MODIFIED },
  packages: [{ path: 'packages/a.json', modified: MODIFIED }],
  scripts: [{ path: 'scripts.json', modified: MODIFIED }],
});

describe('parseModList', () => {
  it('正しい list.json はそのまま返す', () => {
    expect(parseModList(list())).toEqual(list());
  });

  it.each([
    [
      'scripts が配列でない',
      (l: ReturnType<typeof list>) => delete (l as Partial<typeof l>).scripts,
    ],
    [
      'path が外へ出る',
      (l: ReturnType<typeof list>) => (l.packages[0].path = '../a.json'),
    ],
    [
      'modified が日時として読めない',
      (l: ReturnType<typeof list>) => (l.core.modified = 'yesterday'),
    ],
  ])('%s ならファイルごと拒否する', (_, breakIt) => {
    const l = list();
    breakIt(l);
    expect(() => parseModList(l)).toThrow(TypeError);
  });
});
