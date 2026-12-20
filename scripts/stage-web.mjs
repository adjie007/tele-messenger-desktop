// Merges tweb's build output (tweb/dist) with the static files tweb keeps in tweb/public
// (assets/, changelogs/, manifests, embed pages...). tweb builds with copyPublicDir:false and
// its own build.js merges them the same way before deploying; we reuse its keepAsset() rule.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tweb = path.join(root, 'tweb');
const dist = path.join(tweb, 'dist');
const pub = path.join(tweb, 'public');
const out = path.join(root, 'web-dist');
const keepAsset = createRequire(import.meta.url)(path.join(tweb, 'keepAsset.js'));

if(!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('tweb/dist/index.html not found: run "pnpm build:web" first');
  process.exit(1);
}

fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});

for(const entry of fs.readdirSync(pub, {withFileTypes: true})) {
  const keep = entry.isDirectory() ?
    ['assets', 'changelogs'].includes(entry.name) :
    keepAsset(entry.name);
  if(keep) fs.cpSync(path.join(pub, entry.name), path.join(out, entry.name), {recursive: true});
}
fs.cpSync(dist, out, {recursive: true, force: true});

// ---- Tele Messenger branding ----
const APP_NAME = 'Tele Messenger';
const genWeb = path.join(root, 'branding', 'generated', 'web');
if(!fs.existsSync(genWeb)) {
  console.error('branding/generated/web not found: run "node scripts/build-icons.mjs" first');
  process.exit(1);
}
// Icons and logos: same file names as tweb's, so every reference (HTML, manifest, CSS, JS) keeps working.
fs.cpSync(genWeb, path.join(out, 'assets', 'img'), {recursive: true, force: true});

// The app's own name. Only the exact literal "Telegram Web" is replaced (titles, manifest, version line,
// notification title of the service worker); product names such as "Telegram Premium" and every
// message of the user stay untouched.
const rename = (file) => {
  const text = fs.readFileSync(file, 'utf8');
  const next = text.replaceAll('Telegram Web', APP_NAME);
  if(next !== text) {fs.writeFileSync(file, next); return 1;}
  return 0;
};
let renamed = 0;
for(const f of fs.readdirSync(out)) {
  if(/\.(js|mjs|html|webmanifest)$/.test(f)) renamed += rename(path.join(out, f));
}
for(const f of ['site.webmanifest', 'site_apple.webmanifest']) {
  const file = path.join(out, f);
  if(!fs.existsSync(file)) continue;
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  m.name = m.short_name = APP_NAME;
  m.description = 'Unofficial Telegram client for desktop.';
  delete m.scope_extensions;
  fs.writeFileSync(file, JSON.stringify(m, null, 2));
}
const bc = path.join(out, 'browserconfig.xml');
if(fs.existsSync(bc)) fs.writeFileSync(bc, fs.readFileSync(bc, 'utf8').replace('#2d89ef', '#0F766E'));
console.log(`branding applied: "${APP_NAME}" written into ${renamed} files`);

// Source maps are only for debugging and bloat the installed app.
let mapsRemoved = 0;
const removeMaps = (dir) => {
  for(const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const file = path.join(dir, entry.name);
    if(entry.isDirectory()) removeMaps(file);
    else if(entry.name.endsWith('.map')) {fs.rmSync(file); ++mapsRemoved;}
  }
};
removeMaps(out);
console.log(`source maps removed: ${mapsRemoved}`);

const count = (dir) => fs.readdirSync(dir, {withFileTypes: true})
.reduce((n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1), 0);
console.log(`web-dist ready: ${count(out)} files, fonts: ${fs.existsSync(path.join(out, 'assets/fonts'))}`);
