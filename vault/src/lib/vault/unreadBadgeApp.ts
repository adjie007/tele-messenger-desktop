import AccountController from '@lib/accounts/accountController';
import {getCurrentAccount} from '@lib/accounts/getCurrentAccount';
import type {ActiveAccountNumber} from '@lib/accounts/types';
import {createProxiedManagersForAccount} from '@lib/getProxiedManagers';
import {badgeLabel, createUnreadBadge, createUnreadCounter} from './unreadBadge';
import {vault} from './vault';

type TauriWindow = {__TAURI_INTERNALS__?: {invoke: (cmd: string, args?: unknown) => Promise<unknown>}};

const REFRESH_INTERVAL = 2000;
// the taskbar button of a window brought back from the tray appears a moment after the focus
const RESEND_DELAY = 1000;
const SIZE = 32;
// "All chats": everything but the archive
const ALL_FOLDER_ID = 0;

const managersFor = (account: number) => createProxiedManagersForAccount(account as ActiveAccountNumber);

function draw(count: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.beginPath();
  ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, 2 * Math.PI);
  ctx.fillStyle = '#e53935';
  ctx.fill();

  const label = badgeLabel(count);
  ctx.font = `700 ${[22, 20, 15][label.length - 1]}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(label, SIZE / 2, SIZE / 2 + 1);
  return Array.from(ctx.getImageData(0, 0, SIZE, SIZE).data);
}

let started = false;

export function startUnreadBadge() {
  const invoke = (window as unknown as TauriWindow).__TAURI_INTERNALS__?.invoke;
  if(started || !invoke) return;
  started = true;

  const badge = createUnreadBadge({
    count: createUnreadCounter({
      accounts: () => AccountController.getAccountNumbers(),
      current: getCurrentAccount,
      hiddenIds: (account) => vault.getHiddenChatIds(account),
      pushHidden: (account, ids) => managersFor(account).dialogsStorage!.setHiddenPeerIds(ids),
      unread: async(account) => (await managersFor(account).dialogsStorage!.getFolderUnreadCount(ALL_FOLDER_ID)).unreadUnmutedCount
    }),
    show: (count) => invoke('set_unread_badge', {overlay: count ? draw(count) : null, size: SIZE})
  });

  window.addEventListener('focus', () => setTimeout(() => void badge.resend(), RESEND_DELAY));
  setInterval(() => void badge.refresh(), REFRESH_INTERVAL);
  void badge.refresh();
}
