// @vitest-environment jsdom
import {HtmlRenderer, escapeHtml, formatDay, formatSize, formatTime, renderText, safeUrl} from '@lib/chatExport/htmlWriter';
import type {ExportMessage} from '@lib/chatExport/exportModel';

// 2026-12-20 10:00:00 UTC
const T0 = Date.UTC(2026, 11, 20, 10, 0, 0) / 1000;

const base = (overrides: Partial<ExportMessage>): ExportMessage => ({id: 1, date: T0, from: 'Budi', text: '', entities: [], ...overrides});
const renderer = () => new HtmlRenderer({title: 'Grup <Kantor>', utcOffsetMinutes: 420, exportedAt: T0});

describe('escapeHtml', () => {
  it('escapes markup and quotes', () => {
    expect(escapeHtml('<a href="x">&\'</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  });
});

describe('time formatting', () => {
  it('applies the utc offset', () => {
    expect(formatTime(T0, 420)).toBe('17:00');
    expect(formatDay(T0, 420)).toBe('20 Desember 2026');
  });

  it('formats sizes', () => {
    expect(formatSize(500)).toBe('500 B');
    expect(formatSize(1536)).toBe('1.5 KB');
    expect(formatSize(20 * 1024 * 1024)).toBe('20 MB');
  });
});

describe('safeUrl', () => {
  it('allows web, mail, phone and tg links', () => {
    expect(safeUrl('https://a.com/x')).toBe('https://a.com/x');
    expect(safeUrl('mailto:a@b.co')).toBe('mailto:a@b.co');
    expect(safeUrl('tg://resolve?domain=x')).toBe('tg://resolve?domain=x');
  });

  it('refuses script schemes and adds https to a bare domain', () => {
    expect(safeUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeUrl(' JaVaScRiPt:alert(1)')).toBeUndefined();
    expect(safeUrl('data:text/html,x')).toBeUndefined();
    expect(safeUrl('t.me/abc')).toBe('https://t.me/abc');
  });
});

describe('renderText', () => {
  it('escapes plain text and turns newlines into breaks', () => {
    expect(renderText('a <b>\nc', [])).toBe('a &lt;b&gt;<br>c');
  });

  it('wraps formatted ranges', () => {
    expect(renderText('halo dunia', [{type: 'bold', offset: 0, length: 4}])).toBe('<b>halo</b> dunia');
  });

  it('nests overlapping entities without breaking the markup', () => {
    const html = renderText('abcdef', [{type: 'bold', offset: 0, length: 4}, {type: 'italic', offset: 2, length: 4}]);
    expect(html).toBe('<b>ab</b><b><i>cd</i></b><i>ef</i>');
  });

  it('links a text url and refuses a dangerous one', () => {
    expect(renderText('klik', [{type: 'textUrl', offset: 0, length: 4, url: 'https://x.id'}]))
    .toBe('<a href="https://x.id" target="_blank" rel="noopener noreferrer">klik</a>');
    expect(renderText('klik', [{type: 'textUrl', offset: 0, length: 4, url: 'javascript:alert(1)'}])).toBe('klik');
  });

  it('links a plain url by its own text and a mention to t.me', () => {
    expect(renderText('lihat t.me/abc', [{type: 'url', offset: 6, length: 8}])).toContain('href="https://t.me/abc"');
    expect(renderText('@budi', [{type: 'mention', offset: 0, length: 5}])).toContain('href="https://t.me/budi"');
  });

  it('keeps newlines inside pre and ignores entities out of range', () => {
    expect(renderText('a\nb', [{type: 'pre', offset: 0, length: 3}])).toBe('<pre>a\nb</pre>');
    expect(renderText('abc', [{type: 'bold', offset: 10, length: 2}, {type: 'bold', offset: -1, length: 2}])).toBe('abc');
  });

  it('counts offsets in UTF-16 units like Telegram', () => {
    expect(renderText('😀 ok', [{type: 'bold', offset: 3, length: 2}])).toBe('😀 <b>ok</b>');
  });
});

describe('HtmlRenderer', () => {
  it('starts a valid document with the escaped title', () => {
    const html = renderer().header();
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<title>Grup &lt;Kantor&gt;</title>');
  });

  it('renders sender, time, text and an anchor', () => {
    const html = renderer().message(base({id: 7, text: 'Halo'}));
    expect(html).toContain('id="m7"');
    expect(html).toContain('class="from">Budi<');
    expect(html).toContain('>17:00<');
    expect(html).toContain('<div class="text">Halo</div>');
    expect(html).toContain('class="day">20 Desember 2026<');
  });

  it('escapes the sender name', () => {
    expect(renderer().message(base({from: '<img src=x onerror=alert(1)>'}))).not.toContain('<img');
  });

  it('renders reply and forward', () => {
    const html = renderer().message(base({replyTo: {id: 3, from: 'Siti', text: 'oke'}, forwardedFrom: 'Kanal Berita'}));
    expect(html).toContain('href="#m3"');
    expect(html).toContain('Siti');
    expect(html).toContain('Diteruskan dari Kanal Berita');
  });

  it('adds a day divider only when the day changes and groups close messages of one sender', () => {
    const r = renderer();
    r.header();
    const first = r.message(base({id: 1}));
    const second = r.message(base({id: 2, date: T0 + 60}));
    const third = r.message(base({id: 3, date: T0 + 2 * 86400}));
    expect(first).toContain('class="day"');
    expect(second).not.toContain('class="day"');
    expect(second).toContain('msg cont');
    expect(second).not.toContain('class="from"');
    expect(third).toContain('class="day"');
    expect(third).toContain('class="from"');
  });

  it('refers to media files relatively and encodes the path', () => {
    const photo = renderer().message(base({media: {kind: 'photo', path: 'media/foto liburan.jpg'}}));
    expect(photo).toContain('<img class="photo" src="media/foto%20liburan.jpg"');
    expect(photo).toContain('href="media/foto%20liburan.jpg"');

    const voice = renderer().message(base({media: {kind: 'voice', path: 'media/voice_1.ogg', duration: 65}}));
    expect(voice).toContain('<audio src="media/voice_1.ogg" controls');
    expect(voice).toContain('1:05');

    const video = renderer().message(base({media: {kind: 'video', path: 'media/v.mp4'}}));
    expect(video).toContain('<video class="video" src="media/v.mp4" controls');

    const file = renderer().message(base({media: {kind: 'file', name: 'Laporan.pdf', size: 2048, path: 'media/Laporan.pdf'}}));
    expect(file).toContain('<a href="media/Laporan.pdf" download>Laporan.pdf</a>');
    expect(file).toContain('2.0 KB');
  });

  it('says why a file is missing', () => {
    const html = renderer().message(base({media: {kind: 'file', name: 'besar.iso', skipped: 'too_big'}}));
    expect(html).toContain('besar.iso');
    expect(html).toContain('terlalu besar');
  });

  it('renders service messages and counts messages in the footer', () => {
    const r = renderer();
    expect(r.message(base({service: 'Budi bergabung'}))).toContain('class="service"');
    r.message(base({id: 2}));
    expect(r.footer()).toContain('2 pesan');
  });
});
