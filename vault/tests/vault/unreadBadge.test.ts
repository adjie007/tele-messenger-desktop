// @vitest-environment jsdom
import {badgeLabel, createUnreadBadge, createUnreadCounter} from '@lib/vault/unreadBadge';

function counter(counts: Record<number, number>, hidden: Record<number, string[] | Error> = {}, current = 1) {
  const pushed: [number, number[]][] = [];
  const count = createUnreadCounter({
    accounts: async() => Object.keys(counts).map(Number),
    current: () => current,
    hiddenIds: async(account) => {
      const ids = hidden[account] ?? [];
      if(ids instanceof Error) throw ids;
      return ids;
    },
    pushHidden: async(account, ids) => void pushed.push([account, ids]),
    unread: async(account) => counts[account]
  });
  return {count, pushed};
}

describe('unread badge count', () => {
  test('adds up every account', async() => {
    expect(await counter({1: 2, 2: 3}).count()).toBe(5);
  });

  test('gives another account its hidden chats before counting it, once until the list changes', async() => {
    const hidden: Record<number, string[]> = {1: ['10'], 2: ['20']};
    const {count, pushed} = counter({1: 0, 2: 1}, hidden);
    await count();
    await count();
    expect(pushed).toEqual([[2, [20]]]);

    hidden[2] = ['20', '21'];
    await count();
    expect(pushed).toEqual([[2, [20]], [2, [20, 21]]]);
  });

  test('leaves out another account whose Vault cannot be read', async() => {
    expect(await counter({1: 2, 2: 3}, {2: new Error('broken')}).count()).toBe(2);
  });

  test('labels', () => {
    expect([1, 99, 100].map(badgeLabel)).toEqual(['1', '99', '99+']);
  });
});

describe('unread badge', () => {
  function badge(value: {count: number}) {
    const shown: number[] = [];
    const controller = createUnreadBadge({
      count: async() => value.count,
      show: async(count) => void shown.push(count)
    });
    return {controller, shown};
  }

  test('is sent only when the number changes, and again when asked', async() => {
    const value = {count: 0};
    const {controller, shown} = badge(value);
    await controller.refresh();
    await controller.refresh();
    value.count = 4;
    await controller.refresh();
    await controller.resend();
    value.count = 0;
    await controller.refresh();
    expect(shown).toEqual([0, 4, 4, 0]);
  });

  test('tries again after a failed send', async() => {
    let calls = 0;
    const controller = createUnreadBadge({
      count: async() => 1,
      show: async() => {
        if(++calls === 1) throw new Error('no window');
      }
    });
    await controller.refresh();
    await controller.refresh();
    expect(calls).toBe(2);
  });
});
