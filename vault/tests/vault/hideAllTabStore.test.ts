// @vitest-environment jsdom
import type {MyDialogFilter} from '@lib/storages/filters';
import makeDialogFilter from '@/tests/helpers/dialogFilter';
import pause from '@helpers/schedulers/pause';

const mocks = vi.hoisted(() => {
  const rootScope = {
    managers: {
      dialogsStorage: {
        getFolderUnreadCount: vi.fn(async() => ({
          unreadUnmutedCount: 0,
          unreadCount: 0,
          unreadMentionsCount: 0
        })),
        getFolderDialogsCount: vi.fn(async() => 0)
      },
      filtersStorage: {
        isFilterIdAvailable: vi.fn(async() => true)
      }
    },
    addEventListener: vi.fn(),
    dispatchEvent: vi.fn()
  };

  return {rootScope};
});

vi.mock('@lib/rootScope', () => ({default: mocks.rootScope}));

async function openStore(filters: MyDialogFilter[]) {
  const useFolders = (await import('@stores/folders')).default;
  const store = useFolders();
  store.setOnClick(() => vi.fn());
  await store.hydrateFilters(filters);
  return store;
}

const ids = (store: Awaited<ReturnType<typeof openStore>>) => store.visibleFolderItems().map(({id}) => id);

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('hiding the All tab in the folders store', () => {
  it('removes the All tab from the visible tabs and puts it back when turned off', async() => {
    const store = await openStore([makeDialogFilter(0, 0), makeDialogFilter(2, 2), makeDialogFilter(3, 3)]);
    const {hideAllTab} = await import('@lib/vault/hideAllTab');
    hideAllTab.load(1);
    expect(ids(store)).toEqual([0, 2, 3]);

    hideAllTab.setEnabled(true);
    expect(ids(store)).toEqual([2, 3]);
    expect(store.getFolderIndex(0)).toBe(-1);
    expect(store.getFolderIndex(2)).toBe(0);

    hideAllTab.setEnabled(false);
    expect(ids(store)).toEqual([0, 2, 3]);
  });

  it('leaves no visible tab when All is the only one and it is hidden', async() => {
    const store = await openStore([makeDialogFilter(0, 0)]);
    const {hideAllTab} = await import('@lib/vault/hideAllTab');
    hideAllTab.load(1);
    hideAllTab.setEnabled(true);

    expect(ids(store)).toEqual([]);
    expect(store.selectedFolderIndex()).toBe(-1);
  });

  it('starts hidden when the account had it turned on', async() => {
    localStorage.setItem('vault.hideAllTab.1', '1');
    const {hideAllTab} = await import('@lib/vault/hideAllTab');
    hideAllTab.load(1);

    const store = await openStore([makeDialogFilter(0, 0), makeDialogFilter(2, 2)]);
    expect(ids(store)).toEqual([2]);

    await pause(0);
  });

  it('keeps the setting of each account apart', async() => {
    const store = await openStore([makeDialogFilter(0, 0), makeDialogFilter(2, 2)]);
    const {hideAllTab} = await import('@lib/vault/hideAllTab');
    hideAllTab.load(1);
    hideAllTab.setEnabled(true);
    expect(ids(store)).toEqual([2]);

    hideAllTab.load(2);
    expect(ids(store)).toEqual([0, 2]);
  });
});
