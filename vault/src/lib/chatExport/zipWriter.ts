import {Deflate} from 'fflate';

export type ByteSink = {write(chunk: Uint8Array): Promise<void> | void};

export type ZipEntryOptions = {
  /** Compress the entry; media is already compressed and is stored. */
  deflate?: boolean,
  /** Size of the data when known up front: it decides if the entry needs ZIP64 fields. */
  size?: number,
  mtime?: Date,
  /** Force ZIP64 fields for an entry whose size is not known up front. */
  zip64?: boolean
};

type CentralEntry = {
  name: Uint8Array,
  crc: number,
  compressed: number,
  size: number,
  offset: number,
  method: number,
  time: number,
  date: number,
  zip64Local: boolean
};

const MAX32 = 0xffffffff;
const MAX16 = 0xffff;
const encoder = new TextEncoder();

let crcTable: Uint32Array;
function table() {
  if(crcTable) return crcTable;
  crcTable = new Uint32Array(256);
  for(let n = 0; n < 256; ++n) {
    let c = n;
    for(let k = 0; k < 8; ++k) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  return crcTable;
}

export function crc32(data: Uint8Array, previous = 0) {
  const t = table();
  let c = ~previous >>> 0;
  for(let i = 0; i < data.length; ++i) c = t[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

function dosDateTime(d: Date) {
  const year = Math.max(1980, d.getFullYear());
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  };
}

function setU64(view: DataView, at: number, value: number) {
  view.setUint32(at, value % 0x100000000, true);
  view.setUint32(at + 4, Math.floor(value / 0x100000000), true);
}

/**
 * Writes a ZIP to a sink as the entries come, never holding a whole entry. Sizes and CRC follow each entry in a data
 * descriptor, so nothing has to be known beforehand. fflate's own Zip has no ZIP64, which a long chat's media outgrows.
 */
export class ZipWriter {
  private entries: CentralEntry[] = [];
  private position = 0;
  private finished = false;

  constructor(private sink: ByteSink, private options: {zip64Threshold?: number} = {}) {}

  private get threshold() {
    return this.options.zip64Threshold ?? MAX32;
  }

  private async emit(chunk: Uint8Array) {
    await this.sink.write(chunk);
    this.position += chunk.length;
  }

  public async addFile(name: string, source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>, options: ZipEntryOptions = {}) {
    if(this.finished) throw new Error('zip already finished');
    const nameBytes = encoder.encode(name);
    const zip64Local = options.zip64 ?? (options.size !== undefined && options.size >= this.threshold);
    const method = options.deflate ? 8 : 0;
    const {time, date} = dosDateTime(options.mtime ?? new Date());
    const offset = this.position;

    const extra = zip64Local ? new Uint8Array(20) : new Uint8Array(0);
    if(zip64Local) {
      const view = new DataView(extra.buffer);
      view.setUint16(0, 1, true);
      view.setUint16(2, 16, true);
    }

    const local = new Uint8Array(30 + nameBytes.length + extra.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, zip64Local ? 45 : 20, true);
    lv.setUint16(6, 0x0808, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    if(zip64Local) {
      lv.setUint32(18, MAX32, true);
      lv.setUint32(22, MAX32, true);
    }
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, extra.length, true);
    local.set(nameBytes, 30);
    local.set(extra, 30 + nameBytes.length);
    await this.emit(local);

    let crc = 0, size = 0, compressed = 0;
    const out: Uint8Array[] = [];
    let deflater: Deflate | undefined;
    if(options.deflate) {
      deflater = new Deflate({level: 6});
      deflater.ondata = (chunk) => void out.push(chunk);
    }

    const flush = async() => {
      for(const chunk of out.splice(0)) {
        compressed += chunk.length;
        await this.emit(chunk);
      }
    };

    for await (const chunk of source) {
      if(!chunk.length) continue;
      crc = crc32(chunk, crc);
      size += chunk.length;
      if(deflater) {
        deflater.push(chunk);
        await flush();
      } else {
        compressed += chunk.length;
        await this.emit(chunk);
      }
    }

    if(deflater) {
      deflater.push(new Uint8Array(0), true);
      await flush();
    }

    if(!zip64Local && (size >= MAX32 || compressed >= MAX32)) {
      throw new Error(`entry ${name} outgrew its 32-bit header; its size was not declared`);
    }

    const descriptor = new Uint8Array(zip64Local ? 24 : 16);
    const dv = new DataView(descriptor.buffer);
    dv.setUint32(0, 0x08074b50, true);
    dv.setUint32(4, crc, true);
    if(zip64Local) {
      setU64(dv, 8, compressed);
      setU64(dv, 16, size);
    } else {
      dv.setUint32(8, compressed, true);
      dv.setUint32(12, size, true);
    }
    await this.emit(descriptor);

    this.entries.push({name: nameBytes, crc, compressed, size, offset, method, time, date, zip64Local});
  }

  public addBytes(name: string, data: Uint8Array, options: ZipEntryOptions = {}) {
    return this.addFile(name, [data], {size: data.length, ...options});
  }

  public async finish() {
    if(this.finished) return;
    this.finished = true;

    const cdStart = this.position;
    for(const e of this.entries) {
      const big = [e.size >= this.threshold, e.compressed >= this.threshold, e.offset >= this.threshold];
      const fields = [e.size, e.compressed, e.offset].filter((_, i) => big[i]);
      const extraLength = fields.length ? 4 + fields.length * 8 : 0;
      const record = new Uint8Array(46 + e.name.length + extraLength);
      const v = new DataView(record.buffer);
      const needs64 = fields.length > 0 || e.zip64Local;
      v.setUint32(0, 0x02014b50, true);
      v.setUint16(4, needs64 ? 45 : 20, true);
      v.setUint16(6, needs64 ? 45 : 20, true);
      v.setUint16(8, 0x0808, true);
      v.setUint16(10, e.method, true);
      v.setUint16(12, e.time, true);
      v.setUint16(14, e.date, true);
      v.setUint32(16, e.crc, true);
      v.setUint32(20, big[1] ? MAX32 : e.compressed, true);
      v.setUint32(24, big[0] ? MAX32 : e.size, true);
      v.setUint16(28, e.name.length, true);
      v.setUint16(30, extraLength, true);
      v.setUint32(42, big[2] ? MAX32 : e.offset, true);
      record.set(e.name, 46);
      if(extraLength) {
        let at = 46 + e.name.length;
        v.setUint16(at, 1, true);
        v.setUint16(at + 2, fields.length * 8, true);
        at += 4;
        for(const value of fields) {
          setU64(v, at, value);
          at += 8;
        }
      }
      await this.emit(record);
    }

    const cdSize = this.position - cdStart;
    const count = this.entries.length;
    const zip64 = count >= MAX16 || cdStart >= this.threshold || cdSize >= this.threshold;
    if(zip64) {
      const eocd64Offset = this.position;
      const record = new Uint8Array(56 + 20);
      const v = new DataView(record.buffer);
      v.setUint32(0, 0x06064b50, true);
      setU64(v, 4, 44);
      v.setUint16(12, 45, true);
      v.setUint16(14, 45, true);
      setU64(v, 24, count);
      setU64(v, 32, count);
      setU64(v, 40, cdSize);
      setU64(v, 48, cdStart);
      v.setUint32(56, 0x07064b50, true);
      setU64(v, 64, eocd64Offset);
      v.setUint32(72, 1, true);
      await this.emit(record);
    }

    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, zip64 ? MAX16 : count, true);
    ev.setUint16(10, zip64 ? MAX16 : count, true);
    ev.setUint32(12, zip64 ? MAX32 : cdSize, true);
    ev.setUint32(16, zip64 ? MAX32 : cdStart, true);
    await this.emit(end);
  }
}
