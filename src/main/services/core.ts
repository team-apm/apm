import path from 'node:path';
import { app } from 'electron';
import log from 'electron-log/main';
// eslint-disable-next-line no-restricted-imports -- 読んだ値はそのまま parseCoreFile に通す
import { existsSync, readJson } from 'fs-extra';
import { installedVersionText } from '../../shared/coreVersionText';
import { mayBeStale } from '../../shared/dataFreshness';
import {
  parseCoreFile,
  type VerifiedCore,
  type VerifiedProgram,
} from '../../shared/parse/coreFile';
import type Config from '../Config';
import { hasRequiredFiles, installProgram } from '../install';
import type { Installation } from '../installation';
import { checkIntegrity } from '../integrity';
import Ledger from '../Ledger';
import { addAviUtlShortcut, removeAviUtlShortcut } from '../shortcut';
import unzip from '../unzip';
import { isExeVersion } from './appUpdate';
import { downloadFile } from './download';
import { runInstallFlow } from './installFlow';
import { migrationByFolder } from './migration';
import { getCoreDataUrl, getInfo, updateInfo } from './modList';
import {
  adoptManuallyInstalled,
  convertPackageIds,
  copyLocalPackagesData,
  refreshPackagesList,
} from './packageList';
import { getScriptsList } from './scriptInstall';
import type { ServiceContext } from './serviceContext';
import { existsTempFile } from './tempFile';

/**
 * Returns an object parsed from core.json.
 * 旧 src/renderer/main/core.ts の getCoreInfo と同一の挙動
 * (未取得なら null、パースや形の検証の失敗はログして null)。
 * @param {ServiceContext} ctx - The service context.
 * @returns {Promise<VerifiedCore | null>} An object parsed from core.json.
 */
export async function getCoreInfo(
  ctx: ServiceContext,
): Promise<VerifiedCore | null> {
  const { win, config } = ctx;
  const coreFile = existsTempFile(
    path.join('core', path.basename(await getCoreDataUrl(win, config))),
  );
  if (!coreFile.exists) return null;

  try {
    return parseCoreFile(await readJson(coreFile.path));
  } catch (e) {
    log.error(e);
    return null;
  }
}

/**
 * Downloads the core data file and updates the check/mod dates in the config.
 * 旧 src/renderer/main/core.ts の checkLatestVersion の計算部分と同一の挙動
 * (失敗はそのまま throw し、メッセージへの丸め込みは renderer 側の責務)。
 * @param {ServiceContext} ctx - The service context.
 */
export async function checkCoreLatestVersion(ctx: ServiceContext) {
  const { win, config } = ctx;
  await downloadFile(win, await getCoreDataUrl(win, config), {
    subDir: 'core',
  });
  await updateInfo(win, config);
  config.checkDate.setCore(Date.now());
  const modInfo = await getInfo(win, config);
  config.modDate.setCore(new Date(modInfo.core.modified).getTime());
}

/**
 * Returns the core versions recorded in the ledger.
 * 共有文字列の互換性チェック(React 側)が参照する。未記録なら undefined。
 * @param {Installation} inst - The target installation.
 * @returns {Promise<{ aviutl?: string; exedit?: string }>} The recorded versions.
 */
export async function getLedgerCoreVersions(
  inst: Installation,
): Promise<{ aviutl?: string; exedit?: string }> {
  const ledger = await inst.ledger();
  return {
    aviutl: await ledger.getCore('aviutl'),
    exedit: await ledger.getCore('exedit'),
  };
}

/**
 * Records the core programs whose release integrity matches the installed
 * files in the ledger, for those not recorded yet (manually installed ones).
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 */
export async function adoptManuallyInstalledCore(
  ctx: ServiceContext,
  inst: Installation,
): Promise<void> {
  const coreInfo = await getCoreInfo(ctx);
  if (!inst.path || !coreInfo) return;
  const ledger = await inst.ledger();
  for (const program of ['aviutl', 'exedit'] as const) {
    if ((await ledger.getCore(program)) !== undefined) continue;
    for (const release of coreInfo[program].releases) {
      if (await checkIntegrity(inst.path, release.integrity.file))
        await ledger.setCore(program, release.version);
    }
  }
}

