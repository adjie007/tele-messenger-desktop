// @vitest-environment jsdom
const toasts: string[] = [];
const popup = vi.hoisted(() => ({answer: () => Promise.resolve()}));
vi.mock('@components/toast', () => ({toastNew: (o: {langPackKey: string}) => toasts.push(o.langPackKey)}));
vi.mock('@components/confirmationPopup', () => ({default: () => popup.answer()}));
vi.mock('@lib/langPack', () => ({i18n: (key: string) => key}));

import {checkForUpdates, scheduleAutoUpdateCheck} from '@lib/vault/updaterApp';
import {updateStage} from '@lib/vault/updateStatus';

const found = {version: '9.9.9', currentVersion: '0.0.1'};
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

function backend() {
  const calls: {cmd: string, resolve: (v?: unknown) => void, reject: (e: Error) => void}[] = [];
  (window as any).__TAURI_INTERNALS__ = {
    invoke: (cmd: string) => new Promise((resolve, reject) => calls.push({cmd, resolve, reject}))
  };
  return calls;
}

beforeEach(() => {
  toasts.length = 0;
  popup.answer = () => Promise.resolve();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('update check', () => {
  test('shows its stage from the check to the end of the download', async() => {
    const calls = backend();
    const done = checkForUpdates();
    expect(updateStage()).toBe('checking');
    calls[0].resolve(found);
    await flush();
    expect(updateStage()).toBe('installing');
    expect(toasts).toEqual(['Update.Installing']);

    await checkForUpdates();
    expect(calls.map((c) => c.cmd)).toEqual(['update_check', 'update_install']);

    calls[1].reject(new Error('network'));
    await done;
    expect(updateStage()).toBe('idle');
    expect(toasts).toEqual(['Update.Installing', 'Update.InstallFailed']);
  });

  test('a declined update goes back to idle quietly', async() => {
    const calls = backend();
    popup.answer = () => Promise.reject(new Error());
    const done = checkForUpdates();
    calls[0].resolve(found);
    await done;
    expect(updateStage()).toBe('idle');
    expect(toasts).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  test('an automatic check is quiet, unless a click takes it over', async() => {
    vi.stubEnv('DEV', false);
    vi.useFakeTimers({toFake: ['setTimeout', 'setInterval', 'Date']});
    const calls = backend();
    scheduleAutoUpdateCheck(1);
    vi.advanceTimersByTime(1);
    calls[0].resolve(null);
    await flush();
    expect(toasts).toEqual([]);

    vi.advanceTimersByTime(6 * 60 * 60 * 1000);
    expect(updateStage()).toBe('checking');
    void checkForUpdates();
    calls[1].resolve(null);
    await flush();
    expect(calls).toHaveLength(2);
    expect(toasts).toEqual(['Update.UpToDate']);
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
});
