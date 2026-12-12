import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePackagesFile } from '../../shared/parse/packagesFile';
import type { Installation } from '../installation';
import { installScriptFlow } from './scriptInstall';
import type { ServiceContext } from './serviceContext';

const mocks = vi.hoisted(() => ({
  getPackagesWithStatus: vi.fn(),
  installPackageFlow: vi.fn(),
}));

vi.mock('electron-log/main', () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('fs-extra', () => ({
  copy: vi.fn(),
  existsSync: vi.fn(),
  readdir: vi.fn(),
  mkdir: vi.fn(),
  readJson: async () => ({
    webpage: [],
    scripts: [{ match: ['https://example.com/*'], redirect: 'author/target' }],
  }),
  rename: vi.fn(),
  rm: vi.fn(),
}));
vi.mock('./browser', () => ({
  openBrowser: async () => ({
    status: 'completed',
    savePath: '/downloads/target.zip',
    history: ['https://example.com/target'],
  }),
}));
vi.mock('./modList', () => ({
  getScriptsDataUrl: async () => ['https://example.com/scripts.json'],
  getInfo: vi.fn(),
}));
vi.mock('./download', () => ({
  downloadFile: async () => '/cache/scripts.json',
}));
vi.mock('./packageList', () => ({
  getIdDict: vi.fn(),
  getPackagesWithStatus: mocks.getPackagesWithStatus,
}));
vi.mock('./packageInstall', () => ({
  getDate: vi.fn(),
  installPackageFlow: mocks.installPackageFlow,
}));

const ctx = { win: {}, config: {} } as unknown as ServiceContext;
const inst = { path: '/inst' } as unknown as Installation;

const listTarget = (info: Record<string, unknown>) =>
  mocks.getPackagesWithStatus.mockResolvedValue({
    packages: parsePackagesFile({
      packages: [{ id: 'author/target', ...info }],
    }).packages.map((p) => ({ id: p.id, info: p })),
  });

describe('installScriptFlow のリダイレクト', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.installPackageFlow.mockResolvedValue('success');
  });

  it('一覧のパッケージを、ダウンロード済みのアーカイブでインストールする', async () => {
    listTarget({ files: [{ filename: 'plugins/target.auf' }] });

    await expect(
      installScriptFlow(ctx, inst, 'https://example.com/target'),
    ).resolves.toEqual({ route: 'redirect', status: 'success' });
    expect(mocks.installPackageFlow).toHaveBeenCalledWith(
      ctx,
      inst,
      expect.objectContaining({
        id: 'author/target',
        info: expect.objectContaining({
          files: [{ filename: 'plugins/target.auf' }],
        }),
      }),
      { archivePath: '/downloads/target.zip' },
    );
  });

  it('一覧の info が親ディレクトリへ抜けるパスを持つなら、インストールしない', async () => {
    listTarget({ files: [{ filename: '../evil.auf' }] });

    await expect(
      installScriptFlow(ctx, inst, 'https://example.com/target'),
    ).resolves.toEqual({ route: 'flow', status: 'redirectNotFound' });
    expect(mocks.installPackageFlow).not.toHaveBeenCalled();
  });
});
