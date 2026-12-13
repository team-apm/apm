import type { Packages, Scripts } from 'apm-schema';
import log from 'electron-log/main';
import {
  copy,
  existsSync,
  readdir as fsReaddir,
  mkdir,
  // eslint-disable-next-line no-restricted-imports -- scripts.json は parseScriptsFile に通す。ローカルリポジトリの packages.json は apm が書いたもので、パーサを通さない
  readJson,
  rename,
  rm,
} from 'fs-extra';
import path from 'node:path';
import { convertV1PackageIds } from '../../shared/packageId';
import { parseScriptsFile } from '../../shared/parse/scriptsFile';
import { resolveInside } from '../apmPath';
import type { Installation } from '../installation';
import { unzipOrMove } from '../unzip';
import { writeJsonAtomic } from '../writeJsonAtomic';
import { openBrowser } from './browser';
import { downloadFile } from './download';
import { getInfo, getScriptsDataUrl } from './modList';
import {
  getDate,
  installPackageFlow,
  type InstallPackageResult,
} from './packageInstall';
import { getIdDict, getPackagesWithStatus } from './packageList';
import {
  type FileTree,
  type FileTreeEntry,
  isMatch,
  planScriptInstall,
  type ScriptMatchInfo,
} from './scriptInstallPlan';
import type { ServiceContext } from './serviceContext';

/**
 * Returns an object parsed from scripts.json.
 * 旧 src/renderer/main/package.ts の getScriptsList と同一の挙動。
 * @param {ServiceContext} ctx - The service context.
 * @param {boolean} update - Download the json file.
 * @returns {Promise<{webpage: Scripts['webpage']; scripts: Scripts['scripts']}>} An object parsed from scripts.json.
 */
export async function getScriptsList(ctx: ServiceContext, update: boolean) {
  const { win, config } = ctx;
  const dictUrl = await getScriptsDataUrl(win, config);
  const result: { webpage: Scripts['webpage']; scripts: Scripts['scripts'] } = {
    webpage: [],
    scripts: [],
  };

  for (const url of dictUrl) {
    let scriptsJson: string;
    try {
      scriptsJson = await downloadFile(win, url, {
        loadCache: !update,
        subDir: 'package',
        keyText: url,
      });
    } catch (e) {
      log.error(e);
      continue;
    }
    let json: Scripts;
    // 読めないファイルで一覧全体を失敗させないのは、取得に失敗したときと
    // 同じく、ほかの取得先のスクリプトを使えるようにするため
    try {
      json = parseScriptsFile(await readJson(scriptsJson));
    } catch (e) {
      log.error(e);
      continue;
    }
    result.webpage = result.webpage.concat(json.webpage);
    result.scripts = result.scripts.concat(json.scripts);
  }

  if (update) {
    const currentMod = await getInfo(win, config);
    config.modDate.setScripts(
      Math.max(
        ...currentMod.scripts.map((p) => new Date(p.modified).getTime()),
      ),
    );
  }

  return result;
}

export type InstallScriptResult =
  'success' | 'noScript' | 'containsPlugin' | 'installFailed';

const readTree = async (dir: string): Promise<FileTree> =>
  Promise.all(
    (await fsReaddir(dir, { withFileTypes: true })).map(
      async (d): Promise<FileTreeEntry> =>
        d.isDirectory()
          ? {
              type: 'directory',
              name: d.name,
              entries: await readTree(path.join(dir, d.name)),
            }
          : { type: d.isFile() ? 'file' : 'other', name: d.name },
    ),
  );

/**
 * Unzips the downloaded script archive, verifies and copies the script files,
 * and records the generated package in the local packages.json and the ledger.
 * 旧 src/renderer/main/package.ts の installScript 後半
 * (展開 → スクリプト有無の検証 → 配置 → パッケージ情報の生成と保存)と
 * 同一の挙動。ローカル packages.json への追記は旧 parseJson.addPackage 相当
 * (データ v1 互換の ID 変換込み)。
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @param {string} archivePath - Path to the downloaded archive.
 * @param {string} url - The URL of the script distribution page.
 * @param {ScriptMatchInfo} matchInfo - The matched script information.
 * @returns {Promise<InstallScriptResult>} The result of the installation.
 */
