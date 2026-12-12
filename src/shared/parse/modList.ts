import type { List } from 'apm-schema';

// 壊れた要素だけを落とさずファイルごと拒否するのは、packages の要素が黙って
// 落ちるとその取得先のパッケージが一覧から消え、利用者には理由が見えないため

/**
 * Validates a data file entry of list.json, throwing a TypeError naming it.
 * @param {unknown} entry - A data file entry of list.json.
 * @param {string} name - The field name used in the error message.
 */
function validateDataFile(entry: unknown, name: string): void {
  if (typeof entry !== 'object' || entry === null)
    throw new TypeError(`${name} is expected to be an object.`);
  const { path, modified } = entry as Record<string, unknown>;
  // 同一オリジン・親ディレクトリ脱出の禁止は resolvePath が受け持つ。ここで
  // isSafeRelativePath をかけると、resolvePath が通す同一オリジンの絶対 URL まで弾く
  if (typeof path !== 'string' || path === '')
    throw new TypeError(`An invalid path was specified in ${name}.`);
  // modified は new Date(...).getTime() で更新日時の比較と config に使う。
  // 日時として読めない値は NaN になり、比較が常に偽になって再取得されなくなる
  if (typeof modified !== 'string' || Number.isNaN(Date.parse(modified)))
    throw new TypeError(`An invalid modified was specified in ${name}.`);
}

/**
 * Parses the contents of a list.json file.
 * Throws a TypeError if a field the services touch has an invalid shape or
 * breaks the invariants of paths.
 * @param {unknown} raw - The parsed JSON of a list.json file.
 * @returns {List} The verified list.
 */
export function parseModList(raw: unknown): List {
  if (typeof raw !== 'object' || raw === null)
    throw new TypeError('list.json is expected to be an object.');
  const { core, convert, packages, scripts } = raw as Record<string, unknown>;
  validateDataFile(core, 'core');
  validateDataFile(convert, 'convert');
  for (const [name, entries] of [
    ['packages', packages],
    ['scripts', scripts],
  ] as const) {
    if (!Array.isArray(entries))
      throw new TypeError(`${name} is expected to be an array.`);
    for (const entry of entries) validateDataFile(entry, name);
  }
  return raw as List;
}
