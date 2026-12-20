import rootScope from '@lib/rootScope';
import {deleteBootSnapshots} from '@lib/bootSnapshot/common';
import {getCurrentAccount} from '@lib/accounts/getCurrentAccount';
import {hotReloadGuard} from '@lib/solidjs/hotReloadGuardProvider';
import {HiddenChats} from './hiddenChats';
import {vault} from './vault';
import {NotifyGate} from './notifyGate';
import {protectWhileOpen} from './captureApp';

export const hiddenChats = new HiddenChats({
  vault,
  pushToWorker: (ids) => rootScope.managers.dialogsStorage.setHiddenPeerIds(ids)
});

rootScope.addEventListener('account_switched', ({to}) => void hiddenChats.load(to).catch(() => {}));

// Closing goes through setPeer, not dialog_drop: the chat is not deleted, only kept out of sight.
function closeOpenChatIf(isHidden: (peerId: PeerId) => boolean) {
  const open = hotReloadGuard.appImManager?.chat?.peerId;
  if(open && isHidden(open)) void hotReloadGuard.appImManager.setPeer({});
}

hiddenChats.addEventListener('change', ({added}) => {
  closeOpenChatIf((peerId) => added.includes(peerId));
  // The saved first paint still holds the row; it is rewritten only after a delay, and quitting first would show it before any PIN.
  if(added.length) deleteBootSnapshots([getCurrentAccount()]);
});

// Locking the vault takes an open hidden chat off the screen too.
vault.addEventListener('change', async(account) => {
  if(account === getCurrentAccount() && await vault.status(account) === 'locked') {
    closeOpenChatIf((peerId) => hiddenChats.has(peerId));
  }
});

export function onPeerChanged(peerId: PeerId) {
  protectWhileOpen(!!peerId && hiddenChats.has(peerId));
}

export const notifyGate = new NotifyGate({vault});

export async function ensureCanOpenHiddenChat(peerId: PeerId) {
  if(!hiddenChats.has(peerId)) return true;
  if(await vault.status(getCurrentAccount()) === 'unlocked') return true;
  const {default: showVaultPinPopup} = await import('@components/vault/popupVaultPin');
  // A reset through "Forgot PIN?" ends the popup with false, yet the chat is no longer hidden.
  return await showVaultPinPopup({mode: 'enter'}) || !hiddenChats.has(peerId);
}
