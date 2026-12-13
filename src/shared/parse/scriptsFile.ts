import type { Scripts } from 'apm-schema';
import { isHttpUrl, isSafeRelativePath } from '../packageInfoValidation';

// 壊れた要素だけを落とさずファイルごと拒否するのは、scripts は後ろの要素ほど
// 優先されるため。後ろの要素だけが落ちると、前の要素が代わりに一致して
// 別の folder や dependencies でインストールされてしまう

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string');

/**
 * Validates a script distribution site of scripts.json.
 * @param {unknown} webpage - An element of webpage.
 */
function validateWebpage(webpage: unknown): void {
  if (!isObject(webpage))
    throw new TypeError('webpage[] is expected to be an object.');
  const { url, developer, description } = webpage;
  if (typeof url !== 'string' || !isHttpUrl(url))
    throw new TypeError(`A non-http(s) url was specified in webpage. ${url}`);
  if (typeof developer !== 'string')
    throw new TypeError('webpage[].developer is expected to be a string.');
  if (description !== undefined && typeof description !== 'string')
    throw new TypeError('webpage[].description is expected to be a string.');
}

/**
 * Validates a script entry of scripts.json.
 * @param {unknown} script - An element of scripts.
 */
function validateScript(script: unknown): void {
  if (!isObject(script))
    throw new TypeError('scripts[] is expected to be an object.');
  if (!isStringArray(script.match))
    throw new TypeError('scripts[].match is expected to be a string array.');

  if ('redirect' in script) {
    if (typeof script.redirect !== 'string')
      throw new TypeError('scripts[].redirect is expected to be a string.');
    return;
  }

  const { folder, developer, dependencies } = script;
  // 空の folder はスキーマが禁じておらず、script フォルダの直下に入る
  if (
    typeof folder !== 'string' ||
    (folder !== '' && !isSafeRelativePath(folder))
  )
    throw new TypeError(`An unsafe folder was specified in scripts. ${folder}`);
  // developer と dependencies はローカルの packages.json にそのまま書かれる。
  // 無いときは installScriptArchive が補うので、スキーマ上は必須でも通す
  if (developer !== undefined && typeof developer !== 'string')
    throw new TypeError('scripts[].developer is expected to be a string.');
  if (dependencies !== undefined && !isStringArray(dependencies))
    throw new TypeError(
      'scripts[].dependencies is expected to be a string array.',
    );
}

/**
 * Parses the contents of a scripts.json file.
 * Throws a TypeError if a field the services touch has an invalid shape or
 * breaks the invariants of paths or URLs.
 * @param {unknown} raw - The parsed JSON of a scripts.json file.
 * @returns {Scripts} The verified scripts info.
 */
export function parseScriptsFile(raw: unknown): Scripts {
  if (!isObject(raw))
    throw new TypeError('scripts.json is expected to be an object.');
  const { webpage, scripts } = raw;
  if (!Array.isArray(webpage))
    throw new TypeError('webpage is expected to be an array.');
  webpage.forEach(validateWebpage);
  if (!Array.isArray(scripts))
    throw new TypeError('scripts is expected to be an array.');
  scripts.forEach(validateScript);
  return raw as unknown as Scripts;
}
