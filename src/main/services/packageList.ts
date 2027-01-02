import path from 'node:path';
import type { Packages } from 'apm-schema';
import { dialog } from 'electron';
import log from 'electron-log/main';
// eslint-disable-next-line no-restricted-imports -- 読んだ値は parseIdDict か parsePackagesFile に通す。後者は ID 変換を先にかけるため、読み込みとパースを分けて呼ぶ
import { existsSync, readdir as fsReaddir, readJson, statSync } from 'fs-extra';
import { asyncFlatMap } from '../../shared/asyncFlatMap';
import { settledModified } from '../../shared/dataFreshness';
import { states } from '../../shared/packageDisplay';
import {
  convertV1LedgerPackages,
  convertV1PackageIds,
  type PackageId,
  type PackageIdDict,
} from '../../shared/packageId';
import {
  computePackagesStatus,
  detectPackageTypes,
  getInstalledVersionOfPackage,
  getManuallyInstalledFiles,
} from '../../shared/packageUtil';
import { parseIdDict } from '../../shared/parse/idDict';
import {
  parsePackagesFile,
  type VerifiedPackageInfo,
} from '../../shared/parse/packagesFile';
import type {
  PackageDefinition,
  PackageState,
  ResolvedPackage,
} from '../../types/packageState';
import type Config from '../Config';
import { verifyFilesByCount } from '../install';
import type { Installation } from '../installation';
import { checkIntegrity } from '../integrity';
import { resolvePath } from '../resolvePath';
import { downloadFile } from './download';
import { getConvertDataUrl, getInfo, updateInfo } from './modList';
import type { ServiceContext } from './serviceContext';
import { existsTempFile } from './tempFile';

/**
 * Returns package data files URLs.
 * 旧 src/lib/modList.ts の getPackagesDataUrl と同一の挙動
 * (設定の取得先 + インストール先直下の packages.json / editorPackages.json)。
 * @param {Config} config - The config instance.
 * @param {Installation} inst - The target installation.
 * @returns {string[]} Package data files URLs.
 */
export function getPackagesDataUrl(config: Config, inst: Installation) {
  return config.dataUrl
    .getPackages()
    .concat(
      inst.path && inst.path.length > 0
        ? [inst.localRepoPath, inst.editorRepoPath].filter((p) => existsSync(p))
        : [],
    );
}

export async function getIdDict(
  ctx: ServiceContext,
): Promise<{ [key: string]: string }>;
export async function getIdDict(
  ctx: ServiceContext,
  update: true,
): Promise<{ [key: string]: string } | null>;
/**
 * Returns the id conversion dictionary.
 * 旧 src/lib/convertId.ts の getIdDict と同一の挙動。
 * @param {ServiceContext} ctx - The service context.
 * @param {boolean} [update] - Download the json file.
 * @returns {Promise<{ [key: string]: string } | null>} Dictionary of id relationships, or null if the download failed.
 */
export async function getIdDict(
  ctx: ServiceContext,
  update = false,
): Promise<{ [key: string]: string } | null> {
  const { win, config } = ctx;
  const dictUrl = await getConvertDataUrl(win, config);
  if (update) {
    let convertJson: string;
    try {
      convertJson = await downloadFile(win, dictUrl, {
        subDir: 'package',
        keyText: dictUrl,
      });
    } catch (e) {
      log.error(e);
      return null;
    }
    return readIdDict(convertJson);
  }
  const convertJson = existsTempFile(
    path.join('package', path.basename(dictUrl)),
    dictUrl,
  );
  if (convertJson.exists) {
    return readIdDict(convertJson.path);
  } else {
    return {};
  }
}

/**
 * Reads a convert.json file, logging the entries that were left out.
 * @param {string} filePath - The path of the convert.json file.
 * @returns {Promise<PackageIdDict>} The verified dictionary.
 */
async function readIdDict(filePath: string): Promise<PackageIdDict> {
  const { dict, rejected } = parseIdDict(await readJson(filePath));
  for (const { oldId, reason } of rejected)
    log.warn(`Skipped an invalid id conversion. id:${oldId} ${reason}`);
  return dict;
}

