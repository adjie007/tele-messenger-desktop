import I18n from '@lib/langPack';
import {createProxiedManagersForAccount} from '@lib/getProxiedManagers';
import type {ActiveAccountNumber} from '@lib/accounts/types';
import {hiddenChats} from './hiddenChatsApp';

type TauriWindow = {__TAURI_INTERNALS__?: {invoke: (cmd: string, args?: unknown) => Promise<unknown>}};
type NotificationCustom = {peerId?: string, msg_id?: string, story_id?: string, threadId?: string};
type NotificationData = {accountNumber?: number, custom?: NotificationCustom};
type Pending = {
  onclick?: (() => void) | null,
  onclose?: (() => void) | null,
  onshow?: (() => void) | null,
  hidden?: boolean,
  data?: NotificationData,
  reply: (text: string) => Promise<void>
};

function toText(value: unknown) {
  return typeof value === 'string' ? value : String(value ?? '');
}

function invoke(cmd: string, args?: unknown) {
  return (window as unknown as TauriWindow).__TAURI_INTERNALS__?.invoke(cmd, args);
}

const pending = new Map<number, Pending>();
let nextId = 0;
const MAX_PENDING = 100;

function trimPending() {
  while(pending.size > MAX_PENDING) {
    const oldest = pending.keys().next().value;
    if(oldest === undefined) break;
    pending.delete(oldest);
  }
}

class TeleNotification {
  static permission: NotificationPermission = 'granted';
  static requestPermission = async(): Promise<NotificationPermission> => 'granted';

  onclick: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onshow: (() => void) | null = null;
  hidden = false;
  readonly title: string;
  readonly body: string;
  readonly tag: string;
  readonly data: NotificationData | undefined;
  readonly reply: (text: string) => Promise<void>;

  constructor(title: string, options: NotificationOptions = {}) {
    const id = ++nextId;
    this.title = toText(title);
    this.body = toText(options.body);
    this.tag = toText(options.tag);
    this.data = options.data as NotificationData | undefined;

    const custom = this.data?.custom;
    const peerId = custom?.peerId !== undefined ? Number(custom.peerId) as PeerId : undefined;
    const canReply = !!peerId &&
      !!custom?.msg_id &&
      custom.msg_id !== '0' &&
      !custom.story_id &&
      this.tag !== 'vault' &&
      !hiddenChats.has(peerId);

    this.reply = (text: string) => this.sendReply(text);

    const record: Pending = this;
    pending.set(id, record);
    trimPending();

    void invoke('tele_notify_show', {
      id,
      title: this.title,
      body: this.body,
      tag: this.tag || null,
      canReply,
      replyPlaceholder: I18n.format('TeleNotify.ReplyPlaceholder', true),
      replyLabel: I18n.format('TeleNotify.Send', true)
    })?.catch(() => {});
  }

  close() {
    this.hidden = true;
  }

  show() {}

  private async sendReply(text: string) {
    const custom = this.data?.custom;
    const accountNumber = this.data?.accountNumber as ActiveAccountNumber | undefined;
    const peerId = custom?.peerId !== undefined ? Number(custom.peerId) as PeerId : undefined;
    if(!accountNumber || !peerId) return;

    try {
      const managers = createProxiedManagersForAccount(accountNumber);
      const threadId = custom?.threadId ? Number(custom.threadId) : undefined;
      await managers.appMessagesManager!.sendText({
        peerId,
        text,
        ...(threadId ? {threadId} : {})
      });
    } catch(err) {
      console.error('notification reply failed', (err as Error).message);
    }
  }
}

export function installNotifications() {
  if(typeof window === 'undefined') return;

  (window as any).Notification = TeleNotification;
  (window as any).__teleNotifyActivate = (id: number, text: string | null) => {
    const notification = pending.get(id);
    if(!notification) return;

    if(typeof text === 'string') {
      void notification.reply(text);
    } else {
      notification.onclick?.();
    }
  };
}

export async function sendTestNotification() {
  const id = ++nextId;
  const title = 'Tele Messenger';
  const body = I18n.format('TeleNotify.Test.Body', true);

  try {
    await invoke('tele_notify_show', {
      id,
      title,
      body,
      tag: 'test',
      canReply: false,
      replyPlaceholder: I18n.format('TeleNotify.ReplyPlaceholder', true),
      replyLabel: I18n.format('TeleNotify.Send', true)
    });
  } catch(err) {
    console.error('test notification failed', (err as Error).message);
  }
}

if(typeof window !== 'undefined') {
  installNotifications();
}
