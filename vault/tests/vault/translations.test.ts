// @vitest-environment jsdom
import lang from '@/lang';
import langSign from '@/langSign';
import {applyTranslations, TRANSLATIONS, translationCode} from '@lib/vault/lang';

const OURS = /^(Vault\.|Update\.|TeleNotify\.|Tele\.|ExportChat\.|Login\.Unofficial$)/;
const english = Object.fromEntries(Object.entries({...lang, ...langSign}).filter(([key]) => OURS.test(key))) as Record<string, string>;
const placeholders = (value: string) => (value.match(/%(\d\$)?[sd]/g) || []).sort().join();

describe('translations of the strings this app adds', () => {
  test('English is English', () => {
    expect(english['ExportChat.Menu']).toBe('Export chat to HTML');
  });

  test('covers the fifteen languages with English', () => {
    expect(Object.keys(TRANSLATIONS).sort()).toEqual(['ar', 'de', 'es', 'fa', 'fr', 'id', 'it', 'ko', 'ms', 'nl', 'pt-br', 'ru', 'tr', 'uk']);
  });

  test.each(Object.keys(TRANSLATIONS))('%s has every string with the same placeholders', (code) => {
    const strings = TRANSLATIONS[code];
    expect(Object.keys(strings).sort()).toEqual(Object.keys(english).sort());
    for(const key in english) {
      expect(strings[key].trim()).not.toBe('');
      expect([key, placeholders(strings[key])]).toEqual([key, placeholders(english[key])]);
    }
  });

  test('resolves region and unknown codes', () => {
    expect(translationCode('pt-br')).toBe('pt-br');
    expect(translationCode('PT-BR')).toBe('pt-br');
    expect(translationCode('ms-my')).toBe('ms');
    expect(translationCode('pt')).toBe('pt-br');
    expect(translationCode('en')).toBeUndefined();
    expect(translationCode('ja')).toBeUndefined();
    expect(translationCode(undefined!)).toBeUndefined();
  });

  test('replaces the English stand-ins of a pack and adds the missing ones', () => {
    const strings: any[] = [
      {_: 'langPackString', key: 'Tele.FolderTabs', value: 'Folder tabs', local: true},
      {_: 'langPackString', key: 'FilterNew', value: 'Folder baru'}
    ];
    applyTranslations(strings, 'id');
    const value = (key: string) => strings.filter((string) => string.key === key).map((string) => string.value);
    expect(value('Tele.FolderTabs')).toEqual([TRANSLATIONS['id']['Tele.FolderTabs']]);
    expect(value('Vault.Title')).toEqual([TRANSLATIONS['id']['Vault.Title']]);
    expect(value('FilterNew')).toEqual(['Folder baru']);
  });

  test('does not mark a translation as an English stand-in, which a right-to-left pack would read left to right', () => {
    const strings: any[] = [{_: 'langPackString', key: 'Vault.Title', value: 'Hidden Chats', local: true}];
    applyTranslations(strings, 'ar');
    expect(strings.filter((string) => string.local)).toEqual([]);
  });

  test('leaves an untranslated language in English', () => {
    const strings: any[] = [{_: 'langPackString', key: 'Vault.Title', value: 'Hidden Chats', local: true}];
    applyTranslations(strings, 'ja');
    expect(strings).toHaveLength(1);
    expect(strings[0].value).toBe('Hidden Chats');
  });
});
