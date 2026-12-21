import {exportEncryptionKey} from '@lib/passcode/keyStore';
import {createTauriKeyWrapper, fromBase64, toBase64} from './vaultStore';

// The passcode's key, wrapped by Windows DPAPI, so that a start that is still locked can run the MTProto worker (and
// show masked notifications) before the passcode is typed. Only the same Windows user on this machine can unwrap it:
// the passcode then guards the screen, not the data on this disk.
const ITEM = 'tele.passcode.key';

export async function rememberPasscodeKey(key: CryptoKey | null) {
  try {
    const wrapper = createTauriKeyWrapper();
    if(!wrapper) return;
    if(!key) {
      window.localStorage.removeItem(ITEM);
      return;
    }

    window.localStorage.setItem(ITEM, toBase64(await wrapper.wrap(await exportEncryptionKey(key))));
  } catch{
    // without a remembered key a locked start stays silent until the passcode is typed
  }
}

export async function recallPasscodeKey(): Promise<Uint8Array | undefined> {
  try {
    const wrapper = createTauriKeyWrapper();
    const stored = window.localStorage.getItem(ITEM);
    if(!wrapper || !stored) return;
    return await wrapper.unwrap(fromBase64(stored));
  } catch{}
}
