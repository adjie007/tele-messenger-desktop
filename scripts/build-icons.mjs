// Builds every logo/icon asset from the SVG masters in branding/.
//   node scripts/build-icons.mjs
// Output: branding/generated/{desktop,web,logos}, then src-tauri/icons is refreshed from desktop/.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';
import zlib from 'node:zlib';
import opentype from 'opentype.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const brand = path.join(root, 'branding');
const gen = path.join(brand, 'generated');
const tauriIcons = path.join(root, 'src-tauri', 'icons');
const require = createRequire(import.meta.url);

const read = (f) => fs.readFileSync(path.join(brand, f));
const MASTER = read('tele-messenger-icon.svg');
const ROUND = read('tele-messenger-icon-round.svg');
const SMALL = read('tele-messenger-icon-small.svg');
const MONO = read('tele-messenger-mono.svg').toString();
const TEAL = '#0F766E';
const INK = '#0F2E2B';

const mkdir = (p) => fs.mkdirSync(p, {recursive: true});
for(const d of ['desktop', 'web', 'logos', 'installer']) {
  fs.rmSync(path.join(gen, d), {recursive: true, force: true});
  mkdir(path.join(gen, d));
}
const out = (...p) => path.join(gen, ...p);

const render = (svg, size, opts = {}) => sharp(svg, {density: 384})
.resize(size, opts.height || size, {fit: 'contain', background: {r: 0, g: 0, b: 0, alpha: 0}})
.png().toBuffer();
// Below 40 px the simplified variant is used: the T inside the bubble is unreadable otherwise.
const icon = (size) => render(size <= 32 ? SMALL : MASTER, size);
const mono = (color) => Buffer.from(MONO.replace('#000000', color));

const write = (file, buf) => {fs.writeFileSync(file, buf); return buf;};

// ---------- desktop ----------
const icoSizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const icoPngs = await Promise.all(icoSizes.map(icon));
write(out('desktop', 'icon.ico'), await pngToIco(icoPngs));
write(out('desktop', 'icon.png'), await icon(512));
write(out('desktop', '32x32.png'), await icon(32));
write(out('desktop', '128x128.png'), await icon(128));
write(out('desktop', '128x128@2x.png'), await icon(256));
write(out('desktop', 'tray.png'), await icon(32));
write(out('desktop', 'notification.png'), await icon(96));
// the tray icon while chats wait to be read
const dot = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="23" cy="9" r="8" fill="#E53935" stroke="#FFFFFF" stroke-width="2"/></svg>');
write(out('desktop', 'tray-unread.png'), await sharp(await icon(32)).composite([{input: dot}]).png().toBuffer());
write(out('desktop', 'tray-mono-light.png'), await render(mono('#FFFFFF'), 32));
write(out('desktop', 'tray-mono-dark.png'), await render(mono('#000000'), 32));

