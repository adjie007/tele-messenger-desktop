import type {Document, Message, MessageEntity, Photo, PhotoSize} from '@layer';
import getPeerId from '@appManagers/utils/peers/getPeerId';
import type {ExportEntity, ExportMedia, ExportMessage, MediaKind} from './exportModel';
import type {MediaJob, Prepared} from './exportRunner';

export type MapContext = {
  titleOf(peerId: PeerId): Promise<string>,
  /** Reads a message already known to the worker; never goes to the network. */
  known(peerId: PeerId, mid: number): Promise<Message.message | Message.messageService | undefined>
};

type ApiMessage = Message.message | Message.messageService;

const ENTITY_TYPES: Record<string, ExportEntity['type']> = {
  messageEntityBold: 'bold',
  messageEntityItalic: 'italic',
  messageEntityUnderline: 'underline',
  messageEntityStrike: 'strike',
  messageEntityCode: 'code',
  messageEntityPre: 'pre',
  messageEntityTextUrl: 'textUrl',
  messageEntityUrl: 'url',
  messageEntityMention: 'mention',
  messageEntityEmail: 'email',
  messageEntityPhone: 'phone',
  messageEntitySpoiler: 'spoiler',
  messageEntityBlockquote: 'blockquote'
};

const SERVICE_TEXT: Record<string, string> = {
  messageActionChatCreate: 'Grup dibuat',
  messageActionChannelCreate: 'Kanal dibuat',
  messageActionChatEditTitle: 'Nama diubah',
  messageActionChatEditPhoto: 'Foto diubah',
  messageActionChatDeletePhoto: 'Foto dihapus',
  messageActionChatAddUser: 'Anggota ditambahkan',
  messageActionChatDeleteUser: 'Anggota dikeluarkan',
  messageActionChatJoinedByLink: 'Bergabung lewat tautan',
  messageActionChatJoinedByRequest: 'Bergabung lewat permintaan',
  messageActionPinMessage: 'Pesan disematkan',
  messageActionHistoryClear: 'Riwayat dibersihkan',
  messageActionPhoneCall: 'Panggilan telepon',
  messageActionGroupCall: 'Obrolan suara',
  messageActionScreenshotTaken: 'Tangkapan layar diambil',
  messageActionTopicCreate: 'Topik dibuat',
  messageActionTopicEdit: 'Topik diubah'
};

export function mapEntities(entities: MessageEntity[] | undefined): ExportEntity[] {
  const out: ExportEntity[] = [];
  for(const entity of entities || []) {
    const type = ENTITY_TYPES[entity._];
    if(!type) continue;
    const mapped: ExportEntity = {type, offset: entity.offset!, length: entity.length!};
    if(entity._ === 'messageEntityTextUrl') mapped.url = entity.url;
    out.push(mapped);
  }
  return out;
}

function documentKind(doc: Document.document): MediaKind {
  switch(doc.type) {
    case 'photo': return 'photo';
    case 'video': return 'video';
    case 'round': return 'round';
    case 'voice': return 'voice';
    case 'audio': return 'audio';
    case 'sticker': return 'sticker';
    case 'gif': return 'gif';
    default: return 'file';
  }
}

/** The biggest still size the file store offers for a photo. */
export function largestPhotoSize(photo: Photo.photo): PhotoSize | undefined {
  let best: PhotoSize | undefined;
  let bestArea = -1;
  for(const size of photo.sizes || []) {
    if(size._ !== 'photoSize' && size._ !== 'photoSizeProgressive') continue;
    const area = size.w * size.h;
    if(area > bestArea) {
      best = size;
      bestArea = area;
    }
  }
  return best;
}

/** Content the sender does not let be kept: a protected message, or one that deletes itself. It stays out of an export. */
function isRestricted(message: ApiMessage) {
  return !!(message.ttl_period || (message as Message.message).pFlags?.noforwards);
}

/** View-once or timed media, which disappears after it is seen. */
function isSelfDestructingMedia(message: ApiMessage) {
  return !!((message as Message.message).media as {ttl_seconds?: number} | undefined)?.ttl_seconds;
}

