import {hashPin, PinRecord} from './vaultCrypto';
import {isValidPin, LockPersistence, LockSnapshot, UnlockResult, VaultLock} from './vaultLock';
import {BlobStorage, createTauriHello, createTauriKeyWrapper, DEFAULT_VAULT_SETTINGS, fromBase64, localStorageBlobStorage, PinRecordJson, toBase64, VaultRecord, VaultSettings, VaultStore} from './vaultStore';

export type VaultStatus = 'unavailable' | 'disabled' | 'locked' | 'unlocked' | 'unreadable';
export type ResetResult = 'ok' | 'wrong' | 'locked-out';
export type HelloResult = 'ok' | 'denied' | 'off' | 'unavailable';

// Windows' own confirmation (Windows Hello: face, fingerprint or the Windows PIN). `verify` is true only when the person confirmed.
export type HelloVerifier = {isAvailable: () => Promise<boolean>, verify: (message: string) => Promise<boolean>};

type Deps = {store: VaultStore | undefined, lockStorage: BlobStorage, now: () => number, monotonic: () => number, hello?: HelloVerifier};

const lockItem = (account: number) => `vault.lock.${account}`;
const toPinRecord = (r: PinRecordJson): PinRecord => ({hash: fromBase64(r.hash), salt: fromBase64(r.salt), iterations: r.iterations});

async function toPinJson(pin: string): Promise<PinRecordJson> {
  const r = await hashPin(pin);
  return {hash: toBase64(r.hash), salt: toBase64(r.salt), iterations: r.iterations};
}

export class Vault {
  private locks = new Map<number, VaultLock>();
  private listeners = new Set<(account: number) => void>();
  // Every change of the record reads it, changes it and writes it back: two at once must not overwrite each other.
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(private deps: Deps) {}

  addEventListener(_type: 'change', cb: (account: number) => void) {
    this.listeners.add(cb);
  }

  removeEventListener(_type: 'change', cb: (account: number) => void) {
    this.listeners.delete(cb);
  }

  private emit(account: number) {
    this.listeners.forEach((cb) => cb(account));
  }

  private requireStore() {
    if(!this.deps.store) throw new Error('UNAVAILABLE');
    return this.deps.store;
  }

  private persistence(account: number): LockPersistence {
    const {lockStorage} = this.deps;
    return {
      load: async() => {
        const raw = await lockStorage.get(lockItem(account));
        const empty: LockSnapshot = {failedAttempts: 0, lockedUntil: 0, clockHighWater: 0};
        try {
          return raw ? {...empty, ...JSON.parse(raw)} : empty;
        } catch{
          return empty;
        }
      },
      save: (s) => lockStorage.set(lockItem(account), JSON.stringify(s))
    };
  }

  private getLock(account: number, autoLockMs: number) {
    let lock = this.locks.get(account);
    if(!lock) {
      lock = new VaultLock({now: this.deps.now, monotonic: this.deps.monotonic, persistence: this.persistence(account), autoLockMs, onChange: () => this.emit(account)});
      this.locks.set(account, lock);
    }
    return lock;
  }

  async getLockoutSeconds(account: number) {
    const lock = this.locks.get(account);
    return lock ? Math.ceil(await lock.remainingLockoutMs() / 1000) : 0;
  }

  async isEnabled(account: number) {
    const status = await this.status(account);
    return status !== 'disabled' && status !== 'unavailable';
  }

  async status(account: number): Promise<VaultStatus> {
    if(!this.deps.store) return 'unavailable';
    const loaded = await this.deps.store.load(account);
    if(loaded.status === 'unreadable') return 'unreadable';
    if(loaded.status === 'empty' || !loaded.record.pin) return 'disabled';
    return this.getLock(account, loaded.record.settings.autoLockMs).locked ? 'locked' : 'unlocked';
  }

  async setup(account: number, pin: string) {
    const store = this.requireStore();
    if(!isValidPin(pin)) throw new Error('INVALID_PIN');
    const loaded = await store.load(account);
    if(loaded.status === 'unreadable') throw new Error('UNREADABLE');
    if(loaded.status === 'ok' && loaded.record.pin) throw new Error('ALREADY_ENABLED');
    const record: VaultRecord = {pin: await toPinJson(pin), settings: {...DEFAULT_VAULT_SETTINGS}, hiddenChatIds: loaded.status === 'ok' ? loaded.record.hiddenChatIds : []};
    await store.save(account, record);
    this.getLock(account, record.settings.autoLockMs).markUnlocked();
  }

  async unlock(account: number, pin: string): Promise<UnlockResult> {
    const loaded = await this.requireStore().load(account);
    if(loaded.status !== 'ok' || !loaded.record.pin) return 'invalid';
    return this.getLock(account, loaded.record.settings.autoLockMs).tryUnlock(pin, toPinRecord(loaded.record.pin));
  }

  lock(account: number) {
    this.locks.get(account)?.lock();
  }

  // For the accounts whose lock time is "Immediately": called when the person leaves the window.
  lockWhereImmediate() {
    this.locks.forEach((lock) => {
      if(lock.autoLock === 0) lock.lock();
    });
  }

