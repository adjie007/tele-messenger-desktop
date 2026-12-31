// @vitest-environment jsdom
import IS_WEB_AUTHN_SUPPORTED from '@environment/webAuthn';
import generated from '@lib/settingsSearch/generated';
import {getEntries} from '@lib/settingsSearch/registry';

test('passkeys are off and settings search does not offer them', () => {
  expect(IS_WEB_AUTHN_SUPPORTED).toBe(false);
  expect(generated.entries.some((entry) => entry.titleLangKey === 'Privacy.Passkeys')).toBe(true);
  expect(getEntries().filter((entry) => /passkey/i.test(entry.titleLangKey))).toEqual([]);
});
