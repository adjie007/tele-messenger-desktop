// How many chats wait to be read, and when the icons are told. Nothing here marks anything as read.

type CounterDeps = {
  accounts: () => Promise<number[]>,
  current: () => number,
  hiddenIds: (account: number) => Promise<string[]>,
  pushHidden: (account: number, ids: PeerId[]) => Promise<unknown>,
  unread: (account: number) => Promise<number>
};

export function createUnreadCounter(deps: CounterDeps) {
  const pushed = new Map<number, string>();

  // The open account's hidden chats reach its worker when it is loaded; the other accounts' have to be handed over here,
  // or their hidden chats would be counted.
  async function countAccount(account: number) {
    try {
      if(account !== deps.current()) {
        const ids = (await deps.hiddenIds(account)).map(Number) as PeerId[];
        const key = ids.join();
        if(pushed.get(account) !== key) {
          await deps.pushHidden(account, ids);
          pushed.set(account, key);
        }
      }

      return await deps.unread(account) || 0;
    } catch(err) {
      return 0;
    }
  }

  return async() => {
    const counts = await Promise.all((await deps.accounts()).map(countAccount));
    return counts.reduce((sum, count) => sum + count, 0);
  };
}

export const badgeLabel = (count: number) => count > 99 ? '99+' : '' + count;

type BadgeDeps = {
  count: () => Promise<number>,
  show: (count: number) => Promise<unknown>
};

export function createUnreadBadge(deps: BadgeDeps) {
  let shown: number | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  function update(force: boolean) {
    const run = queue.then(async() => {
      const count = await deps.count();
      if(!force && count === shown) return;
      shown = undefined;
      await deps.show(count);
      shown = count;
    }).catch(() => {});
    queue = run;
    return run;
  }

  return {
    refresh: () => update(false),
    resend: () => update(true)
  };
}
