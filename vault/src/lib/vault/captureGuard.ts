type Deps = {
  apply: (on: boolean) => Promise<unknown>,
  isEnabled: () => Promise<boolean>
};

// Keeps the window out of screenshots and recordings while something private is on it. Each reason holds the
// protection until it lets go; the native call is made only when the state actually changes.
export class CaptureGuard {
  private reasons = 0;
  private applied = false;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private deps: Deps) {}

  hold() {
    ++this.reasons;
    void this.refresh();
    let released = false;
    return () => {
      if(released) return;
      released = true;
      --this.reasons;
      void this.refresh();
    };
  }

  refresh() {
    const run = this.queue.then(async() => {
      const want = this.reasons > 0 && await this.deps.isEnabled();
      if(want === this.applied) return;
      await this.deps.apply(want);
      this.applied = want;
    }).catch(() => {});
    this.queue = run;
    return run;
  }
}
