// @vitest-environment jsdom
import {render} from 'solid-js/web';
import {folderTabsMode} from '@lib/vault/folderTabsMode';
import makeDialogFilter from '@/tests/helpers/dialogFilter';

const mocks = vi.hoisted(() => ({items: [] as any[]}));

vi.mock('@stores/folders', () => ({default: () => ({visibleFolderItems: () => mocks.items})}));
vi.mock('@lib/solidjs/hotReloadGuard', () => ({
  useHotReloadGuard: () => ({
    rootScope: {managers: {}},
    wrapFolderTitle: (title: {text: string}) => document.createTextNode(title.text)
  })
}));
vi.mock('@components/ripple', () => ({default: () => {}}));
vi.mock('@lib/rootScope', () => ({default: {managers: {}}}));
vi.mock('@lib/langPack', () => ({
  i18n: (key: string) => document.createTextNode(key),
  I18n: {format: (key: string) => key}
}));
vi.mock('@components/folderTitleTsx', () => ({default: (props: {title: {text: string}}) => props.title.text}));
vi.mock('@components/sidebarLeft/foldersSidebarContent/folderAnimatedIcon', () => ({
  default: (props: {emoji?: string, docId?: string, class?: string, onFail?: () => void}) => {
    if(props.docId === 'missing') queueMicrotask(() => props.onFail!());
    const element = document.createElement('div');
    element.className = props.class!;
    element.textContent = props.emoji!;
    return element;
  }
}));
vi.mock('@components/badge', () => ({default: (props: {count: number}) => {
  const element = document.createElement('div');
  element.className = 'badge';
  element.textContent = '' + props.count;
  return element;
}}));

const item = (id: number, title: string, fields: object = {}) => ({
  id,
  notifications: {count: 3, muted: false},
  filter: makeDialogFilter(id, id, {title: {_: 'textWithEntities', text: title, entities: []}, ...fields} as any)
});

let dispose: VoidFunction;
let host: HTMLElement;

async function mount() {
  const {default: FoldersTabs} = await import('@components/foldersTabs');
  host = document.createElement('div');
  dispose = render(() => <FoldersTabs />, host);
}

const tabs = () => Array.from(host.querySelectorAll<HTMLElement>('.menu-horizontal-div-item'));
const name = (tab: HTMLElement) => tab.querySelector('.text-super')?.textContent;

describe('folder tabs with icons', () => {
  beforeEach(() => {
    mocks.items = [item(2, '🏠 Rumah'), item(3, 'Kerja', {emoticon: '💼'})];
  });

  afterEach(() => {
    dispose();
    folderTabsMode.set('iconName');
  });

  test('name only shows the title as written and no icon', async() => {
    folderTabsMode.set('name');
    await mount();
    expect(tabs().map(name)).toEqual(['🏠 Rumah', 'Kerja']);
    expect(host.querySelector('.folder-tab-icon')).toBeNull();
  });

  test('icon and name takes the title emoji as the icon', async() => {
    await mount();
    expect(tabs().map(name)).toEqual(['Rumah', 'Kerja']);
    expect(tabs()[0].querySelector('.folder-tab-icon')!.textContent).toBe('🏠');
    expect(tabs()[1].querySelector('.folder-tab-icon path')).not.toBeNull();
    expect(tabs()[0].querySelector('.text-super .folder-tab-icon')).toBeNull();
    expect(host.querySelectorAll('.badge')).toHaveLength(2);
  });

  test('icon only keeps the badge and names the tab on hover', async() => {
    folderTabsMode.set('icon');
    await mount();
    expect(tabs().map(name)).toEqual([undefined, undefined]);
    expect(tabs().map((tab) => tab.title)).toEqual(['🏠 Rumah', 'Kerja']);
    expect(tabs()[1].getAttribute('aria-label')).toBe('Kerja');
    expect(host.querySelectorAll('.badge')).toHaveLength(2);
  });

  test('follows a mode change without a new render', async() => {
    await mount();
    folderTabsMode.set('icon');
    expect(tabs().map(name)).toEqual([undefined, undefined]);
    folderTabsMode.set('name');
    expect(host.querySelector('.folder-tab-icon')).toBeNull();
    expect(tabs().map(name)).toEqual(['🏠 Rumah', 'Kerja']);
    expect(tabs()[0].hasAttribute('title')).toBe(false);
  });

  test('a custom emoji that cannot load gives way to the folder icon', async() => {
    const entities = [{_: 'messageEntityCustomEmoji', offset: 0, length: 2, document_id: 'missing'}];
    mocks.items = [item(2, '🏠 Rumah', {emoticon: '💼', title: {_: 'textWithEntities', text: '🏠 Rumah', entities}})];
    folderTabsMode.set('icon');
    await mount();
    await vi.waitFor(() => expect(tabs()[0].querySelector('.folder-tab-icon path')?.getAttribute('d')).toBeTruthy());
  });

  test('an emoji-only title is never an empty tab', async() => {
    mocks.items = [item(2, '🏠')];
    for(const mode of ['icon', 'iconName', 'name'] as const) {
      folderTabsMode.set(mode);
      await mount();
      expect(tabs()[0].querySelector('.menu-horizontal-div-item-span')!.textContent).toContain('🏠');
      dispose();
    }
  });
});

describe('folder sidebar items with icons', () => {
  afterEach(() => {
    dispose();
    folderTabsMode.set('iconName');
  });

  async function mountItem(props: object) {
    const {default: FolderItem} = await import('@components/sidebarLeft/foldersSidebarContent/folderItem');
    host = document.createElement('div');
    dispose = render(() => <FolderItem {...props as any} />, host);
  }

  const sidebarName = () => host.querySelector('.folders-sidebar__folder-item-name')?.textContent;
  const sidebarIcon = () => host.querySelector('.folder-tab-icon');
  const folder = () => ({filter: item(2, '🏠 Rumah').filter, icon: 'limit_folders', title: {_: 'textWithEntities', text: 'Rumah', entities: [] as any[]}, emojiIcon: '🏠'});

  test('shows icon and name, one of them per mode', async() => {
    await mountItem(folder());
    expect(sidebarName()).toBe('Rumah');
    expect(sidebarIcon()!.textContent).toBe('🏠');

    folderTabsMode.set('name');
    expect(sidebarName()).toBe('🏠 Rumah');
    expect(sidebarIcon()).toBeNull();

    folderTabsMode.set('icon');
    expect(sidebarName()).toBeUndefined();
    expect(sidebarIcon()).not.toBeNull();
    expect((host.firstElementChild as HTMLElement).title).toBe('🏠 Rumah');
  });

  test('leaves the menu buttons alone', async() => {
    folderTabsMode.set('name');
    await mountItem({icon: 'menu'});
    expect(host.querySelector('.folders-sidebar__folder-item-icon')).not.toBeNull();
  });
});
