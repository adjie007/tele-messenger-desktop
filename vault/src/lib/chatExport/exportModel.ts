export type MediaKind = 'photo' | 'video' | 'round' | 'voice' | 'audio' | 'sticker' | 'gif' | 'file';

export type MediaSkipReason = 'too_big' | 'failed' | 'unavailable';

export type ExportMedia = {
  kind: MediaKind,
  name?: string,
  mime?: string,
  size?: number,
  duration?: number,
  /** Path inside the archive, filled once the file is written. */
  path?: string,
  skipped?: MediaSkipReason
};

export type ExportEntityType = 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'pre' | 'textUrl' | 'url' |
  'mention' | 'email' | 'phone' | 'spoiler' | 'blockquote';

export type ExportEntity = {
  type: ExportEntityType,
  offset: number,
  length: number,
  url?: string
};

export type ExportMessage = {
  id: number,
  /** Unix seconds. */
  date: number,
  from: string,
  outgoing?: boolean,
  text: string,
  entities: ExportEntity[],
  replyTo?: {id: number, from?: string, text?: string},
  forwardedFrom?: string,
  media?: ExportMedia,
  /** Plain description of what a poll, location or contact holds. */
  extra?: string,
  service?: string,
  editDate?: number
};
