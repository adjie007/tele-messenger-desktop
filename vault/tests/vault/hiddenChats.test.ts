// @vitest-environment jsdom
import {HiddenChats} from '@lib/vault/hiddenChats';
import {Vault} from '@lib/vault/vault';
import {BlobStorage, KeyWrapper, VaultStore} from '@lib/vault/vaultStore';

const wrapper: KeyWrapper = {wrap: async(k) => Uint8Array.from(k).reverse(), unwrap: async(b) => Uint8Array.from(b).reverse()};

function memoryStorage(): BlobStorage {
  const map = new Map<string, string>();
  return {
    get: async(k) => map.get(k) ?? null,
    set: async(k, v) => {map.set(k, v);},
    remove: async(k) => {map.delete(k);},
    keys: async(prefix) => [...map.keys()].filter((k) => k.startsWith(prefix))
  };
}

const PIN = '135790';

async function make() {
  const storage = memoryStorage();
  const vault = new Vault({store: new VaultStore(wrapper, storage), lockStorage: storage, now: () => 1000, monotonic: () => 0});
  await vault.setup(1, PIN);
  const pushed: number[][] = [];
  const hidden = new HiddenChats({vault, pushToWorker: async(ids) => {pushed.push([...ids]);}});
  return {vault, hidden, pushed};
}

describe('HiddenChats', () => {
  it('loads the saved list and pushes it to the worker once', async() => {
    const {vault, hidden, pushed} = await make();
    await vault.hideChat(1, '100');
    await hidden.load(1);
    expect(hidden.has(100)).toBe(true);
    expect(hidden.has(200)).toBe(false);
    expect(hidden.list()).toEqual([100]);
    expect(pushed).toEqual([[100]]);
  });

  it('hides a chat: set, worker and listeners all follow', async() => {
    const {hidden, pushed} = await make();
    await hidden.load(1);
    const changes: unknown[] = [];
    hidden.addEventListener('change', (c) => changes.push(c));
    await hidden.hide(100);
    expect(hidden.has(100)).toBe(true);
    expect(pushed[pushed.length - 1]).toEqual([100]);
    expect(changes).toEqual([{added: [100], removed: []}]);
  });

  it('shows a chat again only while the vault is unlocked', async() => {
    const {vault, hidden, pushed} = await make();
    await hidden.load(1);
    await hidden.hide(100);
    vault.lock(1);
    await expect(hidden.unhide(100)).rejects.toThrow('LOCKED');
    expect(hidden.has(100)).toBe(true);
    await vault.unlock(1, PIN);
    await hidden.unhide(100);
    expect(hidden.has(100)).toBe(false);
    expect(pushed[pushed.length - 1]).toEqual([]);
  });

  it('follows another account', async() => {
    const {vault, hidden} = await make();
    await vault.setup(2, '222222');
    await vault.hideChat(1, '100');
    await vault.hideChat(2, '200');
    await hidden.load(1);
    expect(hidden.list()).toEqual([100]);
    await hidden.load(2);
    expect(hidden.list()).toEqual([200]);
    expect(hidden.has(100)).toBe(false);
  });

  it('tells the lists about a chat both accounts hide, when the account changes', async() => {
    const {vault, hidden} = await make();
    await vault.setup(2, '222222');
    await vault.hideChat(1, '100');
    await vault.hideChat(2, '100');
    await hidden.load(1);
    const changes: unknown[] = [];
    hidden.addEventListener('change', (c) => changes.push(c));
    await hidden.load(2);
    expect(changes).toEqual([{added: [100], removed: []}]);
  });

  it('brings every chat back when the vault is reset', async() => {
    const {vault, hidden, pushed} = await make();
    await hidden.load(1);
    await hidden.hide(100);
    await vault.reset(1, PIN);
    await new Promise((r) => setTimeout(r, 0));
    expect(hidden.has(100)).toBe(false);
    expect(pushed[pushed.length - 1]).toEqual([]);
  });

  it('does not push twice when hiding triggers the vault change event', async() => {
    const {hidden, pushed} = await make();
    await hidden.load(1);
    const before = pushed.length;
    await hidden.hide(100);
    await new Promise((r) => setTimeout(r, 0));
    expect(pushed.length - before).toBe(1);
  });
});
