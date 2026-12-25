import {createSignal, onCleanup} from 'solid-js';
import EventListenerBase from '@helpers/eventListenerBase';

export type FolderTabsMode = 'icon' | 'iconName' | 'name';

export type FolderTabsModeStore = {
  read: () => string | null,
  write: (mode: FolderTabsMode) => void
};

const KEY = 'vault.folderTabsMode';
const MODES: FolderTabsMode[] = ['icon', 'iconName', 'name'];

export class FolderTabsModePreference extends EventListenerBase<{change: (mode: FolderTabsMode) => void}> {
  private mode: FolderTabsMode = 'iconName';

  constructor(private store: FolderTabsModeStore) {
    super();
    try {
      const stored = store.read() as FolderTabsMode;
      if(MODES.includes(stored)) this.mode = stored;
    } catch{}
  }

  get() {
    return this.mode;
  }

  set(mode: FolderTabsMode) {
    if(this.mode === mode) return;
    this.mode = mode;
    try {
      this.store.write(mode);
    } catch{}
    this.dispatchEvent('change', mode);
  }
}

export const folderTabsMode = new FolderTabsModePreference({
  read: () => localStorage.getItem(KEY),
  write: (mode) => localStorage.setItem(KEY, mode)
});

export function useFolderTabsMode() {
  const [mode, setMode] = createSignal(folderTabsMode.get());
  const onChange = (next: FolderTabsMode) => setMode(() => next);
  folderTabsMode.addEventListener('change', onChange);
  onCleanup(() => folderTabsMode.removeEventListener('change', onChange));
  return mode;
}
