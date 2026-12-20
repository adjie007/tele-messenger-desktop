import type {MediaKind} from './exportModel';

export type MediaNameInfo = {
  kind: MediaKind,
  id: string | number,
  name?: string,
  mime?: string
};

const MEDIA_DIR = 'media';
const MAX_BASE = 80;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

const MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/wav': '.wav',
  'application/pdf': '.pdf',
  'application/zip': '.zip',
  'application/x-tgsticker': '.tgs',
  'text/plain': '.txt'
};

const DEFAULT_EXT: Record<MediaKind, string> = {
  photo: '.jpg',
  video: '.mp4',
  round: '.mp4',
  voice: '.ogg',
  audio: '.mp3',
  sticker: '.webp',
  gif: '.mp4',
  file: ''
};

// Characters Windows refuses, plus control characters; a name made only of dots or spaces is unusable too.
export function sanitizeFileName(name: string) {
  const clean = name
  .replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_')
  .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/^[\s.]+|[\s.]+$/g, '');
  return clean;
}

function splitName(name: string) {
  const dot = name.lastIndexOf('.');
  if(dot <= 0 || dot === name.length - 1 || name.length - dot > 12) return {base: name, ext: ''};
  return {base: name.slice(0, dot), ext: name.slice(dot).toLowerCase()};
}

function clip(text: string, max: number) {
  return Array.from(text).slice(0, max).join('');
}

/** Gives every file a unique, Windows-safe path under `media/`. Uniqueness ignores case: the archive is unpacked on NTFS. */
export function createMediaNamer() {
  const used = new Set<string>();

  return (info: MediaNameInfo): string => {
    const original = info.name ? sanitizeFileName(info.name) : '';
    const {base: rawBase, ext: nameExt} = splitName(original);
    const ext = nameExt || MIME_EXT[info.mime || ''] || DEFAULT_EXT[info.kind];

    let base = clip(rawBase, MAX_BASE).replace(/[\s.]+$/g, '');
    if(!base) base = `${info.kind}_${info.id}`;
    if(RESERVED.test(base)) base = `_${base}`;

    let candidate = `${base}${ext}`;
    for(let n = 1; used.has(candidate.toLowerCase()); ++n) {
      candidate = `${base} (${n})${ext}`;
    }

    used.add(candidate.toLowerCase());
    return `${MEDIA_DIR}/${candidate}`;
  };
}
