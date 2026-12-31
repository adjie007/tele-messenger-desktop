import type {ExportMessage} from './exportModel';
import {HtmlRenderer, type HtmlOptions} from './htmlWriter';
import {createMediaNamer, type MediaNameInfo} from './mediaNames';
import type {MessageSpool} from './messageSpool';
import type {ZipWriter} from './zipWriter';

export type MediaJob = {
  /** What the downloader needs, opaque here. */
  request: unknown,
  info: MediaNameInfo,
  /** Used to skip a file before downloading it. */
  size?: number
};

export type Prepared = {message: ExportMessage, media?: MediaJob};

export type MediaBlob = {size: number, stream(): ReadableStream<Uint8Array>};

export type Page<T> = {
  items: T[],
  /** Where the next, older page starts. */
  cursor?: number,
  done: boolean,
  total?: number
};

export type ExportProgress = {
  phase: 'fetching' | 'media' | 'waiting' | 'writing' | 'done',
  messages: number,
  total?: number,
  media: number,
  mediaSkipped: number,
  waitSeconds?: number,
  file?: string
};

export type ExportSummary = {messages: number, media: number, mediaSkipped: number};

export type RunnerDeps<T> = {
  fetchPage(cursor: number | undefined, limit: number): Promise<Page<T>>,
  prepare(item: T): Promise<Prepared | undefined>,
  download(job: MediaJob): Promise<MediaBlob>,
  zip: ZipWriter,
  spool: MessageSpool,
  html: HtmlOptions,
  signal: AbortSignal,
  onProgress(progress: ExportProgress): void,
  sleep(ms: number, signal: AbortSignal): Promise<void>,
  maxMediaBytes: number,
  pageSize?: number,
  /** Pause between two history pages, to stay clear of the server's limits. */
  pageDelayMs?: number
};

const MAX_FLOOD_RETRIES = 40;
const MAX_ERROR_RETRIES = 3;
const FLOOD_EXTRA_SECONDS = 1;

export const abortError = () => Object.assign(new Error('export cancelled'), {name: 'AbortError'});

export function floodSeconds(error: unknown) {
  const type = (error as {type?: unknown})?.type;
  const match = typeof(type) === 'string' ? type.match(/^FLOOD_WAIT_(\d+)/) : null;
  return match ? parseInt(match[1]) || 1 : 0;
}

export function sleepWithSignal(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if(signal.aborted) return reject(abortError());
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal.addEventListener('abort', onAbort, {once: true});
  });
}

async function* streamChunks(stream: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = stream.getReader();
  try {
    while(true) {
      if(signal.aborted) throw abortError();
      const {done, value} = await reader.read();
      if(done) return;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function runExport<T>(deps: RunnerDeps<T>): Promise<ExportSummary> {
  const {zip, spool, signal, onProgress, pageSize = 100} = deps;
  const nameFor = createMediaNamer();
  const written = new Map<string, string | undefined>();
  const seen = new Set<number>();
  const state = {messages: 0, media: 0, mediaSkipped: 0, total: undefined as number | undefined};

  const report = (phase: ExportProgress['phase'], extra: Partial<ExportProgress> = {}) => {
    onProgress({phase, messages: state.messages, total: state.total, media: state.media, mediaSkipped: state.mediaSkipped, ...extra});
  };

  // A rate limit is waited out as the server asks; any other failure is tried a few times before it is given up.
  const retrying = async<R>(action: () => Promise<R>, failOnOther: boolean): Promise<R> => {
    let floods = 0, errors = 0;
    while(true) {
      if(signal.aborted) throw abortError();
      try {
        return await action();
      } catch(error) {
        if(signal.aborted) throw abortError();
        const wait = floodSeconds(error);
        if(wait) {
          if(++floods > MAX_FLOOD_RETRIES) throw error;
          report('waiting', {waitSeconds: wait});
          await deps.sleep((wait + FLOOD_EXTRA_SECONDS) * 1000, signal);
        } else {
          if(!failOnOther || ++errors > MAX_ERROR_RETRIES) throw error;
          await deps.sleep(1000 * errors, signal);
        }
      }
    }
  };

  const writeMedia = async(message: ExportMessage, job: MediaJob) => {
    const media = message.media!;
    const key = `${job.info.kind}:${job.info.id}`;
    if(written.has(key)) {
      media.path = written.get(key);
      return;
    }

    if(job.size !== undefined && job.size > deps.maxMediaBytes) {
      media.skipped = 'too_big';
      ++state.mediaSkipped;
      return;
    }

    try {
      const blob = await retrying(() => deps.download(job), false);
      if(blob.size > deps.maxMediaBytes) {
        media.skipped = 'too_big';
        ++state.mediaSkipped;
        return;
      }

      const path = nameFor(job.info);
      report('media', {file: path});
      await zip.addFile(path, streamChunks(blob.stream(), signal), {size: blob.size});
      media.path = path;
      written.set(key, path);
      ++state.media;
    } catch(error) {
      if(signal.aborted || (error as Error)?.name === 'AbortError') throw abortError();
      media.skipped = 'failed';
      ++state.mediaSkipped;
    }
  };

  let cursor: number | undefined;
  while(true) {
    report('fetching');
    const page = await retrying(() => deps.fetchPage(cursor, pageSize), true);
    if(page.total !== undefined) state.total = page.total;

    const messages: ExportMessage[] = [];
    for(const item of page.items) {
      const prepared = await deps.prepare(item);
      if(!prepared || seen.has(prepared.message.id)) continue;
      seen.add(prepared.message.id);
      if(prepared.media && prepared.message.media) await writeMedia(prepared.message, prepared.media);
      messages.push(prepared.message);
      ++state.messages;
      report('fetching');
    }

    await spool.append(messages);
    if(page.done || !page.items.length || page.cursor === undefined || page.cursor === cursor) break;
    cursor = page.cursor;
    if(deps.pageDelayMs) await deps.sleep(deps.pageDelayMs, signal);
  }

  report('writing', {file: 'index.html'});
  const renderer = new HtmlRenderer(deps.html);
  const encoder = new TextEncoder();
  async function* htmlChunks() {
    yield encoder.encode(renderer.header());
    for await (const page of spool.pagesReversed()) {
      if(signal.aborted) throw abortError();
      let html = '';
      for(let i = page.length - 1; i >= 0; --i) html += renderer.message(page[i]);
      if(html) yield encoder.encode(html);
    }
    yield encoder.encode(renderer.footer());
  }

  await zip.addFile('index.html', htmlChunks(), {deflate: true, mtime: new Date(deps.html.exportedAt * 1000)});
  await zip.finish();
  report('done');
  return {messages: state.messages, media: state.media, mediaSkipped: state.mediaSkipped};
}
