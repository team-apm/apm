import type { LedgerObject } from '../../types/ledger';

// 崩れたところだけを外し、ファイルごとは拒否しない。apm.json は利用者の導入記録で
// 取り直す先が無く、1 件の崩れで全件を捨てると、記録の無いパッケージが
// 「手動で導入したもの」と表示され、更新も削除もできなくなるため。
// core や packages が無い形(v1)は既定値で埋めない。埋めると、移行が書く内容が変わる

// 配列を通すと、書き足したキーを JSON.stringify が落とし、以後の書き込みが捨てられる
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Parses the contents of an apm.json file.
 * Fields and package records with an invalid shape are removed from the
 * returned ledger and described in `problems`.
 * @param {unknown} raw - The parsed JSON of an apm.json file.
 * @returns {{ ledger: LedgerObject; problems: string[] }} The ledger and the removed parts.
 */
export function parseLedger(raw: unknown): {
  ledger: LedgerObject;
  problems: string[];
} {
  if (!isRecord(raw))
    throw new TypeError('apm.json is expected to be an object.');
  const ledger: Record<string, unknown> = { ...raw };
  const problems: string[] = [];

  const removeUnless = (
    record: Record<string, unknown>,
    key: string,
    isValid: (value: unknown) => boolean,
    name: string,
  ) => {
    if (record[key] === undefined || isValid(record[key])) return;
    delete record[key];
    problems.push(`${name} has an invalid shape.`);
  };
  const isString = (value: unknown) => typeof value === 'string';

  removeUnless(ledger, 'dataVersion', isString, 'dataVersion');
  // null も通す。変換表の更新日時が読めないと NaN を書き、JSON では null になる
  removeUnless(
    ledger,
    'convertMod',
    (v) => typeof v === 'number' || v === null,
    'convertMod',
  );
  removeUnless(ledger, 'core', isRecord, 'core');
  removeUnless(ledger, 'packages', isRecord, 'packages');

  if (isRecord(ledger.core)) {
    const core = (ledger.core = { ...ledger.core });
    for (const program of ['aviutl', 'exedit'])
      removeUnless(core, program, isString, `core.${program}`);
  }
  if (isRecord(ledger.packages)) {
    const packages = (ledger.packages = { ...ledger.packages });
    for (const id of Object.keys(packages)) {
      // 第三者の dataURL が数値の latestVersion を配ると、apm 自身が数値の
      // version を書く。記録ごと外すと更新も削除もできなくなるので文字列に戻す
      const entry = packages[id];
      if (isRecord(entry) && typeof entry.version === 'number')
        packages[id] = { ...entry, version: String(entry.version) };
      removeUnless(
        packages,
        id,
        (entry) =>
          isRecord(entry) &&
          (entry.version === undefined || isString(entry.version)),
        `packages[${JSON.stringify(id)}]`,
      );
    }
  }

  return { ledger: ledger as LedgerObject, problems };
}
