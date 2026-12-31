// @vitest-environment jsdom
import {describe, expect, it, vi} from 'vitest';
import generateTitleIcons from '@components/generateTitleIcons';
import {User} from '@layer';
import I18n from '@lib/langPack';

// these pull the whole app into the test, and a user with no status never reaches them
vi.mock('@lib/apiManagerProxy', () => ({default: {}}));
vi.mock('@lib/solidjs/hotReloadGuardProvider', () => ({hotReloadGuard: {}}));
vi.mock('@components/wrappers/emojiStatus', () => ({default: vi.fn()}));
vi.mock('@components/wrappers/customEmojiSimple', () => ({wrapAdaptiveCustomEmoji: vi.fn()}));
vi.mock('@components/generatePremiumIcon', () => ({default: vi.fn()}));

const icons = async(pFlags: User.user['pFlags'], mutualContact = true) => {
  const {elements} = await generateTitleIcons({
    peerId: 1 as PeerId,
    peer: {_: 'user', id: 1, pFlags},
    mutualContact,
    wrapOptions: {}
  });
  return elements.filter((element) => element.classList.contains('mutual-contact-icon'));
};

describe('mutual contact mark', () => {
  it('marks a contact who saved this account too', async() => {
    const [icon] = await icons({contact: true, mutual_contact: true});
    expect(icon.textContent).toBe('⇄');
    expect(icon.getAttribute('aria-label')).toBe(I18n.format('Vault.MutualContact', true));
  });

  it('stays off for a one-sided contact, for oneself, and where it was not asked for', async() => {
    expect(await icons({contact: true})).toEqual([]);
    expect(await icons({self: true, mutual_contact: true})).toEqual([]);
    expect(await icons({mutual_contact: true}, false)).toEqual([]);
  });
});
