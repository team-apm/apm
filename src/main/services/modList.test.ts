import type { BrowserWindow } from 'electron';
import { ensureDir, mkdtemp, remove, writeJson } from 'fs-extra';
import * as os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Config from '../Config';
import { updateInfo } from './modList';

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
      packages: [{ path: 'packages.json' }],
    });

    await updateInfo(win, config);

    expect(config.dataUrl.getPackages()).toEqual([
      'https://example.com/data/packages.json',
    ]);
  });
});
