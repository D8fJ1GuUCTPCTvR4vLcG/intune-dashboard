import { useMemo, useState } from 'preact/hooks';
import type { DashboardData } from '../data/useDashboard';
import { trendPoints } from '../domain/trend';
import { PATCH_LEVELS } from '../domain/types';
import type { ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { TrendChart, TrendLegend } from './charts';
import { Card, DataTable, Empty } from './components';
import type { Update } from './FilterBar';

export function TrendCard({ data, state, update, demo }: { data: DashboardData; state: ViewState; update: Update; demo: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const figure = (value: number | null) => (value === null ? '–' : i18n.number(value));
  const [confirming, setConfirming] = useState(false);
  const { company, version, build, manufacturer } = state;
  const days = useMemo(() => trendPoints(data.history.data ?? [], { company, version, build, manufacturer }), [data.history.data, company, version, build, manufacturer]);
  const stored = data.history.data?.length ?? 0;
  const last = days.at(-1);
  const legacy = days.some((day) => day.legacy);
  const table = (
    <DataTable
      label={t('trend.table')}
      columns={[
        { label: t('field.day') },
        ...PATCH_LEVELS.map((level) => ({ label: t(`patch.${level}`), number: true })),
        { label: t('trend.unsupported'), number: true },
        { label: t('trend.stale'), number: true },
        { label: t('field.total'), number: true },
      ]}
      rows={[...days].reverse().map((day) => ({
        key: day.date,
        cells: [
          <span key="date" class="nowrap">{i18n.date(day.date)}</span>,
          ...PATCH_LEVELS.map((level) => (level === 'behind2' && day.legacy ? t('trend.twoOrMore', { number: figure(day.behind2) }) : figure(day[level]))),
          figure(day.unsupported),
          figure(day.stale),
          i18n.number(day.total),
        ],
      }))}
    />
  );
  return (
    <Card title={t('trend.title')} id="trend" sub={t('trend.hint')} table={days.length > 0 && table}>
      {data.history.loading && stored === 0 ? (
        <Empty>{t('value.loading')}</Empty>
      ) : data.history.problem ? (
        <Empty>{t('trend.blocked')}</Empty>
      ) : !last ? (
        <Empty>{stored === 0 ? t('trend.empty') : t('trend.noMatch')}</Empty>
      ) : (
        <>
          <TrendLegend day={last} state={state} update={update} />
          <TrendChart days={days} />
          {days.length === 1 && <p class="note">{t('trend.oneDay')}</p>}
          {legacy && <p class="note">{t('trend.legacy')}</p>}
        </>
      )}
      <p class="note">
        {demo
          ? t('trend.aboutDemo')
          : t('trend.about')}
      </p>
      <div class="row">
        {confirming ? (
          <>
            <button
              type="button"
              class="btn danger"
              onClick={() => {
                setConfirming(false);
                void data.clearHistory();
              }}
            >
              {t('trend.deleteConfirm')}
            </button>
            <button type="button" class="btn" onClick={() => setConfirming(false)}>
              {t('action.cancel')}
            </button>
          </>
        ) : (
          <button type="button" class="linkbtn" disabled={stored === 0} onClick={() => setConfirming(true)}>
            {t('trend.delete')}
          </button>
        )}
      </div>
    </Card>
  );
}
