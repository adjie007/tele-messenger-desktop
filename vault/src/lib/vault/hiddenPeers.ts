const MAX_PAGES = 200;

type Page<D> = {dialogs: D[], isEnd: boolean};

export function subtractHidden<T>(keys: ReadonlySet<T>, hidden: ReadonlySet<T>): ReadonlySet<T> {
  if(!hidden.size) return keys;
  const out = new Set<T>();
  for(const key of keys) {
    if(!hidden.has(key)) out.add(key);
  }

  return out;
}

// A page made only of hidden chats must not end the list: the caller pages by the last row it receives, so an empty page would
// stop the loading with chats still waiting behind it. Continue from the last hidden row instead.
export async function pageWithoutHidden<D extends {peerId: number}, R extends Page<D>>(
  fetch: (offsetIndex?: number) => R | Promise<R>,
  offsetIndex: number | undefined,
  hidden: ReadonlySet<number>,
  indexOf: (dialog: D) => number
): Promise<R> {
  let offset = offsetIndex;
  let page!: R;
  for(let i = 0; i < MAX_PAGES; ++i) {
    page = await fetch(offset);
    if(!hidden.size) return page;

    const visible = page.dialogs.filter((dialog) => !hidden.has(dialog.peerId));
    if(visible.length || page.isEnd || !page.dialogs.length) return {...page, dialogs: visible};

    const next = indexOf(page.dialogs[page.dialogs.length - 1]);
    if(next === offset) break;
    offset = next;
  }

  return {...page, dialogs: [], isEnd: true};
}
