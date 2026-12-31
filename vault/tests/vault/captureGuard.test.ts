// @vitest-environment jsdom
import {CaptureGuard} from '@lib/vault/captureGuard';

function make(enabled = true) {
  const calls: boolean[] = [];
  const state = {enabled};
  const guard = new CaptureGuard({
    apply: async(on) => {calls.push(on);},
    isEnabled: async() => state.enabled
  });
  return {guard, calls, state};
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('CaptureGuard', () => {
  it('protects while any reason is held and releases when the last one goes', async() => {
    const {guard, calls} = make();
    const a = guard.hold();
    const b = guard.hold();
    await tick();
    expect(calls).toEqual([true]);
    a();
    await tick();
    expect(calls).toEqual([true]);
    b();
    await tick();
    expect(calls).toEqual([true, false]);
  });

  it('ignores a reason released twice', async() => {
    const {guard, calls} = make();
    const a = guard.hold();
    const b = guard.hold();
    a();
    a();
    await tick();
    expect(calls).toEqual([true]);
    b();
    await tick();
    expect(calls).toEqual([true, false]);
  });

  it('does nothing when the setting is off', async() => {
    const {guard, calls} = make(false);
    guard.hold();
    await tick();
    expect(calls).toEqual([]);
  });

  it('follows the setting when it is switched while a reason is held', async() => {
    const {guard, calls, state} = make(true);
    guard.hold();
    await tick();
    state.enabled = false;
    await guard.refresh();
    expect(calls).toEqual([true, false]);
  });

  it('does not throw when the native call fails', async() => {
    const guard = new CaptureGuard({apply: async() => {throw new Error('no window');}, isEnabled: async() => true});
    expect(() => guard.hold()).not.toThrow();
    await tick();
  });
});
