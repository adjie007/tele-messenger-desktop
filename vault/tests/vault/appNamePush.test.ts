// @vitest-environment jsdom
import {expect, test, vi} from 'vitest';

vi.mock('@lib/serviceWorker/index.service', () => ({
  log: Object.assign(vi.fn(), {error: vi.fn(), warn: vi.fn()}),
  serviceMessagePort: {invoke: vi.fn(), invokeVoid: vi.fn()}
}));

vi.mock('@lib/files/idb', () => ({
  default: class {
    public async get(key: string) {
      if(key === 'push_settings') return {};
      if(key === 'push_lang') return {push_message_nopreview: 'New message'};
      return undefined;
    }

    public async save() {}
  }
}));

vi.mock('@helpers/context', async(importOriginal) => ({
  ...await importOriginal<object>(),
  getWindowClients: async(): Promise<unknown[]> => []
}));

test('a push without a preview is titled with this app\'s name', async() => {
  const showNotification = vi.fn<(title: string, options?: NotificationOptions) => Promise<void>>(async() => {});
  Object.assign(self, {registration: {showNotification}});
  await import('@lib/serviceWorker/push');

  await (self as any).handlePushNotificationObject({custom: {msg_id: '1'}, loc_args: []});

  expect(showNotification.mock.calls[0]?.[0]).toBe('Tele Messenger');
});
