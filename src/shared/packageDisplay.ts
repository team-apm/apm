// Plugins タブの表示用定数と純関数。React(メインワールド)からも import
// されるため、fs や electron に依存するモジュールを import しないこと

export const states = {
  installed: 'installed',
  installedButBroken: 'installedButBroken',
  manuallyInstalled: 'manuallyInstalled',
  otherInstalled: 'otherInstalled',
  notInstalled: 'notInstalled',
} as const;

export type InstallationStatus = (typeof states)[keyof typeof states];

// 判定は states のキーで行い、日本語は表示するときだけ引く。表示文字列で
// 判定すると、文言を変えたときに判定が黙って壊れる
export const installationStatusLabels: Record<InstallationStatus, string> = {
  installed: 'インストール済み',
  installedButBroken: 'インストール済み（未導入ファイルあり）',
  manuallyInstalled: '手動インストール済み',
  otherInstalled: '他バージョンがインストール済み',
  notInstalled: '未インストール',
};

/**
 * Convert type from internal expression to display
 * @param {string[]} packageType - A list of package types
 * @returns {string[]} Parsed package types
 */
export function parsePackageType(packageType: string[]) {
  const result = [];
  for (const type of packageType) {
    switch (type) {
      // plugin
      case 'plugin':
        result.push('入力', '出力', 'フィルター', '色変換', '言語');
        break;
      case 'input':
        result.push('入力');
        break;
      case 'output':
        result.push('出力');
        break;
      case 'filter':
        result.push('フィルター');
        break;
      case 'color':
        result.push('色変換');
        break;
      case 'language':
        result.push('言語');
        break;
      // script
      case 'script':
        result.push(
          'アニメーション効果',
          'カスタムオブジェクト',
          'シーンチェンジ',
          'カメラ制御',
          'トラックバー',
          'スクリプト配布サイト',
        );
        break;
      case 'animation':
        result.push('アニメーション効果');
        break;
      case 'object':
        result.push('カスタムオブジェクト');
        break;
      case 'scene':
        result.push('シーンチェンジ');
        break;
      case 'camera':
        result.push('カメラ制御');
        break;
      case 'track':
        result.push('トラックバー');
        break;
      // script distribution sites
      case 'script-dist':
        result.push('スクリプト配布サイト');
        break;
      default:
        result.push('不明');
        break;
    }
  }
  return result;
}

/**
 * A dependency ID: `author/pkg`, `aviutl1.10` or `exedit0.92`, optionally
 * followed by a version specifier such as `>=1.0`.
 * Groups: 1 = ID, 2 = operator, 3 = version.
 */
export const DEPENDENCY_ID =
  /^((?:[A-Za-z0-9]+\/[A-Za-z0-9]+)|(?:aviutl[A-Za-z0-9.]+)|(?:exedit[A-Za-z0-9.]+))(?:(<|<=|=|>=|>)([^<=>&|\n]+))?$/u;

/**
 * Converts a dependency ID into a name shown to the user.
 * @param {string} rawId - A dependency ID, optionally with a version specifier.
 * @param {Function} nameOfPackage - Resolves a package ID to its display name.
 * @returns {string} The name to show.
 */
export function dependencyDisplayName(
  rawId: string,
  nameOfPackage: (id: string) => string | undefined,
): string {
  const id = DEPENDENCY_ID.exec(rawId)?.[1] ?? rawId;
  const name = nameOfPackage(id);
  if (name) return name;
  // aviutl / exedit はパッケージ一覧に無い擬似 ID なので手で組み立てる
  if (id.startsWith('aviutl')) return `AviUtl ${id.slice('aviutl'.length)}`;
  if (id.startsWith('exedit')) return `拡張編集 ${id.slice('exedit'.length)}`;
  return id;
}

/**
 * Converts one entry of `unmetDependencies` into a name shown to the user.
 * @param {string} group - One dependency entry; `a|b` means either satisfies it.
 * @param {Function} nameOfPackage - Resolves a package ID to its display name.
 * @returns {string} The name to show.
 */
export function unmetDependencyLabel(
  group: string,
  nameOfPackage: (id: string) => string | undefined,
): string {
  return group
    .split('|')
    .map((id) => dependencyDisplayName(id, nameOfPackage))
    .join(' または ');
}

/**
 * Converts one entry of `conflictingWith` into a name shown to the user.
 * @param {string} group - One conflict entry; `a&b` means all of them conflict.
 * @param {Function} nameOfPackage - Resolves a package ID to its display name.
 * @returns {string} The name to show.
 */
export function conflictLabel(
  group: string,
  nameOfPackage: (id: string) => string | undefined,
): string {
  return group
    .split('&')
    .map((id) => dependencyDisplayName(id, nameOfPackage))
    .join(' かつ ');
}
