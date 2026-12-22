import log from 'electron-log/main';
import { isPackageId, type PackageId } from '../../shared/packageId';
import { isHttpUrl } from '../../shared/packageInfoValidation';
import type { PackageDefinition } from '../../types/packageState';
import { type Installation, openInstallation } from '../installation';
import {
  installPackageFlow,
  openPackageFolder,
} from '../services/packageInstall';
import {
  adoptManuallyInstalled,
  convertPackageIds,
  getLedgerInstalledIds,
  getPackages,
  getPackagesDates,
  getPackagesWithStatus,
  refreshPackagesList,
  resolveInstallationStatus,
} from '../services/packageList';
import {
  buildShareString,
  getEditorPackages,
  setEditorPackages,
} from '../services/packageShare';
import { uninstallPackageFiles } from '../services/packageUninstall';
import { getScriptsList, installScriptFlow } from '../services/scriptInstall';
import type { ServiceContext } from '../services/serviceContext';
import {
  instProcedure,
  procedure,
  stringInput,
  t,
  winInstProcedure,
  winProcedure,
} from './trpc';

// 起動処理が終わるまで、renderer のインストール先は '' で、trpc-electron が
// undefined に変換する。拒否すると、その間に設定したデータ取得先を取得できない
const optionalPathInput = (value: unknown): string | null =>
  value ? stringInput(value) : null;

// trpc-electron は falsy なトップレベル入力(false / 0 / '')を undefined に
// 変換してしまうため、boolean はオブジェクトで包んで受け取る
const scriptsListInput = (value: unknown): { update: boolean } => {
  if (typeof value !== 'object' || value === null)
    throw new TypeError('An object is expected.');
  const { update } = value as Record<string, unknown>;
  if (typeof update !== 'boolean')
    throw new TypeError('update is expected to be a boolean.');
  return { update };
};

const packageIdInput = (value: unknown): PackageId => {
  if (typeof value !== 'string')
    throw new TypeError('id is expected to be a string.');
  // id は展開先フォルダ名になるため、files[].filename と同じ関門を通す
  if (!isPackageId(value))
    throw new TypeError('id is expected to be a safe relative path.');
  return value;
};

/**
 * Looks up the package to install / uninstall in the package lists that main
 * reads itself.
 * renderer から info を受け取らないのは、renderer が非信頼で、一覧に無い
 * パッケージ(任意のインストーラ・URL)を渡せてしまうため。
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @param {PackageId} id - The package id.
 * @returns {Promise<Pick<PackageDefinition, 'id' | 'info'>>} The package.
 */
async function findPackage(
  ctx: ServiceContext,
  inst: Installation,
  id: PackageId,
): Promise<Pick<PackageDefinition, 'id' | 'info'>> {
  const found = (await getPackages(ctx, inst)).find((p) => p.id === id);
  if (!found) throw new TypeError(`The package does not exist: ${id}`);
  return { id, info: found.info };
}

const installPackageInput = (
  value: unknown,
): {
  installationPath: string;
  id: PackageId;
  direct: boolean;
} => {
  if (typeof value !== 'object' || value === null)
    throw new TypeError('An object is expected.');
  const { installationPath, id, direct } = value as Record<string, unknown>;
  if (typeof installationPath !== 'string')
    throw new TypeError('installationPath is expected to be a string.');
  if (typeof direct !== 'boolean')
    throw new TypeError('direct is expected to be a boolean.');
  return {
    installationPath,
    id: packageIdInput(id),
    direct,
  };
};

const uninstallPackageInput = (
  value: unknown,
): {
  installationPath: string;
  id: PackageId;
} => {
  if (typeof value !== 'object' || value === null)
    throw new TypeError('An object is expected.');
  const { installationPath, id } = value as Record<string, unknown>;
  if (typeof installationPath !== 'string')
    throw new TypeError('installationPath is expected to be a string.');
  return { installationPath, id: packageIdInput(id) };
};

const installScriptFlowInput = (
  value: unknown,
): { installationPath: string; url: string } => {
  if (typeof value !== 'object' || value === null)
    throw new TypeError('An object is expected.');
  const { installationPath, url } = value as Record<string, unknown>;
  if (typeof installationPath !== 'string' || typeof url !== 'string')
    throw new TypeError('installationPath and url are expected to be strings.');
  // ブラウザ窓で開く URL なので http(s) 以外(file: 等)を通さない
  if (!isHttpUrl(url))
    throw new TypeError('url is expected to be a http(s) URL.');
  return { installationPath, url };
};

