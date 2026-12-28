import type { BrowserWindow } from 'electron';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openBrowser, type OpenBrowserResult } from './browser';

vi.mock('electron', () => ({
  app: { getPath: () => '/userData' },
  get BrowserWindow() {
    return FakeWindow;
  },
}));
vi.mock('electron-dl', () => ({ download: vi.fn(), CancelError: Error }));
vi.mock('electron-log/main', () => ({ default: { error: vi.fn() } }));

const session = Object.assign(new EventEmitter(), {
  setPermissionRequestHandler: () => {},
});

class FakeWindow extends EventEmitter {
  static last: FakeWindow;
  webContents = Object.assign(new EventEmitter(), {
    session,
    setWindowOpenHandler: () => {},
  });
  private destroyed = false;
  constructor() {
    super();
    FakeWindow.last = this;
  }
  async loadURL() {}
  hide() {}
  isDestroyed() {
    return this.destroyed;
  }
  close() {
    this.destroyed = true;
    this.emit('closed');
  }
}

class FakeDownloadItem extends EventEmitter {
  private savePath = '';
  private receivedBytes = 0;
  getFilename = () => 'plugin.zip';
  getURLChain = () => ['https://example.com/plugin.zip'];
  getSavePath = () => this.savePath;
  setSavePath = (savePath: string) => {
    this.savePath = savePath;
  };
  getReceivedBytes = () => this.receivedBytes;
  cancel = () => this.emit('done', {}, 'cancelled');
  update(state: 'progressing' | 'interrupted', bytes: number) {
    this.receivedBytes += bytes;
    this.emit('updated', {}, state);
  }
}

describe('openBrowser', () => {
  let result: OpenBrowserResult | undefined;
  const open = () => {
    result = undefined;
    void openBrowser(
      new EventEmitter() as BrowserWindow,
      'https://example.com/',
      'package',
    ).then((r) => {
      result = r;
    });
  };
  const startDownload = () => {
    const item = new FakeDownloadItem();
    session.emit('will-download', {}, item);
    return item;
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    session.removeAllListeners();
  });

  it('受信が 30 秒進まなければ失敗として終わり、もう一度ダウンロードできる', async () => {
    open();
    const item = startDownload();
    item.update('progressing', 100);
    await vi.advanceTimersByTimeAsync(20_000);
    item.update('progressing', 0);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toEqual({ status: 'failed' });

    open();
    startDownload().emit('done', {}, 'completed');
    await vi.advanceTimersByTimeAsync(0);
    expect(result).toMatchObject({ status: 'completed' });
  });

  it('通信が切れたら、30 秒を待たずに失敗として終わる', async () => {
    open();
    const item = startDownload();
    item.update('progressing', 100);
    item.update('interrupted', 0);
    await vi.advanceTimersByTimeAsync(0);
    expect(result).toEqual({ status: 'failed' });
  });

  it('受信が進んでいるあいだは、遅くても待ち続ける', async () => {
    open();
    const item = startDownload();
    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(29_000);
      item.update('progressing', 1);
    }
    expect(result).toBeUndefined();
    item.emit('done', {}, 'completed');
    await vi.advanceTimersByTimeAsync(0);
    expect(result).toMatchObject({ status: 'completed' });
  });

  it('先頭から受信しなおしても、進んでいるあいだは待ち続ける', async () => {
    open();
    const item = startDownload();
    item.update('progressing', 100);
    await vi.advanceTimersByTimeAsync(29_000);
    item.update('progressing', -100);
    await vi.advanceTimersByTimeAsync(29_000);
    item.update('progressing', 1);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(result).toBeUndefined();
  });

  it('ダウンロードの前なら、何分待っても失敗にせず、窓を閉じたときに中断として終わる', async () => {
    open();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(result).toBeUndefined();
    FakeWindow.last.close();
    await vi.advanceTimersByTimeAsync(0);
    expect(result).toEqual({ status: 'closed' });
  });
});
