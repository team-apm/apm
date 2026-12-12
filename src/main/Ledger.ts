import log from 'electron-log';
import { readJson, remove, rename, writeJson } from 'fs-extra';
import path from 'node:path';
import { type LedgerObject } from '../types/ledger';

// 導入記録(ユビキタス言語の Ledger)。ディスク上の実体はインストール
// フォルダ直下の apm.json で、ファイル名は互換のため変えない
class Ledger {
  // 同一 apm.json のインスタンスをプロセス内で共有する。load ごとに別の
  // メモリコピーを作ると、並行する read-modify-write(インストールの
  // addPackage と、一覧再取得 query 内の整合性採認など)が互いの書き込みを
  // 全体書き戻しで消し合う(lost update)。操作単位のミューテックスで直列化
  // する案は全サービスの呼び出し境界の再定義が必要で差分が大きく、単一
  // プロセスなら共有オブジェクト化で同じ効果が得られるため採らない。
  // プロセス間の競合は index.ts の requestSingleInstanceLock で防ぐ(2 個目は
  // 起動しない)。ただしロックは userData 単位なので、_Dev の開発起動と製品版が
  // 同じインストール先を指す構成だけは防げない
  private static instances = new Map<string, Promise<Ledger>>();

  // 生成は必ず静的ファクトリ(load)経由で、new した直後に load() を呼ぶ。
  // load() は成功・失敗のどちらの経路でもこの 2 つを設定するが、
  // コンストラクタからは追えないため明示する
  private path!: string;
  private object!: LedgerObject;
  // 同じファイルへの writeJson が並行すると内容が交錯しうるため直列化する
  private saveQueue: Promise<void> = Promise.resolve();

  /**
   * Gets the path to `apm.json`.
   * @param {string} [installationPath] - The path to the installation directory.
   * @returns {string} The path to `apm.json`.
   */
  public static getPath(installationPath: string): string {
    return path.join(installationPath, 'apm.json');
  }

  /**
   * Creates an instance of Ledger. Instances are shared per installation
   * so that concurrent operations see and modify the same object.
   * @param {string} [installationPath] - The path to the installation directory.
   * @returns {Promise<Ledger>} A promise that resolves with the instance of Ledger.
   */
  public static async load(installationPath: string): Promise<Ledger> {
    const jsonPath = path.resolve(this.getPath(installationPath));
    let instance = this.instances.get(jsonPath);
    if (!instance) {
      instance = new Ledger().load(jsonPath);
      this.instances.set(jsonPath, instance);
    }
    return await instance;
  }

  /**
   * Loads the object parsed from `apm.json`.
   * @param {string} path - The path to the `apm.json` file.
   * @returns {Promise<Ledger>} A promise that resolves with the instance of Ledger.
   */
  private async load(path: string): Promise<Ledger> {
    this.path = path;

    try {
      const value: unknown = await readJson(path);
      // typeof null === 'object' なので null と配列も通ってしまう。通すと
      // 書き込みが例外になり(null)、あるいは JSON.stringify が付加プロパティを
      // 落として(配列)、以後の書き込みが永久に捨てられる。壊れたファイルとして
      // 既定値へ倒す
      if (
        value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value)
      ) {
        this.object = value as LedgerObject;
      } else {
        throw new Error('Invalid apm.json.');
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') log.error(e);
      this.object = {
        dataVersion: '3',
        core: {},
        packages: {},
      };
    }

    return this;
  }

  /**
   * Save the object to `apm.json`.
   * @returns {Promise<void>} A promise that resolves when the object is saved.
   */
  private save(): Promise<void> {
    // 一時ファイルへ書いてから rename する。実ファイルへ直接 writeJson
    // すると、書き込み中の電断・強制終了・ディスクフルで apm.json が
    // 途中まで書かれた不正 JSON として残り、次回 load() が既定値へ
    // フォールバックして導入記録が読めなくなる。同一ディレクトリなら
    // rename は同じファイルシステム上の操作なので原子的に置き換わる
    // (config.json 側は electron-store が同じことをしている)。
    // 一時ファイル名を固定にできるのは saveQueue で直列化しているため
    const queued = this.saveQueue.then(async () => {
      const tempPath = this.path + '.tmp';
      try {
        await writeJson(tempPath, this.object, { spaces: 2 });
        await rename(tempPath, this.path);
      } catch (e) {
        // 書き損じた一時ファイルを残さない(次回の rename が
        // 中途半端な内容を本体へ持ち込まないようにする)
        await remove(tempPath).catch(() => undefined);
        throw e;
      }
    });
    // 失敗は呼び出し元へは queued で伝播させ、後続の書き込みは止めない
    this.saveQueue = queued.catch(() => {});
    return queued;
  }

