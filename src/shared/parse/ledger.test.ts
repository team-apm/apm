import { describe, expect, it } from 'vitest';
import { parseLedger } from './ledger';

describe('parseLedger', () => {
  it.each([
    [
      'v1(dataVersion が無く repository を持つ)',
      {
        core: { aviutl: '1.00', exedit: '0.92' },
        packages: {
          'author/pkg': { id: 'author/pkg', version: '1.0', repository: 'x' },
        },
      },
    ],
    [
      'v2',
      {
        dataVersion: '2',
        core: {},
        packages: { pkg: { id: 'pkg', version: '1', repository: 'x' } },
        convertMod: 1650000000000,
      },
    ],
    [
      'v3',
      {
        dataVersion: '3',
        core: { aviutl: '1.10' },
        packages: { 'author/pkg': { id: 'author/pkg', version: 'v1.0.0' } },
        convertMod: 1650000000000,
      },
    ],
    ['packages の無い v1', { core: {} }],
    ['convertMod が null', { core: {}, packages: {}, convertMod: null }],
    [
      'version の無い記録',
      { dataVersion: '3', core: {}, packages: { 'a/b': { id: 'a/b' } } },
    ],
  ])('%s はそのまま読む', (_, raw) => {
    expect(parseLedger(structuredClone(raw))).toEqual({
      ledger: raw,
      problems: [],
    });
  });

  it.each([
    ['packages が配列', { packages: [] }, {}],
    ['core が文字列', { core: '1.10' }, {}],
    ['dataVersion が数値', { dataVersion: 3 }, {}],
    ['convertMod が文字列', { convertMod: 'x' }, {}],
    ['core の版が数値', { core: { aviutl: 1.1 } }, { core: {} }],
    [
      '記録が null',
      { packages: { 'a/b': null, 'c/d': { id: 'c/d', version: '1' } } },
      { packages: { 'c/d': { id: 'c/d', version: '1' } } },
    ],
    [
      '記録の version がオブジェクト',
      { packages: { 'a/b': { id: 'a/b', version: {} } } },
      { packages: {} },
    ],
  ])('%s なら、その部分だけを外して知らせる', (_, raw, expected) => {
    const { ledger, problems } = parseLedger(raw);
    expect(ledger).toEqual(expected);
    expect(problems).toHaveLength(1);
  });

  it('記録の version が数値なら、記録を残して文字列に戻す', () => {
    const { ledger, problems } = parseLedger({
      packages: { 'a/b': { id: 'a/b', version: 1.2 } },
    });
    expect(ledger).toEqual({
      packages: { 'a/b': { id: 'a/b', version: '1.2' } },
    });
    expect(problems).toEqual([]);
  });

  it.each([null, [], 'x', 1])('%j はファイルごと拒否する', (raw) => {
    expect(() => parseLedger(raw)).toThrow(TypeError);
  });
});
