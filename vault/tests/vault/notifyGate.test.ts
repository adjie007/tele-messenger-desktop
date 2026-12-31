// @vitest-environment jsdom
import {NotifyGate} from '@lib/vault/notifyGate';

function make(info: Record<number, {ids: string[], mode: 'silent' | 'masked' | 'normal'}>) {
  const loads: number[] = [];
  const listeners: ((account: number) => void)[] = [];
  const gate = new NotifyGate({
    vault: {
      getHiddenChatIds: async(a: number) => {loads.push(a); return info[a].ids;},
      getSettings: async(a: number) => ({autoLockMs: 0 as const, notifyMode: info[a].mode, captureProtection: true, helloEnabled: false}),
      status: async() => 'unlocked' as const,
      addEventListener: (_: 'change', cb: (account: number) => void) => {listeners.push(cb);}
    }
  });
  return {gate, loads, change: (a: number) => listeners.forEach((l) => l(a))};
}

describe('NotifyGate', () => {
  it('shows a chat that is not hidden, whatever the mode', async() => {
    const {gate} = make({1: {ids: ['5'], mode: 'silent'}});
    expect(await gate.actionFor(1, 9)).toBe('show');
  });

  it('drops, masks or shows a hidden chat by the mode', async() => {
    expect(await make({1: {ids: ['5'], mode: 'silent'}}).gate.actionFor(1, 5)).toBe('drop');
    expect(await make({1: {ids: ['5'], mode: 'masked'}}).gate.actionFor(1, 5)).toBe('mask');
    expect(await make({1: {ids: ['5'], mode: 'normal'}}).gate.actionFor(1, 5)).toBe('show');
  });

  it('keeps accounts apart', async() => {
    const {gate} = make({1: {ids: ['5'], mode: 'silent'}, 2: {ids: [], mode: 'silent'}});
    expect(await gate.actionFor(1, 5)).toBe('drop');
    expect(await gate.actionFor(2, 5)).toBe('show');
  });

  it('reads the vault once until it changes', async() => {
    const {gate, loads, change} = make({1: {ids: ['5'], mode: 'silent'}});
    await gate.actionFor(1, 5);
    await gate.actionFor(1, 5);
    expect(loads).toEqual([1]);
    change(1);
    await gate.actionFor(1, 5);
    expect(loads).toEqual([1, 1]);
  });

  it('hides the notification when the vault cannot be read', async() => {
    const gate = new NotifyGate({
      vault: {
        getHiddenChatIds: async() => {throw new Error('boom');},
        getSettings: async() => ({autoLockMs: 0 as const, notifyMode: 'normal' as const, captureProtection: true, helloEnabled: false}),
        status: async() => 'unlocked' as const,
        addEventListener: () => {}
      }
    });
    expect(await gate.actionFor(1, 5)).toBe('drop');
  });

  it('shows everything where there is no vault at all (outside the desktop app)', async() => {
    const gate = new NotifyGate({
      vault: {
        getHiddenChatIds: async() => [],
        getSettings: async() => {throw new Error('no store');},
        status: async() => 'unavailable' as const,
        addEventListener: () => {}
      }
    });
    expect(await gate.actionFor(1, 5)).toBe('show');
  });
});
