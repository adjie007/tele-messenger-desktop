// @vitest-environment jsdom
import {hashPin, PinRecord} from '@lib/vault/vaultCrypto';
import {isValidPin, LockPersistence, LockSnapshot, lockoutMsFor, VaultLock} from '@lib/vault/vaultLock';

const PIN = '000123';
const WRONG = '999999';
let record: PinRecord;

beforeAll(async() => {
  record = await hashPin(PIN);
});

function memoryPersistence(initial?: LockSnapshot): LockPersistence & {data: LockSnapshot} {
  const p = {
    data: initial ?? {failedAttempts: 0, lockedUntil: 0, clockHighWater: 0},
    load: async() => ({...p.data}),
    save: async(s: LockSnapshot) => {p.data = {...s};}
  };
  return p;
}

function make(opts: {time?: {t: number}, mono?: {t: number}, persistence?: ReturnType<typeof memoryPersistence>, autoLockMs?: number} = {}) {
  const time = opts.time ?? {t: 1000};
  const mono = opts.mono ?? {t: 0};
  const persistence = opts.persistence ?? memoryPersistence();
  const lock = new VaultLock({now: () => time.t, monotonic: () => mono.t, persistence, autoLockMs: opts.autoLockMs ?? 60000});
  const advance = (ms: number) => {
    time.t += ms;
    mono.t += ms;
  };
  return {lock, time, mono, persistence, advance};
}

describe('isValidPin', () => {
  it('accepts only 6 to 8 digits', () => {
    for(const ok of ['123456', '12345678', '000000']) expect(isValidPin(ok)).toBe(true);
    for(const bad of ['12345', '123456789', '12a456', '', ' 123456', '١٢٣٤٥٦']) expect(isValidPin(bad)).toBe(false);
  });
});

describe('lockoutMsFor', () => {
  it('grows with failed attempts and stops at 5 minutes', () => {
    expect(lockoutMsFor(0)).toBe(0);
    expect(lockoutMsFor(4)).toBe(0);
    expect(lockoutMsFor(5)).toBe(30000);
    expect(lockoutMsFor(9)).toBe(30000);
    expect(lockoutMsFor(10)).toBe(60000);
    expect(lockoutMsFor(15)).toBe(300000);
    expect(lockoutMsFor(40)).toBe(300000);
  });
});

describe('VaultLock', () => {
  it('unlocks with the right PIN, including leading zeros', async() => {
    const {lock} = make();
    expect(lock.locked).toBe(true);
    expect(await lock.tryUnlock(PIN, record)).toBe('ok');
    expect(lock.locked).toBe(false);
  });

  it('rejects a malformed PIN without counting it', async() => {
    const {lock, persistence} = make();
    expect(await lock.tryUnlock('12', record)).toBe('invalid');
    expect((await lock.getSnapshot()).failedAttempts).toBe(0);
    expect(persistence.data.failedAttempts).toBe(0);
  });

  it('locks out after 5 wrong PINs, even for the right one, until the delay passes', async() => {
    const {lock, advance} = make();
    for(let i = 0; i < 5; ++i) expect(await lock.tryUnlock(WRONG, record)).toBe('wrong');
    expect(await lock.tryUnlock(PIN, record)).toBe('locked-out');
    expect(await lock.remainingLockoutMs()).toBeGreaterThan(0);
    advance(30001);
    expect(await lock.tryUnlock(PIN, record)).toBe('ok');
    expect((await lock.getSnapshot()).failedAttempts).toBe(0);
  });

  it('does not shorten the delay when the clock is turned back', async() => {
    const {lock, time} = make();
    for(let i = 0; i < 5; ++i) await lock.tryUnlock(WRONG, record);
    time.t = 0;
    expect(await lock.remainingLockoutMs()).toBeGreaterThanOrEqual(30000);
    expect(await lock.tryUnlock(PIN, record)).toBe('locked-out');
  });

  it('counts the delay down after the clock is turned far back', async() => {
    const {lock, time, advance} = make();
    for(let i = 0; i < 5; ++i) await lock.tryUnlock(WRONG, record);
    time.t = 1000 - 86400000;
    expect(await lock.remainingLockoutMs()).toBeLessThanOrEqual(30000);
    advance(10000);
    const left = await lock.remainingLockoutMs();
    expect(left).toBeGreaterThan(15000);
    expect(left).toBeLessThanOrEqual(20000);
    advance(20001);
    expect(await lock.tryUnlock(PIN, record)).toBe('ok');
  });

  it('does not skip the delay when the clock is moved forward', async() => {
    const {lock, time} = make();
    for(let i = 0; i < 5; ++i) await lock.tryUnlock(WRONG, record);
    time.t += 3600000;
    expect(await lock.tryUnlock(PIN, record)).toBe('locked-out');
  });

  it('is not pushed far into the future by a clock that was once ahead', async() => {
    const {lock, time, advance} = make({time: {t: 5e12}});
    for(let i = 0; i < 5; ++i) await lock.tryUnlock(WRONG, record);
    time.t = 1000;
    expect(await lock.remainingLockoutMs()).toBeLessThanOrEqual(30000);
    advance(30001);
    expect(await lock.tryUnlock(PIN, record)).toBe('ok');
  });

  it('keeps counting across restarts', async() => {
    const first = make();
    for(let i = 0; i < 4; ++i) await first.lock.tryUnlock(WRONG, record);
    const second = make({persistence: first.persistence, time: first.time, mono: first.mono});
    expect(await second.lock.tryUnlock(WRONG, record)).toBe('wrong');
    expect(await second.lock.tryUnlock(PIN, record)).toBe('locked-out');
  });

  it('counts two simultaneous wrong attempts exactly twice', async() => {
    const {lock} = make();
    const results = await Promise.all([lock.tryUnlock(WRONG, record), lock.tryUnlock(WRONG, record)]);
    expect(results).toEqual(['wrong', 'wrong']);
    expect((await lock.getSnapshot()).failedAttempts).toBe(2);
  });

  it('locks again after the auto-lock time, and touch() postpones it', async() => {
    const {lock, advance} = make({autoLockMs: 60000});
    await lock.tryUnlock(PIN, record);
    advance(59000);
    lock.touch();
    advance(59000);
    expect(lock.locked).toBe(false);
    advance(2000);
    expect(lock.locked).toBe(true);
  });

  it('with auto-lock 0 stays unlocked until lock() is called', async() => {
    const {lock, advance} = make({autoLockMs: 0});
    expect(await lock.tryUnlock(PIN, record)).toBe('ok');
    advance(3600000);
    expect(lock.locked).toBe(false);
    lock.lock();
    expect(lock.locked).toBe(true);
  });

  it('lock() locks at once and notifies', async() => {
    const seen: boolean[] = [];
    const time = {t: 1000};
    const lock = new VaultLock({now: () => time.t, monotonic: () => time.t, persistence: memoryPersistence(), autoLockMs: 60000, onChange: (l) => seen.push(l)});
    await lock.tryUnlock(PIN, record);
    lock.lock();
    expect(lock.locked).toBe(true);
    expect(seen).toEqual([false, true]);
  });
});
