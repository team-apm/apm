import type { Packages } from 'apm-schema';
import {
  isSafeRelativePath,
  validatePackageInfo,
} from '../packageInfoValidation';

declare const verified: unique symbol;

/** A package info that passed parsePackagesFile. */
export type VerifiedPackageInfo = Packages['packages'][number] & {
  readonly [verified]: true;
};

/**
 * Parses the contents of a packages.json file.
 * Entries that break the invariants of paths, commands, or URLs are returned
 * in `rejected` instead of `packages`.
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
      if (typeof id !== 'string' || !isSafeRelativePath(id))
        throw new TypeError(`An unsafe id was specified. ${id}`);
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