// ---------- logos (wordmark, splash) ----------
// opentype.js cannot read WOFF: unpack it to a plain sfnt (each table is zlib-compressed when compLength < origLength).
function woffToSfnt(woff) {
  const flavor = woff.readUInt32BE(4), n = woff.readUInt16BE(12);
  const tables = [];
  for(let i = 0; i < n; i++) {
    const o = 44 + i * 20, off = woff.readUInt32BE(o + 4), comp = woff.readUInt32BE(o + 8), orig = woff.readUInt32BE(o + 12);
    const raw = woff.subarray(off, off + comp);
    tables.push({tag: woff.subarray(o, o + 4), checksum: woff.readUInt32BE(o + 16), data: comp < orig ? zlib.inflateSync(raw) : raw});
  }
  const pow = 2 ** Math.floor(Math.log2(n));
  const head = Buffer.alloc(12 + n * 16);
  head.writeUInt32BE(flavor, 0); head.writeUInt16BE(n, 4); head.writeUInt16BE(pow * 16, 6);
  head.writeUInt16BE(Math.log2(pow), 8); head.writeUInt16BE(n * 16 - pow * 16, 10);
  let offset = head.length; const parts = [head];
  tables.forEach((t, i) => {
    const r = 12 + i * 16; t.tag.copy(head, r); head.writeUInt32BE(t.checksum, r + 4);
    head.writeUInt32BE(offset, r + 8); head.writeUInt32BE(t.data.length, r + 12);
    const pad = (4 - (t.data.length % 4)) % 4; parts.push(t.data, Buffer.alloc(pad)); offset += t.data.length + pad;
  });
  return Buffer.concat(parts);
}
const sfnt = woffToSfnt(fs.readFileSync(require.resolve('@fontsource/inter/files/inter-latin-700-normal.woff')));
const font = opentype.parse(sfnt.buffer.slice(sfnt.byteOffset, sfnt.byteOffset + sfnt.length));
const textPath = (text, size, x, y, fill) => {
  const p = font.getPath(text, x, y, size);
  return `<path d="${p.toPathData(2)}" fill="${fill}"/>`;
};
const inner = (svgBuf) => svgBuf.toString().replace(/<\?xml[^>]*>/, '').replace(/<svg[^>]*>/, '').replace('</svg>', '');
const iconGroup = (svg, x, y, size) => `<g transform="translate(${x} ${y}) scale(${size / 108})">${inner(svg)}</g>`;

function wordmark(fill) {
  const h = 108, size = 56, text = 'Tele Messenger';
  const w = Math.ceil(font.getAdvanceWidth(text, size));
  const total = h + 28 + w;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${h}" width="${total * 2}" height="${h * 2}">${iconGroup(MASTER, 0, 0, h)}${textPath(text, size, h + 28, h / 2 + size * 0.36, fill)}</svg>`;
}
function splash(fill) {
  const size = 40, text = 'Tele Messenger', w = Math.ceil(font.getAdvanceWidth(text, size));
  const W = Math.max(w, 160) + 40, H = 160 + 24 + size + 16;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 2}" height="${H * 2}">${iconGroup(MASTER, (W - 160) / 2, 0, 160)}${textPath(text, size, (W - w) / 2, 160 + 24 + size * 0.8, fill)}</svg>`;
}
for(const [name, svg] of [['wordmark-light', wordmark(INK)], ['wordmark-dark', wordmark('#FFFFFF')], ['splash-light', splash(INK)], ['splash-dark', splash('#FFFFFF')]]) {
  write(out('logos', name + '.svg'), Buffer.from(svg));
  write(out('logos', name + '.png'), await sharp(Buffer.from(svg), {density: 192}).png().toBuffer());
}

