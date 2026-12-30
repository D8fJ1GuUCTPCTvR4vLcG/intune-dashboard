import type { ResumableList } from '../data/source';

/** List of the demo that arrives in one piece. */
export function demoList<T>(read: (signal: AbortSignal) => Promise<T[]>): ResumableList<T> {
  let items: T[] = [];
  return {
    get count() {
      return items.length;
    },
    get items() {
      return items;
    },
    load: async ({ signal }) => (items = await read(signal)),
  };
}
