import {
  isSafeRelativePath,
  type SafeRelativePath,
} from './packageInfoValidation';

declare const packageId: unique symbol;

/**
 * A package id that passed isPackageId. Ids also name the extraction folder,
 * so every package id is a safe relative path.
 */
export type PackageId = SafeRelativePath & { readonly [packageId]: true };

/**
 * Returns whether the value can be used as a package id.
 * @param {string} value - An id from package data or the renderer.
 * @returns {boolean} Whether the value is a valid package id.
 */
export function isPackageId(value: string): value is PackageId {
  return isSafeRelativePath(value);
}

/**
 * データ v1 の旧パッケージ ID から現行 ID への変換辞書(convert.json の中身)。
 */
export type PackageIdDict = { [oldId: string]: string };

/**
 * Converts v1 package ids in the list to the current ids in place.
 * services/packages.ts に 4 箇所重複していた同型ループの一本化。
 * @param {{ id: string }[]} items - Items that have a package id.
 * @param {PackageIdDict} convDict - Dictionary of id relationships.
 */
export function convertV1PackageIds(
  items: { id: string }[],
  convDict: PackageIdDict,
) {
  for (const item of items) {
    // For compatibility with data v1
    if (Object.prototype.hasOwnProperty.call(convDict, item.id)) {
      item.id = convDict[item.id];
    }
  }
}

/**
 * Converts the keys and ids of the apm.json packages object in place.
 * Entries whose new id already exists are left as they are.
 * @param {{ [key: string]: { id: string } }} packages - The apm.json packages object.
 * @param {PackageIdDict} convDict - Dictionary of id relationships.
 */
export function convertV1LedgerPackages(
  packages: { [key: string]: { id: string } },
  convDict: PackageIdDict,
) {
  for (const [oldId, ledgerEntry] of Object.entries(packages)) {
    if (Object.prototype.hasOwnProperty.call(convDict, oldId)) {
      const newId = convDict[oldId];
      // 上書きも旧キーの削除もしない。どちらかの導入記録(版)が消えるため
      if (Object.prototype.hasOwnProperty.call(packages, newId)) continue;
      packages[newId] = ledgerEntry;
      delete packages[oldId];
      ledgerEntry.id = newId;
    }
  }
}
