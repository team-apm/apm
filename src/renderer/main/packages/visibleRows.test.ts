import { describe, expect, it } from 'vitest';
import {
  type InstallationStatus,
  states,
} from '../../../shared/packageDisplay';
import type { PackageState } from '../../../types/packageState';
import { computeVisibleRows, type Row, type SortState } from './visibleRows';

const makePackage = (
  id: string,
  name: string,
  installationStatus: InstallationStatus,
  type: string[] = ['filter'],
): PackageState =>
  ({
    id,
    info: { id, name, developer: 'dev', files: [] },
    type,
    installationStatus,
    version: '1.0',
  }) as unknown as PackageState;

const packageRow = (p: PackageState): Row => ({
  kind: 'package',
  key: `package:${p.id}`,
  p,
});

const packages = [
  makePackage('a/installed', 'Installed', states.installed),
  makePackage('a/broken', 'Broken', states.installedButBroken),
  makePackage('a/manual', 'Manual', states.manuallyInstalled),
  makePackage('a/other', 'Other', states.otherInstalled),
  makePackage('a/none', 'None', states.notInstalled, ['input']),
];
const rows: Row[] = [
  ...packages.map(packageRow),
  {
    kind: 'scriptSite',
    key: 'scriptSite:https://example.com',
    w: { developer: 'Site', url: 'https://example.com' } as Extract<
      Row,
      { kind: 'scriptSite' }
    >['w'],
  },
];
const byName: SortState = { column: 'name', order: 'asc' };

const visibleIds = (
  options: Partial<Parameters<typeof computeVisibleRows>[2]>,
) =>
  computeVisibleRows(rows, packages, {
    filter: { kind: 'none' },
    parsedShareString: null,
    searchString: '',
    sort: byName,
    ...options,
  }).map(({ row }) => row.key);

describe('computeVisibleRows', () => {
  it('絞り込みが無ければ全行を名前順に返す', () => {
    expect(visibleIds({})).toEqual([
      'package:a/broken',
      'package:a/installed',
      'package:a/manual',
      'package:a/none',
      'package:a/other',
      'scriptSite:https://example.com',
    ]);
  });

  it('降順にすると逆に並ぶ', () => {
    expect(visibleIds({ sort: { column: 'name', order: 'desc' } })[0]).toBe(
      'scriptSite:https://example.com',
    );
  });

  it('「インストール済み」は未導入ファイルありも含む', () => {
    expect(
      visibleIds({ filter: { kind: 'install', installFilter: 'true' } }),
    ).toEqual(['package:a/broken', 'package:a/installed']);
  });

  it('「手動インストール済み」だけを絞り込める', () => {
    expect(
      visibleIds({ filter: { kind: 'install', installFilter: 'manual' } }),
    ).toEqual(['package:a/manual']);
  });

  it('「未インストール」は他バージョンがインストール済みも含み、配布サイトの行は含まない', () => {
    expect(
      visibleIds({ filter: { kind: 'install', installFilter: 'false' } }),
    ).toEqual(['package:a/none', 'package:a/other']);
  });

  it('タイプで絞り込める', () => {
    expect(
      visibleIds({ filter: { kind: 'type', typeFilter: 'input' } }),
    ).toEqual(['package:a/none']);
  });

  it('検索語で名前を引ける', () => {
    expect(visibleIds({ searchString: 'Manual' })).toEqual([
      'package:a/manual',
    ]);
  });

  it('共有文字列なら ID の完全一致で絞り込む', () => {
    expect(
      visibleIds({
        searchString: 'x',
        parsedShareString: { packages: ['a/other'] } as NonNullable<
          Parameters<typeof computeVisibleRows>[2]['parsedShareString']
        >,
      }),
    ).toEqual(['package:a/other']);
  });
});