/**
 * Converts the package ids in the ledger using the conversion dictionary.
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @param {number} modTime - A mod time.
 */
export async function convertPackageIds(
  ctx: ServiceContext,
  inst: Installation,
  modTime: number,
) {
  const convDict = await getIdDict(ctx, true);
  if (!convDict) return;
  const ledger = await inst.ledger();
  const packages = await ledger.getPackages();
  convertV1LedgerPackages(packages, convDict);
  await ledger.replacePackages(packages, {
    convertMod: settledModified(modTime),
  });
}

// 壊れた一覧のダイアログを出したファイル(パスと更新時刻)。一覧は表示の
// query のたびに読み直すので、覚えておかないと refetch ごとに同じダイアログが出る
const reportedBrokenLists = new Set<string>();

/**
 * Returns an object parsed from packages.json
 * 旧 src/renderer/main/packageUtil.ts の getPackages
 * (+ src/lib/parseJson.ts の getPackages の ID 変換)と同一の挙動。
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @returns {Promise<PackageDefinition[]>} - A list of object parsed from packages.json
 */
export async function getPackages(
  ctx: ServiceContext,
  inst: Installation,
): Promise<PackageDefinition[]> {
  const jsonList: VerifiedPackageInfo[][] = [];

  for (const packageRepository of getPackagesDataUrl(ctx.config, inst)) {
    const packagesListFile = existsTempFile(
      `package/${path.basename(packageRepository)}`,
      packageRepository,
    );
    if (packagesListFile.exists) {
      try {
        const raw = await readJson(packagesListFile.path);
        // ID 変換を検証より先にするのは、変換後の ID も検証を通すため
        convertV1PackageIds((raw as Packages).packages, await getIdDict(ctx));
        const { packages, rejected } = parsePackagesFile(raw);
        for (const { id, reason } of rejected)
          log.warn(
            `Skipped an invalid package. id:${id} URL:${packageRepository} ${reason}`,
          );
        jsonList.push(packages);
      } catch {
        log.error('Failed data processing.');
        const key = `${packagesListFile.path}\n${statSync(packagesListFile.path).mtimeMs}`;
        if (reportedBrokenLists.has(key)) continue;
        reportedBrokenLists.add(key);
        await dialog.showMessageBox({
          title: 'データ解析エラー',
          message:
            '取得したデータの処理に失敗しました。' +
            '\n' +
            'URL: ' +
            packageRepository,
          type: 'error',
        });
      }
    }
  }

  const packages: PackageDefinition[] = [];
  for (const packagesInfo of jsonList) {
    for (const packageInfo of packagesInfo) {
      packages.push({
        id: packageInfo.id,
        info: packageInfo,
        type: detectPackageTypes(packageInfo.files),
      });
    }
  }
  return packages;
}

/** Names of the files that tell whether a package is installed. */
export const installedFileRegex =
  /^(?!exedit).*\.(auf|aui|auo|auc|aul|anm|obj|cam|tra|scn|lua)$/;

/**
 * Returns a list of installed files.
 * 旧 src/renderer/main/packageUtil.ts の getInstalledFiles と同一の挙動。
 * @param {string} installationPath - An installation path
 * @returns {Promise<string[]>} List of installed files
 */
async function getInstalledFiles(installationPath: string) {
  const safeReaddir = async (path: string) => {
    try {
      return await fsReaddir(path, { withFileTypes: true });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      log.error(e);
      throw e;
    }
  };
  const readdir = async (dir: string) =>
    (await safeReaddir(dir))
      .filter((i) => i.isFile() && installedFileRegex.test(i.name))
      .map((i) => i.name);
  return (await readdir(installationPath)).concat(
    (await readdir(path.join(installationPath, 'plugins'))).map(
      (i) => 'plugins/' + i,
    ),
    (await readdir(path.join(installationPath, 'script'))).map(
      (i) => 'script/' + i,
    ),
    await asyncFlatMap(
      (await safeReaddir(path.join(installationPath, 'script')))
        .filter((i) => i.isDirectory())
        .map((i) => 'script/' + i.name),
      async (i) =>
        (await readdir(path.join(installationPath, i))).map((j) => i + '/' + j),
    ),
  );
}

