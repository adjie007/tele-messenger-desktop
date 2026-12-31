import EventListenerBase from '@helpers/eventListenerBase';
import type {Vault} from './vault';

export type HiddenChange = {added: PeerId[], removed: PeerId[]};

type Deps = {
  vault: Pick<Vault, 'getHiddenChatIds' | 'hideChat' | 'unhideChat' | 'addEventListener'>,
  pushToWorker: (ids: PeerId[]) => Promise<unknown>
};

// What the chat lists and the worker's counters read: the Vault is the store, this keeps its list for the open account in memory.
export class HiddenChats extends EventListenerBase<{change: (change: HiddenChange) => void}> {
  private ids = new Set<PeerId>();
  private account: number | undefined;

  constructor(private deps: Deps) {
    super();
    deps.vault.addEventListener('change', (account) => {
      if(account === this.account) void this.refresh().catch(() => {});
    });
  }

  has(peerId: PeerId) {
    return this.ids.has(peerId);
  }

  list() {
    return [...this.ids];
  }

  async load(account: number) {
    this.account = account;
    const ids = await this.deps.vault.getHiddenChatIds(account);
    if(this.account !== account) return;
    await this.apply(new Set(ids.map(Number) as PeerId[]), true);
  }

  async hide(peerId: PeerId) {
    await this.deps.vault.hideChat(this.requireAccount(), String(peerId));
    await this.refresh();
  }

  async unhide(peerId: PeerId) {
    await this.deps.vault.unhideChat(this.requireAccount(), String(peerId));
    await this.refresh();
  }

  private requireAccount() {
    if(this.account === undefined) throw new Error('NOT_LOADED');
    return this.account;
  }

  private async refresh() {
    const account = this.account!;
    const ids = await this.deps.vault.getHiddenChatIds(account);
    if(this.account !== account) return;
    await this.apply(new Set(ids.map(Number) as PeerId[]), false);
  }

  // The diff is taken here, after the read: two refreshes that read the same list change nothing twice.
  // A load names every hidden chat as added: the lists of another account were built with that account's own set,
  // and a chat both accounts hide would otherwise show no difference.
  private async apply(next: Set<PeerId>, force: boolean) {
    const added = [...next].filter((id) => force || !this.ids.has(id));
    const removed = [...this.ids].filter((id) => !next.has(id));
    if(!added.length && !removed.length && !force) return;

    this.ids = next;
    await this.deps.pushToWorker(this.list());
    if(added.length || removed.length) this.dispatchEvent('change', {added, removed});
  }
}
