import type {ExportEntity, ExportMedia, ExportMessage} from './exportModel';

export type HtmlOptions = {
  title: string,
  /** Minutes east of UTC, so a test and the app agree on what a timestamp reads. */
  utcOffsetMinutes: number,
  exportedAt: number
};

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const GROUP_WINDOW = 5 * 60;

export function escapeHtml(text: string) {
  return text
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');
}

const pad = (n: number) => String(n).padStart(2, '0');

function localDate(unix: number, offsetMinutes: number) {
  return new Date((unix + offsetMinutes * 60) * 1000);
}

export function formatTime(unix: number, offsetMinutes: number) {
  const d = localDate(unix, offsetMinutes);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function formatDateTime(unix: number, offsetMinutes: number) {
  const d = localDate(unix, offsetMinutes);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${formatTime(unix, offsetMinutes)}:${pad(d.getUTCSeconds())}`;
}

export function formatDay(unix: number, offsetMinutes: number) {
  const d = localDate(unix, offsetMinutes);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function dayKey(unix: number, offsetMinutes: number) {
  return Math.floor((unix + offsetMinutes * 60) / 86400);
}

export function formatSize(bytes: number) {
  if(bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let i = 0;
  while(value >= 1024 && i < units.length - 1) {
    value /= 1024;
    ++i;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[i]}`;
}

function formatDuration(seconds: number) {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

/** Only schemes that cannot run script: anything else (javascript:, data:) is left as plain text. */
export function safeUrl(raw: string): string | undefined {
  const url = raw.trim();
  if(/^(https?|mailto|tel|tg):/i.test(url)) return url;
  if(/^[a-z][a-z0-9+.-]*:/i.test(url)) return undefined;
  if(/^[^\s/]+\.[^\s/]{2,}(\/|$)/.test(url)) return `https://${url}`;
  return undefined;
}

function wrap(entity: ExportEntity, inner: string, text: string) {
  switch(entity.type) {
    case 'bold': return `<b>${inner}</b>`;
    case 'italic': return `<i>${inner}</i>`;
    case 'underline': return `<u>${inner}</u>`;
    case 'strike': return `<s>${inner}</s>`;
    case 'code': return `<code>${inner}</code>`;
    case 'pre': return `<pre>${inner}</pre>`;
    case 'spoiler': return `<span class="spoiler">${inner}</span>`;
    case 'blockquote': return `<blockquote>${inner}</blockquote>`;
    case 'textUrl':
    case 'url': {
      const href = safeUrl(entity.type === 'textUrl' ? entity.url || '' : text.slice(entity.offset, entity.offset + entity.length));
      return href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner;
    }
    case 'mention': {
      const name = text.slice(entity.offset, entity.offset + entity.length).replace(/^@/, '');
      return /^\w+$/.test(name) ? `<a href="https://t.me/${name}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner;
    }
    case 'email': return `<a href="mailto:${escapeHtml(text.slice(entity.offset, entity.offset + entity.length))}">${inner}</a>`;
    case 'phone': return `<a href="tel:${escapeHtml(text.slice(entity.offset, entity.offset + entity.length).replace(/[^\d+]/g, ''))}">${inner}</a>`;
    default: return inner;
  }
}

/** Entities may overlap, so each stretch between two boundaries is wrapped by every entity covering it. */
export function renderText(text: string, entities: ExportEntity[]) {
  const valid = entities
  .map((entity, index) => ({entity, index}))
  .filter(({entity}) => entity.length > 0 && entity.offset >= 0 && entity.offset < text.length)
  .map(({entity, index}) => ({entity: {...entity, length: Math.min(entity.length, text.length - entity.offset)}, index}))
  .sort((a, b) => a.entity.offset - b.entity.offset || b.entity.length - a.entity.length || a.index - b.index)
  .map(({entity}) => entity);

  const cuts = new Set<number>([0, text.length]);
  for(const {offset, length} of valid) {
    cuts.add(offset);
    cuts.add(offset + length);
  }

  const points = [...cuts].sort((a, b) => a - b);
  let html = '';
  for(let i = 0; i < points.length - 1; ++i) {
    const from = points[i], to = points[i + 1];
    const covering = valid.filter((entity) => entity.offset <= from && entity.offset + entity.length >= to);
    const inPre = covering.some((entity) => entity.type === 'pre');
    let piece = escapeHtml(text.slice(from, to));
    if(!inPre) piece = piece.replace(/\r?\n/g, '<br>');
    for(let j = covering.length - 1; j >= 0; --j) piece = wrap(covering[j], piece, text);
    html += piece;
  }

  return html;
}

function encodePath(path: string) {
  return path.split('/').map(encodeURIComponent).join('/');
}

const SKIP_TEXT = {
  too_big: 'berkas terlalu besar, tidak diekspor',
  failed: 'gagal diunduh, tidak diekspor',
  unavailable: 'tidak tersedia, tidak diekspor'
};

function renderMedia(media: ExportMedia) {
  const label = escapeHtml(media.name || media.kind);
  if(!media.path) {
    const reason = media.skipped ? SKIP_TEXT[media.skipped] : 'tidak diekspor';
    return `<div class="media skipped">[${label}: ${reason}]</div>`;
  }

  const src = escapeHtml(encodePath(media.path));
  switch(media.kind) {
    case 'photo':
    case 'sticker':
      if(/\.(tgs)$/i.test(media.path)) break;
      return `<a class="media" href="${src}"><img class="${media.kind}" src="${src}" loading="lazy" alt="${label}"></a>`;
    case 'video':
    case 'round':
    case 'gif':
      return `<div class="media"><video class="${media.kind}" src="${src}" controls preload="none"${media.kind === 'gif' ? ' loop muted' : ''}></video></div>`;
    case 'voice':
    case 'audio': {
      const title = media.kind === 'voice' ? 'Pesan suara' : label;
      const duration = media.duration ? ` (${formatDuration(media.duration)})` : '';
      return `<div class="media"><div class="file-title">${title}${duration}</div><audio src="${src}" controls preload="none"></audio></div>`;
    }
  }

  const size = media.size ? ` <span class="size">${formatSize(media.size)}</span>` : '';
  return `<div class="media file"><a href="${src}" download>${label}</a>${size}</div>`;
}

const STYLE = `
:root{color-scheme:light dark;--bg:#f4f5f7;--card:#fff;--out:#e3f6f3;--fg:#1c1e21;--muted:#6b7280;--accent:#0f766e;--line:#d9dde3}
@media(prefers-color-scheme:dark){:root{--bg:#10141a;--card:#1a2029;--out:#143a37;--fg:#e6e8eb;--muted:#9aa4b2;--accent:#5eead4;--line:#2a323d}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.45 system-ui,"Segoe UI",sans-serif}
.wrap{max-width:760px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:8px 0 2px}
.sub{color:var(--muted);font-size:13px;margin-bottom:16px}
.day{text-align:center;color:var(--muted);font-size:13px;margin:18px 0 8px}
.msg{background:var(--card);border-radius:10px;padding:8px 12px;margin:6px 0;max-width:92%;overflow-wrap:anywhere}
.msg.out{background:var(--out);margin-left:auto}
.msg.cont{margin-top:2px}
.head{display:flex;gap:10px;align-items:baseline;justify-content:space-between}
.from{font-weight:600;color:var(--accent)}
.time{color:var(--muted);font-size:12px;white-space:nowrap}
.fwd{color:var(--accent);font-size:13px;margin:2px 0}
.reply{display:block;border-inline-start:3px solid var(--accent);padding:2px 8px;margin:4px 0;color:inherit;text-decoration:none;font-size:13px}
.reply b{color:var(--accent)}
.media{margin:6px 0}
.media img,.media video{max-width:100%;max-height:420px;border-radius:8px;display:block}
.media img.sticker{max-height:200px}
.media audio{width:100%}
.file-title{font-size:13px;margin-bottom:2px}
.skipped,.size,.edited,.extra{color:var(--muted);font-size:13px}
.service{text-align:center;color:var(--muted);font-size:13px;margin:10px 0}
.spoiler{background:var(--muted);color:transparent;border-radius:3px}.spoiler:hover{color:inherit;background:none}
pre{background:rgba(127,127,127,.15);padding:6px 8px;border-radius:6px;overflow:auto;white-space:pre-wrap}
code{font-family:ui-monospace,Consolas,monospace}
blockquote{margin:4px 0;padding-inline-start:10px;border-inline-start:3px solid var(--line)}
a{color:var(--accent)}
.msg:target{outline:2px solid var(--accent)}
`;

/** Renders the pages one message at a time; it remembers the previous message to decide on day dividers and name grouping. */
export class HtmlRenderer {
  private prev?: ExportMessage;
  public count = 0;

  constructor(private options: HtmlOptions) {}

  public header() {
    const {title, utcOffsetMinutes, exportedAt} = this.options;
    const safe = escapeHtml(title);
    return `<!DOCTYPE html>\n<html lang="id">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>${safe}</title>\n<style>${STYLE}</style>\n</head>\n<body>\n<div class="wrap">\n<h1>${safe}</h1>\n<div class="sub">Diekspor dari Tele Messenger pada ${formatDateTime(exportedAt, utcOffsetMinutes)}</div>\n`;
  }

  public message(message: ExportMessage) {
    const {utcOffsetMinutes: offset} = this.options;
    const prev = this.prev;
    this.prev = message;
    ++this.count;

    let html = '';
    if(!prev || dayKey(prev.date, offset) !== dayKey(message.date, offset)) {
      html += `<div class="day">${formatDay(message.date, offset)}</div>\n`;
    }

    const id = `m${message.id}`;
    if(message.service !== undefined) {
      return `${html}<div class="service" id="${id}">${escapeHtml(message.service)}</div>\n`;
    }

    const continued = !!prev && prev.service === undefined && prev.from === message.from &&
      !message.forwardedFrom && !html && message.date - prev.date < GROUP_WINDOW;
    const time = `<span class="time" title="${formatDateTime(message.date, offset)}">${formatTime(message.date, offset)}</span>`;

    html += `<div class="msg${message.outgoing ? ' out' : ''}${continued ? ' cont' : ''}" id="${id}">\n`;
    html += continued ? `<div class="head"><span></span>${time}</div>\n` : `<div class="head"><span class="from">${escapeHtml(message.from)}</span>${time}</div>\n`;
    if(message.forwardedFrom) html += `<div class="fwd">Diteruskan dari ${escapeHtml(message.forwardedFrom)}</div>\n`;
    if(message.replyTo) {
      const quote = message.replyTo.text ? ` ${escapeHtml(message.replyTo.text.slice(0, 120))}` : '';
      const who = message.replyTo.from ? `<b>${escapeHtml(message.replyTo.from)}</b>` : '<b>Balasan</b>';
      html += `<a class="reply" href="#m${message.replyTo.id}">${who}${quote}</a>\n`;
    }
    if(message.media) html += `${renderMedia(message.media)}\n`;
    if(message.extra) html += `<div class="extra">${escapeHtml(message.extra)}</div>\n`;
    if(message.text) html += `<div class="text">${renderText(message.text, message.entities)}</div>\n`;
    if(message.editDate) html += `<div class="edited">diedit ${formatDateTime(message.editDate, offset)}</div>\n`;
    return `${html}</div>\n`;
  }

  public footer() {
    return `<div class="sub">${this.count} pesan</div>\n</div>\n</body>\n</html>\n`;
  }
}