export async function installScriptArchive(
  ctx: ServiceContext,
  inst: Installation,
  archivePath: string,
  url: string,
  matchInfo: ScriptMatchInfo,
): Promise<InstallScriptResult> {
  let leftover: string | undefined;
  try {
    const unzippedPath = await unzipOrMove(archivePath);
    leftover = unzippedPath;
    const plan = planScriptInstall(
      await readTree(unzippedPath),
      url,
      matchInfo,
      getDate(),
    );

    if (plan.status === 'noScript') {
      log.error('No script files are included.');
      return 'noScript';
    }
    if (plan.status === 'containsPlugin') {
      log.error('Plugin files are included.');
      return 'containsPlugin';
    }

    // folder は scripts.json(リモート)由来。インストール先の外に出る指定を
    // 書き込み前に弾く
    const scriptFolder = resolveInside(inst.path, 'script', matchInfo.folder);
    const copies = plan.copies.map((name) => ({
      src: path.join(unzippedPath, plan.scriptRoot, name),
      dest: resolveInside(scriptFolder, name),
    }));
    await mkdir(scriptFolder, {
      recursive: true,
    });
    await Promise.all(copies.map((c) => copy(c.src, c.dest)));

    const newPackage = plan.package;
    // 配置する前に止めないのは、配置してから失敗する現行の挙動を、
    // 構造だけを変える段階では保つため
    if (!newPackage) throw new Error('No script file is left to record.');

    // Rename the extracted folder
    const newPath = path.join(path.dirname(unzippedPath), newPackage.id);
    if (existsSync(newPath)) await rm(newPath, { recursive: true });
    await rename(unzippedPath, newPath);
    // 成功時に消さないのは、openPackageFolder が ID 名のフォルダを開くため
    leftover = undefined;

    // 旧 parseJson.addPackage と同一の挙動(既存一覧の ID 変換込み)
    const localPackagesPath = inst.localRepoPath;
    const localPackages: Packages['packages'] = existsSync(localPackagesPath)
      ? ((await readJson(localPackagesPath)) as Packages).packages
      : [];
    convertV1PackageIds(localPackages, await getIdDict(ctx));
    const newLocalPackages = localPackages.filter(
      (p) => p.id !== newPackage.id,
    );
    newLocalPackages.push(newPackage);
    await writeJsonAtomic(localPackagesPath, {
      version: 3,
      packages: newLocalPackages,
    });

    const ledger = await inst.ledger();
    await ledger.addPackage(newPackage.id, newPackage.latestVersion);
    return 'success';
  } catch (e) {
    log.error(e);
    return 'installFailed';
  } finally {
    if (leftover)
      await rm(leftover, { recursive: true, force: true }).catch((e) =>
        log.error(e),
      );
  }
}

export type InstallScriptFlowResult =
  | {
      route: 'flow';
      status:
        'canceled' | 'downloadFailed' | 'notSupported' | 'redirectNotFound';
    }
  | { route: 'script'; status: InstallScriptResult }
  | { route: 'redirect'; status: InstallPackageResult };

/**
 * Opens the script distribution site in the browser, resolves the matched
 * script (or its redirect package) from the download history, and installs it.
 * 旧 src/renderer/main/package.ts の installScript 前半(ブラウザ DL →
 * matchInfo 解決 → redirect 分岐)と同一の挙動。UI は renderer 側に残る。
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @param {string} url - The URL of the script distribution site.
 * @returns {Promise<InstallScriptFlowResult>} The result status with its route.
 */
export async function installScriptFlow(
  ctx: ServiceContext,
  inst: Installation,
  url: string,
): Promise<InstallScriptFlowResult> {
  const downloadResult = await openBrowser(ctx.win, url, 'package');
  if (downloadResult.status === 'closed') {
    log.info('The installation was canceled.');
    return { route: 'flow', status: 'canceled' };
  }
  if (downloadResult.status === 'failed') {
    log.error(`The download did not complete. URL:${url}`);
    return { route: 'flow', status: 'downloadFailed' };
  }

  const archivePath = downloadResult.savePath;
  const history = downloadResult.history;
  const matchInfo = [...(await getScriptsList(ctx, false)).scripts]
    .reverse()
    .find((item) => isMatch(history, item.match));

  if (!matchInfo) {
    log.error('The script is not supported.');
    return { route: 'flow', status: 'notSupported' };
  }

  if ('redirect' in matchInfo) {
    // Determine which of the redirections can be installed and install them.
    const packages = (await getPackagesWithStatus(ctx, inst)).packages;
    const packageId = matchInfo.redirect
      .split('|')
      .find((candidate: string) =>
        packages.find((p) => p.id === candidate && p.doNotInstall !== true),
      );
    if (!packageId) {
      return { route: 'flow', status: 'redirectNotFound' };
    }
    const packageToInstall = packages.find((p) => p.id === packageId);
    if (!packageToInstall) {
      throw new Error(`The redirect target is not listed. id:${packageId}`);
    }
    return {
      route: 'redirect',
      status: await installPackageFlow(ctx, inst, packageToInstall, {
        archivePath,
      }),
    };
  }

  return {
    route: 'script',
    status: await installScriptArchive(ctx, inst, archivePath, url, {
      folder: matchInfo.folder,
      developer: matchInfo.developer,
      dependencies: matchInfo.dependencies,
    }),
  };
}
