import { mkdtemp, pathExists, readJson, remove, writeJson } from 'fs-extra';
import { promises as fsPromises } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Ledger from './Ledger';

// 壊れた apm.json の読み込みテストでエラーログがテスト出力を汚さないようにする
vi.mock('electron-log', () => ({
  default: { error: vi.fn(), info: vi.fn() },
}));

/**
 * Ledger の特性化テスト。
 * トランザクション化(begin/commit)の前準備として、現行の
 * 「set/delete のたびに即座に apm.json へ書き込む」挙動を仕様として固定する。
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

      expect(await ledger.get('dataVersion')).toBe('3');
      expect(await ledger.get('core')).toEqual({});
      expect(await ledger.get('packages')).toEqual({});
    });

    it('apm.json が存在しなくても load だけではファイルを作成しない', async () => {
      const installationPath = await makeInstPath();
      await Ledger.load(installationPath);

      expect(await pathExists(Ledger.getPath(installationPath))).toBe(false);
    });

    it('apm.json が壊れているときは既定値になり、ファイルは書き換えられない', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      await fsPromises.writeFile(jsonPath, 'not a json {{{');

      const ledger = await Ledger.load(installationPath);

      expect(await ledger.get('dataVersion')).toBe('3');
      // 次の set まで壊れたファイルはそのまま残る(現行仕様)
      expect(await fsPromises.readFile(jsonPath, 'utf8')).toBe(
        'not a json {{{',
      );
    });

    it('中身が null の apm.json は壊れているものとして扱う', async () => {
      // typeof null === 'object' なので素通りしていた。素通りすると
      // dot-prop の setProperty が無言で何もせず、以後の書き込みが
      // 永久に捨てられる
      const installationPath = await makeInstPath();
      await fsPromises.writeFile(Ledger.getPath(installationPath), 'null');

      const ledger = await Ledger.load(installationPath);

      expect(await ledger.get('dataVersion')).toBe('3');
      // 既定値へ倒れていれば書き込みが効く
      await ledger.addPackage('author/plugin', '1.0');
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

      expect(await ledger.get('dataVersion')).toBe('3');
      await ledger.setCore('aviutl', '1.10');
      expect((await readJson(Ledger.getPath(installationPath))).core).toEqual({
        aviutl: '1.10',
      });
    });
  });

  describe('get / has', () => {
    it('ドット区切りのパスでネストした値を取得できる', async () => {
      const installationPath = await makeInstPath();
      await writeJson(Ledger.getPath(installationPath), {
        dataVersion: '3',
        core: { aviutl: '1.10', exedit: '0.92' },
        packages: {
          'author/plugin': { id: 'author/plugin', version: 'v1.0.0' },
        },
      });
      const ledger = await Ledger.load(installationPath);

      expect(await ledger.get('core.aviutl')).toBe('1.10');
      expect(await ledger.get('packages')).toEqual({
        'author/plugin': { id: 'author/plugin', version: 'v1.0.0' },
      });
      expect(await ledger.has('core.exedit')).toBe(true);
      expect(await ledger.has('core.missing')).toBe(false);
    });

    it('存在しないキーは undefined、defaultValue 指定時はそれを返す', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);

      expect(await ledger.get('convertMod')).toBeUndefined();
      expect(await ledger.get('convertMod', 0)).toBe(0);
      // キーが存在する場合は defaultValue を使わない
      expect(await ledger.get('dataVersion', 'fallback')).toBe('3');
      // 引数なし(空パス)はルートオブジェクトではなく undefined を返す(dot-prop 由来の現行仕様)
      expect(await ledger.get()).toBeUndefined();
    });
  });

  describe('set / delete(即時書き込み)', () => {
    it('set は即座にファイルへ書き込む(ファイルが無ければ新規作成する)', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      await ledger.set('core.aviutl', '1.10');

      // メモリ上のインスタンスを経由せず、ディスクの内容を直接検証する
      expect(await readJson(jsonPath)).toEqual({
        dataVersion: '3',
        core: { aviutl: '1.10' },
        packages: {},
      });
    });

    it('連続した set はそのたびに全体を書き込む', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      await ledger.set('core.aviutl', '1.10');
      const afterFirst = await readJson(jsonPath);
      await ledger.set('core.exedit', '0.92');
      const afterSecond = await readJson(jsonPath);

      expect(afterFirst.core).toEqual({ aviutl: '1.10' });
      expect(afterSecond.core).toEqual({ aviutl: '1.10', exedit: '0.92' });
    });

    it('delete はキーが無くてもファイルへ書き込み、親パスが辿れる限り true を返す', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      // 存在しないキーの delete でも save が走り、ファイルが作成される(現行仕様)
      // 戻り値は「削除したかどうか」ではなく「親パスまで辿れたかどうか」(dot-prop 由来の現行仕様)
      expect(await ledger.delete('core.missing')).toBe(true);
      expect(await pathExists(jsonPath)).toBe(true);
      // 中間パスが存在しない場合のみ false
      expect(await ledger.delete('nonexistent.parent.key')).toBe(false);

      await ledger.set('core.aviutl', '1.10');
      expect(await ledger.delete('core.aviutl')).toBe(true);
      expect((await readJson(jsonPath)).core).toEqual({});
    });
  });

  describe('setCore / addPackage / removePackage', () => {
    it('setCore と addPackage は所定のキーに書き込み、removePackage で消える', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      await ledger.setCore('aviutl', '1.10');
      await ledger.addPackage('author/plugin', 'v1.2.3');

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

      await ledger.addPackage('author/plugin.en', 'v1.0.0');

      expect(await ledger.get('packages')).toEqual({
        'author/plugin.en': { id: 'author/plugin.en', version: 'v1.0.0' },
      });
      expect(await ledger.hasPackage('author/plugin.en')).toBe(true);
      // 読み出し側は packages をフラットな Record として引く
      expect(
        ((await ledger.get('packages')) as Record<string, unknown>)[
          'author/plugin.en'
        ],
      ).toBeDefined();
    });

    it('ドットを含む ID と含まない ID が同居しても互いを壊さない', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);

      await ledger.addPackage('author/plugin.en', 'v1.0.0');
      await ledger.addPackage('author/plugin', 'v2.0.0');

      // パス経由だと addPackage('author/plugin') が
      // packages['author/plugin'] を丸ごと置き換えて前者を消していた
      expect(await ledger.get('packages')).toEqual({
        'author/plugin.en': { id: 'author/plugin.en', version: 'v1.0.0' },
        'author/plugin': { id: 'author/plugin', version: 'v2.0.0' },
      });
    });

    it('ドットを含む ID を削除しても空オブジェクトのゴミを残さない', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);

      await ledger.addPackage('author/plugin.en', 'v1.0.0');
      await ledger.removePackage('author/plugin.en');

      expect(await ledger.get('packages')).toEqual({});
    });
  });

  describe('transaction(まとめ書き)', () => {
    it('中の set は書き込みを遅延し、抜けるときに 1 回だけ書き込む', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      await ledger.transaction(async () => {
        await ledger.set('core.aviutl', '1.10');
        await ledger.set('core.exedit', '0.92');

        // 抜けるまではディスクに書き込まれない
        expect(await pathExists(jsonPath)).toBe(false);
        // read-your-writes: メモリ上では set した値が見える
        expect(await ledger.get('core.aviutl')).toBe('1.10');
        expect(await ledger.has('core.exedit')).toBe(true);
      });

      expect(await readJson(jsonPath)).toEqual({
        dataVersion: '3',
        core: { aviutl: '1.10', exedit: '0.92' },
        packages: {},
      });
    });

    it('中の delete も遅延され、戻り値の意味は変わらない', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      await writeJson(jsonPath, {
        dataVersion: '3',
        core: { aviutl: '1.10' },
        packages: {},
      });
      const ledger = await Ledger.load(installationPath);

      await ledger.transaction(async () => {
        // 戻り値は「親パスまで辿れたかどうか」(即時書き込み時と同じ)
        expect(await ledger.delete('core.aviutl')).toBe(true);
        expect(await ledger.delete('nonexistent.parent.key')).toBe(false);
        expect((await readJson(jsonPath)).core).toEqual({ aviutl: '1.10' });
      });

      expect((await readJson(jsonPath)).core).toEqual({});
    });

    it('変更がないまま抜けてもファイルを書き込まない', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);

      await ledger.transaction(async () => {
        // 存在しないキーの delete はオブジェクトを変更しないため dirty にならない
        await ledger.delete('nonexistent.parent.key');
      });

      expect(await pathExists(Ledger.getPath(installationPath))).toBe(false);
    });

    it('抜けた後の set は従来どおり即時書き込みに戻る', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      await ledger.transaction(async () => {
        await ledger.set('core.aviutl', '1.10');
      });

      await ledger.set('core.exedit', '0.92');
      expect((await readJson(jsonPath)).core).toEqual({
        aviutl: '1.10',
        exedit: '0.92',
      });
    });

    it('中で例外が起きても中断までの変更を書き込み、例外は呼び出し元へ伝わる', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      await expect(
        ledger.transaction(async () => {
          await ledger.set('core.aviutl', '1.10');
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');

      expect((await readJson(jsonPath)).core).toEqual({ aviutl: '1.10' });
    });

    it('中で例外が起きた後も set は即時書き込みに戻る(トランザクションを閉じ忘れない)', async () => {
      const installationPath = await makeInstPath();
      const jsonPath = Ledger.getPath(installationPath);
      const ledger = await Ledger.load(installationPath);

      await expect(
        ledger.transaction(async () => {
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');

      // 閉じ忘れると以降の set が遅延側へ落ち、二度と書き込まれない
      await ledger.set('core.exedit', '0.92');
      expect((await readJson(jsonPath)).core).toEqual({ exedit: '0.92' });
    });
  });

  describe('round-trip', () => {
    it('書き込んだ内容がディスクへ反映され、読み直しても同じ値になる', async () => {
      const installationPath = await makeInstPath();

      const writer = await Ledger.load(installationPath);
      await writer.setCore('aviutl', '1.10');
      await writer.setCore('exedit', '0.92');
      await writer.addPackage('author/plugin', 'v1.2.3');

      expect(await readJson(Ledger.getPath(installationPath))).toEqual({
        dataVersion: '3',
        core: { aviutl: '1.10', exedit: '0.92' },
        packages: {
          'author/plugin': { id: 'author/plugin', version: 'v1.2.3' },
        },
      });

      const reader = await Ledger.load(installationPath);
      expect(await reader.get('core.aviutl')).toBe('1.10');
      expect(await reader.get('core.exedit')).toBe('0.92');
      expect(await reader.get('packages.author/plugin')).toEqual({
        id: 'author/plugin',
        version: 'v1.2.3',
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
        installer.addPackage('author/installed', '1.0'),
        adopter.addPackage('author/adopted', '2.0'),
      ]);

      const json = await readJson(Ledger.getPath(installationPath));
      expect(Object.keys(json.packages).sort()).toEqual([
        'author/adopted',
        'author/installed',
      ]);
    });

    it('トランザクション中の変更は別経路の load からも見える', async () => {
      const installationPath = await makeInstPath();

      const writer = await Ledger.load(installationPath);
      await writer.transaction(async () => {
        await writer.setCore('aviutl', '1.10');

        const reader = await Ledger.load(installationPath);
        expect(await reader.get('core.aviutl')).toBe('1.10');
      });
    });
  });

  describe('原子書き込み', () => {
    it('書き込みに失敗しても apm.json は前の内容のまま残る', async () => {
      const installationPath = await makeInstPath();
      const ledger = await Ledger.load(installationPath);
      await ledger.setCore('aviutl', '1.10');

      // フォルダを書き込み禁止にして一時ファイルの作成を失敗させる
      await fsPromises.chmod(installationPath, 0o555);
      try {
        await expect(ledger.setCore('aviutl', '1.20')).rejects.toThrow();
      } finally {
        await fsPromises.chmod(installationPath, 0o755);
      }

      const json = await readJson(Ledger.getPath(installationPath));
      expect(json.core.aviutl).toBe('1.10');
    });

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