const convertIdsInput = (
  value: unknown,
): { installationPath: string; modTime: number } => {
  if (typeof value !== 'object' || value === null)
    throw new TypeError('An object is expected.');
  const { installationPath, modTime } = value as Record<string, unknown>;
  if (typeof installationPath !== 'string' || typeof modTime !== 'number')
    throw new TypeError(
      'installationPath is expected to be a string and modTime a number.',
    );
  return { installationPath, modTime };
};

const installedIdsInput = (
  value: unknown,
): { installationPath: string; ids: string[] } => {
  if (typeof value !== 'object' || value === null)
    throw new TypeError('An object is expected.');
  const { installationPath, ids } = value as Record<string, unknown>;
  if (typeof installationPath !== 'string')
    throw new TypeError('installationPath is expected to be a string.');
  if (!(Array.isArray(ids) && ids.every((id) => typeof id === 'string')))
    throw new TypeError('ids is expected to be an array of strings.');
  return { installationPath, ids: ids as string[] };
};

const editorPackagesInput = (
  value: unknown,
): { installationPath: string; packages: Record<string, unknown>[] } => {
  if (typeof value !== 'object' || value === null)
    throw new TypeError('An object is expected.');
  const { installationPath, packages } = value as Record<string, unknown>;
  if (typeof installationPath !== 'string')
    throw new TypeError('installationPath is expected to be a string.');
  if (!(
    Array.isArray(packages) &&
    packages.every((p) => typeof p === 'object' && p !== null)
  ))
    throw new TypeError('packages is expected to be an array of objects.');
  return { installationPath, packages: packages as Record<string, unknown>[] };
};

export const packagesRouter = t.router({
  getPackages: winInstProcedure
    .input(stringInput)
    .query(async ({ ctx }) => await getPackages(ctx, ctx.inst)),
  refreshList: winProcedure
    .input(optionalPathInput)
    .mutation(async ({ input, ctx }) => {
      const allDownloaded = await refreshPackagesList(ctx);
      if (input)
        await adoptManuallyInstalled(ctx, openInstallation(input)).catch(
          log.error,
        );
      return allDownloaded;
    }),
  resolveInstallationStatus: winInstProcedure
    .input(stringInput)
    .query(async ({ ctx }) => await resolveInstallationStatus(ctx, ctx.inst)),
  getLedgerInstalledIds: instProcedure
    .input(installedIdsInput)
    .query(
      async ({ input, ctx }) =>
        await getLedgerInstalledIds(ctx.inst, input.ids),
    ),
  convertIds: winInstProcedure
    .input(convertIdsInput)
    .mutation(async ({ input, ctx }) => {
      await convertPackageIds(ctx, ctx.inst, input.modTime);
    }),
  getShareString: winInstProcedure
    .input(stringInput)
    .query(async ({ ctx }) => await buildShareString(ctx, ctx.inst)),
  getScriptsList: winProcedure
    .input(scriptsListInput)
    .query(async ({ input, ctx }) => await getScriptsList(ctx, input.update)),
  getPackagesWithStatus: winInstProcedure
    .input(stringInput)
    .query(async ({ ctx }) => await getPackagesWithStatus(ctx, ctx.inst)),
  installPackage: winInstProcedure
    .input(installPackageInput)
    .mutation(async ({ input, ctx }) => {
      return await installPackageFlow(
        ctx,
        ctx.inst,
        await findPackage(ctx, ctx.inst, input.id),
        { direct: input.direct },
      );
    }),
  uninstallPackage: winInstProcedure
    .input(uninstallPackageInput)
    .mutation(async ({ input, ctx }) => {
      return await uninstallPackageFiles(
        ctx,
        ctx.inst,
        await findPackage(ctx, ctx.inst, input.id),
      );
    }),
  installScript: winInstProcedure
    .input(installScriptFlowInput)
    .mutation(async ({ input, ctx }) => {
      return await installScriptFlow(ctx, ctx.inst, input.url);
    }),
  getDates: procedure.query(({ ctx }) => getPackagesDates(ctx.config)),
  openPackageFolder: procedure
    .input(stringInput)
    .mutation(async ({ input }) => await openPackageFolder(input)),
  getEditorPackages: winInstProcedure
    .input(stringInput)
    .query(async ({ ctx }) => await getEditorPackages(ctx, ctx.inst)),
  setEditorPackages: instProcedure
    .input(editorPackagesInput)
    .mutation(async ({ input, ctx }) => {
      await setEditorPackages(
        ctx.inst,
        input.packages as Parameters<typeof setEditorPackages>[1],
      );
    }),
});