  async changePin(account: number, oldPin: string, newPin: string): Promise<UnlockResult> {
    if(!isValidPin(newPin)) return 'invalid';
    const result = await this.unlock(account, oldPin);
    if(result !== 'ok') return result;
    const store = this.requireStore();
    return this.enqueueWrite(async() => {
      const loaded = await store.load(account);
      if(loaded.status !== 'ok') return 'invalid' as const;
      await store.save(account, {...loaded.record, pin: await toPinJson(newPin)});
      return 'ok' as const;
    });
  }

  async reset(account: number, pin: string | undefined): Promise<ResetResult> {
    const store = this.requireStore();
    const loaded = await store.load(account);
    if(loaded.status === 'ok' && loaded.record.pin) {
      if(pin === undefined) return 'wrong';
      const result = await this.unlock(account, pin);
      if(result === 'locked-out') return 'locked-out';
      if(result !== 'ok') return 'wrong';
    }
    await this.clearAll(account);
    return 'ok';
  }

  private async clearAll(account: number) {
    await this.requireStore().clear(account);
    await this.deps.lockStorage.remove(lockItem(account));
    this.locks.delete(account);
    this.emit(account);
  }

  async helloAvailable() {
    try {
      return !!this.deps.hello && await this.deps.hello.isAvailable();
    } catch{
      return false;
    }
  }

  // Opens the vault for someone who confirmed with Windows instead of typing the PIN. Only when they turned it on.
  async unlockWithHello(account: number, message: string): Promise<HelloResult> {
    const loaded = await this.requireStore().load(account);
    if(loaded.status !== 'ok' || !loaded.record.pin || !{...DEFAULT_VAULT_SETTINGS, ...loaded.record.settings}.helloEnabled) return 'off';
    if(!await this.helloAvailable()) return 'off';
    if(!await this.deps.hello!.verify(message)) return 'denied';
    this.getLock(account, loaded.record.settings.autoLockMs).markUnlocked();
    return 'ok';
  }

  // The way out of a forgotten PIN: Windows' own confirmation stands in for it. Hidden chats come back, nothing on Telegram changes.
  async resetWithHello(account: number, message: string): Promise<HelloResult> {
    this.requireStore();
    if(!await this.helloAvailable()) return 'unavailable';
    if(!await this.deps.hello!.verify(message)) return 'denied';
    await this.clearAll(account);
    return 'ok';
  }

  // Readable without the PIN: which chats are hidden decides what the chat list shows, the PIN only guards showing them again.
  async getHiddenChatIds(account: number): Promise<string[]> {
    if(!this.deps.store) return [];
    const loaded = await this.deps.store.load(account);
    return loaded.status === 'ok' && loaded.record.pin ? [...loaded.record.hiddenChatIds] : [];
  }

  async hideChat(account: number, peerId: string) {
    await this.changeHidden(account, peerId, true);
  }

  async unhideChat(account: number, peerId: string) {
    if(await this.status(account) !== 'unlocked') throw new Error('LOCKED');
    await this.changeHidden(account, peerId, false);
  }

  private enqueueWrite<T>(task: () => Promise<T>) {
    const run = this.writeQueue.then(task);
    this.writeQueue = run.catch(() => {});
    return run;
  }

  private changeHidden(account: number, peerId: string, hide: boolean) {
    return this.enqueueWrite(() => this.applyHidden(account, peerId, hide));
  }

  private async applyHidden(account: number, peerId: string, hide: boolean) {
    const store = this.requireStore();
    const loaded = await store.load(account);
    if(loaded.status !== 'ok' || !loaded.record.pin) throw new Error('NOT_ENABLED');
    const rest = loaded.record.hiddenChatIds.filter((id) => id !== peerId);
    await store.save(account, {...loaded.record, hiddenChatIds: hide ? [...rest, peerId] : rest});
    this.emit(account);
  }

  async getSettings(account: number): Promise<VaultSettings> {
    const loaded = await this.requireStore().load(account);
    // A record saved before a setting existed has no value for it.
    return {...DEFAULT_VAULT_SETTINGS, ...(loaded.status === 'ok' ? loaded.record.settings : {})};
  }

  async setSettings(account: number, patch: Partial<VaultSettings>) {
    if(await this.status(account) !== 'unlocked') throw new Error('LOCKED');
    if(patch.helloEnabled && !await this.helloAvailable()) throw new Error('HELLO_UNAVAILABLE');
    const store = this.requireStore();
    await this.enqueueWrite(async() => {
      const loaded = await store.load(account);
      if(loaded.status !== 'ok') throw new Error('LOCKED');
      const settings = {...loaded.record.settings, ...patch};
      await store.save(account, {...loaded.record, settings});
      this.locks.get(account)?.setAutoLockMs(settings.autoLockMs);
    });
    this.emit(account);
  }
}

const wrapper = typeof window === 'undefined' ? undefined : createTauriKeyWrapper();

export const vault = new Vault({
  store: wrapper && new VaultStore(wrapper, localStorageBlobStorage),
  lockStorage: localStorageBlobStorage,
  now: () => Date.now(),
  monotonic: () => performance.now(),
  hello: typeof window === 'undefined' ? undefined : createTauriHello()
});

if(typeof window !== 'undefined') {
  window.addEventListener('blur', () => vault.lockWhereImmediate());
  document.addEventListener('visibilitychange', () => document.hidden && vault.lockWhereImmediate());
}
