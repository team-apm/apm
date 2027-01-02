import path from 'node:path';
import log from 'electron-log';
// eslint-disable-next-line no-restricted-imports -- 読めない理由(ENOENT・構文エラー・それ以外)で扱いを分けるため、readJson と parseLedger を分けて呼ぶ
import { copy, readJson, readJsonSync, rename, statSync } from 'fs-extra';
import type { PackageId } from '../shared/packageId';
import { parseLedger } from '../shared/parse/ledger';
import { type LedgerObject } from '../types/ledger';
import { writeJsonAtomic } from './writeJsonAtomic';

export const backupPathOf = (path: string) =>
  `${path}.broken-${new Date().toISOString().replace(/[:.]/g, '-')}`;

const stampOf = (path: string) => {
  const stat = statSync(path, { throwIfNoEntry: false });
  // 更新日時とサイズだけにしないのは、日時を保って書き戻すと見分けられないため
  return stat && `${stat.ino}-${stat.ctimeMs}-${stat.mtimeMs}-${stat.size}`;
};

// 壊れていて parsed から外された分だけを、loaded の値に戻す。全体を合わせると、
// 正しく読めた欄に無い記録まで復活する
const restoreRemoved = (
  raw: Partial<Record<string, unknown>>,
  parsed: LedgerObject,
  loaded: LedgerObject,
) => {
  for (const field of ['core', 'packages'] as const) {
    if (raw[field] === undefined || loaded[field] === undefined) continue;
    const held: Record<string, unknown> = loaded[field];
    const kept: Record<string, unknown> | undefined = parsed[field];
    if (kept === undefined) {
      Object.assign(parsed, { [field]: held });
      continue;
    }
    for (const key of Object.keys(raw[field] as object))
      if (!Object.hasOwn(kept, key) && Object.hasOwn(held, key))
        kept[key] = held[key];
  }
};

