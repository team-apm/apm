import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleSquirrelEvent } from './squirrel';

const mocks = vi.hoisted(() => ({
  quit: vi.fn(),
  spawn: vi.fn<(exe: string, args: string[]) => { on: () => void }>(() => ({
    on: vi.fn(),
  })),
  removeAviUtlShortcut: vi.fn(),
  removeFormerApmShortcut: vi.fn(),
  getInstallationPath: vi.fn(() => 'C:\\aviutl'),
}));

vi.mock('electron', () => ({ app: { quit: mocks.quit } }));
vi.mock('node:child_process', () => ({ spawn: mocks.spawn }));
vi.mock('electron-log/main', () => ({ default: { error: vi.fn() } }));
vi.mock('./Config', () => ({
  getConfig: () => ({ getInstallationPath: mocks.getInstallationPath }),
}));
vi.mock('./shortcut', () => ({
  removeAviUtlShortcut: mocks.removeAviUtlShortcut,
  removeFormerApmShortcut: mocks.removeFormerApmShortcut,
}));

const APP_DATA = 'C:\\Users\\x\\AppData\\Roaming';

describe('handleSquirrelEvent', () => {
  const platform = process.platform;
  const argv = process.argv;

  const setUp = (command: string, plat: string = 'win32') => {
    Object.defineProperty(process, 'platform', { value: plat });
    process.argv = ['apm.exe', command];
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: platform });
    process.argv = argv;
  });

  it('win32 以外では何もしない', () => {
    setUp('--squirrel-uninstall', 'darwin');
    expect(handleSquirrelEvent(APP_DATA)).toBe(false);
    expect(mocks.spawn).not.toHaveBeenCalled();
    expect(mocks.removeAviUtlShortcut).not.toHaveBeenCalled();
  });

  it('Squirrel のイベントでなければ何もしない', () => {
    setUp('--some-other-flag');
    expect(handleSquirrelEvent(APP_DATA)).toBe(false);
    expect(mocks.removeFormerApmShortcut).not.toHaveBeenCalled();
    expect(mocks.spawn).not.toHaveBeenCalled();
  });

  it('インストール・更新ではショートカットを作る', () => {
    for (const command of ['--squirrel-install', '--squirrel-updated']) {
      vi.clearAllMocks();
      setUp(command);
      expect(handleSquirrelEvent(APP_DATA)).toBe(true);
      expect(mocks.spawn.mock.calls[0][1]).toEqual([
        expect.stringContaining('--createShortcut='),
      ]);
      expect(mocks.removeAviUtlShortcut).not.toHaveBeenCalled();
    }
  });

  it('アンインストールでは AviUtl のショートカットを消し、Update.exe でショートカットを消す', () => {
    setUp('--squirrel-uninstall');

    expect(handleSquirrelEvent(APP_DATA)).toBe(true);

    expect(mocks.removeAviUtlShortcut).toHaveBeenCalledWith(
      APP_DATA,
      'C:\\aviutl',
    );
    expect(mocks.spawn.mock.calls[0][1]).toEqual([
      expect.stringContaining('--removeShortcut='),
    ]);
  });

  it('config を読めなくても、アンインストールでは Update.exe でショートカットを消す', () => {
    mocks.getInstallationPath.mockImplementationOnce(() => {
      throw new SyntaxError('broken config.json');
    });
    setUp('--squirrel-uninstall');

    expect(handleSquirrelEvent(APP_DATA)).toBe(true);

    expect(mocks.removeAviUtlShortcut).not.toHaveBeenCalled();
    expect(mocks.spawn.mock.calls[0][1]).toEqual([
      expect.stringContaining('--removeShortcut='),
    ]);
  });

  it.each([
    ['--squirrel-install', '--createShortcut='],
    ['--squirrel-updated', '--createShortcut='],
    ['--squirrel-uninstall', '--removeShortcut='],
  ])(
    '%s では古いフォルダのショートカットを消し、失敗しても Update.exe を呼ぶ',
    (command, updateExeArg) => {
      mocks.removeFormerApmShortcut.mockImplementationOnce(() => {
        throw new Error('EPERM');
      });
      setUp(command);

      expect(handleSquirrelEvent(APP_DATA)).toBe(true);

      expect(mocks.removeFormerApmShortcut).toHaveBeenCalledWith(APP_DATA);
      expect(mocks.spawn.mock.calls[0][1]).toEqual([
        expect.stringContaining(updateExeArg),
      ]);
    },
  );

  it('Update.exe が終わったらアプリを終了する', () => {
    const on = vi.fn();
    mocks.spawn.mockReturnValueOnce({ on });
    setUp('--squirrel-install');

    handleSquirrelEvent(APP_DATA);

    expect(mocks.quit).not.toHaveBeenCalled();
    expect(on).toHaveBeenCalledWith('close', expect.any(Function));
    on.mock.calls[0][1]();
    expect(mocks.quit).toHaveBeenCalled();
  });

  it('obsolete では Update.exe を呼ばずに終了する', () => {
    setUp('--squirrel-obsolete');
    expect(handleSquirrelEvent(APP_DATA)).toBe(true);
    expect(mocks.quit).toHaveBeenCalled();
    expect(mocks.spawn).not.toHaveBeenCalled();
  });
});
