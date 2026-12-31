// @vitest-environment jsdom
import {Vault} from '@lib/vault/vault';
import {BlobStorage, KeyWrapper, VaultStore} from '@lib/vault/vaultStore';

const reverse = (b: Uint8Array) => Uint8Array.from(b).reverse();
const wrapper: KeyWrapper = {wrap: async(k) => reverse(k), unwrap: async(b) => reverse(b)};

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

function make(hello: {available: boolean, answer: boolean} | undefined) {
  const storage = memoryStorage();
  const asked: string[] = [];
  const vault = new Vault({
    store: new VaultStore(wrapper, storage),
    lockStorage: storage,
    now: () => 1000,
    monotonic: () => 1000,
    hello: hello && {
      isAvailable: async() => hello.available,
      verify: async(message) => {asked.push(message); return hello.answer;}
    }
  });
  return {vault, asked};
}

describe('Vault with Windows Hello', () => {
  it('keeps Hello off by default', async() => {
    const {vault} = make({available: true, answer: true});
    await vault.setup(1, PIN);
    expect((await vault.getSettings(1)).helloEnabled).toBe(false);
    vault.lock(1);
    expect(await vault.unlockWithHello(1, 'x')).toBe('off');
    expect(await vault.status(1)).toBe('locked');
  });

  it('reports whether Hello can be used here', async() => {
    expect(await make({available: true, answer: true}).vault.helloAvailable()).toBe(true);
    expect(await make({available: false, answer: true}).vault.helloAvailable()).toBe(false);
    expect(await make(undefined).vault.helloAvailable()).toBe(false);
  });

  it('refuses to turn Hello on where the computer cannot do it', async() => {
    const {vault} = make({available: false, answer: true});
    await vault.setup(1, PIN);
    await expect(vault.setSettings(1, {helloEnabled: true})).rejects.toThrow('HELLO_UNAVAILABLE');
    expect((await vault.getSettings(1)).helloEnabled).toBe(false);
  });

  it('unlocks when Hello is on and the person confirms', async() => {
    const {vault, asked} = make({available: true, answer: true});
    await vault.setup(1, PIN);
    await vault.setSettings(1, {helloEnabled: true});
    vault.lock(1);
    expect(await vault.unlockWithHello(1, 'Open hidden chats')).toBe('ok');
    expect(await vault.status(1)).toBe('unlocked');
    expect(asked).toEqual(['Open hidden chats']);
  });

  it('stays locked when the person declines', async() => {
    const {vault} = make({available: true, answer: false});
    await vault.setup(1, PIN);
    await vault.setSettings(1, {helloEnabled: true});
    vault.lock(1);
    expect(await vault.unlockWithHello(1, 'x')).toBe('denied');
    expect(await vault.status(1)).toBe('locked');
  });

  it('does not unlock where Hello became unavailable since it was turned on', async() => {
    const state = {available: true};
    const storage = memoryStorage();
    const vault = new Vault({
      store: new VaultStore(wrapper, storage), lockStorage: storage, now: () => 1, monotonic: () => 1,
      hello: {isAvailable: async() => state.available, verify: async() => true}
    });
    await vault.setup(1, PIN);
    await vault.setSettings(1, {helloEnabled: true});
    vault.lock(1);
    state.available = false;
    expect(await vault.unlockWithHello(1, 'x')).toBe('off');
    expect(await vault.status(1)).toBe('locked');
  });

  it('resets a forgotten PIN after the person confirms with Windows, and brings the chats back', async() => {
    const {vault, asked} = make({available: true, answer: true});
    await vault.setup(1, PIN);
    await vault.hideChat(1, '100');
    vault.lock(1);
    expect(await vault.resetWithHello(1, 'Reset')).toBe('ok');
    expect(asked).toEqual(['Reset']);
    expect(await vault.status(1)).toBe('disabled');
    expect(await vault.getHiddenChatIds(1)).toEqual([]);
  });

  it('keeps everything when the reset is declined or Hello is missing', async() => {
    const declined = make({available: true, answer: false});
    await declined.vault.setup(1, PIN);
    await declined.vault.hideChat(1, '100');
    expect(await declined.vault.resetWithHello(1, 'Reset')).toBe('denied');
    expect(await declined.vault.getHiddenChatIds(1)).toEqual(['100']);

    const missing = make({available: false, answer: true});
    await missing.vault.setup(1, PIN);
    expect(await missing.vault.resetWithHello(1, 'Reset')).toBe('unavailable');
    expect(await missing.vault.status(1)).toBe('unlocked');
  });
});
