import { promises as fsPromises } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, pathExists, readJson, remove, writeJson } from 'fs-extra';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PackageId } from '../shared/packageId';
import Ledger from './Ledger';

// 壊れた apm.json の読み込みテストでエラーログがテスト出力を汚さないようにする
vi.mock('electron-log', () => ({
  default: { error: vi.fn(), info: vi.fn() },
}));

/**
 * Ledger の特性化テスト。書き込みのたびに apm.json へ書く挙動を、
 * ディスクの内容で固定する。
 */
describe('Ledger', () => {
  const tempDirs: string[] = [];

  const makeInstPath = async (): Promise<string> => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'apm-json-'));
    tempDirs.push(dir);
    return dir;
  };

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  describe('getPath', () => {
    it('インストールディレクトリ直下の apm.json を指す', () => {
      expect(Ledger.getPath('/foo/bar')).toBe(
        path.join('/foo/bar', 'apm.json'),
      );
    });
  });

  describe('load', () => {
    it('apm.json が存在しないときは既定のオブジェクトで初期化される', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);

      await ledger.removePackage('author/missing');

      expect(await readJson(Ledger.getPath(installationPath))).toEqual({
        dataVersion: '3',
        core: {},
        packages: {},
      });
    });

    it('apm.json が存在しなくても load だけではファイルを作成しない', async () => {
      const installationPath = await makeInstPath();
      await Ledger.load(installationPath);

      expect(await pathExists(Ledger.getPath(installationPath))).toBe(false);
    });

    it('apm.json が壊れているときは退避してから既定値で始める', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      await fsPromises.writeFile(jsonPath, 'not a json {{{');

      const ledger = await Ledger.load(installationPath);
      await ledger.removePackage('author/missing');

      const backups = (await fsPromises.readdir(installationPath)).filter(
        (name) => name.startsWith('apm.json.broken-'),
      );
      expect(backups).toHaveLength(1);
      expect(
        await fsPromises.readFile(
          path.join(installationPath, backups[0]),
          'utf8',
        ),
      ).toBe('not a json {{{');
      expect(await readJson(jsonPath)).toEqual({
        dataVersion: '3',
        core: {},
        packages: {},
      });
    });

    describe('load のあとに apm.json がほかから書き込まれたとき', () => {
      const recorded = {
        dataVersion: '3',
        core: { aviutl: '1.10' },
        packages: { 'author/old': { id: 'author/old', version: '1.0' } },
      };

      it('次の load で読み直し、元の記録を残したまま書き足す', async () => {
        const installationPath = await makeInstPath();
        const jsonPath = Ledger.getPath(installationPath);
        await Ledger.load(installationPath);
        await writeJson(jsonPath, recorded);

        const ledger = await Ledger.load(installationPath);
        await ledger.addPackage('author/new' as PackageId, '2.0');

        expect(await readJson(jsonPath)).toEqual({
          ...recorded,
          packages: {
            ...recorded.packages,
            'author/new': { id: 'author/new', version: '2.0' },
          },
        });
      });

      it('並行する load の書き込みが、元の記録も互いの記録も消さない', async () => {
        const installationPath = await makeInstPath();
        const jsonPath = Ledger.getPath(installationPath);
        await Ledger.load(installationPath);
        await writeJson(jsonPath, recorded);

        await Promise.all(
          ['author/a', 'author/b'].map(async (id) => {
            const ledger = await Ledger.load(installationPath);
            await ledger.addPackage(id as PackageId, '2.0');
          }),
        );

        expect(Object.keys((await readJson(jsonPath)).packages).sort()).toEqual(
          ['author/a', 'author/b', 'author/old'],
        );
      });

      it('壊れた apm.json を退避したあとに書き戻されても、その記録を消さない', async () => {
        const installationPath = await makeInstPath();
        const jsonPath = Ledger.getPath(installationPath);
        await fsPromises.writeFile(jsonPath, 'not a json {{{');
        await Ledger.load(installationPath);
        await writeJson(jsonPath, recorded);

        const ledger = await Ledger.load(installationPath);
        await ledger.setCore('exedit', '0.92');

        expect(await readJson(jsonPath)).toEqual({
          ...recorded,
          core: { aviutl: '1.10', exedit: '0.92' },
        });
      });

      it('先に自分で書き込んでいても、書き戻された記録を消さない', async () => {
        const installationPath = await makeInstPath();
        const jsonPath = Ledger.getPath(installationPath);
        const started = await Ledger.load(installationPath);
        await started.setCore('aviutl', '1.10');
        await writeJson(jsonPath, recorded);

        const ledger = await Ledger.load(installationPath);
        await ledger.setCore('exedit', '0.92');

        expect(await readJson(jsonPath)).toEqual({
          ...recorded,
          core: { aviutl: '1.10', exedit: '0.92' },
        });
      });

      it('壊れた内容なら、元のファイルを退避し、持っている記録を書き込む', async () => {
        const installationPath = await makeInstPath();
        const jsonPath = Ledger.getPath(installationPath);
        await writeJson(jsonPath, recorded);
        await Ledger.load(installationPath);
        await fsPromises.writeFile(jsonPath, 'not a json {{{');

        const ledger = await Ledger.load(installationPath);
        await ledger.setCore('exedit', '0.92');

        expect(await readJson(jsonPath)).toEqual({
          ...recorded,
          core: { aviutl: '1.10', exedit: '0.92' },
        });
        const [backup] = (await fsPromises.readdir(installationPath)).filter(
          (name) => name.includes('.broken-'),
        );
        expect(
          await fsPromises.readFile(
            path.join(installationPath, backup),
            'utf-8',
          ),
        ).toBe('not a json {{{');
      });

      it.each([
        {
          name: 'packages が欄ごと壊れていれば、packages だけを持っている記録に戻す',
          restored: { core: { exedit: '0.92' }, packages: null },
          expected: {
            core: { exedit: '0.92' },
            packages: {
              ...recorded.packages,
              'author/a': { id: 'author/a', version: '1.0' },
              'author/b': { id: 'author/b', version: '1.0' },
            },
          },
        },
        {
          name: 'core だけが壊れていれば、空の packages に記録を復活させない',
          restored: { core: [], packages: {} },
          expected: { core: recorded.core, packages: {} },
        },
        {
          name: '壊れた ID だけを持っている記録に戻し、無い ID は復活させない',
          restored: {
            core: { aviutl: 1 },
            packages: { 'author/a': 'broken' },
          },
          expected: {
            core: { aviutl: '1.10' },
            packages: { 'author/a': { id: 'author/a', version: '1.0' } },
          },
        },
      ])('$name', async ({ restored, expected }) => {
        const installationPath = await makeInstPath();
        const jsonPath = Ledger.getPath(installationPath);
        await writeJson(jsonPath, recorded);
        const started = await Ledger.load(installationPath);
        await started.addPackages([
          { id: 'author/a' as PackageId, version: '1.0' },
          { id: 'author/b' as PackageId, version: '1.0' },
        ]);
        await writeJson(jsonPath, { dataVersion: '3', ...restored });

        const ledger = await Ledger.load(installationPath);
        await ledger.addPackage('author/new' as PackageId, '1.0');

        expect(await readJson(jsonPath)).toEqual({
          dataVersion: '3',
          core: expected.core,
          packages: {
            ...expected.packages,
            'author/new': { id: 'author/new', version: '1.0' },
          },
        });
        const [backup] = (await fsPromises.readdir(installationPath)).filter(
          (name) => name.includes('.broken-'),
        );
        expect(await readJson(path.join(installationPath, backup))).toEqual({
          dataVersion: '3',
          ...restored,
        });
      });

      it('更新日時とサイズが同じでも、書き戻された記録を消さない', async () => {
        const installationPath = await makeInstPath();
        const jsonPath = Ledger.getPath(installationPath);
        await writeJson(jsonPath, { ...recorded, core: { aviutl: '1.00' } });
        const time = new Date('2026-01-01T00:00:00Z');
        await fsPromises.utimes(jsonPath, time, time);
        await Ledger.load(installationPath);
        const { ctimeMs } = await fsPromises.stat(jsonPath);
        // 1 回だけ書き戻す形にしないのは、Windows では ctime の刻みが粗く、
        // 直前の書き込みと同じ値になって見分けられないことがあるため
        do {
          await writeJson(jsonPath, recorded);
          await fsPromises.utimes(jsonPath, time, time);
        } while ((await fsPromises.stat(jsonPath)).ctimeMs === ctimeMs);

        const ledger = await Ledger.load(installationPath);

        expect(await ledger.getCore('aviutl')).toBe('1.10');
      });

      it('壊れた内容を読んだあとで消されても、持っている記録を書き込める', async () => {
        const installationPath = await makeInstPath();
        const jsonPath = Ledger.getPath(installationPath);
        await writeJson(jsonPath, recorded);
        await Ledger.load(installationPath);
        await fsPromises.writeFile(jsonPath, 'not a json {{{');
        await Ledger.load(installationPath);
        await fsPromises.rm(jsonPath);

        const ledger = await Ledger.load(installationPath);
        await ledger.setCore('exedit', '0.92');

        expect(await readJson(jsonPath)).toEqual({
          ...recorded,
          core: { aviutl: '1.10', exedit: '0.92' },
        });
      });

      it('先に書き込みに失敗していても、元の記録を消さない', async () => {
        const installationPath = path.join(await makeInstPath(), 'unmounted');
        const jsonPath = Ledger.getPath(installationPath);
        const unmounted = await Ledger.load(installationPath);
        await expect(
          unmounted.addPackage('author/unsaved' as PackageId, '1.0'),
        ).rejects.toThrow();
        await fsPromises.mkdir(installationPath);
        await writeJson(jsonPath, recorded);

        const ledger = await Ledger.load(installationPath);
        await ledger.setCore('exedit', '0.92');

        expect(await readJson(jsonPath)).toEqual({
          ...recorded,
          core: { aviutl: '1.10', exedit: '0.92' },
        });
      });
    });

    it('壊れている以外の理由で読めないときは例外を投げ、次の load で読み直す', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      // ディレクトリを置くと readFile が EISDIR で失敗する(ロックや権限で
      // 読めない状況の代わり)
      await fsPromises.mkdir(jsonPath);

      await expect(Ledger.load(installationPath)).rejects.toThrow();
      expect(await pathExists(jsonPath)).toBe(true);

      await fsPromises.rmdir(jsonPath);
      await writeJson(jsonPath, {
        dataVersion: '3',
        core: { aviutl: '1.10' },
        packages: {},
      });
      const ledger = await Ledger.load(installationPath);
      expect(await ledger.getCore('aviutl')).toBe('1.10');
    });

    it('中身が null の apm.json は壊れているものとして扱う', async () => {
      const installationPath = await makeInstPath();
      await fsPromises.writeFile(Ledger.getPath(installationPath), 'null');

      const ledger = await Ledger.load(installationPath);

      // 既定値へ倒れていれば書き込みが効く
      await ledger.addPackage('author/plugin' as PackageId, '1.0');
      expect(await ledger.hasPackage('author/plugin')).toBe(true);
      expect(
        (await readJson(Ledger.getPath(installationPath))).packages,
      ).toEqual({ 'author/plugin': { id: 'author/plugin', version: '1.0' } });
    });

    it('中身が配列の apm.json は壊れているものとして扱う', async () => {
      // 配列だと setProperty は成功するが JSON.stringify が付加プロパティを
      // 落とすので、やはり書き込みが毎回失われる
      const installationPath = await makeInstPath();
      await fsPromises.writeFile(Ledger.getPath(installationPath), '[]');

      const ledger = await Ledger.load(installationPath);

      await ledger.setCore('aviutl', '1.10');
      expect((await readJson(Ledger.getPath(installationPath))).core).toEqual({
        aviutl: '1.10',
      });
    });
  });

  describe('形の崩れた apm.json', () => {
    const listBackups = async (installationPath: string) =>
      (await fsPromises.readdir(installationPath)).filter((name) =>
        name.startsWith('apm.json.broken-'),
      );

    it('壊れた記録だけを外し、ほかの記録を残したまま書き戻して元を退避する', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const original = {
        dataVersion: '3',
        core: { aviutl: '1.10' },
        packages: {
          'author/kept': { id: 'author/kept', version: '1.0' },
          'author/broken': null,
        },
      };
      await writeJson(jsonPath, original);

      const ledger = await Ledger.load(installationPath);

      expect(await ledger.hasPackage('author/kept')).toBe(true);
      expect(await ledger.hasPackage('author/broken')).toBe(false);
      expect(await readJson(jsonPath)).toEqual({
        dataVersion: '3',
        core: { aviutl: '1.10' },
        packages: { 'author/kept': { id: 'author/kept', version: '1.0' } },
      });
      const backups = await listBackups(installationPath);
      expect(backups).toHaveLength(1);
      expect(await readJson(path.join(installationPath, backups[0]))).toEqual(
        original,
      );
    });

    it('元を退避できないあいだは、外した記録を apm.json から消さない', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        vi.setSystemTime(new Date('2026-01-02T03:04:05.678Z'));
        const installationPath = await makeInstPath();
        const jsonPath = Ledger.getPath(installationPath);
        const original = {
          dataVersion: '3',
          core: {},
          packages: { 'author/broken': null },
        };
        await writeJson(jsonPath, original);
        // 退避先に同名のディレクトリを置き、複製を失敗させる
        await fsPromises.mkdir(`${jsonPath}.broken-2026-01-02T03-04-05-678Z`);

        const ledger = await Ledger.load(installationPath);
        await expect(
          ledger.addPackage('author/new' as PackageId, '1.0'),
        ).rejects.toThrow();

        expect(await readJson(jsonPath)).toEqual(original);
      } finally {
        vi.useRealTimers();
      }
    });

    it('packages が配列でも、そのあとの記録が書き込まれる', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      await writeJson(jsonPath, { dataVersion: '3', core: {}, packages: [] });

      const ledger = await Ledger.load(installationPath);
      await ledger.addPackage('author/plugin' as PackageId, '1.0');

      expect((await readJson(jsonPath)).packages).toEqual({
        'author/plugin': { id: 'author/plugin', version: '1.0' },
      });
    });

    it('旧バージョンが書いた形はそのまま読み、退避も書き戻しもしない', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const v1 = {
        core: { aviutl: '1.00' },
        packages: {
          'author/pkg': { id: 'author/pkg', version: '1.0', repository: 'x' },
        },
        convertMod: 1650000000000,
      };
      await writeJson(jsonPath, v1);

      const ledger = await Ledger.load(installationPath);

      expect(await ledger.getDataVersion()).toBeUndefined();
      expect(await ledger.getConvertMod()).toBe(1650000000000);
      expect(await readJson(jsonPath)).toEqual(v1);
      expect(await listBackups(installationPath)).toEqual([]);
    });
  });

  describe('既存の apm.json', () => {
    it('読み込んだ内容を保ったまま書き足す', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      await writeJson(jsonPath, {
        dataVersion: '3',
        core: { aviutl: '1.10' },
        packages: {
          'author/plugin': { id: 'author/plugin', version: 'v1.0.0' },
        },
        convertMod: 1,
      });
      const ledger = await Ledger.load(installationPath);

      expect(await ledger.hasPackage('author/plugin')).toBe(true);
      await ledger.setCore('exedit', '0.92');

      expect(await readJson(jsonPath)).toEqual({
        dataVersion: '3',
        core: { aviutl: '1.10', exedit: '0.92' },
        packages: {
          'author/plugin': { id: 'author/plugin', version: 'v1.0.0' },
        },
        convertMod: 1,
      });
    });
  });

  describe('即時書き込み', () => {
    it('setCore は即座にファイルへ書き込む(ファイルが無ければ新規作成する)', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      await ledger.setCore('aviutl', '1.10');

      // メモリ上のインスタンスを経由せず、ディスクの内容を直接検証する
      expect(await readJson(jsonPath)).toEqual({
        dataVersion: '3',
        core: { aviutl: '1.10' },
        packages: {},
      });
    });

    it('連続した書き込みはそのたびに全体を書き込む', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      await ledger.setCore('aviutl', '1.10');
      const afterFirst = await readJson(jsonPath);
      await ledger.setCore('exedit', '0.92');
      const afterSecond = await readJson(jsonPath);

      expect(afterFirst.core).toEqual({ aviutl: '1.10' });
      expect(afterSecond.core).toEqual({ aviutl: '1.10', exedit: '0.92' });
    });

    it('removePackage は記録が無くてもファイルへ書き込む', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);

      await ledger.removePackage('author/missing');

      expect(await pathExists(Ledger.getPath(installationPath))).toBe(true);
    });
  });

  describe('setCore / addPackage / removePackage', () => {
    it('setCore と addPackage は所定のキーに書き込み、removePackage で消える', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      await ledger.setCore('aviutl', '1.10');
      await ledger.addPackage('author/plugin' as PackageId, 'v1.2.3');

      expect(await readJson(jsonPath)).toEqual({
        dataVersion: '3',
        core: { aviutl: '1.10' },
        packages: {
          'author/plugin': { id: 'author/plugin', version: 'v1.2.3' },
        },
      });

      await ledger.removePackage('author/plugin');
      expect((await readJson(jsonPath)).packages).toEqual({});
    });

    it('ドットを含むパッケージ ID をそのままキーにする', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);

      await ledger.addPackage('author/plugin.en' as PackageId, 'v1.0.0');

      expect(
        (await readJson(Ledger.getPath(installationPath))).packages,
      ).toEqual({
        'author/plugin.en': { id: 'author/plugin.en', version: 'v1.0.0' },
      });
      expect(await ledger.hasPackage('author/plugin.en')).toBe(true);
    });

    it('ドットを含む ID と含まない ID が同居しても互いを壊さない', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);

      await ledger.addPackage('author/plugin.en' as PackageId, 'v1.0.0');
      await ledger.addPackage('author/plugin' as PackageId, 'v2.0.0');

      // パス経由だと addPackage('author/plugin') が
      // packages['author/plugin'] を丸ごと置き換えて前者を消していた
      expect(
        (await readJson(Ledger.getPath(installationPath))).packages,
      ).toEqual({
        'author/plugin.en': { id: 'author/plugin.en', version: 'v1.0.0' },
        'author/plugin': { id: 'author/plugin', version: 'v2.0.0' },
      });
    });

    it('ドットを含む ID を削除しても空オブジェクトのゴミを残さない', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);

      await ledger.addPackage('author/plugin.en' as PackageId, 'v1.0.0');
      await ledger.removePackage('author/plugin.en');

      expect(
        (await readJson(Ledger.getPath(installationPath))).packages,
      ).toEqual({});
    });
  });

  describe('addPackages', () => {
    it('複数のパッケージを 1 回の書き込みで記録する', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      await ledger.addPackages([
        { id: 'author/a' as PackageId, version: '1.0' },
        { id: 'author/b' as PackageId, version: '2.0' },
      ]);

      expect((await readJson(jsonPath)).packages).toEqual({
        'author/a': { id: 'author/a', version: '1.0' },
        'author/b': { id: 'author/b', version: '2.0' },
      });
    });

    it('空なら書き込まない', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);

      await ledger.addPackages([]);

      expect(await pathExists(Ledger.getPath(installationPath))).toBe(false);
    });
  });

  describe('round-trip', () => {
    it('書き込んだ内容がディスクへ反映される', async () => {
      const installationPath = await makeInstPath();

      const writer = await Ledger.load(installationPath);
      await writer.setCore('aviutl', '1.10');
      await writer.setCore('exedit', '0.92');
      await writer.addPackage('author/plugin' as PackageId, 'v1.2.3');

      expect(await readJson(Ledger.getPath(installationPath))).toEqual({
        dataVersion: '3',
        core: { aviutl: '1.10', exedit: '0.92' },
        packages: {
          'author/plugin': { id: 'author/plugin', version: 'v1.2.3' },
        },
      });
    });
  });

  describe('共有インスタンス', () => {
    it('同じインストール先の load は同一インスタンスを返す', async () => {
      const installationPath = await makeInstPath();

      const [a, b] = await Promise.all([
        Ledger.load(installationPath),
        Ledger.load(installationPath),
      ]);

      expect(a).toBe(b);
    });

    it('並行する 2 経路の書き込みが互いを消さない(lost update の防止)', async () => {
      const installationPath = await makeInstPath();

      // インストール(addPackage)と一覧再取得中の整合性採認のように、
      // 別々に load した 2 経路が同時に書き込む状況を再現する
      const [installer, adopter] = await Promise.all([
        Ledger.load(installationPath),
        Ledger.load(installationPath),
      ]);
      await Promise.all([
        installer.addPackage('author/installed' as PackageId, '1.0'),
        adopter.addPackage('author/adopted' as PackageId, '2.0'),
      ]);

      const json = await readJson(Ledger.getPath(installationPath));
      expect(Object.keys(json.packages).sort()).toEqual([
        'author/adopted',
        'author/installed',
      ]);
    });
  });

  it('書き込みの途中で load しても、まだ書いていない記録を消さない', async () => {
    const installationPath = await makeInstPath();
    const ledger = await Ledger.load(installationPath);
    await ledger.addPackage('author/a' as PackageId, '1.0');

    const saving = [
      ledger.addPackage('author/b' as PackageId, '1.0'),
      ledger.addPackage('author/c' as PackageId, '1.0'),
    ];
    await Promise.race(saving);
    await Ledger.load(installationPath);
    await Promise.all(saving);
    await (
      await Ledger.load(installationPath)
    ).addPackage('author/d' as PackageId, '1.0');

    expect(
      Object.keys(
        (await readJson(Ledger.getPath(installationPath))).packages,
      ).sort(),
    ).toEqual(['author/a', 'author/b', 'author/c', 'author/d']);
  });

  describe('原子書き込み', () => {
    it('書き損じた一時ファイルを残さない', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);
      await ledger.setCore('aviutl', '1.10');

      expect(
        (await fsPromises.readdir(installationPath)).filter((name) =>
          name.endsWith('.tmp'),
        ),
      ).toEqual([]);
    });
  });
});
