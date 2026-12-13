import { describe, expect, it } from 'vitest';
import { getHash } from '../getHash';
import {
  type FileTree,
  type FileTreeEntry,
  planScriptInstall,
  type ScriptMatchInfo,
} from './scriptInstallPlan';

const file = (name: string): FileTreeEntry => ({ type: 'file', name });
const dir = (name: string, entries: FileTree): FileTreeEntry => ({
  type: 'directory',
  name,
  entries,
});

const plan = (
  tree: FileTree,
  matchInfo: ScriptMatchInfo = { folder: 'cool' },
) => planScriptInstall(tree, 'https://example.com/s', matchInfo, '2026/12/13');

describe('planScriptInstall', () => {
  it('どの階層にもスクリプトが無ければ noScript', () => {
    expect(plan([file('a.lua'), dir('x', [file('readme.txt')])])).toEqual({
      status: 'noScript',
    });
  });

  it('どこかの階層にプラグインがあれば containsPlugin', () => {
    expect(
      plan([file('a.anm'), dir('x', [dir('y', [file('p.aul')])])]),
    ).toEqual({ status: 'containsPlugin' });
  });

  it('配置元の外にあるプラグインでも containsPlugin', () => {
    expect(
      plan([dir('x', [dir('y', [file('a.obj')])]), file('p.auf')]),
    ).toEqual({ status: 'containsPlugin' });
  });

  it('ファイルでもフォルダでもないものは、配置元の判定には使わず、コピーはする', () => {
    const result = plan([
      dir('x', [{ type: 'other', name: 'link.anm' }]),
      file('a.anm'),
    ]);

    expect(result).toMatchObject({ status: 'install', scriptRoot: '' });
    if (result.status !== 'install') return;
    expect(result.copies).toEqual(['x', 'a.anm']);
    expect(result.package?.files).toEqual([
      { filename: 'script/cool/x', isDirectory: true },
      { filename: 'script/cool/a.anm', isDirectory: false },
    ]);
  });

  it('スクリプトを直下に持つ最初のフォルダを、上から順に探して配置元にする', () => {
    const result = plan([
      file('top.png'),
      dir('first', [dir('deep', [file('a.anm')])]),
      dir('second', [file('b.anm')]),
    ]);

    expect(result).toMatchObject({
      status: 'install',
      scriptRoot: expect.stringMatching(/^first[\\/]deep$/),
      copies: ['a.anm'],
    });
  });

  it('直下にスクリプトがあれば、下の階層は見ない', () => {
    expect(plan([file('a.anm'), dir('sub', [file('b.anm')])])).toMatchObject({
      scriptRoot: '',
      copies: ['a.anm', 'sub'],
    });
  });

  it('説明書や古いバージョンなど、除外する名前は配置しない', () => {
    const result = plan([
      file('a.anm'),
      file('README.md'),
      file('Copyright'),
      file('note.txt'),
      file('x.zip'),
      file('x.aup'),
      dir('doc', []),
      dir('old', []),
      dir('old_v1', []),
      dir('img', []),
    ]);

    expect(result).toMatchObject({ copies: ['a.anm', 'img'] });
  });

  it('配置するものから、最初のスクリプトの名前でパッケージ情報を作る', () => {
    const result = plan([file('b.obj'), dir('img', []), file('a.anm')], {
      folder: 'cool',
      developer: 'dev',
      dependencies: ['dep/x'],
    });

    expect(result).toEqual({
      status: 'install',
      scriptRoot: '',
      copies: ['b.obj', 'img', 'a.anm'],
      package: {
        id: 'script_' + getHash('b'),
        name: 'b',
        overview: 'スクリプト',
        description: 'スクリプト一覧: b.obj, a.anm',
        developer: 'dev',
        dependencies: ['dep/x'],
        pageURL: 'https://example.com/s',
        downloadURLs: ['https://example.com/s'],
        latestVersion: '2026/12/13',
        files: [
          { filename: 'script/cool/b.obj', isDirectory: false },
          { filename: 'script/cool/img', isDirectory: true },
          { filename: 'script/cool/a.anm', isDirectory: false },
        ],
      },
    });
  });

  it('developer が無ければ - にする', () => {
    expect(plan([file('a.anm')])).toMatchObject({
      package: { developer: '-', dependencies: undefined },
    });
  });

  it('スクリプトが除外する名前にしか無ければ、配置はするがパッケージ情報は作らない', () => {
    expect(plan([file('readme.anm'), file('img.png')])).toEqual({
      status: 'install',
      scriptRoot: '',
      copies: ['img.png'],
      package: undefined,
    });
  });
});
