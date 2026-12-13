import { describe, expect, it } from 'vitest';
import { parseIdDict } from './idDict';

describe('parseIdDict', () => {
  it('正しい変換辞書はそのまま返す', () => {
    expect(parseIdDict({ old: 'author/new' })).toEqual({
      dict: { old: 'author/new' },
      rejected: [],
    });
  });

  it.each([
    ['文字列でない', 123],
    ['null', null],
    ['空文字列', ''],
    ['親ディレクトリへ出る', '../escape'],
    ['絶対パス', '/abs'],
  ])('変換先が%sの項目だけを外す', (_, newId) => {
    const { dict, rejected } = parseIdDict({ bad: newId, old: 'author/new' });
    expect(dict).toEqual({ old: 'author/new' });
    expect(rejected.map((r) => r.oldId)).toEqual(['bad']);
  });

  it.each([
    ['null', null],
    ['配列', ['author/new']],
    ['文字列', 'author/new'],
  ])('ルートが%sなら空の辞書を返し、拒否として知らせる', (_, raw) => {
    const { dict, rejected } = parseIdDict(raw);
    expect(dict).toEqual({});
    expect(rejected).toHaveLength(1);
  });
});
