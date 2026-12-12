import { mkdtemp, remove, writeFile } from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PackageState } from '../types/packageState';
import {
  computePackagesStatus,
  detectPackageTypes,
  getInstalledVersionOfPackage,
  getManuallyInstalledFiles,
  parsePackageType,
  states,
} from './packageUtil';

// 旧 src/renderer/main/packageUtil.ts の計算部分の特性化テスト

/**
 * Creates a package item for testing.
 * @param {string} id - The package ID.
 * @param {object} [overrides] - Overrides of the package info and status.
 * @param {object[]} [overrides.files] - Files of the package.
 * @param {string[]} [overrides.dependencies] - Dependencies of the package.
 * @param {string[]} [overrides.conflicts] - Conflicts of the package.
 * @param {string} [overrides.installationStatus] - An installation status.
 * @param {string} [overrides.version] - An installed version.
 * @returns {PackageState} The created package item.
 */
function makePackage(
  id: string,
  overrides: {
    files?: object[];
    dependencies?: string[];
    conflicts?: string[];
    installationStatus?: string;
    version?: string;
  } = {},
): PackageState {
  return {
    id,
    info: {
      id,
      files: overrides.files ?? [
        { filename: `plugins/${id.split('/')[1] ?? id}.auf` },
      ],
      dependencies: overrides.dependencies,
      conflicts: overrides.conflicts,
    },
    installationStatus: overrides.installationStatus ?? states.installed,
    version: overrides.version,
  } as unknown as PackageState;
}

describe('parsePackageType', () => {
  it('plugin は 5 種の表示名に展開される', () => {
    expect(parsePackageType(['plugin'])).toEqual([
      '入力',
      '出力',
      'フィルター',
      '色変換',
      '言語',
    ]);
  });

  it('script は 6 種の表示名に展開される', () => {
    expect(parsePackageType(['script'])).toHaveLength(6);
  });

  it('個別タイプはそれぞれの表示名になり、未知のタイプは不明になる', () => {
    expect(parsePackageType(['filter', 'animation', 'unknown-type'])).toEqual([
      'フィルター',
      'アニメーション効果',
      '不明',
    ]);
  });
});

describe('detectPackageTypes', () => {
  it('拡張子からタイプを判定し重複を除く', () => {
    expect(
      detectPackageTypes([
        { filename: 'plugins/a.auf' },
        { filename: 'plugins/b.auf' },
        { filename: 'script/c.anm' },
      ] as Parameters<typeof detectPackageTypes>[0]),
    ).toEqual(['filter', 'animation']);
  });

  it('対象外の拡張子は無視される', () => {
    expect(
      detectPackageTypes([{ filename: 'readme.txt' }] as Parameters<
        typeof detectPackageTypes
      >[0]),
    ).toEqual([]);
  });
});

