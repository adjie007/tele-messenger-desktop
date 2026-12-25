import confirmationPopup from '@components/confirmationPopup';
import {toastNew} from '@components/toast';
import {i18n} from '@lib/langPack';
import {setUpdateStage, updateStage} from '@lib/vault/updateStatus';

type TauriWindow = {__TAURI_INTERNALS__?: {invoke: (cmd: string, args?: unknown) => Promise<unknown>}};
type UpdateInfo = {version: string, currentVersion: string, notes?: string | null};

function invoke(cmd: string, args?: unknown) {
  return (window as unknown as TauriWindow).__TAURI_INTERNALS__?.invoke(cmd, args);
}

let askedByUser = false;
let autoScheduled = false;
let lastAutoCheck = 0;
const AUTO_CHECK_INTERVAL = 6 * 60 * 60 * 1000;
const FOCUS_RECHECK_INTERVAL = 60 * 60 * 1000;

async function check(): Promise<UpdateInfo | null> {
  if(!invoke) throw new Error('UNAVAILABLE');
  return (await invoke('update_check')) as UpdateInfo | null;
}

async function promptAndInstall(update: UpdateInfo) {
  setUpdateStage('prompting');
  try {
    await confirmationPopup({
      title: i18n('Update.Available', [update.version]),
      description: update.notes?.trim() || i18n('Update.Install.Description', [update.version]),
      button: {text: i18n('Update.Install')}
    });
  } catch{
    return;
  }

  setUpdateStage('installing');
  toastNew({langPackKey: 'Update.Installing'});
  await invoke('update_install');
}

async function run() {
  setUpdateStage('checking');
  try {
    const update = await check();
    if(!update) {
      if(askedByUser) toastNew({langPackKey: 'Update.UpToDate'});
      return;
    }

    await promptAndInstall(update);
  } catch(err) {
    console.error('update failed', updateStage(), err);
    // An automatic check stays quiet, but an install was asked for, whoever started the check
    if(updateStage() === 'installing') toastNew({langPackKey: 'Update.InstallFailed'});
    else if(askedByUser) toastNew({langPackKey: 'Update.Failed'});
  } finally {
    askedByUser = false;
    setUpdateStage('idle');
  }
}

export async function checkForUpdates() {
  // a click during an automatic check takes it over, so its result is told
  askedByUser = true;
  if(updateStage() === 'idle') await run();
}

async function autoCheckForUpdates(minInterval: number) {
  const now = Date.now();
  if(updateStage() !== 'idle' || now - lastAutoCheck < minInterval) return;
  lastAutoCheck = now;
  await run();
}

export function scheduleAutoUpdateCheck(delayMs = 10000) {
  if(import.meta.env.DEV || autoScheduled) return;
  autoScheduled = true;
  setTimeout(() => {
    void autoCheckForUpdates(0);
  }, delayMs);
  setInterval(() => {
    // not AUTO_CHECK_INTERVAL: the first check comes after the timer starts, so the first tick would fall short of it
    void autoCheckForUpdates(FOCUS_RECHECK_INTERVAL);
  }, AUTO_CHECK_INTERVAL);
  window.addEventListener('focus', () => {
    void autoCheckForUpdates(FOCUS_RECHECK_INTERVAL);
  });
}
