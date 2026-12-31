// @vitest-environment jsdom
import {Vault} from '@lib/vault/vault';
import {BlobStorage, KeyWrapper, VaultStore} from '@lib/vault/vaultStore';

const reverse = (b: Uint8Array) => Uint8Array.from(b).reverse();
const wrapper: KeyWrapper = {wrap: async(k) => reverse(k), unwrap: async(b) => reverse(b)};

function memoryStorage(map = new Map<string, string>()): BlobStorage & {map: Map<string, string>} {
  return {
    map,
    get: async(k) => map.get(k) ?? null,
    set: async(k, v) => {map.set(k, v);},
    remove: async(k) => {map.delete(k);},
    keys: async(prefix) => [...map.keys()].filter((k) => k.startsWith(prefix))
  };
}

function make(storage = memoryStorage(), time = {t: 1000}) {
  const vault = new Vault({store: new VaultStore(wrapper, storage), lockStorage: storage, now: () => time.t, monotonic: () => time.t});
  return {vault, storage, time};
}

const PIN = '135790';

describe('Vault', () => {
  it('starts disabled', async() => {
    const {vault} = make();
    expect(await vault.status(1)).toBe('disabled');
    expect(await vault.isEnabled(1)).toBe(false);
  });

  it('refuses a malformed PIN on setup', async() => {
    const {vault} = make();
    await expect(vault.setup(1, '123')).rejects.toThrow('INVALID_PIN');
    expect(await vault.status(1)).toBe('disabled');
  });

  it('is unlocked after setup, and locked again on lock()', async() => {
    const {vault} = make();
    await vault.setup(1, PIN);
    expect(await vault.status(1)).toBe('unlocked');
    vault.lock(1);
    expect(await vault.status(1)).toBe('locked');
    expect(await vault.unlock(1, PIN)).toBe('ok');
    expect(await vault.status(1)).toBe('unlocked');
  });

  it('locks out after 5 wrong PINs', async() => {
    const {vault} = make();
    await vault.setup(1, PIN);
    vault.lock(1);
    for(let i = 0; i < 5; ++i) expect(await vault.unlock(1, '000000')).toBe('wrong');
    expect(await vault.unlock(1, PIN)).toBe('locked-out');
  });

  it('keeps the lock-out after the app restarts', async() => {
    const first = make();
    await first.vault.setup(1, PIN);
    first.vault.lock(1);
    for(let i = 0; i < 5; ++i) await first.vault.unlock(1, '000000');
    const second = make(first.storage, first.time);
    expect(await second.vault.unlock(1, PIN)).toBe('locked-out');
  });

  it('does not change the PIN when the old one is wrong', async() => {
    const {vault} = make();
    await vault.setup(1, PIN);
    vault.lock(1);
    expect(await vault.changePin(1, '000000', '246810')).toBe('wrong');
    expect(await vault.unlock(1, PIN)).toBe('ok');
  });

  it('changes the PIN', async() => {
    const {vault} = make();
    await vault.setup(1, PIN);
    expect(await vault.changePin(1, PIN, '246810')).toBe('ok');
    vault.lock(1);
    expect(await vault.unlock(1, PIN)).toBe('wrong');
    expect(await vault.unlock(1, '246810')).toBe('ok');
    expect(await vault.changePin(1, '246810', 'abc')).toBe('invalid');
  });

  it('resets only with the right PIN', async() => {
    const {vault} = make();
    await vault.setup(1, PIN);
    vault.lock(1);
    expect(await vault.reset(1, '000000')).toBe('wrong');
    expect(await vault.reset(1, undefined)).toBe('wrong');
    expect(await vault.status(1)).toBe('locked');
    expect(await vault.reset(1, PIN)).toBe('ok');
    expect(await vault.status(1)).toBe('disabled');
    await vault.setup(1, '111111');
    expect(await vault.status(1)).toBe('unlocked');
  });

  it('can reset a vault that cannot be read, without a PIN', async() => {
    const {vault, storage} = make();
    await vault.setup(1, PIN);
    storage.map.set('vault.rec.1', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    expect(await vault.status(1)).toBe('unreadable');
    expect(await vault.unlock(1, PIN)).toBe('invalid');
    expect(await vault.reset(1, undefined)).toBe('ok');
    expect(await vault.status(1)).toBe('disabled');
  });

  it('keeps two accounts apart', async() => {
    const {vault} = make();
    await vault.setup(1, PIN);
    vault.lock(1);
    expect(await vault.status(2)).toBe('disabled');
    await vault.setup(2, '222222');
    for(let i = 0; i < 5; ++i) await vault.unlock(1, '000000');
    expect(await vault.status(2)).toBe('unlocked');
    expect(await vault.unlock(2, '222222')).toBe('ok');
    expect(await vault.unlock(1, PIN)).toBe('locked-out');
  });

  it('persists settings, and applies the auto-lock time', async() => {
    const first = make();
    await first.vault.setup(1, PIN);
    expect((await first.vault.getSettings(1)).autoLockMs).toBe(60000);
    await first.vault.setSettings(1, {autoLockMs: 300000});
    first.time.t += 200000;
    expect(await first.vault.status(1)).toBe('unlocked');
    const second = make(first.storage, first.time);
    expect((await second.vault.getSettings(1)).autoLockMs).toBe(300000);
  });

  it('refuses settings changes while locked', async() => {
    const {vault} = make();
    await vault.setup(1, PIN);
    vault.lock(1);
    await expect(vault.setSettings(1, {autoLockMs: 0})).rejects.toThrow('LOCKED');
  });

  it('is unavailable without a store', async() => {
    const vault = new Vault({store: undefined, lockStorage: memoryStorage(), now: () => 0, monotonic: () => 0});
    expect(await vault.status(1)).toBe('unavailable');
    await expect(vault.setup(1, PIN)).rejects.toThrow('UNAVAILABLE');
  });

  it('tells listeners when the state changes', async() => {
    const {vault} = make();
    const seen: number[] = [];
    vault.addEventListener('change', (a) => seen.push(a));
    await vault.setup(1, PIN);
    vault.lock(1);
    expect(seen).toEqual([1, 1]);
  });

  it('lets the person leave the Immediately setting again', async() => {
    const {vault} = make();
    await vault.setup(1, PIN);
    await vault.setSettings(1, {autoLockMs: 0});
    expect(await vault.status(1)).toBe('unlocked');
    await vault.setSettings(1, {autoLockMs: 300000});
    expect((await vault.getSettings(1)).autoLockMs).toBe(300000);
  });

  it('locks the Immediately accounts when the person leaves, and only those', async() => {
    const {vault} = make();
    await vault.setup(1, PIN);
    await vault.setup(2, '222222');
    await vault.setSettings(1, {autoLockMs: 0});
    vault.lockWhereImmediate();
    expect(await vault.status(1)).toBe('locked');
    expect(await vault.status(2)).toBe('unlocked');
  });

  describe('notification mode', () => {
    it('defaults to silent, readable while locked, and can be changed when unlocked', async() => {
      const {vault} = make();
      await vault.setup(1, PIN);
      expect((await vault.getSettings(1)).notifyMode).toBe('silent');
      await vault.setSettings(1, {notifyMode: 'masked'});
      vault.lock(1);
      expect((await vault.getSettings(1)).notifyMode).toBe('masked');
    });

    it('keeps screen-capture protection on by default and lets it be turned off', async() => {
      const {vault} = make();
      await vault.setup(1, PIN);
      expect((await vault.getSettings(1)).captureProtection).toBe(true);
      await vault.setSettings(1, {captureProtection: false});
      expect((await vault.getSettings(1)).captureProtection).toBe(false);
    });

    it('fills in the mode for a record saved before it existed', async() => {
      const {vault} = make();
      expect((await vault.getSettings(7)).notifyMode).toBe('silent');
    });
  });

  describe('hidden chats', () => {
    it('hides and lists, without duplicates', async() => {
      const {vault} = make();
      await vault.setup(1, PIN);
      await vault.hideChat(1, '100');
      await vault.hideChat(1, '100');
      expect(await vault.getHiddenChatIds(1)).toEqual(['100']);
    });

    it('hides while locked, but showing again needs the PIN', async() => {
      const {vault} = make();
      await vault.setup(1, PIN);
      vault.lock(1);
      await vault.hideChat(1, '200');
      await expect(vault.unhideChat(1, '200')).rejects.toThrow('LOCKED');
      expect(await vault.getHiddenChatIds(1)).toEqual(['200']);
      await vault.unlock(1, PIN);
      await vault.unhideChat(1, '200');
      expect(await vault.getHiddenChatIds(1)).toEqual([]);
    });

    it('needs an enabled vault to hide', async() => {
      const {vault} = make();
      await expect(vault.hideChat(1, '100')).rejects.toThrow('NOT_ENABLED');
      expect(await vault.getHiddenChatIds(1)).toEqual([]);
    });

    it('brings every chat back on reset', async() => {
      const {vault} = make();
      await vault.setup(1, PIN);
      await vault.hideChat(1, '100');
      await vault.reset(1, PIN);
      expect(await vault.getHiddenChatIds(1)).toEqual([]);
    });

    it('keeps accounts apart', async() => {
      const {vault} = make();
      await vault.setup(1, PIN);
      await vault.setup(2, '222222');
      await vault.hideChat(1, '100');
      expect(await vault.getHiddenChatIds(2)).toEqual([]);
    });

    it('survives a PIN change and a settings change', async() => {
      const {vault} = make();
      await vault.setup(1, PIN);
      await vault.hideChat(1, '100');
      await vault.changePin(1, PIN, '246810');
      await vault.setSettings(1, {autoLockMs: 300000});
      expect(await vault.getHiddenChatIds(1)).toEqual(['100']);
    });

    it('keeps both chats when two are hidden at the same time', async() => {
      const {vault} = make();
      await vault.setup(1, PIN);
      await Promise.all([vault.hideChat(1, '1'), vault.hideChat(1, '2'), vault.hideChat(1, '3')]);
      expect((await vault.getHiddenChatIds(1)).sort()).toEqual(['1', '2', '3']);
    });

    it('keeps a hidden chat when settings or the PIN change at the same time', async() => {
      const {vault} = make();
      await vault.setup(1, PIN);
      await Promise.all([vault.hideChat(1, '7'), vault.setSettings(1, {autoLockMs: 300000}), vault.changePin(1, PIN, '246810')]);
      expect(await vault.getHiddenChatIds(1)).toEqual(['7']);
      expect((await vault.getSettings(1)).autoLockMs).toBe(300000);
    });

    it('tells listeners on hide and unhide', async() => {
      const {vault} = make();
      await vault.setup(1, PIN);
      const seen: number[] = [];
      vault.addEventListener('change', (a) => seen.push(a));
      await vault.hideChat(1, '100');
      await vault.unhideChat(1, '100');
      expect(seen).toEqual([1, 1]);
    });
  });
});
