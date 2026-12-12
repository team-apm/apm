import type { Scripts } from 'apm-schema';
import { matchesSearchFilter } from '../../../shared/fuzzySearch';
import {
  installationStatusLabels,
  parsePackageType,
  states,
} from '../../../shared/packageDisplay';
import type { parseShareString } from '../../../shared/shareString';
import type { PackageState } from '../../../types/packageState';

// list.js から引き継いだ distance: 10000 は bitap のスコアから位置の項を
// 実質消し、誤字率だけで判定させる(長文の末尾でも引けるようにするため)。
// 抑制項が無くなるぶん短い語の誤字許容が効きすぎるので、誤字数の上限を
// 語の長さから決めて釣り合わせる。4 文字で 1 誤字、3 文字なら 0 誤字
const searchOptions = { distance: 10000, charsPerError: 4 };

// 部分一致だけで引く列。長くて情報密度が低く、誤字許容で引くと無関係な
// 行まで一致する。実測では "psd" が pageURL の "https:" に 1 誤字で当たり、
// 285 件中 277 件(97%)がヒットしていた
const SUBSTRING_ONLY_COLUMNS = new Set([
  'description',
  'pageURL',
  'dependencyInformation',
]);

export type WebpageItem = Scripts['webpage'][number];

export type Row =
  | { kind: 'package'; key: string; p: PackageState }
  | { kind: 'scriptSite'; key: string; w: WebpageItem };

export type SortState = { column: 'name' | 'developer'; order: 'asc' | 'desc' };

export type Filter =
  | { kind: 'none' }
  | { kind: 'type'; typeFilter: string }
  | { kind: 'install'; installFilter: string };

/**
 * Returns the displayed developer text of a package.
 * @param {PackageState} p - The package.
 * @returns {string} The developer text.
 */
const developerText = (p: PackageState) =>
  p.info.originalDeveloper
    ? `${p.info.developer}（オリジナル：${p.info.originalDeveloper}）`
    : p.info.developer;

/**
 * Returns the displayed installation-status text of a package.
 * @param {PackageState} p - The package.
 * @returns {string} The installation-status text.
 */
const installationStatusText = (p: PackageState) =>
  (p.installationStatus ? installationStatusLabels[p.installationStatus] : '') +
  (p.installationStatus === states.installed ? ': ' + p.version : '');

/**
 * Returns the displayed dependency text of a package.
 * @param {PackageState} p - The package.
 * @param {PackageState[]} packages - All packages (for resolving names).
 * @returns {string} The dependency text.
 */
const dependencyText = (p: PackageState, packages: PackageState[]) =>
  p.info.dependencies
    ?.map((ids) =>
      Array.from(
        new Set(
          ids
            .split('|')
            .map((id) => packages.find((q) => q.id === id)?.info?.name),
        ),
      ).join(' or '),
    )
    .flatMap((text) => (text ? ['🔗 ' + text] : []))
    .join(' ') ?? '';

/**
 * Returns the searchable / sortable column values of a row.
 * 旧 list.js の valueNames(columns)と同じ列構成。
 * @param {Row} row - The row.
 * @param {PackageState[]} packages - All packages (for resolving dependency names).
 * @returns {Record<string, string>} The column values.
 */
const rowValues = (row: Row, packages: PackageState[]) => {
  if (row.kind === 'package') {
    const p = row.p;
    return {
      packageID: p.id,
      name: p.info.name,
      overview: p.info.overview,
      developer: developerText(p),
      type: parsePackageType(p.type ?? []).join('\n'),
      latestVersion: p.info.latestVersion,
      installationStatus: installationStatusText(p),
      description: p.info.description,
      pageURL: p.info.pageURL,
      dependencyInformation: dependencyText(p, packages),
    };
  }
  const w = row.w;
  return {
    packageID: '',
    name: w.developer,
    overview: '配布サイトからスクリプトをインストール',
    developer: w.developer,
    type: 'スクリプト配布サイト',
    latestVersion: '',
    installationStatus: '',
    description: w.description ?? '',
    pageURL: w.url,
    dependencyInformation: '',
  };
};

/**
 * Case-insensitive natural compare (list.js の string-natural-compare 相当)。
 * @param {string} a - First string.
 * @param {string} b - Second string.
 * @returns {number} The comparison result.
 */
const naturalCompare = (a: string, b: string) => {
  const ax = a.toLowerCase();
  const bx = b.toLowerCase();
  const chunk = /(\d+|\D+)/g;
  const ac = ax.match(chunk) ?? [];
  const bc = bx.match(chunk) ?? [];
  const length = Math.min(ac.length, bc.length);
  for (let i = 0; i < length; i++) {
    if (ac[i] === bc[i]) continue;
    const an = Number(ac[i]);
    const bn = Number(bc[i]);
    if (!Number.isNaN(an) && !Number.isNaN(bn)) return an - bn;
    return ac[i] < bc[i] ? -1 : 1;
  }
  return ac.length - bc.length;
};

/**
 * Returns the rows to show in the packages list: filtered by the type /
 * installation filter and the search string, and sorted.
 * @param {Row[]} rows - All rows.
 * @param {PackageState[]} packages - All packages (for resolving dependency names).
 * @param {object} options - The filter, the search and the sort.
 * @param {Filter} options.filter - The type / installation filter.
 * @param {ReturnType<typeof parseShareString> | null} options.parsedShareString - The parsed share string, if the search is one.
 * @param {string} options.searchString - The search string.
 * @param {SortState} options.sort - The sort column and order.
 * @returns {{ row: Row; values: Record<string, string> }[]} The visible rows with their column values.
 */
export function computeVisibleRows(
  rows: Row[],
  packages: PackageState[],
  {
    filter,
    parsedShareString,
    searchString,
    sort,
  }: {
    filter: Filter;
    parsedShareString: ReturnType<typeof parseShareString> | null;
    searchString: string;
    sort: SortState;
  },
) {
  let result = rows.map((row) => ({
    row,
    values: rowValues(row, packages),
  }));

  // フィルタ(タイプ / インストール状況)。検索と重ねて適用される
  if (filter.kind === 'type') {
    const query = parsePackageType([filter.typeFilter]);
    result = result.filter(({ values }) =>
      query.some((q) => values.type.includes(q)),
    );
  } else if (filter.kind === 'install') {
    const q = filter.installFilter;
    result = result.filter(({ row }) => {
      const status =
        row.kind === 'package' ? row.p.installationStatus : undefined;
      if (q === 'true')
        return (
          status === states.installed || status === states.installedButBroken
        );
      if (q === 'manual') return status === states.manuallyInstalled;
      if (q === 'false')
        return (
          status === states.notInstalled || status === states.otherInstalled
        );
      return true;
    });
  }

  // 検索。共有文字列なら ID 完全一致、それ以外は fuzzy 検索
  if (parsedShareString) {
    result = result.filter(({ values }) =>
      parsedShareString.packages.includes(values.packageID.toLowerCase()),
    );
  } else if (searchString) {
    result = result.filter(({ values }) => {
      const fuzzy: string[] = [];
      const substring: string[] = [];
      for (const [column, value] of Object.entries(values)) {
        (SUBSTRING_ONLY_COLUMNS.has(column) ? substring : fuzzy).push(value);
      }
      return matchesSearchFilter(fuzzy, substring, searchString, searchOptions);
    });
  }

  const direction = sort.order === 'asc' ? 1 : -1;
  result.sort(
    (a, b) =>
      naturalCompare(a.values[sort.column], b.values[sort.column]) * direction,
  );
  return result;
}
