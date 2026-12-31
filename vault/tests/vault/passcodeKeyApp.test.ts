// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {recallPasscodeKey, rememberPasscodeKey} from '@lib/vault/passcodeKeyApp';

const store = new Map<string, string>();

// DPAPI stand-in: reversible, and different from the key itself
const fakeInvoke = async(cmd: string, args: {key?: number[], blob?: number[]}) => {
  if(cmd === 'vault_wrap_key') return args.key!.map((b) => b ^ 0x5a);
  if(cmd === 'vault_unwrap_key') return args.blob!.map((b) => b ^ 0x5a);
  throw new Error('unknown command ' + cmd);
};

describe('passcodeKeyApp', () => {
  beforeEach(() => {
    store.clear();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string): string | null => store.get(k) ?? null,
        setItem: (k: string, v: string): void => void store.set(k, v),
        removeItem: (k: string): void => void store.delete(k)
      }
    });
  });

  afterEach(() => {
    delete (window as any).__TAURI_INTERNALS__;
  });

  it('remembers nothing outside the desktop app', async() => {
    const key = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt', 'decrypt']);
    await rememberPasscodeKey(key);
    expect(store.size).toBe(0);
    expect(await recallPasscodeKey()).toBeUndefined();
  });

  it('stores the key wrapped and gives it back', async() => {
    (window as any).__TAURI_INTERNALS__ = {invoke: fakeInvoke};
    const key = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt', 'decrypt']);
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));

    await rememberPasscodeKey(key);
    expect(store.size).toBe(1);
    expect([...store.values()][0]).not.toContain(btoa(String.fromCharCode(...raw)));
    expect([...(await recallPasscodeKey())!]).toEqual([...raw]);
  });

  it('forgets the key when the passcode goes off', async() => {
    (window as any).__TAURI_INTERNALS__ = {invoke: fakeInvoke};
    const key = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt', 'decrypt']);
    await rememberPasscodeKey(key);
    await rememberPasscodeKey(null);
    expect(await recallPasscodeKey()).toBeUndefined();
  });

  it('treats an unreadable blob as no key', async() => {
    (window as any).__TAURI_INTERNALS__ = {invoke: async() => { throw new Error('DPAPI'); }};
    store.set('tele.passcode.key', 'AAAA');
    expect(await recallPasscodeKey()).toBeUndefined();
  });
});
