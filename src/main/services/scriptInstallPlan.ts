import type { Packages } from 'apm-schema';
import * as matcher from 'matcher';
import path from 'node:path';
import type { PackageId } from '../../shared/packageId';
import { getHash } from '../getHash';

export type FileTree = FileTreeEntry[];
export type FileTreeEntry =
  | { type: 'file'; name: string }
  | { type: 'directory'; name: string; entries: FileTree }
  | { type: 'other'; name: string };

export type ScriptMatchInfo = {
  folder: string;
  developer?: string;
  dependencies?: string[];
};

export type ScriptInstallPlan =
  | { status: 'noScript' }
  | { status: 'containsPlugin' }
  | {
      status: 'install';
      /** Folder to copy from, relative to the root of the tree. */
      scriptRoot: string;
      /** Entry names directly under scriptRoot to copy into script/{folder}. */
      copies: string[];
      /** Undefined when no script file is left after the deny list. */
      package: (Packages['packages'][number] & { id: PackageId }) | undefined;
    };

// To avoid a bug in the library
// https://github.com/sindresorhus/matcher/issues/32
export const isMatch = (
  input: string | readonly string[],
  pattern: readonly string[],
) => pattern.some((p) => matcher.isMatch(input, p));

const pluginExtRegex = /\.(auf|aui|auo|auc|aul)$/;
const scriptExtRegex = /\.(anm|obj|cam|tra|scn)$/;
const denyList = [
  '*readme*',
  '*copyright*',
  '*.txt',
  '*.zip',
  '*.aup',
  '*.md',
  'doc',
  'old',
  'old_*',
];

const hasFile = (tree: FileTree, regex: RegExp): boolean =>
  tree.some(
    (e) =>
      (e.type === 'file' && regex.test(e.name)) ||
      (e.type === 'directory' && hasFile(e.entries, regex)),
  );

const findScriptRoot = (
  tree: FileTree,
  dir = '',
): { dir: string; entries: FileTree } | undefined => {
  if (tree.some((e) => e.type === 'file' && scriptExtRegex.test(e.name)))
    return { dir, entries: tree };
  for (const e of tree) {
    if (e.type !== 'directory') continue;
    const found = findScriptRoot(e.entries, path.join(dir, e.name));
    if (found) return found;
  }
  return undefined;
};

/**
 * Decides what to copy from an extracted script archive and what to record
 * in the local packages.json.
 * @param {FileTree} tree - The extracted folder.
 * @param {string} url - The URL of the script distribution page.
 * @param {ScriptMatchInfo} matchInfo - The matched script information.
 * @param {string} date - The version to record.
 * @returns {ScriptInstallPlan} The plan.
 */
export function planScriptInstall(
  tree: FileTree,
  url: string,
  matchInfo: ScriptMatchInfo,
  date: string,
): ScriptInstallPlan {
  const root = findScriptRoot(tree);
  if (!root) return { status: 'noScript' };
  if (hasFile(tree, pluginExtRegex)) return { status: 'containsPlugin' };

  const copied = root.entries.filter((e) => !isMatch([e.name], denyList));
  const files = copied.map((e) => ({
    filename: path
      .join('script', matchInfo.folder, e.name)
      .replaceAll('\\', '/'),
    isDirectory: e.type === 'directory',
  }));
  const scriptFiles = files.filter((f) => scriptExtRegex.test(f.filename));
  const plan = {
    status: 'install',
    scriptRoot: root.dir,
    copies: copied.map((e) => e.name),
  } as const;
  if (scriptFiles.length === 0) return { ...plan, package: undefined };

  const name = path.basename(
    scriptFiles[0].filename,
    path.extname(scriptFiles[0].filename),
  );
  return {
    ...plan,
    package: {
      id: ('script_' + getHash(name)) as PackageId,
      name: name,
      overview: 'スクリプト',
      description:
        'スクリプト一覧: ' +
        scriptFiles.map((f) => path.basename(f.filename)).join(', '),
      developer: matchInfo.developer ?? '-',
      dependencies: matchInfo.dependencies,
      pageURL: url,
      downloadURLs: [url],
      latestVersion: date,
      files: files,
    } as Packages['packages'][number] & { id: PackageId },
  };
}