/**
 * Adds the AviUtl shortcut to the Start menu, or removes it if AviUtl is not
 * installed. Does nothing unless apm is the installed version (win32 only).
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 */
export function updateAviUtlShortcut(
  ctx: ServiceContext,
  inst: Installation,
): void {
  // zip 版はショートカットを作らないので、消しもしない。あれば利用者かインストール版の
  // もので、リンク先が apm のインストール先でも利用者が作った可能性がある
  if (process.platform !== 'win32' || !isExeVersion()) return;
  const appDataPath = app.getPath('appData');
  const aviutlPath = path.join(inst.path, 'aviutl.exe');
  // 失敗しても throw しない。呼び出し元はインストールやインストール先の変更で、
  // ショートカットのためにそれらを失敗扱いにしない
  try {
    // inst.path ではなく config の値を渡す。インストール先の変更では config が
    // まだ変更前のパスなので、変更前に apm が作ったショートカットを見分けられる
    const savedPath = ctx.config.getInstallationPath();
    if (existsSync(aviutlPath)) {
      addAviUtlShortcut(appDataPath, aviutlPath, savedPath);
    } else {
      removeAviUtlShortcut(appDataPath, savedPath);
    }
  } catch (e) {
    log.error(e);
  }
}

/**
 * Returns the installed-version texts of AviUtl and 拡張編集.
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @returns {Promise<{ aviutl: string; exedit: string }>} The texts to display.
 */
export async function getInstalledVersionTexts(
  ctx: ServiceContext,
  inst: Installation,
): Promise<{ aviutl: string; exedit: string }> {
  const coreInfo = await getCoreInfo(ctx);
  const texts = { aviutl: '未取得', exedit: '未取得' };
  if (inst.path && coreInfo) {
    const ledger = await inst.ledger();
    for (const program of ['aviutl', 'exedit'] as const) {
      const progInfo: VerifiedProgram = coreInfo[program];
      const installedVersion = (await ledger.getCore(program)) ?? null;
      const filesVerified = hasRequiredFiles(inst.path, progInfo.files);
      texts[program] = installedVersionText(
        installedVersion,
        progInfo.latestVersion,
        filesVerified,
      );
    }
  }
  return texts;
}

export type InstallCoreResult =
  | 'success'
  | 'noVersionData'
  | 'downloadFailed'
  | 'corrupt'
  | 'redownloadFailed'
  | 'installFailed';

/**
 * Downloads, verifies, unzips and installs a core program, then records the
 * version in the ledger.
 * 旧 src/renderer/main/core.ts の installProgram の計算部分と同一の挙動。
 * ボタン表示は renderer の責務なので、分岐結果をステータスで返す。
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @param {'aviutl' | 'exedit'} program - A program name to install.
 * @param {string} version - A version to install.
 * @returns {Promise<InstallCoreResult>} The result of the installation.
 */
export async function installCoreProgram(
  ctx: ServiceContext,
  inst: Installation,
  program: 'aviutl' | 'exedit',
  version: string,
): Promise<InstallCoreResult> {
  const { win } = ctx;
  const coreInfo = await getCoreInfo(ctx);
  if (!coreInfo) {
    log.error('The version data do not exist.');
    return 'noVersionData';
  }

  const progInfo = coreInfo[program];
  const release = progInfo.releases.find((r) => r.version === version);
  if (!release) {
    log.error(`No release found. program:${program} version:${version}`);
    return 'noVersionData';
  }
  const url = release.url;

  return await runInstallFlow<'downloadFailed' | 'redownloadFailed'>(win, {
    resolveArchive: async () => {
      try {
        return {
          archivePath: await downloadFile(win, url, {
            loadCache: true,
            subDir: 'core',
          }),
        };
      } catch (e) {
        log.error(e);
        return { failure: 'downloadFailed' as const };
      }
    },
    integrity: release.integrity.archive,
    corruptLogUrl: url,
    redownloadArchive: async () => {
      try {
        return {
          archivePath: await downloadFile(win, url, { subDir: 'core' }),
        };
      } catch (e) {
        log.error(e);
        return { failure: 'redownloadFailed' as const };
      }
    },
    install: async (archivePath) => {
      const unzippedPath = await unzip(archivePath);
      await installProgram(unzippedPath, inst.path, progInfo.files);

      const ledger = await inst.ledger();
      await ledger.setCore(program, version);
      updateAviUtlShortcut(ctx, inst);
      return true;
    },
  });
}

/**
 * Returns whether ExEdit is misplaced in the `plugins` folder.
 * @param {Installation} inst - The target installation.
 * @returns {boolean} True if `plugins/exedit.auf` exists.
 */
export function hasExeditInPluginsFolder(inst: Installation): boolean {
  return existsSync(path.join(inst.path, 'plugins/exedit.auf'));
}

