// @vitest-environment jsdom
import {createMediaNamer, sanitizeFileName} from '@lib/chatExport/mediaNames';

describe('sanitizeFileName', () => {
  it('replaces characters Windows refuses', () => {
    expect(sanitizeFileName('a<b>c:d"e/f\\g|h?i*j.txt')).toBe('a_b_c_d_e_f_g_h_i_j.txt');
  });

  it('trims dots and spaces at the ends and drops bidi controls', () => {
    expect(sanitizeFileName('  ..laporan.. ')).toBe('laporan');
    expect(sanitizeFileName('a\u202eb')).toBe('ab');
  });
});

describe('createMediaNamer', () => {
  it('puts every file under media/', () => {
    const name = createMediaNamer();
    expect(name({kind: 'photo', id: 1})).toBe('media/photo_1.jpg');
  });

  it('keeps the original name and extension of a document', () => {
    const name = createMediaNamer();
    expect(name({kind: 'file', id: 5, name: 'Laporan Q3.PDF'})).toBe('media/Laporan Q3.pdf');
  });

  it('takes the extension from the mime type when the name has none', () => {
    const name = createMediaNamer();
    expect(name({kind: 'file', id: 5, name: 'catatan', mime: 'text/plain'})).toBe('media/catatan.txt');
    expect(name({kind: 'voice', id: 6})).toBe('media/voice_6.ogg');
  });

  it('numbers a repeated name, ignoring case', () => {
    const name = createMediaNamer();
    expect(name({kind: 'file', id: 1, name: 'a.zip'})).toBe('media/a.zip');
    expect(name({kind: 'file', id: 2, name: 'A.ZIP'})).toBe('media/A (1).zip');
    expect(name({kind: 'file', id: 3, name: 'a.zip'})).toBe('media/a (2).zip');
  });

  it('avoids reserved device names and empty names', () => {
    const name = createMediaNamer();
    expect(name({kind: 'file', id: 1, name: 'CON.txt'})).toBe('media/_CON.txt');
    expect(name({kind: 'file', id: 2, name: '...'})).toBe('media/file_2');
  });

  it('shortens a very long name without cutting a character in half', () => {
    const name = createMediaNamer();
    const result = name({kind: 'file', id: 1, name: `${'😀'.repeat(200)}.pdf`});
    expect(Array.from(result.slice('media/'.length, -'.pdf'.length))).toHaveLength(80);
  });
});
