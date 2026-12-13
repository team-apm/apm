import { describe, expect, it } from 'vitest';
import { parseScriptsFile } from './scriptsFile';

const scriptsFile = () => ({
  webpage: [
    { url: 'https://example.com/', developer: 'author', description: 'd' },
  ],
  scripts: [
    {
      match: ['https://example.com/a.zip*'],
      folder: 'author',
      developer: 'author',
      dependencies: ['author/module|author/module2'],
    } as Record<string, unknown>,
    { match: ['https://example.com/b.zip*'], redirect: 'author/b' },
  ],
});

describe('parseScriptsFile', () => {
  it('正しい scripts.json はそのまま返す', () => {
    expect(parseScriptsFile(scriptsFile())).toEqual(scriptsFile());
  });

  it('folder の要素で developer と dependencies が無くても通す', () => {
    const s = scriptsFile();
    delete s.scripts[0].developer;
    delete s.scripts[0].dependencies;
    expect(parseScriptsFile(s)).toEqual(s);
  });

  it('空の folder は script フォルダの直下として通す', () => {
    const s = scriptsFile();
    s.scripts[0].folder = '';
    expect(parseScriptsFile(s)).toEqual(s);
  });

  it.each([
    [
      'scripts が配列でない',
      (s: ReturnType<typeof scriptsFile>) =>
        delete (s as Partial<typeof s>).scripts,
    ],
    [
      '配布サイトの url が http(s) でない',
      (s: ReturnType<typeof scriptsFile>) =>
        (s.webpage[0].url = 'javascript:alert(1)'),
    ],
    [
      'match が文字列の配列でない',
      (s: ReturnType<typeof scriptsFile>) =>
        (s.scripts[1].match = 'https://example.com/*'),
    ],
    [
      'folder が親ディレクトリへ抜ける',
      (s: ReturnType<typeof scriptsFile>) =>
        (s.scripts[0].folder = 'a/../../evil'),
    ],
    [
      'folder が絶対パス',
      (s: ReturnType<typeof scriptsFile>) => (s.scripts[0].folder = 'C:/evil'),
    ],
    [
      'dependencies が文字列の配列でない',
      (s: ReturnType<typeof scriptsFile>) =>
        (s.scripts[0].dependencies = 'author/module'),
    ],
  ])('%s ならファイルごと拒否する', (_, breakIt) => {
    const s = scriptsFile();
    breakIt(s);
    expect(() => parseScriptsFile(s)).toThrow(TypeError);
  });
});
