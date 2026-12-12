import type { IpcMainInvokeEvent } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Config from '../Config';
import { packagesRouter } from './packages';
import { t } from './trpc';

const mocks = vi.hoisted(() => ({
  getPackages: vi.fn(),
  installPackageFlow: vi.fn(),
  uninstallPackageFiles: vi.fn(),
}));

vi.mock('electron', () => ({
  BrowserWindow: { fromWebContents: () => ({}) },
}));
vi.mock('electron-log/main', () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('../Config', () => ({ getConfig: () => ({}) }));
vi.mock('../installation', () => ({
  openInstallation: (installationPath: string) => ({ path: installationPath }),
}));
vi.mock('../services/packageList', () => ({
  getPackages: mocks.getPackages,
}));
vi.mock('../services/packageInstall', () => ({
  installPackageFlow: mocks.installPackageFlow,
}));
vi.mock('../services/packageUninstall', () => ({
  uninstallPackageFiles: mocks.uninstallPackageFiles,
}));
vi.mock('../services/packageShare', () => ({}));
vi.mock('../services/scriptInstall', () => ({}));

const caller = t.createCallerFactory(packagesRouter)({
  event: { sender: {} } as IpcMainInvokeEvent,
  config: {} as Config,
});

const listed = {
  id: 'author/listed',
  info: { files: [{ filename: 'plugins/listed.auf' }], downloadURLs: [] },
};

describe('installPackage / uninstallPackage は id だけを受け取る', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPackages.mockResolvedValue([listed]);
    mocks.installPackageFlow.mockResolvedValue('success');
    mocks.uninstallPackageFiles.mockResolvedValue('success');
  });

  it('一覧にある id なら、main が引いた info でインストールする', async () => {
    await expect(
      caller.installPackage({
        installationPath: '/inst',
        id: 'author/listed',
        direct: false,
      }),
    ).resolves.toBe('success');

    expect(mocks.installPackageFlow).toHaveBeenCalledWith(
      expect.anything(),
      { path: '/inst' },
      { id: 'author/listed', info: listed.info },
      { direct: false },
    );
  });

  it('一覧に無い id は拒否する', async () => {
    await expect(
      caller.installPackage({
        installationPath: '/inst',
        id: 'author/unknown',
        direct: false,
      }),
    ).rejects.toThrow('The package does not exist');
    await expect(
      caller.uninstallPackage({
        installationPath: '/inst',
        id: 'author/unknown',
      }),
    ).rejects.toThrow('The package does not exist');

    expect(mocks.installPackageFlow).not.toHaveBeenCalled();
    expect(mocks.uninstallPackageFiles).not.toHaveBeenCalled();
  });

  it('インストール先の外を指す id はアンインストールせずに拒否する', async () => {
    mocks.getPackages.mockResolvedValue([{ ...listed, id: '../escape' }]);
    await expect(
      caller.uninstallPackage({ installationPath: '/inst', id: '../escape' }),
    ).rejects.toThrow();

    expect(mocks.uninstallPackageFiles).not.toHaveBeenCalled();
  });

  it('一覧の info がパス検証を通らなければ拒否する', async () => {
    mocks.getPackages.mockResolvedValue([
      {
        id: 'author/listed',
        info: { files: [{ filename: '../outside.auf' }], downloadURLs: [] },
      },
    ]);

    await expect(
      caller.uninstallPackage({
        installationPath: '/inst',
        id: 'author/listed',
      }),
    ).rejects.toThrow();
    expect(mocks.uninstallPackageFiles).not.toHaveBeenCalled();
  });
});
