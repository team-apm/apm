import { describe, expect, it } from 'vitest';
import { extname } from './extname';

// 期待値は Node の path.win32.extname の結果(\ を含まないものは path.posix とも一致)
describe('extname', () => {
  it.each([
    ['a.json', '.json'],
    ['a.b.json', '.json'],
    ['x/a.json/', '.json'],
    ['https://example.com/d/p.json', '.json'],
    ['https://example.com/d/', ''],
    ['C:\\d\\p.json', '.json'],
    ['C:\\d.v3\\x', ''],
    ['plugins/a.auf', '.auf'],
    ['readme', ''],
    ['.json', ''],
    ['/x/.json', ''],
    ['..', ''],
    ['...', '.'],
    ['a.', '.'],
    ['', ''],
  ])('%j の拡張子は %j', (p, expected) => {
    expect(extname(p)).toBe(expected);
  });
});
