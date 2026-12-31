// @vitest-environment jsdom
import {BlobStorage, DEFAULT_VAULT_SETTINGS, KeyWrapper, VaultRecord, VaultStore} from '@lib/vault/vaultStore';

const reverse = (b: Uint8Array) => Uint8Array.from(b).reverse();
const fakeWrapper = (): KeyWrapper => ({wrap: async(k) => reverse(k), unwrap: async(b) => reverse(b)});

function memoryStorage() {
  const map = new Map<string, string>();
  const removed: string[] = [];
  const storage: BlobStorage = {
    get: async(k) => map.get(k) ?? null,
    set: async(k, v) => {map.set(k, v);},
    remove: async(k) => {removed.push(k); map.delete(k);},
    keys: async(prefix) => [...map.keys()].filter((k) => k.startsWith(prefix))
  };
  return {map, removed, storage};
}

const record = (ids: string[] = ['100', '200']): VaultRecord => ({
  pin: {hash: 'aGFzaA==', salt: 'c2FsdA==', iterations: 200000},
  settings: {...DEFAULT_VAULT_SETTINGS},
  hiddenChatIds: ids
});

describe('VaultStore', () => {
  it('reports empty for an account that never saved', async() => {
    const {storage} = memoryStorage();
    expect(await new VaultStore(fakeWrapper(), storage).load(1)).toEqual({status: 'empty'});
  });

  it('round-trips a record', async() => {
    const {storage} = memoryStorage();
    const store = new VaultStore(fakeWrapper(), storage);
    await store.save(1, record());
    expect(await store.load(1)).toEqual({status: 'ok', record: record()});
  });

  it('never stores the record in plain text', async() => {
    const {storage, map} = memoryStorage();
    await new VaultStore(fakeWrapper(), storage).save(1, record(['987654321']));
    for(const value of map.values()) {
      expect(value).not.toContain('hiddenChatIds');
      expect(atob(value.replace(/[^A-Za-z0-9+/=]/g, '')).includes('987654321')).toBe(false);
    }
  });

  it('keeps accounts apart', async() => {
    const {storage} = memoryStorage();
    const store = new VaultStore(fakeWrapper(), storage);
    await store.save(1, record(['1']));
    await store.save(2, record(['2']));
    expect((await store.load(1) as any).record.hiddenChatIds).toEqual(['1']);
    expect((await store.load(2) as any).record.hiddenChatIds).toEqual(['2']);
    await store.clear(1);
    expect(await store.load(1)).toEqual({status: 'empty'});
    expect((await store.load(2)).status).toBe('ok');
  });

  it('keeps the same data key across store instances', async() => {
    const {storage} = memoryStorage();
    await new VaultStore(fakeWrapper(), storage).save(1, record());
    expect((await new VaultStore(fakeWrapper(), storage).load(1)).status).toBe('ok');
  });

  it('reports unreadable, and removes nothing, when the key cannot be unwrapped', async() => {
    const {storage, removed} = memoryStorage();
    await new VaultStore(fakeWrapper(), storage).save(1, record());
    const broken: KeyWrapper = {wrap: async(k) => k, unwrap: async() => {throw new Error('other profile');}};
    expect(await new VaultStore(broken, storage).load(1)).toEqual({status: 'unreadable'});
    expect(removed).toEqual([]);
  });

  it('reports unreadable for a damaged record', async() => {
    const {storage, map} = memoryStorage();
    const store = new VaultStore(fakeWrapper(), storage);
    await store.save(1, record());
    map.set('vault.rec.1', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    expect(await store.load(1)).toEqual({status: 'unreadable'});
    expect(await store.load(2)).toEqual({status: 'empty'});
  });

  it('reports unreadable when records exist but the key is gone', async() => {
    const {storage, map} = memoryStorage();
    const store = new VaultStore(fakeWrapper(), storage);
    await store.save(1, record());
    map.delete('vault.key');
    expect(await new VaultStore(fakeWrapper(), storage).load(1)).toEqual({status: 'unreadable'});
  });

  it('lets a vault whose key cannot be unwrapped be cleared and saved again', async() => {
    const {storage} = memoryStorage();
    await new VaultStore(fakeWrapper(), storage).save(1, record());
    const thisProfile: KeyWrapper = {
      wrap: async(k) => Uint8Array.from([0xAA, ...k]),
      unwrap: async(b) => {
        if(b.length !== 33 || b[0] !== 0xAA) throw new Error('other profile');
        return b.slice(1);
      }
    };
    const store = new VaultStore(thisProfile, storage);
    await store.clear(1);
    await store.save(1, record(['5']));
    expect((await store.load(1) as any).record.hiddenChatIds).toEqual(['5']);
  });

  it('keeps the data key when clearing one account while another account still has a record', async() => {
    const {storage, map} = memoryStorage();
    const store = new VaultStore(fakeWrapper(), storage);
    await store.save(1, record(['1']));
    await store.save(2, record(['2']));
    const flaky: KeyWrapper = {wrap: fakeWrapper().wrap, unwrap: async() => {throw new Error('ipc hiccup');}};
    await new VaultStore(flaky, storage).clear(1);
    expect(map.has('vault.key')).toBe(true);
    expect((await new VaultStore(fakeWrapper(), storage).load(2)).status).toBe('ok');
  });

  it('creates one data key when two accounts save at the same time', async() => {
    const {storage} = memoryStorage();
    const store = new VaultStore(fakeWrapper(), storage);
    await Promise.all([store.save(1, record(['1'])), store.save(2, record(['2']))]);
    expect((await store.load(1)).status).toBe('ok');
    expect((await store.load(2)).status).toBe('ok');
  });
});