// ---------- installer (NSIS wants BMP) ----------
async function bmp(file, w, h, svgOrBuf, bg) {
  const {data, info} = await sharp({create: {width: w, height: h, channels: 3, background: bg}})
  .composite([{input: svgOrBuf}]).removeAlpha().raw().toBuffer({resolveWithObject: true});
  const row = Math.ceil((w * 3) / 4) * 4, size = row * h;
  const buf = Buffer.alloc(54 + size);
  buf.write('BM'); buf.writeUInt32LE(54 + size, 2); buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14); buf.writeInt32LE(w, 18); buf.writeInt32LE(h, 22);
  buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(size, 34);
  for(let y = 0; y < h; y++) for(let x = 0; x < w; x++) {
    const s = (y * info.width + x) * 3, d = 54 + (h - 1 - y) * row + x * 3;
    buf[d] = data[s + 2]; buf[d + 1] = data[s + 1]; buf[d + 2] = data[s];
  }
  write(file, buf);
}
const white = {r: 255, g: 255, b: 255};
await bmp(out('installer', 'header.bmp'), 150, 57, await render(MASTER, 45), white);
const sideBg = {r: 15, g: 118, b: 110};
const sideSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="164" height="314"><g transform="translate(26 70)">${iconGroup(MASTER, 0, 0, 112)}</g>${textPath('Tele', 24, 30, 220, '#FFFFFF')}${textPath('Messenger', 24, 30, 250, '#FFFFFF')}</svg>`;
await bmp(out('installer', 'sidebar.bmp'), 164, 314, await sharp(Buffer.from(sideSvg)).png().toBuffer(), sideBg);

// ---------- web (overrides for tweb/public/assets/img, applied by stage-web.mjs) ----------
const pub = path.join(root, 'tweb', 'public', 'assets', 'img');
const roundPng = (size) => render(ROUND, size);
const withDot = async (size) => {
  const base = await icon(size), r = Math.round(size * 0.22), c = size - r;
  const dot = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${c}" cy="${r}" r="${r}" fill="#EF4444" stroke="#fff" stroke-width="${Math.max(1, size / 24)}"/></svg>`);
  return sharp(base).composite([{input: dot}]).png().toBuffer();
};
const sized = [
  [/^android-chrome-(\d+)x\1\.png$/, (m) => icon(+m[1])],
  [/^favicon-(\d+)x\1\.png$/, (m) => icon(+m[1])],
  [/^mstile-(\d+)x\1\.png$/, (m) => icon(+m[1])],
  [/^icon_square_(\d+)\.png$/, (m) => icon(+m[1])],
  [/^apple-touch-icon(-precomposed)?\.png$/, () => icon(180)],
  [/^logo_512\.png$/, () => icon(512)],
  [/^logo_filled_rounded\.png$/, async () => {
    const m = await sharp(path.join(pub, 'logo_filled_rounded.png')).metadata();
    return icon(m.width);
  }]
];
const done = [];
for(const f of fs.readdirSync(pub)) {
  for(const [re, fn] of sized) {
    const m = f.match(re);
    if(m) {write(out('web', f), await fn(m)); done.push(f);}
  }
}
// non-square windows tile
write(out('web', 'mstile-310x150.png'), await sharp({create: {width: 310, height: 150, channels: 4, background: TEAL}})
.composite([{input: await icon(110), gravity: 'center'}]).png().toBuffer());
write(out('web', 'favicon.ico'), await pngToIco(await Promise.all([16, 24, 32, 48, 64].map(icon))));
write(out('web', 'favicon_unread.ico'), await pngToIco(await Promise.all([16, 32, 48].map(withDot))));
write(out('web', 'logo.svg'), Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 108 108">${inner(ROUND)}</svg>`));
write(out('web', 'logo_filled.svg'), Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 108 108">${inner(MASTER)}</svg>`));
// Painted in the centre of the login QR code: the icon on a white pad keeps the code scannable.
write(out('web', 'logo_padded.svg'), Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" fill="#fff"/><g transform="translate(26 26) scale(1)">${inner(MASTER)}</g></svg>`));
// Notification badge: used as a mask, so the shape is what matters.
write(out('web', 'logo_plain.svg'), Buffer.from(MONO.replace('#000000', '#000000').replace(/width="512" height="512"/, 'width="31" height="26"')));
write(out('web', 'safari-pinned-tab.svg'), Buffer.from(MONO));

// ---------- refresh src-tauri/icons ----------
mkdir(tauriIcons);
for(const f of ['icon.ico', 'icon.png', '32x32.png', '128x128.png', '128x128@2x.png', 'tray.png', 'tray-unread.png', 'notification.png']) {
  fs.copyFileSync(out('desktop', f), path.join(tauriIcons, f));
}

const count = (d) => fs.readdirSync(d, {withFileTypes: true}).reduce((n, e) => n + (e.isDirectory() ? count(path.join(d, e.name)) : 1), 0);
console.log(`generated ${count(gen)} files; web overrides: ${fs.readdirSync(out('web')).length} (${done.length} matched tweb names)`);