/**
 * Applies an installation path change: updates the mod info, runs the folder
 * migration and the id conversion, and re-fetches the outdated data.
 * 旧 src/renderer/main/core.ts の changeInstallationPath と同一の挙動
 * (判定に加えて scripts・core・packages の再取得まで行う)。
 * UI の再描画は renderer 側の責務。
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 */
export async function changeInstallationPath(
  ctx: ServiceContext,
  inst: Installation,
): Promise<void> {
  const { win, config } = ctx;

  // update 1
  const listDownloaded = await updateInfo(win, config);
  const currentMod = await getInfo(win, config);

  if (existsSync(inst.path)) {
    // migration
    await migrationByFolder(ctx, inst);

    if (existsSync(Ledger.getPath(inst.path)) && currentMod.convert) {
      const ledger = await inst.ledger();
      const oldConvertMod = new Date(await ledger.getConvertMod());
      const currentConvertMod = new Date(currentMod.convert.modified).getTime();

      if (oldConvertMod.getTime() < currentConvertMod)
        await convertPackageIds(ctx, inst, currentConvertMod);
    }
  }

  // update 2
  const oldScriptsMod = new Date(config.modDate.getScripts());

  if (
    oldScriptsMod.getTime() <
    Math.max(...currentMod.scripts.map((p) => new Date(p.modified).getTime()))
  ) {
    await getScriptsList(ctx, true);
  }
  // 公開日時が同じでも、取得が早すぎて古いかもしれなければ取り直す。オフラインでは
  // 取り直さない。必ず失敗し、起動のたびにエラーのダイアログが出るため
  const needsDownload = (
    modified: number,
    downloadedModified: number,
    downloadedAt: number,
  ) =>
    downloadedModified < modified ||
    (listDownloaded && mayBeStale(modified, downloadedAt));
  if (
    needsDownload(
      new Date(currentMod.core.modified).getTime(),
      config.modDate.getCore(),
      config.checkDate.getCore(),
    )
  ) {
    // 旧 renderer の checkLatestVersion は失敗をボタン表示に丸めて
    // 後続処理を続けていたため、ここでも throw せずログのみ残す
    try {
      await checkCoreLatestVersion(ctx);
    } catch (e) {
      log.error(e);
    }
  }
  // 旧 renderer の checkPackagesList も同様に失敗を throw しない
  try {
    if (
      needsDownload(
        Math.max(
          ...currentMod.packages.map((p) => new Date(p.modified).getTime()),
        ),
        config.modDate.getPackages(),
        config.checkDate.getPackages(),
      )
    )
      await refreshPackagesList(ctx, inst);
    // インストール先が同じでも省かない。起動処理の途中でデータ取得先を変えると、
    // インストール先が空のまま再取得が済み、写しがないまま日時だけが記録される
    else
      await copyLocalPackagesData(ctx, inst, {
        loadCache: inst.path === config.getInstallationPath(),
      });
  } catch (e) {
    log.error(e);
  }

  // 手で入れた core・パッケージの導入記録とショートカットは、表示用の query の
  // 中では書かない。refetch のたびに apm.json とショートカットを書き換えるため
  if (existsSync(inst.path)) {
    try {
      await adoptManuallyInstalledCore(ctx, inst);
      await adoptManuallyInstalled(ctx, inst);
    } catch (e) {
      log.error(e);
    }
  }
  updateAviUtlShortcut(ctx, inst);

  // 確定はここまで通ってから。先頭で書くと、updateInfo や migration が
  // 失敗したときに「config は新しいパスなのに移行も再取得も済んでいない」
  // 状態がディスクに残る。呼び出し側(SelectInstallationPathButton)は
  // 失敗すると renderer 側のストアを更新しないので、そのセッションは
  // 旧パスに対して操作しながら次回起動で無言で新パスへ切り替わる
  config.setInstallationPath(inst.path);
}

/**
 * Ensures that an installation path is set, and returns it.
 * 旧 src/renderer/main/core.ts の initCore(未設定なら home/aviutl を
 * 既定値として書き込む)+ config.getInstallationPath() と同一の挙動。
 * @param {Config} config - The config instance.
 * @returns {string} The installation path.
 */
export function ensureInstallationPath(config: Config): string {
  if (!config.hasInstallationPath()) {
    config.setInstallationPath(path.join(app.getPath('home'), 'aviutl'));
  }
  return config.getInstallationPath();
}

/**
 * Returns the mod/check dates of the core programs, or null if not fetched.
 * 旧 src/renderer/main/core.ts の displayInstalledVersion が読んでいた
 * config 値と同一(modDate が無ければ null)。
 * @param {Config} config - The config instance.
 * @returns {{ modDate: number; checkDate: number } | null} The dates.
 */
export function getCoreDates(
  config: Config,
): { modDate: number; checkDate: number } | null {
  if (!config.modDate.hasCore()) return null;
  return {
    modDate: config.modDate.getCore(),
    checkDate: config.checkDate.getCore(),
  };
}