describe('getManuallyInstalledFiles', () => {
  it('apm.json 管理下のパッケージのファイルを除外する', () => {
    const packages = [
      makePackage('author/pkg', {
        files: [{ filename: 'plugins/pkg.auf' }],
      }),
    ];
    expect(
      getManuallyInstalledFiles(
        ['plugins/pkg.auf', 'plugins/manual.auf'],
        { 'author/pkg': { id: 'author/pkg', version: '1.0' } },
        packages,
      ),
    ).toEqual(['plugins/manual.auf']);
  });

  it('isDirectory のファイルは前方一致で除外する', () => {
    const packages = [
      makePackage('author/pkg', {
        files: [{ filename: 'script/pkgdir', isDirectory: true }],
      }),
    ];
    expect(
      getManuallyInstalledFiles(
        ['script/pkgdir/a.anm', 'script/other.anm'],
        { 'author/pkg': { id: 'author/pkg', version: '1.0' } },
        packages,
      ),
    ).toEqual(['script/other.anm']);
  });

  it('名前が前方一致するだけの別エントリは除外しない', () => {
    // 実データの衝突: oov/GCMZDrops の "GCMZDrops"(ディレクトリ)が
    // oov/PSDToolKit の "GCMZDrops.auf" を巻き込んでいた
    const packages = [
      makePackage('oov/GCMZDrops', {
        files: [{ filename: 'GCMZDrops', isDirectory: true }],
      }),
    ];
    expect(
      getManuallyInstalledFiles(
        ['GCMZDrops.auf', 'GCMZDrops/inner.anm'],
        { 'oov/GCMZDrops': { id: 'oov/GCMZDrops', version: '1.0' } },
        packages,
      ),
    ).toEqual(['GCMZDrops.auf']);
  });

  it('末尾スラッシュ付きのディレクトリ指定でも配下を除外できる', () => {
    // 実データに "script/ANM_ssd/" のような書き方がある
    const packages = [
      makePackage('satsuki/satsuki', {
        files: [{ filename: 'script/ANM_ssd/', isDirectory: true }],
      }),
    ];
    expect(
      getManuallyInstalledFiles(
        ['script/ANM_ssd/a.anm', 'script/ANM_ssd2/b.anm'],
        { 'satsuki/satsuki': { id: 'satsuki/satsuki', version: '1.0' } },
        packages,
      ),
    ).toEqual(['script/ANM_ssd2/b.anm']);
  });

  it('apm.json に無いパッケージのファイルは除外しない', () => {
    const packages = [
      makePackage('author/pkg', {
        files: [{ filename: 'plugins/pkg.auf' }],
      }),
    ];
    expect(
      getManuallyInstalledFiles(['plugins/pkg.auf'], {}, packages),
    ).toEqual(['plugins/pkg.auf']);
  });
});

