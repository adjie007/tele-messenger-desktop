// @vitest-environment jsdom
import {unzipSync, strFromU8} from 'fflate';
import {runExport, floodSeconds, type ExportProgress, type MediaJob, type Prepared, type RunnerDeps} from '@lib/chatExport/exportRunner';
import {MemorySpool} from '@lib/chatExport/messageSpool';
import {ZipWriter} from '@lib/chatExport/zipWriter';
import type {ExportMessage} from '@lib/chatExport/exportModel';

const T0 = Date.UTC(2026, 11, 20, 10, 0, 0) / 1000;

type Raw = {id: number, text: string, media?: {id: number, size: number, name?: string}};

function blobOf(bytes: Uint8Array) {
  return {size: bytes.length, stream: () => new ReadableStream<Uint8Array>({start(controller) {
    controller.enqueue(bytes);
    controller.close();
  }})};
}

function setup(raw: Raw[], overrides: Partial<RunnerDeps<Raw>> = {}) {
  const out: Uint8Array[] = [];
  const zip = new ZipWriter({write: (chunk) => void out.push(chunk)});
  const progress: ExportProgress[] = [];
  const controller = new AbortController();
  // newest first, as the history comes
  const sorted = [...raw].sort((a, b) => b.id - a.id);
  const requests: (number | undefined)[] = [];
  const deps: RunnerDeps<Raw> = {
    fetchPage: async(cursor, limit) => {
      requests.push(cursor);
      const rest = sorted.filter((m) => cursor === undefined || m.id < cursor);
      const items = rest.slice(0, limit);
      return {items, cursor: items.length ? items[items.length - 1].id : undefined, done: rest.length <= limit, total: raw.length};
    },
    prepare: async(item): Promise<Prepared> => {
      const message: ExportMessage = {id: item.id, date: T0 + item.id, from: 'Budi', text: item.text, entities: []};
      if(!item.media) return {message};
      message.media = {kind: 'file', name: item.media.name, size: item.media.size};
      const job: MediaJob = {request: item.media.id, info: {kind: 'file', id: item.media.id, name: item.media.name}, size: item.media.size};
      return {message, media: job};
    },
    download: async(job) => blobOf(new Uint8Array(4).fill(job.request as number)),
    zip,
    spool: new MemorySpool(),
    html: {title: 'Tes', utcOffsetMinutes: 0, exportedAt: T0},
    signal: controller.signal,
    onProgress: (p) => void progress.push(p),
    sleep: async() => {},
    maxMediaBytes: 1000,
    pageSize: 2,
    ...overrides
  };
  const unzip = () => unzipSync(new Uint8Array(out.reduce<number[]>((all, c) => (all.push(...c), all), [])));
  return {deps, controller, progress, requests, unzip};
}

const chat: Raw[] = [
  {id: 1, text: 'pertama'},
  {id: 2, text: 'foto', media: {id: 9, size: 4, name: 'a.pdf'}},
  {id: 3, text: 'ketiga'},
  {id: 4, text: 'keempat'},
  {id: 5, text: 'kelima'}
];

describe('floodSeconds', () => {
  it('reads FLOOD_WAIT errors only', () => {
    expect(floodSeconds({type: 'FLOOD_WAIT_12'})).toBe(12);
    expect(floodSeconds({type: 'FLOOD_PREMIUM_WAIT_3'})).toBe(0);
    expect(floodSeconds(new Error('x'))).toBe(0);
    expect(floodSeconds(undefined)).toBe(0);
  });
});

