import EventListenerBase from '@helpers/eventListenerBase';

export type HideAllTabStore = {
  read: (account: number) => boolean,
  write: (account: number, enabled: boolean) => void
};

// A preference kept as it is: what the chat list shows is not secret, and it is read before any PIN is asked.
export class HideAllTab extends EventListenerBase<{change: (enabled: boolean) => void}> {
  private account: number | undefined;
  private enabled = false;

  constructor(private store: HideAllTabStore) {
    super();
  }

  load(account: number) {
    this.account = account;
    this.apply(this.store.read(account));
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(enabled: boolean) {
    if(this.account === undefined) throw new Error('NOT_LOADED');
    this.store.write(this.account, enabled);
    this.apply(enabled);
  }

  private apply(enabled: boolean) {
    if(this.enabled === enabled) return;
    this.enabled = enabled;
    this.dispatchEvent('change', enabled);
  }
}

const KEY_PREFIX = 'vault.hideAllTab.';

export function createLocalStorageHideAllTabStore(): HideAllTabStore {
  return {
    read: (account) => typeof localStorage !== 'undefined' && localStorage.getItem(KEY_PREFIX + account) === '1',
    write: (account, enabled) => {
      if(typeof localStorage === 'undefined') return;
      if(enabled) localStorage.setItem(KEY_PREFIX + account, '1');
      else localStorage.removeItem(KEY_PREFIX + account);
    }
  };
}

export const hideAllTab = new HideAllTab(createLocalStorageHideAllTabStore());
