import type {ByteSink} from './zipWriter';

type TauriInvoke = (cmd: string, args?: unknown, options?: {headers?: Record<string, string>}) => Promise<unknown>;

const CHUNK = 1024 * 1024;

function tauriInvoke() {
  return (window as unknown as {__TAURI_INTERNALS__?: {invoke: TauriInvoke}}).__TAURI_INTERNALS__?.invoke;
}

export const isDesktopApp = () => !!tauriInvoke();

/** Asks for a save dialog; resolves to a sink writing to the picked file, or to nothing when the user cancels. */
export async function pickSaveSink(defaultName: string): Promise<(ByteSink & {fileName: string, finish(): Promise<void>, abort(): Promise<void>}) | undefined> {
  const invoke = tauriInvoke();
  if(!invoke) throw new Error('not in the desktop app');
  const fileName = await invoke('chat_export_begin', {defaultName}) as string | null;
  if(!fileName) return;

  return {
    fileName,
    // Raw bytes as the body: a typed array goes to Rust as is, a JSON array of numbers would be several times the size.
    async write(chunk) {
      for(let at = 0; at < chunk.length; at += CHUNK) {
        await invoke('chat_export_write', chunk.subarray(at, at + CHUNK));
      }
    },
    finish: () => invoke('chat_export_finish').then(() => {}),
    abort: () => invoke('chat_export_abort').then(() => {})
  };
}
