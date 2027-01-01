import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePackagesFile } from '../../shared/parse/packagesFile';
import type { Installation } from '../installation';
import { getScriptsList, installScriptFlow } from './scriptInstall';
import type { ServiceContext } from './serviceContext';

const mocks = vi.hoisted(() => ({
  getPackagesWithStatus: vi.fn(),
  installPackageFlow: vi.fn(),
  getScriptsDataUrl: vi.fn(),
  readJson: vi.fn(),
  downloadFile: vi.fn(),
  getInfo: vi.fn(),
}));

vi.mock('electron-log/main', () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('fs-extra', () => ({
  copy: vi.fn(),
  existsSync: vi.fn(),
  readdir: vi.fn(),
  mkdir: vi.fn(),
  readJson: mocks.readJson,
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
  getScriptsDataUrl: mocks.getScriptsDataUrl,
  getInfo: mocks.getInfo,
}));
vi.mock('./download', () => ({ downloadFile: mocks.downloadFile }));
vi.mock('./packageList', () => ({
  getIdDict: vi.fn(),
  getPackagesWithStatus: mocks.getPackagesWithStatus,
}));
vi.mock('./packageInstall', () => ({
  getDate: vi.fn(),
  installPackageFlow: mocks.installPackageFlow,
}));

vi.mock('../unzip', () => ({
  unzipOrMove: vi.fn().mockRejectedValue(new Error('not extracted')),
}));

const scriptsFiles = (files: Record<string, unknown>) => {
  mocks.downloadFile.mockImplementation(
    async (_win: unknown, url: string) => `/cache/${url}`,
  );
  mocks.getScriptsDataUrl.mockResolvedValue(Object.keys(files));
  mocks.readJson.mockImplementation(
    async (cachePath: string) => files[cachePath.replace('/cache/', '')],
  );
};

const redirectScripts = {
  webpage: [],
  scripts: [{ match: ['https://example.com/*'], redirect: 'author/target' }],
};

const ctx = { win: {}, config: {} } as unknown as ServiceContext;
const inst = { path: '/inst' } as unknown as Installation;

const listTarget = (info: Record<string, unknown>) =>
  mocks.getPackagesWithStatus.mockResolvedValue({
    packages: parsePackagesFile({
      packages: [{ id: 'author/target', name: '対象', ...info }],
    }).packages.map((p) => ({ id: p.id, info: p })),
  });

describe('installScriptFlow のリダイレクト', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.installPackageFlow.mockResolvedValue('success');
    scriptsFiles({ 'https://example.com/scripts.json': redirectScripts });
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

  it('先頭の候補が一覧に無ければ、次の候補をインストールする', async () => {
    scriptsFiles({
      'https://example.com/scripts.json': {
        webpage: [],
        scripts: [
          {
            match: ['https://example.com/*'],
            redirect: 'author/missing|author/target',
          },
        ],
      },
    });
    listTarget({ files: [{ filename: 'plugins/target.auf' }] });

    await expect(
      installScriptFlow(ctx, inst, 'https://example.com/target'),
    ).resolves.toEqual({ route: 'redirect', status: 'success' });
    expect(mocks.installPackageFlow).toHaveBeenCalledWith(
      ctx,
      inst,
      expect.objectContaining({ id: 'author/target' }),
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

describe('scripts.json の読み込み', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const goodScripts = {
    webpage: [{ url: 'https://example.com/', developer: 'author' }],
    scripts: [
      {
        match: ['https://example.com/a.zip'],
        folder: 'author',
        developer: 'author',
        dependencies: [],
      },
    ],
  };

  it.each([
    ['webpage が無い', { scripts: [] }],
    [
      '配布サイトの url が http(s) でない',
      {
        webpage: [{ url: 'file:///C:/Windows', developer: 'evil' }],
        scripts: [],
      },
    ],
  ])(
    '%s scripts.json は読み飛ばし、ほかの取得先の一覧を返す',
    async (_, broken) => {
      scriptsFiles({
        'https://example.com/scripts.json': goodScripts,
        'https://example.org/scripts.json': broken,
      });

      await expect(getScriptsList(ctx, false)).resolves.toEqual(goodScripts);
    },
  );

  it('取得できなかったときは、次の起動で取り直すように更新日時を記録しない', async () => {
    const setScripts = vi.fn();
    const update = () =>
      getScriptsList(
        { ...ctx, config: { modDate: { setScripts } } as never },
        true,
      );
    const modified = '2026-01-01T00:00:00Z';
    mocks.getInfo.mockResolvedValue({ scripts: [{ path: 's', modified }] });
    scriptsFiles({ 'https://example.com/scripts.json': goodScripts });

    mocks.downloadFile.mockRejectedValueOnce(new Error('offline'));
    await update();
    expect(setScripts).not.toHaveBeenCalled();

    await update();
    expect(setScripts).toHaveBeenCalledExactlyOnceWith(Date.parse(modified));
  });

  it('folder が親ディレクトリへ抜けるなら、対応していないスクリプトとして扱う', async () => {
    scriptsFiles({
      'https://example.com/scripts.json': {
        webpage: [],
        scripts: [
          {
            match: ['https://example.com/*'],
            folder: '../evil',
            developer: 'evil',
            dependencies: [],
          },
        ],
      },
    });

    await expect(
      installScriptFlow(ctx, inst, 'https://example.com/target'),
    ).resolves.toEqual({ route: 'flow', status: 'notSupported' });
  });
});
