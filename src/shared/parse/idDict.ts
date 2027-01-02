import { isPackageId, type PackageIdDict } from '../packageId';

// ファイルごと拒否せず壊れた項目だけを落とすのは、落ちた項目はその旧 ID が
// 変換されないだけで済むため。ファイルごと拒否すると convertMod が書かれず、
// ほかの項目の変換も一覧の読み込みも毎回止まる

/**
 * Parses the contents of a convert.json file.
 * New ids that are converted further are resolved to the last id.
 * Entries whose new id is not a safe relative path, and entries that lead to a
 * cycle, are returned in `rejected` instead of `dict`.
 * @param {unknown} raw - The parsed JSON of a convert.json file.
 * @returns {{ dict: PackageIdDict; rejected: { oldId: string; reason: string }[] }} The verified dictionary and the rejected entries.
 */
export function parseIdDict(raw: unknown): {
  dict: PackageIdDict;
  rejected: { oldId: string; reason: string }[];
} {
  const result: ReturnType<typeof parseIdDict> = { dict: {}, rejected: [] };
  // ルートが壊れていても throw しない。getIdDict は取得先ごとの一覧の
  // 読み込みから呼ばれるので、throw すると一覧がすべての取得先で空になる
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    result.rejected.push({
      oldId: '(root)',
      reason: 'convert.json is expected to be an object.',
    });
    return result;
  }
  const verified: PackageIdDict = {};
  for (const [oldId, newId] of Object.entries(raw)) {
    // 変換先はパッケージ一覧の id と同じ検証を通す。通らない ID のパッケージは
    // 一覧に出ないので、そこへ変換した導入記録はどのパッケージとも結びつかなくなる
    if (typeof newId === 'string' && isPackageId(newId))
      verified[oldId] = newId;
    else
      result.rejected.push({
        oldId,
        reason: `An unsafe new id was specified. ${String(newId)}`,
      });
  }
  // 一段ずつの変換にしないのは、同じ辞書を適用し直すたびに導入記録だけが先の ID へ
  // 進み、毎回元の ID から変換する一覧とずれるため
  for (const oldId of Object.keys(verified)) {
    const visited = new Set<string>();
    let id = oldId;
    while (
      Object.hasOwn(verified, id) &&
      verified[id] !== id &&
      !visited.has(id)
    ) {
      visited.add(id);
      id = verified[id];
    }
    if (visited.has(id))
      result.rejected.push({
        oldId,
        reason: `The conversion is circular. ${verified[oldId]}`,
      });
    else result.dict[oldId] = id;
  }
  return result;
}
