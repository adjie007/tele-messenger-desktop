// @vitest-environment jsdom
import {createLocalStorageHideAllTabStore, HideAllTab, HideAllTabStore} from '@lib/vault/hideAllTab';

function memoryStore(): HideAllTabStore & {values: Map<number, boolean>} {
  const values = new Map<number, boolean>();
  return {
    values,
    read: (account) => values.get(account) ?? false,
    write: (account, enabled) => {
      if(enabled) values.set(account, true);
      else values.delete(account);
    }
  };
}

describe('HideAllTab', () => {
  it('is off until loaded and tells its listeners about a change', () => {
    const store = memoryStore();
    const hideAll = new HideAllTab(store);
    const changes: boolean[] = [];
    hideAll.addEventListener('change', (enabled) => changes.push(enabled));

    hideAll.load(1);
    expect(hideAll.isEnabled()).toBe(false);
    expect(changes).toEqual([]);

    hideAll.setEnabled(true);
    expect(hideAll.isEnabled()).toBe(true);
    expect(changes).toEqual([true]);
  });

  it('tells listeners only when the value actually changes', () => {
    const store = memoryStore();
    const hideAll = new HideAllTab(store);
    hideAll.load(1);
    hideAll.setEnabled(true);

    const changes: boolean[] = [];
    hideAll.addEventListener('change', (enabled) => changes.push(enabled));
    hideAll.setEnabled(true);
    hideAll.setEnabled(false);
    hideAll.setEnabled(false);

    expect(changes).toEqual([false]);
  });

  it('keeps a value per account and follows the active account', () => {
    const store = memoryStore();
    const hideAll = new HideAllTab(store);
    hideAll.load(1);
    hideAll.setEnabled(true);
    hideAll.setEnabled(true);

    hideAll.load(2);
    expect(hideAll.isEnabled()).toBe(false);
    hideAll.setEnabled(false);

    hideAll.load(1);
    expect(hideAll.isEnabled()).toBe(true);
    expect(store.values.get(1)).toBe(true);
    expect(store.values.has(2)).toBe(false);
  });

  it('will not save a value before an account is loaded', () => {
    const hideAll = new HideAllTab(memoryStore());
    expect(() => hideAll.setEnabled(true)).toThrow('NOT_LOADED');
  });

  it('stores the setting in localStorage under the account key', () => {
    localStorage.clear();
    const store = createLocalStorageHideAllTabStore();
    expect(store.read(1)).toBe(false);

    store.write(1, true);
    expect(localStorage.getItem('vault.hideAllTab.1')).toBe('1');
    expect(store.read(1)).toBe(true);
    expect(store.read(2)).toBe(false);

    store.write(1, false);
    expect(store.read(1)).toBe(false);
    expect(localStorage.getItem('vault.hideAllTab.1')).toBe(null);
  });
});