/**
 * Resolves the installation status (installationStatus / version) of each
 * package and returns them with a list of manually installed files.
 * 旧 src/renderer/main/packageUtil.ts の getPackagesExtra と同一の挙動
 * (パッケージ一覧は main 側の getPackages から取得する)。
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @returns {Promise<object>} List of manually installed files and packages.
 */
export async function resolveInstallationStatus(
  ctx: ServiceContext,
  inst: Installation,
): Promise<{ manuallyInstalledFiles: string[]; packages: ResolvedPackage[] }> {
  const packages = await getPackages(ctx, inst);
  const ledger = await inst.ledger();
  const ledgerPackages = await ledger.getPackages();
  const installedFiles = await getInstalledFiles(inst.path);
  const manuallyInstalledFiles = getManuallyInstalledFiles(
    installedFiles,
    ledgerPackages,
    packages,
  );
  return {
    manuallyInstalledFiles: manuallyInstalledFiles,
    packages: packages.map((p) => {
      const [installationStatus, version] = getInstalledVersionOfPackage(
        p,
        installedFiles,
        manuallyInstalledFiles,
        ledgerPackages,
        (files) => verifyFilesByCount(inst.path, files),
      );
      return { ...p, installationStatus, version };
    }),
  };
}

/**
 * Records the packages whose release integrity matches an installed file as
 * installed in the ledger.
 * @param {Installation} inst - The target installation.
 * @param {ResolvedPackage[]} packages - Packages with their installation status.
 */
export async function adoptManuallyInstalledPackages(
  inst: Installation,
  packages: ResolvedPackage[],
): Promise<void> {
  const adopted: { id: PackageId; version: string }[] = [];
  try {
    for (const p of packages.filter(
      (p) => p.installationStatus === states.manuallyInstalled,
    )) {
      for (const release of p.info.releases ?? []) {
        if (await checkIntegrity(inst.path, release.integrity.file))
          adopted.push({ id: p.id, version: release.version });
      }
    }
  } finally {
    await (await inst.ledger()).addPackages(adopted);
  }
}

/**
 * Records the manually installed packages whose release integrity matches an
 * installed file in the ledger.
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 */
export async function adoptManuallyInstalled(
  ctx: ServiceContext,
  inst: Installation,
): Promise<void> {
  const { packages } = await resolveInstallationStatus(ctx, inst);
  await adoptManuallyInstalledPackages(inst, packages);
}

/**
 * Returns the packages with their status (doNotInstall / detached) computed.
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @returns {Promise<object>} List of manually installed files and packages.
 */
export async function getPackagesWithStatus(
  ctx: ServiceContext,
  inst: Installation,
): Promise<{ manuallyInstalledFiles: string[]; packages: PackageState[] }> {
  const { manuallyInstalledFiles, packages } = await resolveInstallationStatus(
    ctx,
    inst,
  );

  let aviUtlVer = '';
  let exeditVer = '';
  try {
    const ledger = await inst.ledger();
    aviUtlVer = (await ledger.getCore('aviutl')) ?? '';
    exeditVer = (await ledger.getCore('exedit')) ?? '';
  } catch (e) {
    log.info(e);
  }
  return {
    manuallyInstalledFiles,
    packages: computePackagesStatus(packages, aviUtlVer, exeditVer),
  };
}

/**
 * Downloads the package data files.
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @param {string[]} publicUrls - The URLs of the files listed in list.json.
 * @returns {Promise<Set<string>>} The data sources that failed. A failure of
 *   any public file is reported as the main data URL.
 */
