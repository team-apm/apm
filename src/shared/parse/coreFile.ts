import type { Core } from 'apm-schema';
import {
  isHttpUrl,
  isSafeRelativePath,
  type WithSafePaths,
} from '../packageInfoValidation';

type Program = Core['aviutl'];

/** A program of core.json whose file paths passed isSafeRelativePath. */
export type VerifiedProgram = Omit<Program, 'files'> & {
  files: WithSafePaths<Program['files'][number]>[];
};

/** A core.json that passed parseCoreFile. */
export type VerifiedCore = Omit<Core, 'aviutl' | 'exedit'> & {
  aviutl: VerifiedProgram;
  exedit: VerifiedProgram;
};

// 壊れた要素だけを落とさずファイルごと拒否するのは、files から isUninstallOnly
// の要素が落ちると本体の更新でユーザーの設定ファイルが上書きされるため。
// core.json は 1 つの取得先から来る 2 プログラム分だけで、部分的に使う利点も無い

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isSafePath = (value: unknown): boolean =>
  typeof value === 'string' && isSafeRelativePath(value);

/**
 * Validates a program of core.json, throwing a TypeError naming the field.
 * @param {unknown} program - A program object of core.json.
 * @param {string} name - The program name used in the error message.
 */
function validateProgram(program: unknown, name: string): void {
  if (!isObject(program))
    throw new TypeError(`${name} is expected to be an object.`);
  const { latestVersion, files, releases } = program;
  if (typeof latestVersion !== 'string')
    throw new TypeError(`${name}.latestVersion is expected to be a string.`);

  if (!Array.isArray(files))
    throw new TypeError(`${name}.files is expected to be an array.`);
  for (const file of files) {
    if (!isObject(file) || !isSafePath(file.filename))
      throw new TypeError(`An unsafe filename was specified in ${name}.`);
    if (file.archivePath !== undefined && !isSafePath(file.archivePath))
      throw new TypeError(`An unsafe archivePath was specified in ${name}.`);
  }

  if (!Array.isArray(releases))
    throw new TypeError(`${name}.releases is expected to be an array.`);
  for (const release of releases) {
    if (!isObject(release) || typeof release.version !== 'string')
      throw new TypeError(`${name}.releases[].version is expected.`);
    if (typeof release.url !== 'string' || !isHttpUrl(release.url))
      throw new TypeError(`A non-http(s) url was specified in ${name}.`);
    const { integrity } = release;
    if (
      !isObject(integrity) ||
      typeof integrity.archive !== 'string' ||
      !Array.isArray(integrity.file) ||
      !integrity.file.every(
        (f) =>
          isObject(f) && isSafePath(f.target) && typeof f.hash === 'string',
      )
    )
      throw new TypeError(`An invalid integrity was specified in ${name}.`);
  }
}

/**
 * Parses the contents of a core.json file.
 * Throws a TypeError if a field the services touch has an invalid shape or
 * breaks the invariants of paths or URLs.
 * @param {unknown} raw - The parsed JSON of a core.json file.
 * @returns {VerifiedCore} The verified core info.
 */
export function parseCoreFile(raw: unknown): VerifiedCore {
  if (!isObject(raw))
    throw new TypeError('core.json is expected to be an object.');
  validateProgram(raw.aviutl, 'aviutl');
  validateProgram(raw.exedit, 'exedit');
  return raw as unknown as VerifiedCore;
}
