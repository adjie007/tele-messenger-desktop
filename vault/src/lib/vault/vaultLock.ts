import {PinRecord, verifyPin} from './vaultCrypto';

export type LockSnapshot = {failedAttempts: number, lockedUntil: number, clockHighWater: number};

export interface LockPersistence {
  load(): Promise<LockSnapshot>;
  save(snapshot: LockSnapshot): Promise<void>;
}

export type UnlockResult = 'ok' | 'wrong' | 'locked-out' | 'invalid';

type Options = {
  now: () => number,
  monotonic?: () => number,
  persistence: LockPersistence,
  autoLockMs: number,
  onChange?: (locked: boolean) => void
};

export function isValidPin(pin: string) {
  return /^[0-9]{6,8}$/.test(pin);
}

export function lockoutMsFor(failedAttempts: number) {
  if(failedAttempts >= 15) return 300000;
  if(failedAttempts >= 10) return 60000;
  if(failedAttempts >= 5) return 30000;
  return 0;
}

export class VaultLock {
  private snapshot: LockSnapshot;
  private queue: Promise<unknown> = Promise.resolve();
  private unlocked = false;
  private lastActivity = 0;
  private autoLockMs: number;
  // The wall clock can be set by anyone; this deadline follows the process's own clock and only exists until restart.
  private monoDeadline: number | undefined;

  constructor(private options: Options) {
    this.autoLockMs = options.autoLockMs;
  }

  // 0 has no timer: the vault stays open until lock() is called by whoever sees the person leave.
  get locked() {
    if(!this.unlocked) return true;
    if(this.autoLockMs === 0) return false;
    return this.options.now() - this.lastActivity >= this.autoLockMs;
  }

  get autoLock() {
    return this.autoLockMs;
  }

  private mono() {
    return (this.options.monotonic ?? (() => performance.now()))();
  }

  setAutoLockMs(ms: number) {
    this.autoLockMs = ms;
  }

  touch() {
    if(!this.locked) this.lastActivity = this.options.now();
  }

  markUnlocked() {
    const wasLocked = this.locked;
    this.unlocked = true;
    this.lastActivity = this.options.now();
    if(wasLocked) this.options.onChange?.(this.locked);
  }

  lock() {
    if(!this.unlocked) return;
    this.unlocked = false;
    this.options.onChange?.(true);
  }

  async getSnapshot() {
    return {...await this.load()};
  }

  async remainingLockoutMs() {
    const s = await this.load();
    const now = this.options.now();
    let lockedUntil = s.lockedUntil;
    // The clock went back since the last attempt: keep what was left of the delay at that moment and count it down from now.
    if(lockedUntil > 0 && now < s.clockHighWater) {
      lockedUntil = now + Math.max(lockedUntil - s.clockHighWater, 0);
      await this.persist({lockedUntil, clockHighWater: now});
    }
    // A stored value beyond the delay for the current count is tampering or a stale clock: never wait longer than the delay itself.
    const wall = Math.min(Math.max(lockedUntil - now, 0), lockoutMsFor(s.failedAttempts));
    const mono = this.monoDeadline === undefined ? 0 : Math.max(this.monoDeadline - this.mono(), 0);
    return Math.max(wall, mono);
  }

  tryUnlock(pin: string, record: PinRecord): Promise<UnlockResult> {
    const run = this.queue.then(() => this.attempt(pin, record));
    this.queue = run.catch(() => {});
    return run;
  }

  private async load() {
    return this.snapshot ??= await this.options.persistence.load();
  }

  private async persist(patch: Partial<LockSnapshot>) {
    this.snapshot = {...await this.load(), ...patch};
    await this.options.persistence.save(this.snapshot);
  }

  private async attempt(pin: string, record: PinRecord): Promise<UnlockResult> {
    if(!isValidPin(pin)) return 'invalid';
    if(await this.remainingLockoutMs() > 0) return 'locked-out';
    const s = await this.load();
    const now = this.options.now();

    if(await verifyPin(pin, record)) {
      await this.persist({failedAttempts: 0, lockedUntil: 0, clockHighWater: now});
      this.monoDeadline = undefined;
      const wasLocked = this.locked;
      this.unlocked = true;
      this.lastActivity = now;
      if(wasLocked) this.options.onChange?.(this.locked);
      return 'ok';
    }

    const failedAttempts = s.failedAttempts + 1;
    const delay = lockoutMsFor(failedAttempts);
    this.monoDeadline = delay ? this.mono() + delay : undefined;
    await this.persist({failedAttempts, clockHighWater: now, lockedUntil: delay ? now + delay : 0});
    return 'wrong';
  }
}
