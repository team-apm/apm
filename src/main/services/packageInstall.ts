import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { app, shell, type BrowserWindow } from 'electron';
import log from 'electron-log/main';
import { existsSync, readdir as fsReaddir } from 'fs-extra';
import { buildInstallerArgs } from '../../shared/installerArgs';
import { planInstall } from '../../shared/packageFiles';
import { PackageState } from '../../types/packageState';
import { isParent } from '../apmPath';
import { assertInstalled, copyFiles, hasRequiredFiles } from '../install';
import type { Installation } from '../installation';
import { unzipOrMove } from '../unzip';
import { openBrowser } from './browser';
import { downloadFile } from './download';
import { runInstallFlow, type ArchiveResolution } from './installFlow';
import type { ServiceContext } from './serviceContext';
import { trashFiles } from './trash';

/**
 * Get the date today
 * 旧 src/renderer/main/package.ts の getDate と同一の挙動。
 * @returns {string} Today's date
 */
export function getDate() {
  const d = new Date();
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(
    2,
    '0',
  )}/${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Unzips (or moves) the downloaded archive, installs the files and records
 * the package in the ledger.
 * 旧 src/renderer/main/package.ts の installPackage 後半
 * (展開 → インストーラ実行または配置 → 検証 → 導入記録への記帳)と同一の挙動。
 * @param {BrowserWindow} win - The parent window of dialogs.
 * @param {Installation} inst - The target installation.
 * @param {string} archivePath - Path to the downloaded archive.
 * @param {object} packageState - A package to install.
 * @returns {Promise<boolean | 'updateCanceled'>} Whether the installation succeeded, or 'updateCanceled' if the user refused to delete the files of the previous version.
 */
export async function installPackageArchive(
  win: BrowserWindow,
  inst: Installation,
  archivePath: string,
  packageState: Pick<PackageState, 'id' | 'info'>,
): Promise<boolean | 'updateCanceled'> {
  let installResult: boolean;

  try {
    const unzippedPath = await unzipOrMove(archivePath, packageState.id);

    if (packageState.info.installer) {
      const installer = packageState.info.installer;
      const findInstaller = async (
        dirName: string,
      ): Promise<string | undefined> => {
        const dirents = await fsReaddir(dirName, { withFileTypes: true });
        for (const dirent of dirents) {
          const direntPath = path.join(dirName, dirent.name);
          if (dirent.isDirectory()) {
            const found = await findInstaller(direntPath);
            if (found) return found;
          } else if (dirent.name === installer) {
            return direntPath;
          }
        }
        return undefined;
      };

      const exePath = await findInstaller(unzippedPath);
      if (!exePath) {
        throw new Error(`The installer was not found: ${installer}`);
      }
      // シェルを介さないため installArg のメタ文字がコマンドとして解釈されない
      await promisify(execFile)(
        exePath,
        buildInstallerArgs(packageState.info.installArg, inst.path),
      );

      installResult = hasRequiredFiles(inst.path, packageState.info.files);
    } else {
      const { files } = packageState.info;
      const plan = planInstall(files);
      const trashed = await trashFiles(win, inst, plan.remove, {
        message: '前のバージョンのファイルを完全に削除しますか?',
        onCancel: 'キャンセルすると、更新を中止します。',
      });
      if (trashed.status === 'declined') return 'updateCanceled';
      if (trashed.status === 'failed')
        throw new Error(
          `Failed to remove an obsolete file: ${trashed.filename}`,
        );
      await copyFiles(unzippedPath, inst.path, plan.copy);
      assertInstalled(inst.path, files);
      installResult = true;
    }
  } catch (e) {
    log.error(e);
    installResult = false;
  }

  if (installResult) {
    // isContinuous のパッケージはインストール日をバージョンとして記録する
    const latestVersion = packageState.info.isContinuous
      ? getDate()
      : packageState.info.latestVersion;
    const ledger = await inst.ledger();
    await ledger.addPackage(packageState.id, latestVersion);
  }

  return installResult;
}

export type InstallPackageResult =
  | 'success'
  | 'canceled'
  | 'downloadFailed'
  | 'corrupt'
  | 'redownloadFailed'
  | 'installFailed'
  | 'updateCanceled';

type ArchiveSource =
  | { kind: 'local'; path: string }
  | { kind: 'direct'; url: string }
  | { kind: 'browser'; url: string };

/**
 * Fetches the archive from the source.
 * @param {BrowserWindow} win - A browser window used for the download.
 * @param {ArchiveSource} source - Where to fetch the archive from.
 * @param {object} options - Options.
 * @param {boolean} options.redownload - Whether this re-fetches after an integrity mismatch.
 * @returns {Promise<ArchiveResolution<'downloadFailed' | 'redownloadFailed' | 'canceled'>>} The archive path or the failure status.
 */
async function fetchArchive(
  win: BrowserWindow,
  source: ArchiveSource,
  { redownload }: { redownload: boolean },
): Promise<
  ArchiveResolution<'downloadFailed' | 'redownloadFailed' | 'canceled'>
> {
  const failure = redownload ? 'redownloadFailed' : 'downloadFailed';
  switch (source.kind) {
    case 'local':
      return { archivePath: source.path };
    case 'direct':
      try {
        return {
          archivePath: await downloadFile(
            win,
            source.url,
            redownload
              ? { subDir: 'package' }
              : { loadCache: true, subDir: 'package' },
          ),
        };
      } catch (e) {
        log.error(e);
        return { failure };
      }
    case 'browser': {
      const result = await openBrowser(win, source.url, 'package');
      if (result.status === 'closed') {
        log.info('The installation was canceled.');
        return { failure: 'canceled' };
      }
      if (result.status === 'failed') {
        log.error(
          `The ${redownload ? 're-download' : 'download'} did not complete. URL:${source.url}`,
        );
        return { failure };
      }
      return { archivePath: result.savePath };
    }
  }
}

/**
 * Resolves the archive (local file / direct link / interactive browser) and
 * installs the package.
 * 旧 src/renderer/main/package.ts の installPackage のアーカイブ解決部分と
 * 同一の挙動。UI(ボタン遷移・メッセージ表示)は renderer 側に残る。
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @param {Pick<PackageState, 'id' | 'info'>} packageState - The package to install.
 * @param {object} [options] - Options.
 * @param {boolean} [options.direct] - Install from the direct link to the zip.
 * @param {string} [options.archivePath] - Path to the already-downloaded archive.
 * @returns {Promise<InstallPackageResult>} The result status.
 */
export async function installPackageFlow(
  ctx: ServiceContext,
  inst: Installation,
  packageState: Pick<PackageState, 'id' | 'info'>,
  { direct = false, archivePath }: { direct?: boolean; archivePath?: string },
): Promise<InstallPackageResult> {
  const { win } = ctx;
  // downloadURLs は省略できるので、ブラウザ窓の経路になるまで読まない
  const browserSource = (): ArchiveSource => ({
    kind: 'browser',
    url: packageState.info.downloadURLs[0],
  });
  let source: ArchiveSource;
  if (archivePath) {
    source = { kind: 'local', path: archivePath };
  } else if (direct) {
    const directURL = packageState.info.directURL;
    if (!directURL) {
      // 専用の失敗値は作らない。direct を使う一括インストールでは、
      // リンク切れと同じく失敗として数えて次へ進めばよいため
      log.error(`The package has no direct URL. id:${packageState.id}`);
      return 'downloadFailed';
    }
    source = { kind: 'direct', url: directURL };
  } else {
    source = browserSource();
  }

  return await runInstallFlow(win, {
    resolveArchive: () => fetchArchive(win, source, { redownload: false }),
    // integrity があるなら取得経路(直リンク・手動 DL・archivePath 渡し)に
    // よらず検証する。無いパッケージ(公式データの約 1/4)を弾かないのは、
    // 検証必須化すると既存パッケージのインストールが広く壊れるため
    integrity: packageState.info.releases?.find(
      (r) => r.version === packageState.info.latestVersion,
    )?.integrity?.archive,
    corruptLogUrl: packageState.info.directURL,
    // 手動 DL・archivePath 渡しの経路はブラウザ窓での再取得になる
    redownloadArchive: () =>
      fetchArchive(win, source.kind === 'direct' ? source : browserSource(), {
        redownload: true,
      }),
    install: (resolvedArchivePath) =>
      installPackageArchive(win, inst, resolvedArchivePath, packageState),
  });
}

/**
 * Opens the download folder of the package, and returns whether it exists.
 * 旧 OPEN_PATH ハンドラに renderer が `package/${id}` を渡していた処理と
 * 同一の挙動(データフォルダ外の拒否も維持)。
 * @param {string} packageId - The id of the package.
 * @returns {Promise<boolean>} Whether the folder exists.
 */
export async function openPackageFolder(packageId: string): Promise<boolean> {
  const dataDir = path.join(app.getPath('userData'), 'Data/');
  const folderPath = path.join(dataDir, 'package', packageId);
  // packageId はリモート由来のため、データフォルダ外は拒否する
  if (!isParent(dataDir, folderPath)) {
    log.error(`Refused to open a path outside the data folder: ${packageId}`);
    return false;
  }
  const folderExists = existsSync(folderPath);
  if (folderExists) await shell.openPath(folderPath);
  return folderExists;
}
