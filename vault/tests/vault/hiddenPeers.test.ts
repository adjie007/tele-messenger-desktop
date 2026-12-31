// @vitest-environment jsdom
import {pageWithoutHidden, subtractHidden} from '@lib/vault/hiddenPeers';

type Dialog = {peerId: number, index: number};
type Page = {dialogs: Dialog[], isEnd: boolean, count: number};

const d = (peerId: number): Dialog => ({peerId, index: 1000 - peerId});

// pages of a folder holding peers 1..8, 2 rows each, ordered by index (higher first = lower peerId first)
function makeFetch(all: Dialog[], limit = 2) {
  const calls: (number | undefined)[] = [];
  const fetch = (offsetIndex?: number): Page => {
    calls.push(offsetIndex);
    const start = offsetIndex === undefined ? 0 : all.findIndex((x) => x.index < offsetIndex);
    const from = start === -1 ? all.length : start;
    const dialogs = all.slice(from, from + limit);
    return {dialogs, isEnd: from + limit >= all.length, count: all.length};
  };
  return {fetch, calls};
}

const all = [1, 2, 3, 4, 5, 6, 7, 8].map(d);
const indexOf = (x: Dialog) => x.index;

describe('subtractHidden', () => {
  it('returns the same set when nothing is hidden', () => {
    const keys = new Set([1, 2]);
    expect(subtractHidden(keys, new Set())).toBe(keys);
  });

  it('removes hidden keys without touching the original', () => {
    const keys = new Set([1, 2, 3]);
    expect([...subtractHidden(keys, new Set([2]))]).toEqual([1, 3]);
    expect(keys.size).toBe(3);
  });
});

describe('pageWithoutHidden', () => {
  it('returns the page unchanged when nothing is hidden', async() => {
    const {fetch} = makeFetch(all);
    const page = await pageWithoutHidden(fetch, undefined, new Set(), indexOf);
    expect(page.dialogs.map((x) => x.peerId)).toEqual([1, 2]);
  });

  it('drops hidden rows from a page', async() => {
    const {fetch} = makeFetch(all);
    const page = await pageWithoutHidden(fetch, undefined, new Set([2]), indexOf);
    expect(page.dialogs.map((x) => x.peerId)).toEqual([1]);
    expect(page.isEnd).toBe(false);
  });

  it('keeps loading when a whole page is hidden, so later chats still appear', async() => {
    const {fetch, calls} = makeFetch(all);
    const page = await pageWithoutHidden(fetch, undefined, new Set([1, 2, 3, 4]), indexOf);
    expect(page.dialogs.map((x) => x.peerId)).toEqual([5, 6]);
    expect(calls.length).toBe(3);
  });

  it('ends with an empty page when everything after the offset is hidden', async() => {
    const {fetch} = makeFetch(all);
    const tail = await pageWithoutHidden(fetch, all[3].index, new Set([5, 6, 7, 8]), indexOf);
    expect(tail.dialogs).toEqual([]);
    expect(tail.isEnd).toBe(true);
  });

  it('does not loop forever when the source stops advancing', async() => {
    const stuck = (): Page => ({dialogs: [d(1), d(2)], isEnd: false, count: 9});
    const page = await pageWithoutHidden(stuck, undefined, new Set([1, 2]), indexOf);
    expect(page.dialogs).toEqual([]);
    expect(page.isEnd).toBe(true);
  });

  it('works with a source that answers synchronously and with promises', async() => {
    const {fetch} = makeFetch(all);
    const asyncFetch = async(o?: number) => fetch(o);
    const page = await pageWithoutHidden(asyncFetch, undefined, new Set([1]), indexOf);
    expect(page.dialogs.map((x) => x.peerId)).toEqual([2]);
  });
});