  /**
   * Gets the recorded version of the core program.
   * @param {'aviutl' | 'exedit'} program - A name of the program
   * @returns {Promise<string | undefined>} The version, or undefined if not recorded.
   */
  public async getCore(
    program: 'aviutl' | 'exedit',
  ): Promise<string | undefined> {
    return this.object.core?.[program];
  }

  /**
   * Sets the core version to `apm.json`.
   * @param {'aviutl' | 'exedit'} program - A name of the program
   * @param {string} version - A version of the program
   */
  public async setCore(program: 'aviutl' | 'exedit', version: string) {
    if (typeof this.object.core !== 'object' || this.object.core === null)
      this.object.core = {};
    this.object.core[program] = version;
    await this.save();
  }

  /**
   * Gets the data version of `apm.json`.
   * @returns {Promise<string | undefined>} The data version, or undefined for v1.
   */
  public async getDataVersion(): Promise<string | undefined> {
    return this.object.dataVersion;
  }

  /**
   * Gets the mod time of the id-conversion dictionary last applied.
   * @returns {Promise<number>} The mod time, or 0 if never applied.
   */
  public async getConvertMod(): Promise<number> {
    return this.object.convertMod ?? 0;
  }

  /**
   * Gets the packages record of `apm.json`.
   * packagesRecord() を通さないのは、packages キーの無い apm.json で
   * 呼び出し側が例外で止まる挙動を、型付けの変更では変えないため。
   * @returns {Promise<LedgerObject['packages']>} The packages record.
   */
  public async getPackages(): Promise<LedgerObject['packages']> {
    return this.object.packages;
  }

  /**
   * Replaces the packages record and updates the given fields, writing once.
   * パッケージと dataVersion / convertMod を別々に書くと、間で落ちたときに
   * 変換済みのパッケージと変換前の dataVersion / convertMod が残る。
   * @param {LedgerObject['packages']} packages - The new packages record
   * @param {Pick<LedgerObject, 'dataVersion' | 'convertMod'>} fields - The fields to update
   */
  public async replacePackages(
    packages: LedgerObject['packages'],
    fields: Partial<Pick<LedgerObject, 'dataVersion' | 'convertMod'>>,
  ) {
    Object.assign(this.object, { packages, ...fields });
    await this.save();
  }

  /**
   * Returns the packages record, creating it when the loaded `apm.json`
   * does not have one.
   * @returns {LedgerObject['packages']} The packages record.
   */
  private packagesRecord(): LedgerObject['packages'] {
    this.object.packages ??= {};
    return this.object.packages;
  }

  /**
   * Checks whether the package is recorded in `apm.json`.
   * @param {string} id - The ID of the package
   * @returns {Promise<boolean>} Whether the package is recorded.
   */
  public async hasPackage(id: string): Promise<boolean> {
    return Object.hasOwn(this.packagesRecord(), id);
  }

  /**
   * Adds the information of the package to `apm.json`.
   * @param {string} id - The ID of the package
   * @param {string} version - The version of the package
   */
  public async addPackage(id: string, version: string) {
    await this.addPackages([{ id, version }]);
  }

  /**
   * Adds the information of the packages to `apm.json`, writing once.
   * @param {{ id: string; version: string }[]} entries - The packages to add
   */
  public async addPackages(entries: { id: string; version: string }[]) {
    if (entries.length === 0) return;
    const packages = this.packagesRecord();
    for (const { id, version } of entries) packages[id] = { id, version };
    await this.save();
  }

  /**
   * Removes the information of the package from `apm.json`.
   * @param {string} id - The ID of the package
   */
  public async removePackage(id: string) {
    const packages = this.packagesRecord();
    if (Object.hasOwn(packages, id)) delete packages[id];
    await this.save();
  }
}

export default Ledger;
