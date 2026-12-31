// @vitest-environment jsdom
import {render} from 'solid-js/web';
import {getMiddleware} from '@helpers/middleware';
import ListenerSetter from '@helpers/listenerSetter';
import {stubBrowserGlobals} from '@/tests/helpers/browserGlobals';
import makeDialogFilter, {inputPeerUser} from '@/tests/helpers/dialogFilter';
import pause from '@helpers/schedulers/pause';
import {CLICK_EVENT_NAME} from '@helpers/dom/clickEvent';
import type {MyDialogFilter} from '@lib/storages/filters';

const mocks = vi.hoisted(() => ({
  sent: undefined as any,
  emoticon: undefined as string | undefined,
  nameInput: undefined as {input: HTMLElement, value: string, onInput?: VoidFunction} | undefined,
  listeners: new Map<string, (...args: any[]) => any>(),
  tab: undefined as any,
  collected: undefined as Promise<any> | undefined
}));

vi.mock('@lib/rootScope', () => ({
  default: {
    managers: {},
    addEventListener: (event: string, callback: (...args: any[]) => any) => mocks.listeners.set(event, callback),
    removeEventListener: (event: string) => mocks.listeners.delete(event)
  }
}));
vi.mock('@components/solidJsTabs/superTabProvider', () => ({useSuperTab: () => [mocks.tab]}));
vi.mock('@components/solidJsTabs/promiseCollector', () => ({
  usePromiseCollector: () => ({collect: (promise: Promise<any>) => mocks.collected = promise})
}));
vi.mock('@lib/solidjs/hotReloadGuard', () => ({
  useHotReloadGuard: () => ({HotReloadGuard: {}, lottieLoader: {waitForFirstFrame: async() => {}}, showPremiumPopup: () => {}})
}));
vi.mock('@lib/apiManagerProxy', () => ({default: {}}));
vi.mock('@stores/appSettings', () => ({useAppSettings: () => [{tabsInSidebar: false}]}));
vi.mock('@stores/folderTags', () => ({getFolderTagColor: (): number | undefined => undefined, useFolderTagsShown: () => () => false}));
vi.mock('@components/folderTags/folderTagColorSection', () => ({default: (): null => null, getNewFolderTagColor: (): number | undefined => undefined}));
vi.mock('@components/sidebarLeft/tabs/editFolderInput', () => ({
  default: class {
    constructor() {
      const element = document.createElement('div') as any;
      const input = document.createElement('div');
      input.textContent = 'Work';
      mocks.nameInput = {input, get value() {
        return input.textContent;
      }};
      element.controls = {inputField: mocks.nameInput};
      element.feedProps = (props: {onInput?: VoidFunction}) => {
        if(props.onInput) mocks.nameInput!.onInput = props.onInput;
      };
      return element;
    }
  }
}));
vi.mock('@components/buttonMenuToggle', () => ({default: () => document.createElement('div')}));
vi.mock('@helpers/dom/createContextMenu', () => ({default: () => ({close: () => {}, destroy: () => {}})}));
vi.mock('@components/popups/limit', () => ({default: () => {}}));
vi.mock('@components/sidebarLeft/tabs/editFolderShared', () => ({deleteFolder: async() => {}}));
vi.mock('@lib/solidjs/hotReloadGuardProvider', () => ({
  hotReloadGuard: {appDialogsManager: {createChatList: () => document.createElement('ul')}}
}));
vi.mock('@lib/langPack', async() => ({
  default: {format: (key: string) => key, isRTL: () => false, getIsRTL: () => false},
  i18n: (await import('@/tests/helpers/domMocks')).textSpan,
  _i18n: (element: HTMLElement, key: string) => element.textContent = key
}));

let EditFolder: typeof import('@components/sidebarLeft/tabs/editFolder')['default'];
beforeAll(async() => {
  stubBrowserGlobals();
  EditFolder = (await import('@components/sidebarLeft/tabs/editFolder')).default;
}, 60_000);

const folder = makeDialogFilter(5, 4, {
  title: {_: 'textWithEntities', text: 'Work', entities: []},
  include_peers: [inputPeerUser(10)]
});

let dispose: VoidFunction;

async function openFolder() {
  const header = document.createElement('div');
  const container = document.createElement('div');
  mocks.tab = {
    payload: {initFilter: structuredClone({...folder, emoticon: mocks.emoticon} as MyDialogFilter), animationData: Promise.resolve(async() => ({}))},
    managers: {
      apiManager: {getLimit: async() => 3},
      filtersStorage: {
        reloadMissingPeerIds: async() => {},
        getExportedInvites: async(): Promise<any[]> => [],
        updateDialogFilter: async(sent: MyDialogFilter) => structuredClone(mocks.sent = sent),
        exportChatlistInvite: () => new Promise(() => {})
      },
      appMessagesManager: {getDialogOnly: async(): Promise<any> => undefined},
      appUsersManager: {getUser: async(): Promise<any> => undefined}
    },
    header,
    container,
    title: document.createElement('div'),
    scrollable: {container: document.createElement('div'), append: (...nodes: Node[]) => container.append(...nodes)},
    listenerSetter: new ListenerSetter(),
    middlewareHelper: getMiddleware(),
    slider: {closeTabIfOpen: () => {}}
  };
  dispose = render(() => <EditFolder />, document.body);
  await mocks.collected;
  document.body.append(container);
  return {
    container,
    offersSave: () => !header.querySelector('.btn-confirm')!.classList.contains('hide'),
    rename: (title: string) => {
      mocks.nameInput!.input.textContent = title;
      mocks.nameInput!.onInput!();
    },
    changedElsewhere: (fields: Partial<MyDialogFilter>) => mocks.listeners.get('filter_update')!({...structuredClone(folder), ...fields})
  };
}

afterEach(() => {
  dispose?.();
  mocks.tab?.listenerSetter.removeAll();
  mocks.tab?.middlewareHelper.destroy();
  document.body.replaceChildren();
});

const icon = (container: HTMLElement, key: string) => container.querySelector<HTMLButtonElement>(`.folder-icon-picker [data-icon="${key}"]`);
const save = () => mocks.tab.header.querySelector('.btn-confirm').dispatchEvent(new MouseEvent(CLICK_EVENT_NAME, {bubbles: true}));

beforeEach(() => {
  mocks.sent = undefined;
  mocks.emoticon = undefined;
});

test('a picked icon offers Save and is sent with the folder', async() => {
  const {container, offersSave} = await openFolder();
  icon(container, 'home')!.click();
  expect(icon(container, 'home')!.getAttribute('aria-pressed')).toBe('true');
  expect(offersSave()).toBe(true);
  save();
  await vi.waitFor(() => expect(mocks.sent?.emoticon).toBe('🏠'));
});

test('clearing the chosen icon sends the folder without one', async() => {
  mocks.emoticon = '💼';
  const {container, offersSave} = await openFolder();
  expect(icon(container, 'work')!.getAttribute('aria-pressed')).toBe('true');
  expect(offersSave()).toBe(false);
  icon(container, 'work')!.click();
  expect(offersSave()).toBe(true);
  save();
  await vi.waitFor(() => expect(mocks.sent).toBeDefined());
  expect('emoticon' in mocks.sent).toBe(false);
});

test('an icon this app does not know survives an unrelated edit', async() => {
  mocks.emoticon = '🦀';
  const {rename} = await openFolder();
  rename('Work and more');
  save();
  await vi.waitFor(() => expect(mocks.sent?.emoticon).toBe('🦀'));
});