describe('getInstalledVersionOfPackage', () => {
  const tempDirs: string[] = [];

  /**
   * Creates a temporary directory removed after each test.
   * @param {string} prefix - A prefix of the directory name.
   * @returns {Promise<string>} The created directory.
   */
  async function makeTempDir(prefix: string) {
    const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  it('apm.json に無くファイルも無ければ未インストール', async () => {
    const inst = await makeTempDir('apm-pkgstatus-');
    const p = makePackage('author/pkg', {
      files: [{ filename: 'pkg.auf' }],
    });
    expect(getInstalledVersionOfPackage(p, [], [], {}, inst)).toEqual([
      states.notInstalled,
      undefined,
    ]);
  });

  it('ファイルが手動インストール扱いなら手動インストール済み', async () => {
    const inst = await makeTempDir('apm-pkgstatus-');
    const p = makePackage('author/pkg', {
      files: [{ filename: 'pkg.auf' }],
    });
    expect(
      getInstalledVersionOfPackage(p, ['pkg.auf'], ['pkg.auf'], {}, inst),
    ).toEqual([states.manuallyInstalled, undefined]);
  });

  it('ファイルはあるが apm.json に無ければ他バージョンがインストール済み', async () => {
    const inst = await makeTempDir('apm-pkgstatus-');
    const p = makePackage('author/pkg', {
      files: [{ filename: 'pkg.auf' }],
    });
    expect(getInstalledVersionOfPackage(p, ['pkg.auf'], [], {}, inst)).toEqual([
      states.otherInstalled,
      undefined,
    ]);
  });

  it('apm.json にあり実ファイルの検証が通ればインストール済み + バージョン', async () => {
    const inst = await makeTempDir('apm-pkgstatus-');
    await writeFile(path.join(inst, 'pkg.auf'), '');
    const p = makePackage('author/pkg', {
      files: [{ filename: 'pkg.auf' }],
    });
    expect(
      getInstalledVersionOfPackage(
        p,
        ['pkg.auf'],
        [],
        { 'author/pkg': { id: 'author/pkg', version: '1.2' } },
        inst,
      ),
    ).toEqual([states.installed, '1.2']);
  });

  it('apm.json にあるが実ファイルが欠けていれば未導入ファイルあり', async () => {
    const inst = await makeTempDir('apm-pkgstatus-');
    const p = makePackage('author/pkg', {
      files: [{ filename: 'pkg.auf' }],
    });
    expect(
      getInstalledVersionOfPackage(
        p,
        [],
        [],
        { 'author/pkg': { id: 'author/pkg', version: '1.2' } },
        inst,
      ),
    ).toEqual([states.installedButBroken, undefined]);
  });

  it('isObsolete を含むパッケージは検証せずインストール済みになる', async () => {
    const inst = await makeTempDir('apm-pkgstatus-');
    const p = makePackage('author/pkg', {
      files: [
        { filename: 'pkg.auf' },
        { filename: 'old.auf', isObsolete: true },
      ],
    });
    expect(
      getInstalledVersionOfPackage(
        p,
        [],
        [],
        { 'author/pkg': { id: 'author/pkg', version: '1.2' } },
        inst,
      ),
    ).toEqual([states.installed, '1.2']);
  });

  it('isInstallOnly のファイルは判定に使わない', async () => {
    const inst = await makeTempDir('apm-pkgstatus-');
    const p = makePackage('author/pkg', {
      files: [
        { filename: 'shared.dll', isInstallOnly: true },
        { filename: 'pkg.auf' },
      ],
    });
    // shared.dll が存在しても otherInstalled にはならない
    expect(
      getInstalledVersionOfPackage(p, ['shared.dll'], [], {}, inst),
    ).toEqual([states.notInstalled, undefined]);
  });
});

describe('computePackagesStatus', () => {
  let results: PackageState[] = [];
  const compute = (...args: Parameters<typeof computePackagesStatus>) => {
    const result = computePackagesStatus(...args);
    results.push(...result);
    return result;
  };

  afterEach(() => {
    // どの fixture でも、インストール不可には一覧に出せる理由が少なくとも 1 つある
    for (const p of results.filter((r) => r.doNotInstall)) {
      expect(
        (p.unmetDependencies ?? []).length > 0 ||
          (p.conflictingWith ?? []).length > 0 ||
          p.installationStatus === states.otherInstalled,
        p.id,
      ).toBe(true);
    }
    results = [];
  });

  it('依存の無いパッケージはインストール可能', () => {
    const result = compute(
      [makePackage('author/a', { installationStatus: states.notInstalled })],
      '1.10',
      '0.92',
    );
    expect(result[0].doNotInstall).toBe(false);
    expect(result[0].detached).toEqual([]);
  });

  it('aviutl 疑似 ID はインストール中のバージョンと一致すれば満たされる', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.notInstalled,
          dependencies: ['aviutl1.10'],
        }),
        makePackage('author/b', {
          installationStatus: states.notInstalled,
          dependencies: ['aviutl1.00'],
        }),
      ],
      '1.10',
      '0.92',
    );
    expect(result[0].doNotInstall).toBe(false);
    expect(result[1].doNotInstall).toBe(true);
  });

  it('依存の or 指定(|)はどれか 1 つ満たせばよい', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.notInstalled,
          dependencies: ['aviutl9.99|exedit0.92'],
        }),
      ],
      '1.10',
      '0.92',
    );
    expect(result[0].doNotInstall).toBe(false);
  });

  it('未導入でも、満たせない依存が unmetDependencies に入る', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.notInstalled,
          dependencies: ['exedit0.93rc1'],
        }),
      ],
      '1.10',
      '0.92',
    );
    // 導入前でも「何が足りないか」が分かる(detached は導入済みしか埋めない)
    expect(result[0].doNotInstall).toBe(true);
    expect(result[0].unmetDependencies).toEqual(['exedit0.93rc1']);
    expect(result[0].detached).toEqual([]);
  });

  it('満たせている依存は unmetDependencies に入らない', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.notInstalled,
          dependencies: ['exedit0.92', 'aviutl9.99'],
        }),
      ],
      '1.10',
      '0.92',
    );
    expect(result[0].unmetDependencies).toEqual(['aviutl9.99']);
  });

  it('他バージョンが導入済みのときは unmetDependencies が空になる', () => {
    const result = compute(
      [makePackage('author/a', { installationStatus: states.otherInstalled })],
      '1.10',
      '0.92',
    );
    expect(result[0].doNotInstall).toBe(true);
    expect(result[0].unmetDependencies).toEqual([]);
  });

  it('成立している競合が conflictingWith に入る', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.notInstalled,
          conflicts: ['author/b'],
        }),
        makePackage('author/b', { installationStatus: states.installed }),
      ],
      '1.10',
      '0.92',
    );
    expect(result[0].doNotInstall).toBe(true);
    expect(result[0].conflictingWith).toEqual(['author/b']);
    // 相手が入っていないほうは競合が成立しない
    expect(result[1].conflictingWith).toEqual([]);
  });

  it('成立していない競合は conflictingWith に入らない', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.notInstalled,
          conflicts: ['author/b'],
        }),
        makePackage('author/b', { installationStatus: states.notInstalled }),
      ],
      '1.10',
      '0.92',
    );
    expect(result[0].doNotInstall).toBe(false);
    expect(result[0].conflictingWith).toEqual([]);
  });

  it('他バージョンがインストール済みのパッケージはインストール不可', () => {
    const result = compute(
      [makePackage('author/a', { installationStatus: states.otherInstalled })],
      '1.10',
      '0.92',
    );
    expect(result[0].doNotInstall).toBe(true);
  });

  it('conflicts に指定した相手がインストール済みならインストール不可', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.notInstalled,
          conflicts: ['author/b'],
        }),
        makePackage('author/b', {
          installationStatus: states.installed,
          version: '1.0',
        }),
      ],
      '1.10',
      '0.92',
    );
    expect(result[0].doNotInstall).toBe(true);
  });

  it('インストール済みで依存が未導入なら detached に依存候補が入る', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.installed,
          version: '1.0',
          dependencies: ['author/dep'],
        }),
        makePackage('author/dep', {
          installationStatus: states.notInstalled,
        }),
      ],
      '1.10',
      '0.92',
    );
    expect(result[0].detached?.map((p) => p.id)).toEqual(['author/dep']);
  });

  it('バージョン指定付きの依存も、そのパッケージがあれば導入できる', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.notInstalled,
          dependencies: ['author/dep<=r43_42'],
        }),
        makePackage('author/dep', { installationStatus: states.notInstalled }),
      ],
      '1.10',
      '0.92',
    );
    expect(result[0].doNotInstall).toBe(false);
    expect(result[0].unmetDependencies).toEqual([]);
  });

  it('依存のバージョン指定(>=)を満たさなければ、その依存が detached の候補になる', () => {
    const base = (depVersion: string) => [
      makePackage('author/a', {
        installationStatus: states.installed,
        version: '1.0',
        dependencies: ['author/dep>=2.0|author/alt'],
      }),
      makePackage('author/dep', {
        installationStatus: states.installed,
        version: depVersion,
      }),
      makePackage('author/alt', {
        installationStatus: states.notInstalled,
      }),
    ];
    // 1.5 < 2.0 なので未充足 → 入れ直せば満たせる author/dep が先に候補になる
    const withOld = compute(base('1.5'), '1.10', '0.92');
    expect(withOld[0].detached?.map((p) => p.id)).toEqual(['author/dep']);

    // 2.1 >= 2.0 で充足 → detached なし
    const withNew = compute(base('2.1'), '1.10', '0.92');
    expect(withNew[0].detached).toEqual([]);
  });

  it('依存が循環していても落ちず、循環したパッケージはインストール不可になる', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.notInstalled,
          dependencies: ['author/b'],
        }),
        makePackage('author/b', {
          installationStatus: states.notInstalled,
          dependencies: ['author/a'],
        }),
      ],
      '1.10',
      '0.92',
    );
    expect(result.map((p) => p.doNotInstall)).toEqual([true, true]);
  });

  it('自分自身に依存していても落ちない', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.notInstalled,
          dependencies: ['author/a'],
        }),
      ],
      '1.10',
      '0.92',
    );
    expect(result[0].doNotInstall).toBe(true);
  });

  it('循環に巻き込まれていないパッケージの判定は変わらない', () => {
    const result = compute(
      [
        makePackage('author/a', {
          installationStatus: states.notInstalled,
          dependencies: ['author/b'],
        }),
        makePackage('author/b', {
          installationStatus: states.notInstalled,
          dependencies: ['author/a'],
        }),
        makePackage('author/ok', {
          installationStatus: states.notInstalled,
          dependencies: ['aviutl1.10'],
        }),
      ],
      '1.10',
      '0.92',
    );
    expect(result[2].doNotInstall).toBe(false);
  });
});
