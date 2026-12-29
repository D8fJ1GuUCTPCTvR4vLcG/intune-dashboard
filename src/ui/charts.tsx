import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { CompanyFigures, Kpis } from '../domain/kpis';
import { monthIndex } from '../domain/patch';
import type { TrendDay } from '../domain/trend';
import { toggle, UNKNOWN_MONTH, type ViewState } from '../domain/view';
import { Card, DataTable, Empty } from './components';
import type { Update } from './FilterBar';
import { formatDate, formatMonth, formatNumber, formatPercent, monthLabel, orUnknown, PATCH_LABELS, versionKeyLabel } from './labels';

/** Width of the element in pixels, so that text keeps its size on every screen. */
function useWidth(initial: number) {
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initial);
  // Measured before the first paint, so that a chart is never drawn wider than its card.
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return undefined;
    const measure = () => setWidth(Math.max(200, Math.round(element.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { root, width };
}

/** Round axis values from zero up to at least the maximum. */
export function ticks(max: number, count = 4): number[] {
  const raw = Math.max(1, max) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, ([1, 2, 2.5, 5, 10].find((factor) => factor * power >= raw) ?? 10) * power);
  const whole = Number.isInteger(step) ? step : Math.ceil(step);
  return Array.from({ length: Math.ceil(Math.max(1, max) / whole) + 1 }, (_, index) => index * whole);
}

const Tip = ({ title, children }: { title: string; children: ComponentChildren }) => (
  <span class="tip" aria-hidden="true">
    <strong>{title}</strong>
    {children}
  </span>
);

const noDevices = <Empty>Keine Geräte in der Auswahl.</Empty>;

interface ChartProps {
  kpis: Kpis;
  state: ViewState;
  update: Update;
}

export function VersionCard({ kpis, state, update }: ChartProps) {
  const axis = ticks(Math.max(0, ...kpis.versions.map((item) => item.count)));
  const top = axis.at(-1) ?? 1;
  return (
    <Card
      title="Windows-Versionen"
      sub="Balken anklicken zum Filtern"
      table={
        <DataTable
          label="Geräte je Windows-Version"
          columns={[{ label: 'Version' }, { label: 'Geräte', number: true }, { label: 'Anteil', number: true }]}
          rows={kpis.versions.map(({ key, count }) => ({ key, cells: [versionKeyLabel(key), formatNumber(count), formatPercent(count, kpis.total)] }))}
        />
      }
    >
      {kpis.total === 0 ? (
        noDevices
      ) : (
        <div class="vbars" role="group" aria-label="Geräte je Windows-Version">
          <div class="lines" aria-hidden="true">
            {axis.map((tick) => (
              <span key={tick} style={{ left: `${(tick / top) * 100}%` }}>
                <i>{formatNumber(tick)}</i>
              </span>
            ))}
          </div>
          {kpis.versions.map(({ key, count }) => {
            const name = versionKeyLabel(key);
            const selected = state.version.includes(key);
            return (
              <button
                key={key}
                type="button"
                class={`vbar${state.version.length > 0 && !selected ? ' dim' : ''}`}
                aria-pressed={selected}
                aria-label={`${name}: ${formatNumber(count)} Geräte, ${formatPercent(count, kpis.total)}`}
                onClick={() => update({ version: toggle(state.version, key) })}
              >
                <span class="name">{name.replace('Windows', 'Win')}</span>
                <span class="plot">
                  <span class="bar" style={{ width: `${(count / top) * 100}%` }} />
                  <small>{formatNumber(count)}</small>
                </span>
                <Tip title={name}>
                  <span>
                    Geräte <b>{formatNumber(count)}</b>
                  </span>
                  <span>
                    Anteil <b>{formatPercent(count, kpis.total)}</b>
                  </span>
                </Tip>
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
}

interface MonthColumn {
  key: string;
  label: string;
  months: string[];
  count: number;
}

const monthKey = (index: number) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;

/** One column per month without gaps, older months together, unknown months last. */
export function monthColumns(months: Kpis['months'], latest: string | null, shown: number): MonthColumn[] {
  const known = months.filter((item) => item.month !== UNKNOWN_MONTH);
  const counts = new Map(known.map((item) => [item.month, item.count]));
  const columns: MonthColumn[] = [];
  const newest = [...known.map((item) => item.month), ...(latest ? [latest] : [])].sort().at(-1);
  if (newest && known.length > 0) {
    const first = monthIndex(newest) - shown + 1;
    const older = known.filter((item) => monthIndex(item.month) < first);
    if (older.length > 0) {
      columns.push({ key: 'older', label: 'Älter', months: older.map((item) => item.month), count: older.reduce((sum, item) => sum + item.count, 0) });
    }
    for (let index = first; index <= monthIndex(newest); index += 1) {
      const month = monthKey(index);
      columns.push({ key: month, label: formatMonth(month), months: [month], count: counts.get(month) ?? 0 });
    }
  }
  const unknown = months.find((item) => item.month === UNKNOWN_MONTH);
  if (unknown) columns.push({ key: UNKNOWN_MONTH, label: 'Unbekannt', months: [UNKNOWN_MONTH], count: unknown.count });
  return columns;
}

const COLUMN_WIDTH = 24;
const COLUMN_AXIS = 40;

export function MonthCard({ kpis, state, update, latestMonth }: ChartProps & { latestMonth: string | null }) {
  const { root, width } = useWidth(400);
  const fitting = Math.floor((width - COLUMN_AXIS) / COLUMN_WIDTH) - 2;
  const columns = monthColumns(kpis.months, latestMonth, Math.max(3, Math.min(12, fitting)));
  const axis = ticks(Math.max(0, ...columns.map((column) => column.count)));
  const top = axis.at(-1) ?? 1;
  return (
    <Card
      title="Installierter Patchmonat"
      sub={latestMonth ? `neuester: ${formatMonth(latestMonth)}` : 'Releasedaten nicht verfügbar'}
      table={
        <DataTable
          label="Geräte je Patchmonat"
          columns={[{ label: 'Monat' }, { label: 'Geräte', number: true }, { label: 'Anteil', number: true }]}
          rows={[...kpis.months].reverse().map(({ month, count }) => ({ key: month, cells: [monthLabel(month), formatNumber(count), formatPercent(count, kpis.total)] }))}
        />
      }
    >
      <div ref={root}>
        {kpis.total === 0 ? (
          noDevices
        ) : (
          <div class="columns" role="group" aria-label="Geräte je Patchmonat">
            <div class="lines" aria-hidden="true">
              {axis.map((tick) => (
                <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }}>
                  <i>{formatNumber(tick)}</i>
                </span>
              ))}
            </div>
            <div class="plot">
              {columns.map(({ key, label, months, count }, index) => {
                const selected = months.every((month) => state.month.includes(month));
                const classes = ['column', key === latestMonth && 'latest', state.month.length > 0 && !selected && 'dim', index >= columns.length / 2 && 'end'];
                return (
                  <button
                    key={key}
                    type="button"
                    class={classes.filter(Boolean).join(' ')}
                    aria-pressed={selected}
                    aria-label={`${label}: ${formatNumber(count)} Geräte, ${formatPercent(count, kpis.total)}`}
                    onClick={() => {
                      const others = state.month.filter((month) => !months.includes(month));
                      update({ month: selected ? others : [...others, ...months] });
                    }}
                  >
                    <span class="bar" style={{ height: `${(count / top) * 100}%` }} />
                    <span class="name">{label}</span>
                    <Tip title={key === latestMonth ? `${label} (neuester)` : label}>
                      <span>
                        Geräte <b>{formatNumber(count)}</b>
                      </span>
                      <span>
                        Anteil <b>{formatPercent(count, kpis.total)}</b>
                      </span>
                    </Tip>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

const COMPANIES_SHOWN = 10;

function CompanyRow({ item, largest, selected, onToggle }: { item: CompanyFigures; largest: number; selected: boolean; onToggle: () => void }) {
  const share = formatPercent(item.current, item.total);
  const name = orUnknown(item.company);
  return (
    <button
      type="button"
      class="hbar"
      aria-pressed={selected}
      aria-label={`${name}: ${share} aktuell, ${formatNumber(item.current)} von ${formatNumber(item.total)} Geräten`}
      title={`${name}: ${formatNumber(item.current)} von ${formatNumber(item.total)} Geräten aktuell, ${formatNumber(item.behind3plus)} mit 3+ Monaten Rückstand`}
      onClick={onToggle}
    >
      <span class="name">{name}</span>
      <span class="lane">
        <span class="track" style={{ width: `${(item.total / largest) * 100}%` }}>
          {item.current > 0 && <span class="fill good" style={{ width: `${(item.current / item.total) * 100}%` }} />}
          {item.current < item.total && <span class="rest" />}
        </span>
      </span>
      <span class="pct">{share}</span>
    </button>
  );
}

export function CompanyCard({ kpis, state, update }: ChartProps) {
  const [all, setAll] = useState(false);
  const { companies } = kpis;
  const largest = Math.max(1, ...companies.map((item) => item.total));
  // Selected companies stay visible, so that a selection can always be undone here.
  const visible = all ? companies : companies.filter((item, index) => index < COMPANIES_SHOWN || state.company.includes(item.company));
  return (
    <Card
      title="Firmen"
      sub="niedrigster Anteil aktueller Geräte zuerst · anklicken zum Filtern"
      id="companies"
      table={
        <DataTable
          label="Kennzahlen je Firma"
          columns={[
            { label: 'Firma' },
            { label: 'Geräte', number: true },
            { label: 'Aktuell', number: true },
            { label: '3+ Monate zurück', number: true },
            { label: 'Update-Risiko im Mittel', number: true },
          ]}
          rows={companies.map((item) => ({
            key: item.company,
            cells: [orUnknown(item.company), formatNumber(item.total), formatPercent(item.current, item.total), formatNumber(item.behind3plus), item.averageRisk ?? '–'],
          }))}
        />
      }
    >
      {companies.length === 0 ? (
        noDevices
      ) : (
        <>
          <div class="legend">
            <span>
              <span class="swatch good" /> Aktuell
            </span>
            <span>
              <span class="swatch" /> Rückstand oder unbekannt
            </span>
            <span>Balkenlänge = Anzahl Geräte</span>
          </div>
          <div class="hbars" role="group" aria-label="Geräte je Firma">
            {visible.map((item) => (
              <CompanyRow key={item.company} item={item} largest={largest} selected={state.company.includes(item.company)} onToggle={() => update({ company: toggle(state.company, item.company) })} />
            ))}
          </div>
          {companies.length > COMPANIES_SHOWN && (
            <div>
              <button type="button" class="linkbtn" aria-expanded={all} onClick={() => setAll(!all)}>
                {all ? 'Weniger anzeigen' : `Alle ${formatNumber(companies.length)} Firmen anzeigen`}
              </button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

const HEIGHT = 210;
const PAD = { left: 40, right: 14, top: 10, bottom: 24 };
const TARGET = 0.9;
const LINES = ['current', 'behind3plus'] as const;
const dayFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Share of up-to-date and long outdated devices. Pointer and arrow keys select a day. */
export function TrendChart({ days }: { days: TrendDay[] }) {
  const { root, width } = useWidth(420);
  const [active, setActive] = useState<number | null>(null);
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return null;

  const start = Date.parse(first.date);
  const span = Math.max(1, Date.parse(last.date) - start);
  const x = (day: TrendDay) => (days.length === 1 ? width / 2 : PAD.left + ((Date.parse(day.date) - start) / span) * (width - PAD.left - PAD.right));
  const y = (share: number) => PAD.top + (1 - share) * (HEIGHT - PAD.top - PAD.bottom);
  /** A day without the metric interrupts the line. */
  const path = (key: (typeof LINES)[number]) => {
    let pen = 'M';
    return days
      .map((day) => {
        const value = day[key];
        if (value === null) {
          pen = 'M';
          return '';
        }
        const point = `${pen}${x(day).toFixed(1)} ${y(value / day.total).toFixed(1)}`;
        pen = 'L';
        return point;
      })
      .join('');
  };
  const labels = Math.max(2, Math.min(6, Math.floor(width / 90)));
  const dates = days.length === 1 ? [first.date] : Array.from({ length: labels }, (_, index) => new Date(start + (span * index) / (labels - 1)).toISOString().slice(0, 10));
  const selected = days[active ?? days.length - 1] ?? last;
  const text = (key: (typeof LINES)[number], day: TrendDay) => (day[key] === null ? 'nicht erfasst' : formatPercent(day[key], day.total));

  const move = (event: PointerEvent) => {
    const position = event.clientX - (event.currentTarget as SVGElement).getBoundingClientRect().left;
    let nearest = 0;
    days.forEach((day, index) => {
      if (Math.abs(x(day) - position) < Math.abs(x(days[nearest] ?? first) - position)) nearest = index;
    });
    setActive(nearest);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -days.length, End: days.length }[event.key];
    if (!step) return;
    event.preventDefault();
    setActive((value) => Math.min(days.length - 1, Math.max(0, (value ?? days.length - 1) + step)));
  };

  return (
    <div class="trend" ref={root}>
      <svg
        viewBox={`0 0 ${width} ${HEIGHT}`}
        role="img"
        aria-label={`Verlauf mit Zielwert 90 %. Zuletzt aktuell: ${text('current', last)}. Mit den Pfeiltasten einzelne Tage auswählen.`}
        tabIndex={0}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
          <g key={tick}>
            <line class={tick === 0 ? 'axis-line' : 'grid-line'} x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} />
            <text x={PAD.left - 8} y={y(tick) + 4} text-anchor="end">
              {tick * 100} %
            </text>
          </g>
        ))}
        {dates.map((date, index) => (
          <text key={date} x={dates.length === 1 ? width / 2 : PAD.left + (index / (dates.length - 1)) * (width - PAD.left - PAD.right)} y={HEIGHT - 6} text-anchor={dates.length === 1 ? 'middle' : index === 0 ? 'start' : index === dates.length - 1 ? 'end' : 'middle'}>
            {dayFormat.format(new Date(date))}
          </text>
        ))}
        <line class="target" x1={PAD.left} x2={width - PAD.right} y1={y(TARGET)} y2={y(TARGET)} />
        <text x={PAD.left + 5} y={y(TARGET) + 13}>
          Ziel 90 %
        </text>
        {LINES.map((key) => (
          <path key={key} class={PATCH_LABELS[key].tone} d={path(key)} />
        ))}
        {active !== null && <line class="cross" x1={x(selected)} x2={x(selected)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
        {(active !== null || days.length === 1) &&
          LINES.map((key) => {
            const value = selected[key];
            return value === null ? null : <circle key={key} class={PATCH_LABELS[key].tone} cx={x(selected)} cy={y(value / selected.total)} r={4.5} />;
          })}
      </svg>
      {active !== null && (
        <span class="tip open" style={x(selected) > width / 2 ? { right: `${width - x(selected) + 12}px` } : { left: `${x(selected) + 12}px` }}>
          <strong>{formatDate(selected.date)}</strong>
          {LINES.map((key) => (
            <span key={key}>
              <span class={`swatch line ${PATCH_LABELS[key].tone}`} /> {PATCH_LABELS[key].label} <b>{text(key, selected)}</b>
            </span>
          ))}
          <small>{formatNumber(selected.total)} Geräte</small>
        </span>
      )}
      <span class="sr-only" aria-live="polite">
        {active === null ? '' : `${formatDate(selected.date)}: ${LINES.map((key) => `${PATCH_LABELS[key].label} ${text(key, selected)}`).join(', ')}`}
      </span>
    </div>
  );
}

/** Latest values. A click filters the devices with the same patch level. */
export const TrendLegend = ({ day, state, update }: { day: TrendDay; state: ViewState; update: Update }) => (
  <div class="legend" role="group" aria-label="Aktueller Stand im Verlauf">
    {LINES.map((key) => (
      <button key={key} type="button" aria-pressed={state.status.includes(key)} onClick={() => update({ status: toggle(state.status, key) })}>
        <span class={`swatch line ${PATCH_LABELS[key].tone}`} /> {PATCH_LABELS[key].label} <b>{day[key] === null ? '–' : formatPercent(day[key], day.total)}</b>
      </button>
    ))}
  </div>
);
