import { GraphError, graphGet, type GraphOptions, type Page } from './client';

/** A list that keeps its pages when loading stops, and continues with the missing page. */
export interface PagedLoad<T, Context = GraphOptions> {
  readonly count: number;
  /** Entries received so far. */
  readonly items: T[];
  /** Resolves with all entries. Returns at once if the list is complete. */
  load: (context: Context, onPage?: () => void) => Promise<T[]>;
}

const isRejected = (error: unknown) => error instanceof GraphError && (error.kind === 'badRequest' || error.kind === 'notFound');

/** The plain address is used if the service rejects the parameters of the first one. */
export function createPagedLoad<T extends { id: string }>(first: string, plain?: string): PagedLoad<T> {
  const items = new Map<string, T>();
  let start = first;
  let next: string | null = first;
  let visited = new Set<string>();
  /** Entries since loading started again from the beginning, or null if it never did. */
  let repeated: Set<string> | null = null;

  const restart = () => {
    next = start;
    visited = new Set();
  };

  return {
    get count() {
      return items.size;
    },
    get items() {
      return [...items.values()];
    },
    load: async (options, onPage) => {
      let restarted = false;
      while (next !== null) {
        const url: string = next;
        let page: Page<T>;
        try {
          page = await graphGet<Page<T>>(url, options);
        } catch (error) {
          options.signal.throwIfAborted();
          if (!isRejected(error)) throw error;
          if (url === start && plain !== undefined && start !== plain) {
            start = plain;
            restart();
            continue;
          }
          // Links to further pages can expire while loading waits.
          if (url === start || restarted) throw error;
          restarted = true;
          repeated = new Set();
          restart();
          continue;
        }
        options.signal.throwIfAborted();
        for (const item of page.value) {
          items.set(item.id, item);
          repeated?.add(item.id);
        }
        // Another caller may have received the same page in the meantime.
        if (next === url) {
          visited.add(url);
          const link = page['@odata.nextLink'];
          next = link && !visited.has(link) ? link : null;
          if (next === null && repeated) {
            // The second pass is complete, so entries that only the first one contains no longer exist.
            for (const id of items.keys()) if (!repeated.has(id)) items.delete(id);
          }
        }
        onPage?.();
      }
      return [...items.values()];
    },
  };
}
