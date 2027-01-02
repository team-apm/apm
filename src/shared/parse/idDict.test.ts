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

  it('変換先がさらに変換される項目は、最後の ID へ変換する', () => {
    expect(parseIdDict({ a: 'b', b: 'c', c: 'd' })).toEqual({
      dict: { a: 'd', b: 'd', c: 'd' },
      rejected: [],
    });
  });

  it('循環する項目と、そこへつながる項目だけを外す', () => {
    const { dict, rejected } = parseIdDict({
      toCycle: 'a',
      a: 'b',
      b: 'a',
      old: 'author/new',
    });
    expect(dict).toEqual({ old: 'author/new' });
    expect(rejected.map((r) => r.oldId)).toEqual(['toCycle', 'a', 'b']);
  });

  it('自分自身へ変換する項目は、循環として外さない', () => {
    expect(parseIdDict({ old: 'same', same: 'same' })).toEqual({
      dict: { old: 'same', same: 'same' },
      rejected: [],
    });
  });

  it('途中の変換先が不正なら、その手前の ID へ変換する', () => {
    const { dict, rejected } = parseIdDict({ a: 'b', b: 'c', c: '../escape' });
    expect(dict).toEqual({ a: 'c', b: 'c' });
    expect(rejected.map((r) => r.oldId)).toEqual(['c']);
  });

  it('変換先が Object.prototype のプロパティ名でも、その ID で止める', () => {
    const raw = JSON.parse(
      '{ "a": "constructor", "b": "__proto__", "__proto__": "c" }',
    );
    expect(parseIdDict(raw)).toEqual({
      dict: { a: 'constructor', b: '__proto__' },
      rejected: [],
    });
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
