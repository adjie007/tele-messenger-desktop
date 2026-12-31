import rootScope from '@lib/rootScope';
import I18n from '@lib/langPack';
import {bindManagersToSession} from '@lib/accounts/bindManagersToAccount';
import getPeerTitle from '@components/wrappers/getPeerTitle';
import {toast} from '@components/toast';
import {ensureCanOpenHiddenChat, hiddenChats} from '@lib/vault/hiddenChatsApp';
import {captureGuard} from '@lib/vault/captureApp';
import {MAX_MEDIA_BYTES, showExportDialog} from '@components/chatExport/exportProgressDialog';
import {runExport, sleepWithSignal, type MediaBlob, type MediaJob, type Page} from './exportRunner';
import {mapMessage} from './mapMessage';
import {sanitizeFileName} from './mediaNames';
import {createSpool} from './messageSpool';
import {isDesktopApp, pickSaveSink} from './tauriSink';
import {ZipWriter} from './zipWriter';
import type {Message} from '@layer';

const PAGE_SIZE = 100;
const PAGE_DELAY_MS = 400;

let running = false;

export async function startChatExport(peerId: PeerId): Promise<void> {
  // Read once, bound to the account the export was started on: after a switch it sends nothing instead of exporting the wrong chat.
  const managers = bindManagersToSession(rootScope.managers);

  if(running) return void toast(I18n.format('ExportChat.Busy', true));
  if(!isDesktopApp()) return void toast(I18n.format('ExportChat.DesktopOnly', true));
  running = true;

  let releaseCapture: (() => void) | undefined;
  try {
    if(!await ensureCanOpenHiddenChat(peerId)) return;
    if(hiddenChats.has(peerId)) releaseCapture = captureGuard.hold();

    // a private chat's protection is known only from its full profile
    await managers.appProfileManager.getProfileByPeerId(peerId);
    if(await managers.appPeersManager.noForwards(peerId)) {
      return void toast(I18n.format('ExportChat.Restricted', true));
    }

    const titles = new Map<PeerId, string>();
    const titleOf = async(id: PeerId) => {
      let title = titles.get(id);
      if(title === undefined) {
        title = (await getPeerTitle({peerId: id, plainText: true, managers, useManagers: true})) || I18n.format('ExportChat.NoName', true);
        titles.set(id, title);
      }
      return title;
    };

    const chatTitle = await titleOf(peerId);
    const defaultName = `${sanitizeFileName(`Tele Messenger - ${chatTitle}`).slice(0, 120) || I18n.format('ExportChat.FileName', true)}.zip`;
    const sink = await pickSaveSink(defaultName);
    if(!sink) return;

    const dialog = showExportDialog(chatTitle);
    const spool = await createSpool();
    try {
      const summary = await runExport<Message.message | Message.messageService>({
        fetchPage: async(cursor, limit): Promise<Page<Message.message | Message.messageService>> => {
          const history = await managers.appMessagesManager.getHistory({peerId, offsetId: cursor ?? 0, limit});
          const mids = history.history;
          const items = (await Promise.all(mids.map((mid) => managers.appMessagesManager.getMessageByPeer(peerId, mid)))).filter(Boolean) as (Message.message | Message.messageService)[];
          return {items, cursor: mids.length ? Math.min(...mids) : undefined, done: !!history.isEnd?.top, total: history.count ?? undefined};
        },
        prepare: (message) => mapMessage(message, {
          titleOf,
          known: async(id, mid) => managers.appMessagesManager.getMessageByPeer(id, mid) as Promise<Message.message | Message.messageService | undefined>
        }),
        download: async(job: MediaJob): Promise<MediaBlob> => managers.apiFileManager.downloadMedia(job.request as Parameters<typeof managers.apiFileManager.downloadMedia>[0]),
        zip: new ZipWriter(sink),
        spool,
        html: {title: chatTitle, utcOffsetMinutes: -new Date().getTimezoneOffset(), exportedAt: Math.floor(Date.now() / 1000)},
        signal: dialog.signal,
        onProgress: (progress) => dialog.update(progress),
        sleep: sleepWithSignal,
        maxMediaBytes: MAX_MEDIA_BYTES,
        pageSize: PAGE_SIZE,
        pageDelayMs: PAGE_DELAY_MS
      });
      await sink.finish();
      dialog.finish(summary, sink.fileName);
    } catch(error) {
      await sink.abort().catch(() => {});
      if((error as Error)?.name === 'AbortError') {
        dialog.close();
        toast(I18n.format('ExportChat.Cancelled', true));
      } else {
        console.error('chat export failed', (error as {type?: string})?.type || (error as Error)?.message);
        dialog.fail(I18n.format('ExportChat.Failed', true));
      }
    } finally {
      await spool.dispose();
    }
  } catch(error) {
    console.error('chat export could not start', (error as Error)?.message);
    toast(I18n.format('ExportChat.NotStarted', true));
  } finally {
    releaseCapture?.();
    running = false;
  }
}