describe('runExport', () => {
  it('pages through the history and writes the messages oldest first', async() => {
    const {deps, unzip, requests} = setup(chat);
    const summary = await runExport(deps);
    expect(summary).toEqual({messages: 5, media: 1, mediaSkipped: 0});
    expect(requests).toEqual([undefined, 4, 2]);

    const html = strFromU8(unzip()['index.html']);
    const order = ['pertama', 'foto', 'ketiga', 'keempat', 'kelima'].map((t) => html.indexOf(t));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((i) => i > 0)).toBe(true);
    expect(html).toContain('href="media/a.pdf"');
    expect(html).toContain('5 pesan');
  });

  it('writes the media into the archive', async() => {
    const {deps, unzip} = setup(chat);
    await runExport(deps);
    expect([...unzip()['media/a.pdf']]).toEqual([9, 9, 9, 9]);
  });

  it('downloads a file used by two messages once', async() => {
    const shared: Raw[] = [{id: 1, text: 'a', media: {id: 3, size: 4, name: 'x.bin'}}, {id: 2, text: 'b', media: {id: 3, size: 4, name: 'x.bin'}}];
    const {deps, unzip} = setup(shared);
    const spy = vi.spyOn(deps, 'download');
    const summary = await runExport(deps);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(summary.media).toBe(1);
    expect(Object.keys(unzip()).filter((n) => n.startsWith('media/'))).toEqual(['media/x.bin']);
    expect(strFromU8(unzip()['index.html']).match(/href="media\/x\.bin"/g)).toHaveLength(2);
  });

  it('skips a file above the size limit without downloading it', async() => {
    const {deps, unzip} = setup([{id: 1, text: 'a', media: {id: 3, size: 5000, name: 'besar.iso'}}]);
    const spy = vi.spyOn(deps, 'download');
    const summary = await runExport(deps);
    expect(spy).not.toHaveBeenCalled();
    expect(summary).toEqual({messages: 1, media: 0, mediaSkipped: 1});
    expect(strFromU8(unzip()['index.html'])).toContain('terlalu besar');
  });

  it('carries on when one download fails', async() => {
    const {deps, unzip} = setup(chat, {download: async() => {throw new Error('boom');}});
    const summary = await runExport(deps);
    expect(summary).toEqual({messages: 5, media: 0, mediaSkipped: 1});
    expect(strFromU8(unzip()['index.html'])).toContain('gagal diunduh');
  });

  it('waits out FLOOD_WAIT on a page and on a download, and says so', async() => {
    const slept: number[] = [];
    const {deps, progress, unzip} = setup(chat);
    const page = deps.fetchPage;
    let pageFails = 1;
    deps.fetchPage = async(cursor, limit) => {
      if(pageFails-- > 0) throw {type: 'FLOOD_WAIT_7', code: 420};
      return page(cursor, limit);
    };
    let downloadFails = 1;
    const download = deps.download;
    deps.download = async(job) => {
      if(downloadFails-- > 0) throw {type: 'FLOOD_WAIT_3', code: 420};
      return download(job);
    };
    deps.sleep = async(ms) => void slept.push(ms);

    const summary = await runExport(deps);
    expect(summary.messages).toBe(5);
    expect(summary.media).toBe(1);
    expect(slept).toEqual([8000, 4000]);
    expect(progress.filter((p) => p.phase === 'waiting').map((p) => p.waitSeconds)).toEqual([7, 3]);
    expect(unzip()['media/a.pdf']).toBeDefined();
  });

  it('retries a failing page a few times, then gives up', async() => {
    const {deps} = setup(chat, {fetchPage: async() => {throw new Error('offline');}});
    await expect(runExport(deps)).rejects.toThrow('offline');
  });

  it('stops when cancelled and writes no archive trailer', async() => {
    const {deps, controller} = setup(chat);
    let pages = 0;
    const fetchPage = deps.fetchPage;
    deps.fetchPage = async(cursor, limit) => {
      if(++pages === 2) controller.abort();
      return fetchPage(cursor, limit);
    };
    const finish = vi.spyOn(deps.zip, 'finish');
    await expect(runExport(deps)).rejects.toMatchObject({name: 'AbortError'});
    expect(finish).not.toHaveBeenCalled();
  });

  it('cancels a wait for a rate limit at once', async() => {
    const {deps, controller} = setup(chat);
    deps.fetchPage = async() => {throw {type: 'FLOOD_WAIT_30'};};
    deps.sleep = (_, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(Object.assign(new Error('x'), {name: 'AbortError'})));
    });
    const run = runExport(deps);
    controller.abort();
    await expect(run).rejects.toMatchObject({name: 'AbortError'});
  });

  it('reports progress with the total and ends with done', async() => {
    const {deps, progress} = setup(chat);
    await runExport(deps);
    expect(progress.some((p) => p.total === 5 && p.messages === 3)).toBe(true);
    expect(progress[progress.length - 1]).toMatchObject({phase: 'done', messages: 5});
  });

  it('handles an empty chat', async() => {
    const {deps, unzip} = setup([]);
    const summary = await runExport(deps);
    expect(summary.messages).toBe(0);
    expect(strFromU8(unzip()['index.html'])).toContain('0 pesan');
  });
});
