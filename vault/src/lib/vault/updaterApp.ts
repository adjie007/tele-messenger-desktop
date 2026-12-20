import confirmationPopup from '@components/confirmationPopup';
import {toastNew} from '@components/toast';
import {i18n} from '@lib/langPack';

type TauriWindow = {__TAURI_INTERNALS__?: {invoke: (cmd: string, args?: unknown) => Promise<unknown>}};
type UpdateInfo = {version: string, currentVersion: string, notes?: string | null};

function invoke(cmd: string, args?: unknown) {
  return (window as unknown as TauriWindow).__TAURI_INTERNALS__?.invoke(cmd, args);
}

let busy = false;
let autoChecked = false;

async function check(): Promise<UpdateInfo | null> {
  if(!invoke) throw new Error('UNAVAILABLE');
  return (await invoke('update_check')) as UpdateInfo | null;
}

async function promptAndInstall(update: UpdateInfo) {
  try {
    await confirmationPopup({
      title: i18n('Update.Available', [update.version]),
      description: update.notes?.trim() || i18n('Update.Install.Description', [update.version]),
      button: {text: i18n('Update.Install')}
    });
  } catch{
    return;
  }

  toastNew({langPackKey: 'Update.Installing'});
  await invoke('update_install');
}

export async function checkForUpdates() {
  if(busy) return;
  busy = true;
  try {
    const update = await check();
    if(!update) {
      toastNew({langPackKey: 'Update.UpToDate'});
      return;
    }

    await promptAndInstall(update);
  } catch(err) {
    console.error('update check failed', (err as Error).message);
    toastNew({langPackKey: 'Update.Failed'});
  } finally {
    busy = false;
  }
}

async function autoCheckForUpdates() {
  if(autoChecked) return;
  autoChecked = true;
  try {
    const update = await check();
    if(!update || busy) return;
    busy = true;
    try {
      await promptAndInstall(update);
    } finally {
      busy = false;
    }
  } catch{
    // An automatic check stays quiet: the manual one reports why it failed.
  }
}

export function scheduleAutoUpdateCheck(delayMs = 10000) {
  if(import.meta.env.DEV) return;
  setTimeout(() => {
    void autoCheckForUpdates();
  }, delayMs);
}
