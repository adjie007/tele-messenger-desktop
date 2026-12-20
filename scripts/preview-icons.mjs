// Contact sheet of the generated branding on light and dark backgrounds, as branding/generated/preview.png
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gen = path.join(root, 'branding', 'generated');
const uri = (f) => 'data:image/' + (f.endsWith('.svg') ? 'svg+xml' : 'png') + ';base64,' + fs.readFileSync(path.join(gen, f)).toString('base64');
const W = 1200, H = 760;
let body = '';
const panel = (x, y, w, h, bg, label, fg) => {
  body += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${bg}"/><text x="${x + 12}" y="${y + 22}" font-family="Segoe UI, Arial" font-size="14" fill="${fg}">${label}</text>`;
};
const img = (f, x, y, w, h = w) => {body += `<image href="${uri(f)}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;};

// Real-size icon rows (shown at 1:1 and magnified 4x, so the pixels can be judged).
for(const [i, [bg, fg, label]] of [['#F3F4F6', '#111', 'Taskbar / tema terang'], ['#1F2937', '#eee', 'Taskbar / tema gelap']].entries()) {
  const y = 10 + i * 200;
  panel(10, y, 580, 190, bg, label + ' (ukuran asli, lalu 4x)', fg);
  let x = 30;
  for(const s of [16, 24, 32, 48]) {
    const f = s <= 32 ? 'desktop/tray.png' : 'desktop/icon.png';
    img(f, x, y + 40, s); img(f, x, y + 90, s * 4); x += s * 4 + 40;
    if(s === 16) x -= 0;
  }
}
// tray mono
panel(10, 420, 280, 110, '#1F2937', 'Mono putih (cadangan)', '#eee'); img('desktop/tray-mono-light.png', 40, 460, 48); img('desktop/tray-mono-light.png', 120, 460, 24); img('desktop/tray-mono-light.png', 180, 460, 16);
panel(310, 420, 280, 110, '#F3F4F6', 'Mono hitam (cadangan)', '#111'); img('desktop/tray-mono-dark.png', 340, 460, 48); img('desktop/tray-mono-dark.png', 420, 460, 24); img('desktop/tray-mono-dark.png', 480, 460, 16);
// large + web
panel(10, 540, 280, 210, '#FFFFFF', 'Ikon utama 256 px', '#111'); img('desktop/icon.png', 60, 570, 170);
panel(310, 540, 280, 210, '#FFFFFF', 'Favicon dengan titik unread', '#111'); img('web/favicon-32x32.png', 340, 590, 32); img('web/favicon-194x194.png', 400, 580, 64); img('web/android-chrome-192x192.png', 480, 570, 100);
// logos
panel(610, 10, 580, 180, '#FFFFFF', 'Wordmark (terang)', '#111'); img('logos/wordmark-light.png', 630, 50, 400, 400 * 216 / 700 | 0);
panel(610, 200, 580, 180, '#111827', 'Wordmark (gelap)', '#eee'); img('logos/wordmark-dark.png', 630, 240, 400, 400 * 216 / 700 | 0);
panel(610, 390, 280, 360, '#FFFFFF', 'Layar muat', '#111'); img('logos/splash-light.png', 630, 430, 240, 240 * 0.95 | 0);
panel(910, 390, 280, 360, '#111827', 'Layar muat (gelap)', '#eee'); img('logos/splash-dark.png', 930, 430, 240, 240 * 0.95 | 0);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#E5E7EB"/>${body}</svg>`;
await sharp(Buffer.from(svg)).png().toFile(path.join(gen, 'preview.png'));
console.log('preview written');
