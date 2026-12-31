// @vitest-environment jsdom
import {render} from 'solid-js/web';

vi.mock('@lib/langPack', () => ({default: {format: (key: string) => key}}));

let dispose: VoidFunction;
let host: HTMLElement;

async function mount(selected: any, onPick: (emoticon: string | undefined) => void) {
  const {default: FolderIconPicker} = await import('@components/vault/folderIconPicker');
  host = document.createElement('div');
  document.body.append(host);
  dispose = render(() => <FolderIconPicker selected={selected} onPick={onPick} />, host);
}

const buttons = () => Array.from(host.querySelectorAll('button'));

describe('folder icon picker', () => {
  afterEach(() => {
    dispose();
    host.remove();
  });

  test('offers every icon, named, with the current one pressed', async() => {
    await mount('work', () => {});
    expect(buttons()).toHaveLength(30);
    expect(buttons().every((button) => !!button.getAttribute('aria-label'))).toBe(true);
    expect(buttons().filter((button) => button.getAttribute('aria-pressed') === 'true').map((button) => button.dataset.icon)).toEqual(['work']);
  });

  test('picks an emoticon, and clicking the pressed one clears it', async() => {
    const onPick = vi.fn();
    await mount('work', onPick);
    buttons().find((button) => button.dataset.icon === 'home')!.click();
    expect(onPick).toHaveBeenLastCalledWith('🏠');
    buttons().find((button) => button.dataset.icon === 'work')!.click();
    expect(onPick).toHaveBeenLastCalledWith(undefined);
  });
});