export async function downloadPackagesData(
  ctx: ServiceContext,
  inst: Installation,
  publicUrls: string[],
): Promise<Set<string>> {
  const mainUrl = ctx.config.dataUrl.getMain();
  const failedSources = new Set<string>();
  let publicTimedOut = false;
  for (const url of getPackagesDataUrl(ctx.config, inst)) {
    const isPublic = publicUrls.includes(url);
    // 接続できないと 1 件ごとに 30 秒以上かかる。公開データは数十のファイルに
    // 分かれているので、残りも試すと数十分待たせる
    if (isPublic && publicTimedOut) continue;
    try {
      await downloadFile(ctx.win, url, { subDir: 'package', keyText: url });
    } catch (e) {
      log.error(`Failed to download the packages data: ${url}`, e);
      failedSources.add(isPublic ? mainUrl : url);
      if (isPublic && (e as NodeJS.ErrnoException).code === 'ETIMEDOUT')
        publicTimedOut = true;
    }
  }
  return failedSources;
}

// 一覧がインストール先のファイルを直接読むと、一覧を読み直すまでの間、画面と違う
// 定義の files でアンインストールし、元のファイルを残したまま導入記録だけを消す
/**
 * Copies packages.json and editorPackages.json of the installation into the
 * data folder, where getPackages reads them.
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @param {object} options - Options.
 * @param {boolean} options.loadCache - Whether to keep the existing copies.
 */
export async function copyLocalPackagesData(
  ctx: ServiceContext,
  inst: Installation,
  { loadCache }: { loadCache: boolean },
): Promise<void> {
  for (const file of [inst.localRepoPath, inst.editorRepoPath]) {
    if (existsSync(file))
      await downloadFile(ctx.win, file, {
        loadCache,
        subDir: 'package',
        keyText: file,
      });
  }
}

/**
 * Refreshes the packages data: re-downloads list.json and the package
 * repositories. Records the check/mod dates unless a public data file failed.
 * Shows a dialog with the data sources that could not be downloaded.
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @returns {Promise<boolean>} Whether every package data file was downloaded.
 */
export async function refreshPackagesList(
  ctx: ServiceContext,
  inst: Installation,
): Promise<boolean> {
  const { win, config } = ctx;
  await updateInfo(win, config);
  const modInfo = await getInfo(win, config);
  const mainUrl = config.dataUrl.getMain();
  const failedSources = await downloadPackagesData(
    ctx,
    inst,
    modInfo.packages.map((p) => resolvePath(mainUrl, p.path)),
  );
  // 追加データ取得先の失敗でも記録をやめると、消えた取得先が 1 つ残っているだけで、
  // 起動のたびに全件を取り直すことになる
  if (!failedSources.has(mainUrl)) {
    config.checkDate.setPackages(Date.now());
    config.modDate.setPackages(
      Math.max(...modInfo.packages.map((p) => new Date(p.modified).getTime())),
    );
  }
  if (failedSources.size === 0) return true;

  // 閉じるのを待たない。待つと、取得できた分の一覧への反映と起動処理が止まる
  dialog
    .showMessageBox(win, {
      title: 'データ取得エラー',
      message: [
        '次の取得先からデータを取得できませんでした。',
        ...[...failedSources].map((source) => `・${source}`),
      ].join('\n'),
      detail:
        '以前に取得したデータがあれば、それを表示します。設定タブの「手動更新」で、パッケージデータを取得し直せます。',
      type: 'error',
    })
    .catch(log.error);
  return false;
}

/**
 * Returns the mod/check dates of the packages data, or null if not fetched.
 * 旧 src/renderer/main/package.ts の updateModDates が読んでいた
 * config 値と同一(modDate が無ければ null)。
 * @param {Config} config - The config instance.
 * @returns {{ modDate: number; checkDate: number } | null} The dates.
 */
export function getPackagesDates(
  config: Config,
): { modDate: number; checkDate: number } | null {
  if (!config.modDate.hasPackages()) return null;
  return {
    modDate: config.modDate.getPackages(),
    checkDate: config.checkDate.getPackages(),
  };
}

/**
 * Returns the subset of the given package ids recorded in the ledger.
 * @param {Installation} inst - The target installation.
 * @param {string[]} ids - Package ids to check.
 * @returns {Promise<string[]>} The ids recorded in the ledger.
 */
export async function getLedgerInstalledIds(inst: Installation, ids: string[]) {
  const ledger = await inst.ledger();
  const result: string[] = [];
  for (const id of ids) {
    if (await ledger.hasPackage(id)) result.push(id);
  }
  return result;
}
