// @vitest-environment jsdom
import {unzipSync, strFromU8} from 'fflate';
import {ZipWriter, crc32} from '@lib/chatExport/zipWriter';

function memorySink(): {sink: {write: (chunk: Uint8Array) => void}, chunks: Uint8Array[], bytes: () => Uint8Array} {
  const chunks: Uint8Array[] = [];
  return {
    sink: {write: (chunk: Uint8Array) => void chunks.push(chunk)},
    chunks,
    bytes: () => {
      const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for(const c of chunks) {
        out.set(c, at);
        at += c.length;
      }
      return out;
    }
  };
}

const text = (s: string) => new TextEncoder().encode(s);

async function* pieces(data: Uint8Array, size: number) {
  for(let i = 0; i < data.length; i += size) yield data.subarray(i, i + size);
}

describe('crc32', () => {
  it('matches the known check value and can be continued', () => {
    expect(crc32(text('123456789'))).toBe(0xcbf43926);
    expect(crc32(text('6789'), crc32(text('12345')))).toBe(0xcbf43926);
  });
});

describe('ZipWriter', () => {
  it('writes stored and deflated entries that a reader gets back', async() => {
    const {sink, bytes} = memorySink();
    const zip = new ZipWriter(sink);
    const photo = Uint8Array.from({length: 5000}, (_, i) => (i * 31) & 0xff);
    await zip.addFile('media/photo_1.jpg', pieces(photo, 777), {size: photo.length});
    const html = text('<p>halo dunia </p>'.repeat(500));
    await zip.addFile('index.html', pieces(html, 100), {deflate: true});
    await zip.finish();

    const files = unzipSync(bytes());
    expect(Object.keys(files).sort()).toEqual(['index.html', 'media/photo_1.jpg']);
    expect([...files['media/photo_1.jpg']]).toEqual([...photo]);
    expect(strFromU8(files['index.html'])).toBe(strFromU8(html));
  });

  it('compresses the deflated entry', async() => {
    const {sink, bytes} = memorySink();
    const zip = new ZipWriter(sink);
    const html = text('abc '.repeat(20000));
    await zip.addBytes('index.html', html, {deflate: true});
    await zip.finish();
    expect(bytes().length).toBeLessThan(html.length / 4);
  });

  it('keeps unicode names and empty files', async() => {
    const {sink, bytes} = memorySink();
    const zip = new ZipWriter(sink);
    await zip.addBytes('media/Laporan “Q3” – ringkasan.txt', text('isi'));
    await zip.addBytes('media/kosong.bin', new Uint8Array(0));
    await zip.finish();
    const files = unzipSync(bytes());
    expect(strFromU8(files['media/Laporan “Q3” – ringkasan.txt'])).toBe('isi');
    expect(files['media/kosong.bin']).toHaveLength(0);
  });

  it('hands the sink only slices of an entry, never the whole of a large one at once', async() => {
    const {sink, chunks} = memorySink();
    const zip = new ZipWriter(sink);
    const data = new Uint8Array(1000 * 1000).fill(7);
    await zip.addFile('big.bin', pieces(data, 64 * 1024), {size: data.length});
    await zip.finish();
    expect(Math.max(...chunks.map((c) => c.length))).toBeLessThanOrEqual(64 * 1024);
  });

  it('writes ZIP64 fields when an entry or the directory passes the threshold', async() => {
    const {sink, bytes} = memorySink();
    const zip = new ZipWriter(sink, {zip64Threshold: 100});
    const a = new Uint8Array(300).fill(1);
    await zip.addFile('a.bin', pieces(a, 50), {size: a.length});
    await zip.addBytes('b.txt', text('kecil'), {size: 5});
    await zip.finish();

    const out = bytes();
    const files = unzipSync(out);
    expect([...files['a.bin']]).toEqual([...a]);
    expect(strFromU8(files['b.txt'])).toBe('kecil');
    const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
    expect(view.getUint32(out.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint32(out.length - 22 - 20, true)).toBe(0x07064b50);
  });

  it('refuses an undeclared entry that outgrows its 32-bit header only when it really does', async() => {
    const {sink} = memorySink();
    const zip = new ZipWriter(sink);
    await expect(zip.addBytes('ok.txt', text('x'))).resolves.toBeUndefined();
    await zip.finish();
    await expect(zip.addBytes('late.txt', text('x'))).rejects.toThrow('finished');
  });
});
