import type {DialogFilter, TextWithEntities} from '@layer';
import type {MyDialogFilter} from '@lib/storages/filters';
import extractEmojiFromFilterTitle from '@components/sidebarLeft/foldersSidebarContent/extractEmojiFromFilterTitle';

// The icons and their order as the phone app offers them; the emoticons are what Telegram Desktop stores for each.
export const FOLDER_ICONS = [
  {key: 'all', emoticon: '💬'},
  {key: 'unread', emoticon: '✅'},
  {key: 'unmuted', emoticon: '🔔'},
  {key: 'bots', emoticon: '🤖'},
  {key: 'channels', emoticon: '📢'},
  {key: 'groups', emoticon: '👥'},
  {key: 'private', emoticon: '👤'},
  {key: 'custom', emoticon: '📁'},
  {key: 'setup', emoticon: '📋'},
  {key: 'cat', emoticon: '🐱'},
  {key: 'crown', emoticon: '👑'},
  {key: 'favorite', emoticon: '⭐'},
  {key: 'flower', emoticon: '🌹'},
  {key: 'game', emoticon: '🎮'},
  {key: 'home', emoticon: '🏠'},
  {key: 'love', emoticon: '❤'},
  {key: 'mask', emoticon: '🎭'},
  {key: 'party', emoticon: '🍸'},
  {key: 'sport', emoticon: '⚽'},
  {key: 'study', emoticon: '🎓'},
  {key: 'trade', emoticon: '📈'},
  {key: 'travel', emoticon: '✈'},
  {key: 'work', emoticon: '💼'},
  {key: 'airplane', emoticon: '🛫'},
  {key: 'book', emoticon: '📕'},
  {key: 'light', emoticon: '💡'},
  {key: 'like', emoticon: '👌'},
  {key: 'money', emoticon: '💰'},
  {key: 'note', emoticon: '🎵'},
  {key: 'palette', emoticon: '🎨'}
] as const;

export type FolderIconKey = typeof FOLDER_ICONS[number]['key'];

export type ResolvedFolderIcon =
  {kind: 'custom', docId: DocId} |
  {kind: 'emoji', emoji: string} |
  {kind: 'glyph', key: FolderIconKey};

// Clients disagree on the emoji presentation selector, so it is not compared.
const bare = (emoticon: string) => emoticon.replace(/\uFE0F/g, '');

export function folderIconKey(emoticon?: string): FolderIconKey | undefined {
  if(!emoticon) return undefined;
  const wanted = bare(emoticon);
  return FOLDER_ICONS.find((icon) => bare(icon.emoticon) === wanted)?.key;
}

function keyForChatTypes(filter: DialogFilter.dialogFilter): FolderIconKey {
  const pFlags = filter.pFlags || {};
  const types: FolderIconKey[] = [];
  if(pFlags.contacts) types.push('private');
  if(pFlags.non_contacts) types.push('private');
  if(pFlags.broadcasts) types.push('channels');
  if(pFlags.groups) types.push('groups');
  if(pFlags.bots) types.push('bots');
  return types.length === 1 ? types[0] : 'custom';
}

// The icon of a folder apart from any emoji in its title, also what stands in when that emoji cannot load.
export function folderGlyphKey(filter: MyDialogFilter): FolderIconKey {
  const source = filter as DialogFilter.dialogFilter;
  return filter.id === 0 ? 'all' : folderIconKey(source.emoticon) ?? keyForChatTypes(source);
}

export function resolveFolderIcon(filter: MyDialogFilter): {icon: ResolvedFolderIcon, title: TextWithEntities} {
  const source = filter as DialogFilter.dialogFilter;
  if(filter.id === 0) return {icon: {kind: 'glyph', key: 'all'}, title: source.title};

  const {text, docId, emoji} = extractEmojiFromFilterTitle(source.title);
  if(docId !== undefined) return {icon: {kind: 'custom', docId}, title: text};
  if(emoji) return {icon: {kind: 'emoji', emoji}, title: text};

  return {icon: {kind: 'glyph', key: folderGlyphKey(filter)}, title: source.title};
}
