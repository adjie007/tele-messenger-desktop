// @vitest-environment jsdom
import {largestPhotoSize, mapEntities, mapMessage, type MapContext} from '@lib/chatExport/mapMessage';

const ctx: MapContext = {
  titleOf: async(id) => `Nama ${id}`,
  known: async() => ({_: 'message', message: 'asli', fromId: 7} as never)
};

const message = (extra: Record<string, unknown>) => ({_: 'message', id: 5, mid: 5, date: 1000, peerId: 1, fromId: 2, pFlags: {}, message: 'halo', ...extra}) as never;

describe('mapEntities', () => {
  it('keeps known entities, with the url of a text link, and drops the rest', () => {
    expect(mapEntities([
      {_: 'messageEntityBold', offset: 0, length: 2},
      {_: 'messageEntityTextUrl', offset: 2, length: 3, url: 'https://x.id'},
      {_: 'messageEntityCustomEmoji', offset: 5, length: 2}
    ] as never)).toEqual([
      {type: 'bold', offset: 0, length: 2},
      {type: 'textUrl', offset: 2, length: 3, url: 'https://x.id'}
    ]);
  });
});

describe('largestPhotoSize', () => {
  it('ignores stripped and path sizes and picks the biggest area', () => {
    const sizes = [{_: 'photoStrippedSize'}, {_: 'photoSize', w: 90, h: 90, type: 's', size: 1}, {_: 'photoSize', w: 800, h: 600, type: 'x', size: 9}, {_: 'photoPathSize'}];
    expect(largestPhotoSize({sizes} as never)).toMatchObject({type: 'x'});
  });
});

describe('mapMessage', () => {
  it('maps text, sender and direction', async() => {
    const result = (await mapMessage(message({pFlags: {out: true}}), ctx))!;
    expect(result.message).toMatchObject({id: 5, from: 'Nama 2', text: 'halo', outgoing: true});
    expect(result.media).toBeUndefined();
  });

  it('maps a forward and a reply', async() => {
    const result = (await mapMessage(message({
      fwd_from: {_: 'messageFwdHeader', from_name: 'Kanal'},
      reply_to: {_: 'messageReplyHeader', reply_to_msg_id: 3}
    }), ctx))!;
    expect(result.message.forwardedFrom).toBe('Kanal');
    expect(result.message.replyTo).toEqual({id: 3, text: 'asli', from: 'Nama 7'});
  });

  it('turns a document into a media job with its original name', async() => {
    const doc = {_: 'document', id: '99', type: 'pdf', file_name: 'Laporan.pdf', mime_type: 'application/pdf', size: 2048, attributes: [] as unknown[]};
    const result = (await mapMessage(message({media: {_: 'messageMediaDocument', document: doc}}), ctx))!;
    expect(result.message.media).toMatchObject({kind: 'file', name: 'Laporan.pdf', size: 2048});
    expect(result.media).toMatchObject({info: {kind: 'file', id: '99', name: 'Laporan.pdf'}, size: 2048});
  });

  it('maps a voice message with its duration', async() => {
    const doc = {_: 'document', id: '5', type: 'voice', file_name: 'voice_1.ogg', mime_type: 'audio/ogg', size: 10, attributes: [{_: 'documentAttributeAudio', duration: 12}]};
    const result = (await mapMessage(message({media: {_: 'messageMediaDocument', document: doc}}), ctx))!;
    expect(result.message.media).toMatchObject({kind: 'voice', duration: 12});
  });

  it('turns a photo into a job for its biggest size', async() => {
    const photo = {_: 'photo', id: '4', sizes: [{_: 'photoSize', w: 10, h: 10, type: 's', size: 1}, {_: 'photoSize', w: 1000, h: 500, type: 'y', size: 80}]};
    const result = (await mapMessage(message({media: {_: 'messageMediaPhoto', photo}}), ctx))!;
    expect(result.media).toMatchObject({info: {kind: 'photo', id: '4'}, size: 80});
    expect((result.media!.request as {thumb: {type: string}}).thumb.type).toBe('y');
  });

  it('describes a service message and a poll in words', async() => {
    const service = (await mapMessage({_: 'messageService', id: 1, date: 1, peerId: 1, fromId: 2, pFlags: {}, action: {_: 'messageActionPinMessage'}} as never, ctx))!;
    expect(service.message.service).toBe('Nama 2: Pesan disematkan');
    const poll = (await mapMessage(message({message: '', media: {_: 'messageMediaPoll', poll: {question: {text: 'Setuju?'}, answers: [{text: {text: 'Ya'}}, {text: {text: 'Tidak'}}]}}}), ctx))!;
    expect(poll.message.extra).toBe('Jajak pendapat: Setuju? (Ya / Tidak)');
  });
});

describe('restricted content', () => {
  const photo = {_: 'photo', id: '4', sizes: [{_: 'photoSize', w: 10, h: 10, type: 's', size: 1}]};

  it('leaves out protected and auto-delete messages', async() => {
    expect(await mapMessage(message({pFlags: {noforwards: true}}), ctx)).toBeUndefined();
    expect(await mapMessage(message({ttl_period: 86400}), ctx)).toBeUndefined();
    expect(await mapMessage(message({_: 'messageService', ttl_period: 86400}), ctx)).toBeUndefined();
  });

  it('keeps neither the file nor the caption of view-once media', async() => {
    const result = (await mapMessage(message({media: {_: 'messageMediaPhoto', photo, ttl_seconds: 10}}), ctx))!;
    expect(result.media).toBeUndefined();
    expect(result.message.media).toBeUndefined();
    expect(result.message.text).toBe('');
    expect(result.message.extra).toBe('Media sekali lihat tidak diekspor');
  });

  it('does not quote a restricted message in a reply', async() => {
    const result = (await mapMessage(message({reply_to: {_: 'messageReplyHeader', reply_to_msg_id: 3}}), {
      ...ctx,
      known: async() => ({_: 'message', message: 'rahasia', pFlags: {noforwards: true}} as never)
    }))!;
    expect(result.message.replyTo).toEqual({id: 3});
  });
});
