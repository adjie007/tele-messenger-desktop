// @vitest-environment jsdom
import {render} from 'solid-js/web';
import {folderTabsMode} from '@lib/vault/folderTabsMode';

vi.mock('@lib/langPack', () => ({i18n: (key: string) => document.createTextNode(key)}));
vi.mock('@lib/apiManagerProxy', () => ({default: {getState: async() => ({})}}));
vi.mock('@components/section', () => ({default: (props: {children: any}) => props.children}));
vi.mock('@components/rowTsx', () => {
  const Row = (props: {children: any}) => props.children;
  Row.RadioField = (props: {children: any}) => props.children;
  Row.Title = (props: {children: any}) => props.children;
  return {default: Row};
});

let dispose: VoidFunction;
let host: HTMLElement;

afterEach(() => {
  dispose();
  host.remove();
  folderTabsMode.set('iconName');
});

test('the three choices show the current mode and change it', async() => {
  const {default: FolderTabsSettings} = await import('@components/vault/folderTabsSettings');
  document.body.append(host = document.createElement('div'));
  dispose = render(() => <FolderTabsSettings />, host);
  const radios = Array.from(host.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  expect(radios.map((radio) => radio.value)).toEqual(['icon', 'iconName', 'name']);
  expect(radios.map((radio) => radio.checked)).toEqual([false, true, false]);
  radios[0].click();
  expect(folderTabsMode.get()).toBe('icon');
});
