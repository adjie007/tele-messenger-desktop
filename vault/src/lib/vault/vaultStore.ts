import {decryptJson, encryptJson, generateDataKey} from './vaultCrypto';

export type NotifyMode = 'silent' | 'masked' | 'normal';
export type VaultSettings = {autoLockMs: 0 | 60000 | 300000 | 900000, notifyMode: NotifyMode, captureProtection: boolean, helloEnabled: boolean};
export const DEFAULT_VAULT_SETTINGS: VaultSettings = {autoLockMs: 60000, notifyMode: 'silent', captureProtection: true, helloEnabled: false};

export type PinRecordJson = {hash: string, salt: string, iterations: number};
export type VaultRecord = {pin?: PinRecordJson, settings: VaultSettings, hiddenChatIds: string[]};

export type LoadResult = {status: 'empty'} | {status: 'ok', record: VaultRecord} | {status: 'unreadable'};

export interface KeyWrapper {
  wrap(key: Uint8Array): Promise<Uint8Array>;
  unwrap(blob: Uint8Array): Promise<Uint8Array>;
}

export interface BlobStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  keys(prefix: string): Promise<string[]>;
}

export const localStorageBlobStorage: BlobStorage = {
  get: async(k) => localStorage.getItem(k),
  set: async(k, v) => {localStorage.setItem(k, v);},
  remove: async(k) => {localStorage.removeItem(k);},
  keys: async(prefix) => Object.keys(localStorage).filter((k) => k.startsWith(prefix))
};

export const toBase64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
export const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

type TauriWindow = {__TAURI_INTERNALS__?: {invoke: (cmd: string, args: unknown) => Promise<number[]>}};

export function createTauriKeyWrapper(): KeyWrapper | undefined {
  const invoke = (window as unknown as TauriWindow).__TAURI_INTERNALS__?.invoke;
  if(!invoke) return;
  return {
    wrap: async(key) => Uint8Array.from(await invoke('vault_wrap_key', {key: Array.from(key)})),
    unwrap: async(blob) => Uint8Array.from(await invoke('vault_unwrap_key', {blob: Array.from(blob)}))
  };
}

export function createTauriHello() {
  const invoke = (window as unknown as TauriWindow).__TAURI_INTERNALS__?.invoke as unknown as ((cmd: string, args?: unknown) => Promise<boolean>) | undefined;
  if(!invoke) return;
  return {
    isAvailable: () => invoke('hello_available'),
    verify: (message: string) => invoke('hello_verify', {message})
  };
}

const KEY_ITEM = 'vault.key';
const RECORD_PREFIX = 'vault.rec.';
const recordItem = (account: number) => `${RECORD_PREFIX}${account}`;

export class VaultStore {
  // Saves run one at a time: two first-time saves must not both create a data key.
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private wrapper: KeyWrapper, private storage: BlobStorage) {}

  // One data key per device, wrapped by Windows. Never regenerated over an existing blob: that would orphan every record.
  private async getKey(create: boolean): Promise<Uint8Array | undefined> {
    const stored = await this.storage.get(KEY_ITEM);
    if(stored) return this.wrapper.unwrap(fromBase64(stored));
    if(!create) return;
    const key = generateDataKey();
    await this.storage.set(KEY_ITEM, toBase64(await this.wrapper.wrap(key)));
    return key;
  }

  async load(account: number): Promise<LoadResult> {
    const stored = await this.storage.get(recordItem(account));
    if(!stored) return {status: 'empty'};
    try {
      const key = await this.getKey(false);
      if(!key) return {status: 'unreadable'};
      return {status: 'ok', record: await decryptJson<VaultRecord>(key, fromBase64(stored))};
    } catch{
      return {status: 'unreadable'};
    }
  }

  save(account: number, record: VaultRecord) {
    const run = this.queue.then(async() => {
      const key = await this.getKey(true);
      await this.storage.set(recordItem(account), toBase64(await encryptJson(key!, record)));
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async clear(account: number) {
    await this.storage.remove(recordItem(account));
    // A key that cannot be unwrapped is dropped only once no other account has a record under it: a passing error must not
    // take another account's vault with it.
    try {
      await this.getKey(false);
    } catch{
      if(!(await this.storage.keys(RECORD_PREFIX)).length) await this.storage.remove(KEY_ITEM);
    }
  }
}
