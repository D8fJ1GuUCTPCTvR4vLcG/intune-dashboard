import { useMemo, useState } from 'preact/hooks';
import type { DashboardData } from '../data/useDashboard';
import { trendPoints } from '../domain/trend';
import { PATCH_LEVELS } from '../domain/types';
import type { ViewState } from '../domain/view';
import { TrendChart, TrendLegend } from './charts';
import { Card, DataTable, Empty } from './components';
import type { Update } from './FilterBar';
import { formatDate, formatNumber, PATCH_LABELS } from './labels';

const figure = (value: number | null) => (value === null ? '–' : formatNumber(value));

export function TrendCard({ data, state, update, demo }: { data: DashboardData; state: ViewState; update: Update; demo: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const { company, version, build, manufacturer } = state;
  const days = useMemo(() => trendPoints(data.history.data ?? [], { company, version, build, manufacturer }), [data.history.data, company, version, build, manufacturer]);
  const stored = data.history.data?.length ?? 0;
  const last = days.at(-1);
  const legacy = days.some((day) => day.legacy);
  const table = (
    <DataTable
      label="Tageswerte"
      columns={[
        { label: 'Tag' },
        ...PATCH_LEVELS.map((level) => ({ label: PATCH_LABELS[level].label, number: true })),
        { label: 'Nicht unterstützt', number: true },
        { label: 'Nicht synchronisiert', number: true },
        { label: 'Gesamt', number: true },
      ]}
      rows={[...days].reverse().map((day) => ({
        key: day.date,
        cells: [
          formatDate(day.date),
          ...PATCH_LEVELS.map((level) => (level === 'behind2' && day.legacy ? `${figure(day.behind2)} (2+)` : figure(day[level]))),
          figure(day.unsupported),
          figure(day.stale),
          formatNumber(day.total),
        ],
      }))}
    />
  );
  return (
    <Card title="Verlauf" id="trend" sub="Tageswerte · Suche und Patchstand nicht berücksichtigt" table={days.length > 0 && table}>
      {data.history.loading && stored === 0 ? (
        <Empty>Wird geladen …</Empty>
      ) : data.history.problem ? (
        <Empty>Der lokale Verlauf ist nicht verfügbar. Möglicherweise blockiert der Browser die Speicherung, zum Beispiel im privaten Modus.</Empty>
      ) : !last ? (
        <Empty>{stored === 0 ? 'Noch keine Tageswerte vorhanden.' : 'Keine Tageswerte für diese Filter.'}</Empty>
      ) : (
        <>
          <TrendLegend day={last} state={state} update={update} />
          <TrendChart days={days} />
          {days.length === 1 && <p class="note">Bisher liegt ein Tageswert vor. Eine Linie entsteht ab dem zweiten Tag.</p>}
          {legacy && <p class="note">Ältere Tageswerte unterscheiden nicht zwischen 2 und 3+ Monaten Rückstand. Die Linie „3+ Monate zurück“ beginnt deshalb später.</p>}
        </>
      )}
      <p class="note">
        {demo
          ? 'Synthetischer Verlauf. Im echten Betrieb beginnt er mit der ersten Nutzung in diesem Browser.'
          : 'Der Verlauf entsteht in diesem Browser, mit einem Wert je Tag der Nutzung. Gespeichert werden nur zusammengefasste Zahlen, lokal und für höchstens 400 Tage.'}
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
              Endgültig löschen
            </button>
            <button type="button" class="btn" onClick={() => setConfirming(false)}>
              Abbrechen
            </button>
          </>
        ) : (
          <button type="button" class="linkbtn" disabled={stored === 0} onClick={() => setConfirming(true)}>
            Verlauf löschen
          </button>
        )}
      </div>
    </Card>
  );
}
