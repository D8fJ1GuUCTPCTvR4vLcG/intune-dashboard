import type { PagedList } from '../data/usePagedList';
import { useI18n } from '../i18n/context';
import { Card, ProblemMessage, Throttled, type ProblemHandlers } from './components';

interface ListProgressProps {
  list: Pick<PagedList<unknown>, 'shown' | 'loading' | 'problem' | 'received' | 'throttledUntil' | 'cancelled' | 'cancel' | 'load'>;
  handlers: ProblemHandlers;
  texts: {
    loading: string;
    loaded: string;
    cancelled: string;
    /** Says what the figures cover until the list is complete. */
    partial: string;
    /** Says that an older list is shown. */
    old: (loadedAt: Date) => string;
    failed: string;
    stopped: string;
    kept: string;
  };
}

/** State of a list while it is not complete, or while a new one replaces it. */
export function ListProgress({ list, handlers, texts }: ListProgressProps) {
  const { t } = useI18n();
  const { shown, received, problem } = list;
  const note = shown.complete && shown.loadedAt ? texts.old(shown.loadedAt) : received > 0 ? texts.partial : null;
  if (list.loading) {
    return (
      <div class="banner progress">
        <div class="row">
          <span role="status">
            {received > 0 ? texts.loaded : texts.loading} {note}
          </span>
          <span class="spacer" />
          <button type="button" class="btn" onClick={list.cancel}>
            {t('action.cancel')}
          </button>
        </div>
        {list.throttledUntil !== null && <Throttled until={list.throttledUntil} />}
      </div>
    );
  }
  if (list.cancelled) {
    return (
      <div class="banner row" role="status">
        <span>
          {texts.cancelled} {note}
        </span>
        <button type="button" class="btn" onClick={list.load}>
          {t('apps.continue')}
        </button>
      </div>
    );
  }
  if (!problem) return null;
  return (
    <Card title={received > 0 ? texts.stopped : texts.failed}>
      <ProblemMessage problem={problem} handlers={{ ...handlers, retry: list.load }} retryLabel="apps.continue" />
      {received > 0 && (
        <p class="note">
          {texts.kept} {note}
        </p>
      )}
    </Card>
  );
}
