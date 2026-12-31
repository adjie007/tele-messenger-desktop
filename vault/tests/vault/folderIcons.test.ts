// @vitest-environment jsdom
import {FOLDER_ICONS, folderIconKey, resolveFolderIcon} from '@lib/vault/folderIcons';
import {FOLDER_ICON_PATHS} from '@lib/vault/folderIconPaths';
import type {MyDialogFilter} from '@lib/storages/filters';
import makeDialogFilter from '@/tests/helpers/dialogFilter';

function make(patch: {title?: string, emoticon?: string, pFlags?: object, id?: number, entities?: any[]} = {}) {
  const filter = makeDialogFilter(patch.id ?? 5, 1) as any;
  filter.title = {_: 'textWithEntities', text: patch.title ?? 'Kerja', entities: patch.entities ?? []};
  filter.pFlags = patch.pFlags ?? {};
  filter.emoticon = patch.emoticon;
  return filter as MyDialogFilter;
}

describe('folder icons', () => {
  test('every icon has a path', () => {
    expect(FOLDER_ICONS).toHaveLength(30);
    expect(new Set(FOLDER_ICONS.map((icon) => icon.emoticon)).size).toBe(30);
    for(const {key} of FOLDER_ICONS) expect(FOLDER_ICON_PATHS[key]).toMatch(/^M/i);
  });

  test('variation selector is ignored', () => {
    expect(folderIconKey('\u2708\uFE0F')).toBe('travel');
    expect(folderIconKey('\u2708')).toBe('travel');
    expect(folderIconKey('\u26BD')).toBe('sport');
    expect(folderIconKey(undefined)).toBeUndefined();
  });

  test('the chosen emoticon wins over the chat type', () => {
    expect(resolveFolderIcon(make({emoticon: '💼', pFlags: {groups: true}})).icon).toEqual({kind: 'glyph', key: 'work'});
  });

  test('unknown emoticon falls back to the chat type and is kept', () => {
    const filter = make({emoticon: '🦀', pFlags: {groups: true}});
    expect(resolveFolderIcon(filter).icon).toEqual({kind: 'glyph', key: 'groups'});
    expect((filter as any).emoticon).toBe('🦀');
  });

  test('an emoji in the title wins and leaves the title', () => {
    const result = resolveFolderIcon(make({title: '🏠 Rumah', emoticon: '💼'}));
    expect(result.icon).toEqual({kind: 'emoji', emoji: '🏠'});
    expect(result.title.text).toBe('Rumah');
  });

  test('a custom emoji in the title wins', () => {
    const entities = [{_: 'messageEntityCustomEmoji', offset: 0, length: 2, document_id: '42'}];
    expect(resolveFolderIcon(make({title: '🏠 Rumah', entities})).icon).toEqual({kind: 'custom', docId: '42'});
  });

  test('an emoji-only title leaves no name', () => {
    const result = resolveFolderIcon(make({title: '🏠'}));
    expect(result.icon).toEqual({kind: 'emoji', emoji: '🏠'});
    expect(result.title.text).toBe('');
  });

  test.each([
    [{contacts: true}, 'private'],
    [{non_contacts: true}, 'private'],
    [{broadcasts: true}, 'channels'],
    [{bots: true}, 'bots'],
    [{groups: true, bots: true}, 'custom'],
    [{}, 'custom']
  ])('chat types %j give %s', (pFlags, key) => {
    expect(resolveFolderIcon(make({pFlags})).icon).toEqual({kind: 'glyph', key});
  });

  test('the All folder uses the all-chats icon', () => {
    expect(resolveFolderIcon(make({id: 0})).icon).toEqual({kind: 'glyph', key: 'all'});
  });
});