function mediaOf(message: Message.message): {media?: ExportMedia, job?: MediaJob, extra?: string} {
  const media = message.media;
  if(!media) return {};
  if(isSelfDestructingMedia(message)) return {extra: 'Media sekali lihat tidak diekspor'};

  if(media._ === 'messageMediaPhoto' && media.photo?._ === 'photo') {
    const photo = media.photo;
    const thumb = largestPhotoSize(photo);
    if(!thumb) return {media: {kind: 'photo', skipped: 'unavailable'}};
    const size = 'size' in thumb ? thumb.size : undefined;
    return {
      media: {kind: 'photo', mime: 'image/jpeg', size},
      job: {request: {media: photo, thumb}, info: {kind: 'photo', id: String(photo.id), mime: 'image/jpeg'}, size}
    };
  }

  if(media._ === 'messageMediaDocument' && media.document?._ === 'document') {
    const doc = media.document;
    const kind = documentKind(doc);
    const size = Number(doc.size) || undefined;
    const duration = (doc.attributes || []).find((a) => a._ === 'documentAttributeVideo' || a._ === 'documentAttributeAudio') as {duration?: number} | undefined;
    return {
      media: {kind, name: doc.file_name, mime: doc.mime_type, size, duration: duration?.duration},
      job: {request: {media: doc}, info: {kind, id: String(doc.id), name: doc.file_name, mime: doc.mime_type}, size}
    };
  }

  if(media._ === 'messageMediaGeo' || media._ === 'messageMediaGeoLive' || media._ === 'messageMediaVenue') {
    const geo = media.geo;
    const where = geo?._ === 'geoPoint' ? `${geo.lat}, ${geo.long}` : '';
    return {extra: `Lokasi${where ? `: ${where}` : ''}`};
  }

  if(media._ === 'messageMediaContact') {
    return {extra: `Kontak: ${[media.first_name, media.last_name].filter(Boolean).join(' ')} ${media.phone_number}`.trim()};
  }

  if(media._ === 'messageMediaPoll') {
    const question = media.poll?.question;
    const text = typeof(question) === 'string' ? question : question?.text;
    const answers = (media.poll?.answers || []).map((a) => typeof(a.text) === 'string' ? a.text : a.text?.text).filter(Boolean);
    return {extra: `Jajak pendapat: ${text || ''}${answers.length ? ` (${answers.join(' / ')})` : ''}`};
  }

  return {};
}

export async function mapMessage(message: ApiMessage, ctx: MapContext): Promise<Prepared | undefined> {
  if(!message || message._ === 'messageEmpty' as string || isRestricted(message)) return;

  const peerId = (message as {peerId?: PeerId}).peerId;
  const fromId = (message as {fromId?: PeerId}).fromId ?? peerId;
  const mid = (message as {mid?: number}).mid ?? message.id;
  const from = await ctx.titleOf(fromId!);
  const base = {id: mid, date: message.date, from, outgoing: !!message.pFlags?.out};

  if(message._ === 'messageService') {
    const label = SERVICE_TEXT[message.action?._] || 'Pesan layanan';
    return {message: {...base, text: '', entities: [], service: `${from}: ${label}`}};
  }

  const result: ExportMessage = {...base, text: message.message || '', entities: mapEntities(message.entities)};
  // the caption goes with its media
  if(isSelfDestructingMedia(message)) {
    result.text = '';
    result.entities = [];
  }
  if(message.edit_date) result.editDate = message.edit_date;

  const fwd = message.fwd_from;
  if(fwd) {
    result.forwardedFrom = fwd.from_id ? await ctx.titleOf(getPeerId(fwd.from_id)) : fwd.from_name || fwd.post_author || 'Pengirim tersembunyi';
  }

  const replyHeader = message.reply_to;
  if(replyHeader?._ === 'messageReplyHeader' && replyHeader.reply_to_msg_id) {
    const target = await ctx.known(peerId!, replyHeader.reply_to_msg_id);
    result.replyTo = {id: replyHeader.reply_to_msg_id};
    if(target && target._ === 'message' && !isRestricted(target) && !isSelfDestructingMedia(target)) {
      result.replyTo.text = target.message || undefined;
      result.replyTo.from = await ctx.titleOf((target as {fromId?: PeerId}).fromId ?? peerId!);
    }
  }

  const {media, job, extra} = mediaOf(message);
  if(media) result.media = media;
  if(extra) result.extra = extra;
  return {message: result, media: job};
}
