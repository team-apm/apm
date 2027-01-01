import type { Packages } from 'apm-schema';
import { isPackageId, type PackageId } from '../packageId';
import {
  validatePackageInfo,
  type WithSafePaths,
} from '../packageInfoValidation';

declare const verified: unique symbol;

type PackageInfo = Packages['packages'][number];

/** A package info that passed parsePackagesFile. */
export type VerifiedPackageInfo = Omit<PackageInfo, 'id' | 'files'> & {
  id: PackageId;
  files: WithSafePaths<PackageInfo['files'][number]>[];
  readonly [verified]: true;
};

/**
 * Parses the contents of a packages.json file.
 * Entries that break the invariants of paths, commands, or URLs, and those
 * without a name, are returned in `rejected` instead of `packages`.
 * @param {unknown} raw - The parsed JSON of a packages.json file.
 * @returns {{ packages: VerifiedPackageInfo[]; rejected: { id?: string; reason: string }[] }} The verified entries and the rejected ones.
 */
export function parsePackagesFile(raw: unknown): {
  packages: VerifiedPackageInfo[];
  rejected: { id?: string; reason: string }[];
} {
  if (typeof raw !== 'object' || raw === null)
    throw new TypeError('packages.json is expected to be an object.');
  const { packages } = raw as Record<string, unknown>;
  if (!Array.isArray(packages))
    throw new TypeError('packages is expected to be an array.');

  const result: ReturnType<typeof parsePackagesFile> = {
    packages: [],
    rejected: [],
  };
  for (const entry of packages) {
    const id = (entry as { id?: unknown } | null)?.id;
    try {
      if (typeof id !== 'string' || !isPackageId(id))
        throw new TypeError(`An unsafe id was specified. ${id}`);
      // 一覧は name で並べ替えるので、無いものが 1 件でもあると窓全体が落ちる
      if (typeof (entry as { name?: unknown }).name !== 'string')
        throw new TypeError('name is expected to be a string.');
      validatePackageInfo(entry);
      result.packages.push(entry as VerifiedPackageInfo);
    } catch (e) {
      result.rejected.push({
        id: typeof id === 'string' ? id : undefined,
        reason: (e as Error).message,
      });
    }
  }
  return result;
}
