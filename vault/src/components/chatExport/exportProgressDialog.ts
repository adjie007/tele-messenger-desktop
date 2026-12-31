import type {ExportProgress, ExportSummary} from '@lib/chatExport/exportRunner';
import I18n from '@lib/langPack';

export type ExportDialog = {
  signal: AbortSignal,
  update(progress: ExportProgress): void,
  finish(summary: ExportSummary, fileName: string): void,
  fail(message: string): void,
  /** Takes the dialog off the screen. */
  close(): void
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, style: string, text?: string) {
  const node = document.createElement(tag);
  node.style.cssText = style;
  if(text !== undefined) node.textContent = text;
  return node;
}

export function describeProgress(p: ExportProgress) {
  const count = p.total ? I18n.format('ExportChat.CountOf', true, [p.messages, p.total]) : I18n.format('ExportChat.Count', true, [p.messages]);
  switch(p.phase) {
    case 'waiting': return I18n.format('ExportChat.Waiting', true, [p.waitSeconds ?? 0]);
    case 'media': return I18n.format('ExportChat.Downloading', true, [p.file?.replace(/^media\//, '') ?? '']);
    case 'writing': return I18n.format('ExportChat.Writing', true);
    case 'done': return I18n.format('ExportChat.Done', true);
    default: return I18n.format('ExportChat.Reading', true, [count]);
  }
}

/** A small modal with a progress bar and a cancel button, in plain DOM: it has no need of the app's popup machinery. */
export function showExportDialog(title: string): ExportDialog {
  const controller = new AbortController();
  const previousFocus = document.activeElement as HTMLElement | null;

  const overlay = el('div', 'position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.5)');
  const card = el('div', 'width:min(420px,92vw);background:var(--surface-color,#fff);color:var(--primary-text-color,#000);border-radius:14px;padding:20px;box-shadow:0 8px 32px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:12px');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'chat-export-title');

  const heading = el('div', 'font-size:18px;font-weight:600;overflow-wrap:anywhere', I18n.format('ExportChat.Title', true));
  heading.id = 'chat-export-title';
  const subtitle = el('div', 'color:var(--secondary-text-color,#707579);overflow-wrap:anywhere', title);
  const status = el('div', 'min-height:2.8em;overflow-wrap:anywhere', I18n.format('ExportChat.Starting', true));
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const track = el('div', 'height:6px;border-radius:3px;background:var(--light-secondary-text-color,rgba(127,127,127,.3));overflow:hidden');
  const bar = el('div', 'height:100%;width:0;background:var(--primary-color,#14b8a6);transition:width .2s');
  track.append(bar);
  const stats = el('div', 'font-size:13px;color:var(--secondary-text-color,#707579)');
  const button = el('button', 'align-self:flex-end;padding:8px 18px;border:0;border-radius:8px;background:transparent;color:var(--primary-color,#14b8a6);font:inherit;font-weight:600;cursor:pointer;text-transform:uppercase', I18n.format('ExportChat.Cancel', true));
  button.type = 'button';
  card.append(heading, subtitle, status, track, stats, button);
  overlay.append(card);
  document.body.append(overlay);
  button.focus();

  let ended = false;
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey, true);
    previousFocus?.focus?.();
  };
  const cancel = () => {
    if(ended) return close();
    button.disabled = true;
    status.textContent = I18n.format('ExportChat.Cancelling', true);
    controller.abort();
  };
  const onKey = (event: KeyboardEvent) => {
    if(event.key === 'Escape') {
      event.stopPropagation();
      cancel();
    }
  };
  document.addEventListener('keydown', onKey, true);
  button.addEventListener('click', cancel);

  const end = (text: string, isError = false) => {
    ended = true;
    status.textContent = text;
    status.style.color = isError ? 'var(--danger-color,#e53935)' : '';
    button.disabled = false;
    button.textContent = I18n.format('ExportChat.Close', true);
    button.focus();
  };

  return {
    signal: controller.signal,
    update(progress) {
      if(ended || controller.signal.aborted) return;
      status.textContent = describeProgress(progress);
      if(progress.total) bar.style.width = `${Math.min(100, progress.messages / progress.total * 100)}%`;
      stats.textContent = progress.mediaSkipped ?
        I18n.format('ExportChat.StatsSkipped', true, [progress.media, progress.mediaSkipped]) :
        I18n.format('ExportChat.Stats', true, [progress.media]);
    },
    finish(summary, fileName) {
      bar.style.width = '100%';
      stats.textContent = '';
      const done = I18n.format('ExportChat.Summary', true, [summary.messages, summary.media, fileName]);
      end(summary.mediaSkipped ? `${done} ${I18n.format('ExportChat.SummarySkipped', true, [summary.mediaSkipped])}` : done);
    },
    fail(message) {
      end(message, true);
    },
    close
  };
}

export const MAX_MEDIA_BYTES = 512 * 1024 * 1024;
