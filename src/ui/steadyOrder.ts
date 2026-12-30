import { useCallback, useMemo, useRef, useState } from 'preact/hooks';

interface Steady<T> {
  items: readonly T[];
  /** The items would be in another order by now. */
  outdated: boolean;
  sort: () => void;
}

/**
 * Keeps the order of a table while values that decide about it still arrive, so that no row moves away while someone reads it.
 * The order is new for another token, for example after a click on a column, and as long as it is not `frozen`.
 */
export function useSteadyOrder<T extends { id: string }>(sorted: readonly T[], frozen: boolean, token: string): Steady<T> {
  const [turn, setTurn] = useState(0);
  const order = useRef<{ token: string; ranks: Map<string, number> } | null>(null);
  const current = `${turn} ${token}`;
  const items = useMemo(() => {
    const kept = order.current;
    if (!frozen || kept?.token !== current) {
      order.current = { token: current, ranks: new Map(sorted.map(({ id }, index) => [id, index])) };
      return sorted;
    }
    const last = kept.ranks.size;
    const rankOf = ({ id }: T) => kept.ranks.get(id) ?? last;
    return [...sorted].sort((a, b) => rankOf(a) - rankOf(b));
  }, [sorted, frozen, current]);
  const outdated = useMemo(() => items.some((item, index) => item !== sorted[index]), [items, sorted]);
  const sort = useCallback(() => setTurn((value) => value + 1), []);
  return { items, outdated, sort };
}