// 導入記録(ユビキタス言語の Ledger)。ディスク上の実体はインストール
// フォルダ直下の apm.json で、ファイル名は互換のため変えない
class Ledger {
  // 同一 apm.json のインスタンスをプロセス内で共有する。load ごとに別の
  // メモリコピーを作ると、並行する read-modify-write(インストールの
  // addPackage と、一覧再取得時の整合性採認など)が互いの書き込みを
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
  // 後から呼んだ save の内容がファイルに残るよう直列化する
  private saveQueue: Promise<void> = Promise.resolve();
  // 崩れた記録を外したまま、元の apm.json をまだ退避できていないときの退避先
  private pendingBackup: string | undefined;
  // 最後に自分が読み書きした apm.json を見分ける値。無ければ undefined
  private stamp: string | undefined;
  private pendingSaves = 0;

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
      // 読めなかった結果を残すと、読めるようになっても再起動まで空の記録で
      // 動き、次の書き込みで apm.json を上書きしてしまう
      instance.catch(() => this.instances.delete(jsonPath));
    }
    const ledger = await instance;
    ledger.reloadIfReplaced();
    return ledger;
  }

  /**
   * Reloads `apm.json` if something other than this instance has written it.
   * 起動したあとで外付けドライブをつないだり、バックアップを書き戻したりすると、
   * 持っている記録で上書きして元の記録を消してしまうため。
   * 読み込みを非同期にしないのは、読んでいる間に足された記録を消さないため。
   */
  private reloadIfReplaced() {
    // 自分の書き込みの途中で読むと、まだ書いていない記録を失う
    if (this.pendingSaves > 0) return;
    const stamp = stampOf(this.path);
    if (stamp === this.stamp) return;
    if (stamp === undefined) {
      // 退避を残したままにすると、元のファイルが無いので保存が失敗し続ける
      this.pendingBackup = undefined;
      this.stamp = undefined;
      return;
    }

    let value: unknown;
    try {
      value = readJsonSync(this.path);
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
    }
    this.pendingBackup = undefined;
    try {
      const { ledger, problems } = parseLedger(value);
      if (problems.length > 0) {
        restoreRemoved(value as Record<string, unknown>, ledger, this.object);
        this.pendingBackup = backupPathOf(this.path);
        log.error(problems.join(' '));
      }
      this.object = ledger;
    } catch (e) {
      // 起動したときと違って空の記録にしないのは、持っている記録まで失うため
      log.error('Replaced apm.json is invalid. Keeping the loaded records.', e);
      this.pendingBackup = backupPathOf(this.path);
    }
    this.stamp = stamp;
  }

  /**
   * Loads the object parsed from `apm.json`.
   * @param {string} path - The path to the `apm.json` file.
   * @returns {Promise<Ledger>} A promise that resolves with the instance of Ledger.
   */
  private async load(path: string): Promise<Ledger> {
    this.path = path;

    this.stamp = stampOf(path);
    let value: unknown;
    try {
      value = await readJson(path);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
        this.object = { dataVersion: '3', core: {}, packages: {} };
        return this;
      }
      // ロックや権限で一時的に読めないだけのことがある。既定値で続けると
      // 次の書き込みで元の記録を消すので、退避もせず呼び出し元へ投げる
      if (!(e instanceof SyntaxError)) throw e;
    }
    let parsed: ReturnType<typeof parseLedger>;
    try {
      parsed = parseLedger(value);
    } catch {
      // 手で直せるよう、上書きする前に元のファイルを残す
      const backupPath = backupPathOf(path);
      await rename(path, backupPath);
      log.error(`Invalid apm.json was moved to ${backupPath}.`);
      this.stamp = undefined;
      this.object = { dataVersion: '3', core: {}, packages: {} };
      return this;
    }
    this.object = parsed.ledger;
    if (parsed.problems.length > 0) {
      // 書き戻しを次の書き込みまで待つと、書き込みの無いまま起動するたびに
      // 退避が増える。移動で退避すると、書き戻す前に落ちたとき残した記録まで
      // apm.json から消える
      this.pendingBackup = backupPathOf(path);
      log.error(
        `${parsed.problems.join(' ')} Removing them from apm.json after copying the original to ${this.pendingBackup}.`,
      );
      // 書き戻せなくても読み込みは失敗させない。失敗させると、書き込みの
      // 無い一覧の表示までできなくなる。次の書き込みで退避から再び試す
      await this.save().catch((e) => log.error(e));
    }

    return this;
  }

  /**
   * Save the object to `apm.json`.
   * @returns {Promise<void>} A promise that resolves when the object is saved.
   */
  private save(): Promise<void> {
    this.pendingSaves++;
    const queued = this.saveQueue.then(async () => {
      // 崩れた記録を外した内容で上書きする前に、元を必ず残す。退避に
      // 失敗したら書かない
      if (this.pendingBackup) {
        await copy(this.path, this.pendingBackup);
        this.pendingBackup = undefined;
      }
      await writeJsonAtomic(this.path, this.object, { spaces: 2 });
      try {
        this.stamp = stampOf(this.path);
      } catch {
        // 書き込みは済んでいるので失敗にしない。次の load が読み直すだけで済む
        this.stamp = undefined;
      }
    });
    const settled = queued.finally(() => this.pendingSaves--);
    // 失敗は呼び出し元へは settled で伝播させ、後続の書き込みは止めない
    this.saveQueue = settled.catch(() => {});
    return settled;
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
   * @returns {Promise<LedgerObject['packages']>} The packages record.
   */
  public async getPackages(): Promise<LedgerObject['packages']> {
    return this.packagesRecord();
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
   * @param {PackageId} id - The ID of the package
   * @param {string} version - The version of the package
   */
  public async addPackage(id: PackageId, version: string) {
    await this.addPackages([{ id, version }]);
  }

  /**
   * Adds the information of the packages to `apm.json`, writing once.
   * @param {{ id: PackageId; version: string }[]} entries - The packages to add
   */
  public async addPackages(entries: { id: PackageId; version: string }[]) {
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
