import * as os from 'node:os';
import path from 'node:path';
import type { BrowserWindow } from 'electron';
import { ensureDir, mkdtemp, remove, writeJson } from 'fs-extra';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Config from '../Config';
import { getInfo, updateInfo } from './modList';

const mocks = vi.hoisted(() => ({
  userDataDir: { value: '' },
  downloadFile: vi.fn(),
}));

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => {
      if (name !== 'userData') throw new Error(`Unexpected getPath: ${name}`);
      return mocks.userDataDir.value;
    },
  },
  BrowserWindow: class {},
}));
vi.mock('electron-log/main', () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('./download', () => ({ downloadFile: mocks.downloadFile }));

const win = {} as BrowserWindow;
const MODIFIED = '2026-01-01T00:00:00.000Z';

describe('updateInfo', () => {
  const tempDirs: string[] = [];
  let config: Config;

  const makeTempDir = async (prefix: string): Promise<string> => {
    const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.userDataDir.value = await makeTempDir('apm-userdata-');
    config = new Config({ cwd: await makeTempDir('apm-config-') });
    config.dataUrl.setMain('https://example.com/data/');
  });

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  it('list.json を取得できなくても、取得済みの list.json があればそれで取得先を更新する', async () => {
    mocks.downloadFile.mockRejectedValueOnce(new Error('offline'));
    await ensureDir(path.join(mocks.userDataDir.value, 'Data'));
    await writeJson(path.join(mocks.userDataDir.value, 'Data', 'list.json'), {
      core: { path: 'core.json', modified: MODIFIED },
      convert: { path: 'convert.json', modified: MODIFIED },
      packages: [{ path: 'packages.json', modified: MODIFIED }],
      scripts: [{ path: 'scripts.json', modified: MODIFIED }],
    });

    expect(await updateInfo(win, config)).toBe(false);

    expect(config.dataUrl.getPackages()).toEqual([
      'https://example.com/data/packages.json',
    ]);
  });

  it('取得の間にデータ取得先が変わっても、変更後の list.json で取得先を更新する', async () => {
    const listPath = path.join(mocks.userDataDir.value, 'Data', 'list.json');
    await ensureDir(path.dirname(listPath));
    mocks.downloadFile.mockImplementation(async (_win, url: string) => {
      const isOld = url === 'https://example.com/data/list.json';
      if (isOld) config.dataUrl.setMain('https://example.com/new/');
      await writeJson(listPath, {
        core: { path: 'core.json', modified: MODIFIED },
        convert: { path: 'convert.json', modified: MODIFIED },
        packages: [
          { path: isOld ? 'old.json' : 'new.json', modified: MODIFIED },
        ],
        scripts: [],
      });
    });

    expect(await updateInfo(win, config)).toBe(true);

    expect(config.dataUrl.getPackages()).toEqual([
      'https://example.com/new/new.json',
    ]);
    mocks.downloadFile.mockReset();
  });

  it('形が壊れた list.json は、読む時点でパースの失敗として扱う', async () => {
    const listPath = path.join(mocks.userDataDir.value, 'Data', 'list.json');
    await ensureDir(path.dirname(listPath));
    await writeJson(listPath, {
      core: { path: 'core.json', modified: MODIFIED },
      convert: { path: 'convert.json', modified: MODIFIED },
      packages: [{ path: 'packages.json', modified: 'not a date' }],
      scripts: [],
    });

    await expect(getInfo(win, config)).rejects.toThrow(
      'Failed to parse list.json.',
    );
  });
});
