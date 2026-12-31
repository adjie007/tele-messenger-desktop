// @vitest-environment jsdom
import {beforeEach, describe, expect, test, vi} from 'vitest';
import {stubBrowserGlobals} from '@/tests/helpers/browserGlobals';
import showPeerPopup from '@components/popups/peer';
import I18n from '@lib/langPack';

vi.mock('@lib/apiManagerProxy', () => import('@/tests/mocks/stubModule'));

beforeEach(() => stubBrowserGlobals());

describe('the app never titles anything with the official app\'s name', () => {
  test('a popup given no title shows this app\'s name', async() => {
    showPeerPopup('popup-without-title');

    const title = await vi.waitFor(() => {
      const element = document.querySelector('.popup-without-title .popup-title .i18n') as HTMLElement;
      expect(element).toBeTruthy();
      return element;
    });

    expect((I18n.weakMap.get(title) as InstanceType<typeof I18n.IntlElement>).key).toBe('Vault.Notification.Title');
  });
});
