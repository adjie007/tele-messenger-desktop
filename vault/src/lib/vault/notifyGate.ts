import type {Vault} from './vault';

export type NotifyAction = 'show' | 'mask' | 'drop';

type Deps = {vault: Pick<Vault, 'getHiddenChatIds' | 'getSettings' | 'status' | 'addEventListener'>};
type Info = {ids: Set<string>, mode: 'silent' | 'masked' | 'normal'};

// What a desktop notification may say about a chat. Read from the vault per account (a notification can belong to
// an account the tab is not showing) and kept until that account's vault changes.
export class NotifyGate {
  private cache = new Map<number, Promise<Info>>();

  constructor(private deps: Deps) {
    deps.vault.addEventListener('change', (account) => void this.cache.delete(account));
  }

  async actionFor(account: number, peerId: PeerId): Promise<NotifyAction> {
    try {
      // Without a vault there is nothing hidden to protect (a browser run of this tree).
      if(await this.deps.vault.status(account) === 'unavailable') return 'show';
      const {ids, mode} = await this.info(account);
      if(!ids.has(String(peerId))) return 'show';
      return mode === 'normal' ? 'show' : mode === 'masked' ? 'mask' : 'drop';
    } catch{
      // A vault that cannot be read must not reveal a chat that may be hidden.
      this.cache.delete(account);
      return 'drop';
    }
  }

  private info(account: number) {
    let info = this.cache.get(account);
    if(!info) {
      info = Promise.all([this.deps.vault.getHiddenChatIds(account), this.deps.vault.getSettings(account)])
      .then(([ids, settings]) => ({ids: new Set(ids), mode: settings.notifyMode}));
      this.cache.set(account, info);
    }

    return info;
  }
}
