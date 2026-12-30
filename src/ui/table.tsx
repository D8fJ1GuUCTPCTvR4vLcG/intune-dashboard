import type { ComponentChildren } from 'preact';
import { PAGE_SIZES, paginate, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import type { PlainKey } from '../i18n/types';
import type { Update } from './FilterBar';

export interface SortColumn<K extends ViewState['sort']> {
  key: K;
  label: PlainKey;
  descendingFirst?: boolean;
}

export function SortHeader<K extends ViewState['sort']>({ column, state, update }: { column: SortColumn<K>; state: Pick<ViewState, 'sort' | 'descending'>; update: Update }) {
  const { t } = useI18n();
  const { key, label, descendingFirst = false } = column;
  const { sort, descending } = state;
  const active = sort === key;
  return (
    <th scope="col" class={active ? 'sorted' : ''} aria-sort={active ? (descending ? 'descending' : 'ascending') : 'none'}>
      <button type="button" onClick={() => update({ sort: key, descending: active ? !descending : descendingFirst })}>
        {t(label)} <span aria-hidden="true">{active && !descending ? '▲' : '▼'}</span>
      </button>
    </th>
  );
}

interface PagerProps {
  total: number;
  page: number;
  pages: number;
  size: number;
  update: Update;
  /** ID of the element that holds the table. */
  anchor?: string;
}

export function Pager({ total, page, pages, size, update, anchor = 'devices' }: PagerProps) {
  const { t } = useI18n();
  const first = (page - 1) * size;
  const turn = (next: number) => {
    update({ page: next });
    document.getElementById(anchor)?.scrollIntoView();
  };
  return (
    <nav class="pager" aria-label={t('pager.label')}>
      <span class="num">
        {t('pager.range', { first: first + 1, last: Math.min(first + size, total), total })}
      </span>
      <span class="spacer" />
      <label>
        {t('pager.rows')}{' '}
        <select value={size} onChange={(event) => update({ size: Number(event.currentTarget.value) })}>
          {PAGE_SIZES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      <button type="button" class="btn" disabled={page === 1} onClick={() => turn(page - 1)}>
        {t('pager.previous')}
      </button>
      <span class="num">
        {t('pager.page', { page, pages })}
      </span>
      <button type="button" class="btn" disabled={page === pages} onClick={() => turn(page + 1)}>
        {t('pager.next')}
      </button>
    </nav>
  );
}

export interface ItemColumn<T, K extends ViewState['sort']> extends SortColumn<K> {
  /** Content of the cell. In the first column, it is the button that opens the details. */
  cell: (item: T) => ComponentChildren;
  title?: (item: T) => string | undefined;
}

interface ItemTableProps<T, K extends ViewState['sort']> {
  /** All items in their order. */
  items: readonly T[];
  columns: readonly ItemColumn<T, K>[];
  keyOf: (item: T) => string;
  /** Further lines below the name. */
  below?: (item: T) => ComponentChildren;
  label: string;
  compact?: boolean;
  state: ViewState;
  update: Update;
  onSelect: (item: T) => void;
}

/** Sortable table with pages, whose rows open the details of a device. */
export function ItemTable<T, K extends ViewState['sort']>({ items, columns, keyOf, below, label, compact = false, state, update, onSelect }: ItemTableProps<T, K>) {
  const page = paginate(items, state.page, state.size);
  const [first, ...others] = columns;
  return (
    <>
      <div class="table-wrap" tabIndex={0} role="region" aria-label={label}>
        <table class={compact ? 'devices compact' : 'devices'}>
          <thead>
            <tr>
              {columns.map((column) => (
                <SortHeader key={column.key} column={column} state={state} update={update} />
              ))}
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={keyOf(item)} onClick={() => !window.getSelection()?.toString() && onSelect(item)}>
                <th scope="row">
                  <button
                    type="button"
                    class="device-name"
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(item);
                    }}
                  >
                    {first?.cell(item)}
                  </button>
                  {below?.(item)}
                </th>
                {others.map((column) => (
                  <td key={column.key} title={column.title?.(item)}>
                    {column.cell(item)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager total={items.length} page={page.page} pages={page.pages} size={state.size} update={update} />
    </>
  );
}
