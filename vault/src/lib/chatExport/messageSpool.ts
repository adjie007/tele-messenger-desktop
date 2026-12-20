import type {ExportMessage} from './exportModel';

/** Pages come newest first but the page reads oldest first, so the text of the messages waits here, off the heap, until the end. */
export type MessageSpool = {
  append(page: ExportMessage[]): Promise<void>,
  /** The pages in the reverse order they were appended. */
  pagesReversed(): AsyncIterable<ExportMessage[]>,
  dispose(): Promise<void>
};

export class MemorySpool implements MessageSpool {
  private pages: ExportMessage[][] = [];

  public async append(page: ExportMessage[]) {
    this.pages.push(page);
  }

  public async* pagesReversed() {
    for(let i = this.pages.length - 1; i >= 0; --i) yield this.pages[i];
  }

  public async dispose() {
    this.pages = [];
  }
}

/** One file in the browser's private file system holds the pages as JSON lines; only the offsets stay in memory. */
export class FileSpool implements MessageSpool {
  private ranges: [number, number][] = [];
  private length = 0;

  private constructor(private handle: FileSystemFileHandle, private root: FileSystemDirectoryHandle, private name: string) {}

  public static async create() {
    const root = await navigator.storage.getDirectory();
    const name = `chat-export-${Date.now()}-${Math.random().toString(36).slice(2)}.jsonl`;
    const handle = await root.getFileHandle(name, {create: true});
    return new FileSpool(handle, root, name);
  }

  public async append(page: ExportMessage[]) {
    const bytes = new TextEncoder().encode(JSON.stringify(page));
    const writable = await this.handle.createWritable({keepExistingData: true});
    await writable.seek(this.length);
    await writable.write(bytes);
    await writable.close();
    this.ranges.push([this.length, this.length + bytes.length]);
    this.length += bytes.length;
  }

  public async* pagesReversed() {
    const file = await this.handle.getFile();
    for(let i = this.ranges.length - 1; i >= 0; --i) {
      const [from, to] = this.ranges[i];
      yield JSON.parse(await file.slice(from, to).text()) as ExportMessage[];
    }
  }

  public async dispose() {
    this.ranges = [];
    await this.root.removeEntry(this.name).catch(() => {});
  }
}

export async function createSpool(): Promise<MessageSpool> {
  try {
    return await FileSpool.create();
  } catch{
    return new MemorySpool();
  }
}
