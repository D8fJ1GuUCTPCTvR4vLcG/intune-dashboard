import { PAGE_SIZES, type ViewState } from '../domain/view';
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
