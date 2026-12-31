import {getCurrentAccount} from '@lib/accounts/getCurrentAccount';
import {CaptureGuard} from './captureGuard';
import {vault} from './vault';

type TauriWindow = {__TAURI_INTERNALS__?: {invoke: (cmd: string, args?: unknown) => Promise<unknown>}};

export const captureGuard = new CaptureGuard({
  apply: (on) => (window as unknown as TauriWindow).__TAURI_INTERNALS__?.invoke('set_capture_protection', {enabled: on}) ?? Promise.resolve(),
  isEnabled: () => {
    // Read from the vault once per account: the protection must be on in the first frames of a chat.
    const account = getCurrentAccount();
    return enabled.get(account) ?? (enabled.set(account, vault.getSettings(account).then((settings) => settings.captureProtection)), enabled.get(account)!);
  }
});

const enabled = new Map<number, Promise<boolean>>();

vault.addEventListener('change', (account) => {
  enabled.delete(account);
  void captureGuard.refresh();
});

let openChatHold: (() => void) | undefined;

// The open conversation is on screen as long as it is open: protect the window while a hidden chat is.
export function protectWhileOpen(isHidden: boolean) {
  openChatHold?.();
  openChatHold = isHidden ? captureGuard.hold() : undefined;
}
