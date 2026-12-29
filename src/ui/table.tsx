import { PAGE_SIZES, type ViewState } from '../domain/view';
import type { Update } from './FilterBar';
import { formatNumber } from './labels';

export interface SortColumn<K extends ViewState['sort']> {
  key: K;
  label: string;
  descendingFirst?: boolean;
}

export function SortHeader<K extends ViewState['sort']>({ column, state, update }: { column: SortColumn<K>; state: ViewState; update: Update }) {
  const { key, label, descendingFirst = false } = column;
  const { sort, descending } = state;
  const active = sort === key;
  return (
    <th scope="col" class={active ? 'sorted' : ''} aria-sort={active ? (descending ? 'descending' : 'ascending') : 'none'}>
      <button type="button" onClick={() => update({ sort: key, descending: active ? !descending : descendingFirst })}>
        {label} <span aria-hidden="true">{active && !descending ? '▲' : '▼'}</span>
      </button>
    </th>
  );
}

/** Paging of the table in the card with the ID "devices". */
export function Pager({ total, page, pages, size, update }: { total: number; page: number; pages: number; size: number; update: Update }) {
  const first = (page - 1) * size;
  const turn = (next: number) => {
    update({ page: next });
    document.getElementById('devices')?.scrollIntoView();
  };
  return (
    <nav class="pager" aria-label="Seiten">
      <span class="num">
        {formatNumber(first + 1)}–{formatNumber(Math.min(first + size, total))} von {formatNumber(total)}
      </span>
      <span class="spacer" />
      <label>
        Zeilen{' '}
        <select value={size} onChange={(event) => update({ size: Number(event.currentTarget.value) })}>
          {PAGE_SIZES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      <button type="button" class="btn" disabled={page === 1} onClick={() => turn(page - 1)}>
        Zurück
      </button>
      <span class="num">
        Seite {formatNumber(page)} von {formatNumber(pages)}
      </span>
      <button type="button" class="btn" disabled={page === pages} onClick={() => turn(page + 1)}>
        Weiter
      </button>
    </nav>
  );
}
