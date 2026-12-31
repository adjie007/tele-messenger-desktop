// @vitest-environment jsdom
import {FolderTabsModePreference} from '@lib/vault/folderTabsMode';

function memory(initial: string | null = null) {
  let value = initial;
  return {read: () => value, write: (next: string) => { value = next; }};
}

describe('folder tabs mode', () => {
  test('is icon and name by default, also for an unknown stored value', () => {
    expect(new FolderTabsModePreference(memory()).get()).toBe('iconName');
    expect(new FolderTabsModePreference(memory('big')).get()).toBe('iconName');
  });

  test('keeps a choice and announces a change once', () => {
    const store = memory();
    const preference = new FolderTabsModePreference(store);
    const change = vi.fn();
    preference.addEventListener('change', change);
    preference.set('icon');
    preference.set('icon');
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith('icon');
    expect(new FolderTabsModePreference(store).get()).toBe('icon');
  });

  test('still works when storage refuses', () => {
    const refuse = () => { throw new Error('denied'); };
    const preference = new FolderTabsModePreference({read: refuse, write: refuse});
    expect(preference.get()).toBe('iconName');
    expect(() => preference.set('name')).not.toThrow();
    expect(preference.get()).toBe('name');
  });
});
