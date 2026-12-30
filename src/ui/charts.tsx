import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { CompanyFigures, Kpis } from '../domain/kpis';
import { monthIndex } from '../domain/patch';
import type { TrendDay } from '../domain/trend';
import { toggle, UNKNOWN_MONTH, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { Card, DataTable, Empty } from './components';
import type { Update } from './FilterBar';
import { StatusIcon } from './icons';
import { monthLabel, orUnknown, PATCH_TONES, versionKeyLabel, type Status } from './labels';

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

const NoDevices = () => <Empty>{useI18n().t('devices.noneSelected')}</Empty>;

interface ChartProps {
  kpis: Kpis;
  state: ViewState;
  update: Update;
}

interface BarCardProps {
  title: string;
  /** Name of the chart and of its table. */
  label: string;
  column: string;
  /** In the order in which they appear. The short name is used where space is scarce. */
  bars: { key: string; name: string; short?: string; count: number; parts?: { status: Status; count: number }[] }[];
  /** Name of the status that divides the bars into parts, and all its values in their order. */
  partsLabel?: string;
  statuses?: readonly Status[];
  total: number;
  selected: readonly string[];
  onToggle: (key: string) => void;
  /** Bars that are shown before the user asks for all. */
  shown?: number;
  /** Says that the figures can still change. */
  provisional?: string | null;
}

/** Horizontal bars with the number of devices, which set a filter. */
export function BarCard({ title, label, column, bars, partsLabel, statuses = [], total, selected, onToggle, shown = Infinity, provisional = null }: BarCardProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const [all, setAll] = useState(false);
  const axis = ticks(Math.max(0, ...bars.map((item) => item.count)));
  const top = axis.at(-1) ?? 1;
  const partsText = (parts: BarCardProps['bars'][number]['parts'] = []) => parts.map(({ status, count }) => t('chart.part', { name: status.label, number: count })).join(', ');
  const legend = statuses.filter(({ label: name }) => bars.some(({ parts = [] }) => parts.some(({ status }) => status.label === name)));
  return (
    <Card
      title={title}
      sub={provisional ? `${provisional} · ${t('chart.barHint')}` : t('chart.barHint')}
      table={
        <DataTable
          label={label}
          columns={[{ label: column }, { label: t('field.devices'), number: true }, { label: t('field.share'), number: true }, ...(partsLabel ? [{ label: partsLabel }] : [])]}
          rows={bars.map(({ key, name, count, parts }) => ({ key, cells: [name, i18n.number(count), i18n.share(count, total), ...(partsLabel ? [partsText(parts)] : [])] }))}
        />
      }
    >
      {total === 0 ? (
        <NoDevices />
      ) : (
        <>
          {legend.length > 0 && (
            <div class="legend">
              {legend.map((status) => (
                <span key={status.label}>
                  <StatusIcon tone={status.tone} /> {status.label}
                </span>
              ))}
            </div>
          )}
          <div class="vbars" role="group" aria-label={label}>
            <div class="lines" aria-hidden="true">
              {axis.map((tick) => (
                <span key={tick} style={{ left: `${(tick / top) * 100}%` }}>
                  <i>{i18n.number(tick)}</i>
                </span>
              ))}
            </div>
            {bars.slice(0, all ? undefined : shown).map(({ key, name, short = name, count, parts }) => {
              const pressed = selected.includes(key);
              const text = t('chart.bar', { name, count, share: i18n.share(count, total) });
              return (
                <button
                  key={key}
                  type="button"
                  class={`vbar${selected.length > 0 && !pressed ? ' dim' : ''}`}
                  aria-pressed={pressed}
                  aria-label={parts ? `${text} – ${partsText(parts)}` : text}
                  onClick={() => onToggle(key)}
                >
                  <span class="name">{short}</span>
                  <span class="plot">
                    <span class={parts ? 'bar parts' : 'bar'} style={{ width: `${(count / top) * 100}%` }}>
                      {parts?.map(({ status, count: part }) => (
                        <span key={status.label} class={`fill ${status.tone}`} style={{ flexGrow: part }} />
                      ))}
                    </span>
                    <small>{i18n.number(count)}</small>
                    {parts?.map(({ status }) => (
                      <StatusIcon key={status.label} tone={status.tone} />
                    ))}
                  </span>
                  <Tip title={name}>
                    <span>
                      {t('field.devices')} <b>{i18n.number(count)}</b>
                    </span>
                    <span>
                      {t('field.share')} <b>{i18n.share(count, total)}</b>
                    </span>
                    {parts?.map(({ status, count: part }) => (
                      <span key={status.label}>
                        <StatusIcon tone={status.tone} /> {status.label} <b>{i18n.number(part)}</b>
                      </span>
                    ))}
                  </Tip>
                </button>
              );
            })}
          </div>
          {bars.length > shown && (
            <button type="button" class="linkbtn" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? t('action.showLess') : t('action.showAll', { number: bars.length })}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

export function VersionCard({ kpis, state, update }: ChartProps) {
  const i18n = useI18n();
  const { t } = i18n;
  return (
    <BarCard
      title={t('chart.versions')}
      label={t('chart.versions.label')}
      column={t('field.version')}
      bars={kpis.versions.map(({ key, count }) => {
        const name = versionKeyLabel(i18n, key);
        return { key, name, short: name.replace(t('details.windows'), 'Win'), count };
      })}
      total={kpis.total}
      selected={state.version}
      onToggle={(key) => update({ version: toggle(state.version, key) })}
    />
  );
}

interface MonthColumn {
  /** The month, "older" or the key for unknown months. */
  key: string;
  months: string[];
  count: number;
}

const OLDER = 'older';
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
      columns.push({ key: OLDER, months: older.map((item) => item.month), count: older.reduce((sum, item) => sum + item.count, 0) });
    }
    for (let index = first; index <= monthIndex(newest); index += 1) {
      const month = monthKey(index);
      columns.push({ key: month, months: [month], count: counts.get(month) ?? 0 });
    }
  }
  const unknown = months.find((item) => item.month === UNKNOWN_MONTH);
  if (unknown) columns.push({ key: UNKNOWN_MONTH, months: [UNKNOWN_MONTH], count: unknown.count });
  return columns;
}

const COLUMN_WIDTH = 24;
const COLUMN_AXIS = 40;

export function MonthCard({ kpis, state, update, latestMonth }: ChartProps & { latestMonth: string | null }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { root, width } = useWidth(400);
  const fitting = Math.floor((width - COLUMN_AXIS) / COLUMN_WIDTH) - 2;
  const columns = monthColumns(kpis.months, latestMonth, Math.max(3, Math.min(12, fitting)));
  const axis = ticks(Math.max(0, ...columns.map((column) => column.count)));
  const top = axis.at(-1) ?? 1;
  return (
    <Card
      title={t('chart.months')}
      sub={latestMonth ? t('chart.months.hint', { month: i18n.month(latestMonth) }) : t('release.missing')}
      table={
        <DataTable
          label={t('chart.months.label')}
          columns={[{ label: t('field.month') }, { label: t('field.devices'), number: true }, { label: t('field.share'), number: true }]}
          rows={[...kpis.months].reverse().map(({ month, count }) => ({ key: month, cells: [monthLabel(i18n, month), i18n.number(count), i18n.share(count, kpis.total)] }))}
        />
      }
    >
      <div ref={root}>
        {kpis.total === 0 ? (
          <NoDevices />
        ) : (
          <div class="columns" role="group" aria-label={t('chart.months.label')}>
            <div class="lines" aria-hidden="true">
              {axis.map((tick) => (
                <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }}>
                  <i>{i18n.number(tick)}</i>
                </span>
              ))}
            </div>
            <div class="plot">
              {columns.map(({ key, months, count }, index) => {
                const label = key === OLDER ? t('chart.months.older') : monthLabel(i18n, key);
                const selected = months.every((month) => state.month.includes(month));
                const classes = ['column', key === latestMonth && 'latest', state.month.length > 0 && !selected && 'dim', index >= columns.length / 2 && 'end'];
                return (
                  <button
                    key={key}
                    type="button"
                    class={classes.filter(Boolean).join(' ')}
                    aria-pressed={selected}
                    aria-label={t('chart.bar', { name: label, count, share: i18n.share(count, kpis.total) })}
                    onClick={() => {
                      const others = state.month.filter((month) => !months.includes(month));
                      update({ month: selected ? others : [...others, ...months] });
                    }}
                  >
                    <span class="bar" style={{ height: `${(count / top) * 100}%` }} />
                    <span class="name">{label}</span>
                    <Tip title={key === latestMonth ? t('chart.months.latest', { month: label }) : label}>
                      <span>
                        {t('field.devices')} <b>{i18n.number(count)}</b>
                      </span>
                      <span>
                        {t('field.share')} <b>{i18n.share(count, kpis.total)}</b>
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
  const i18n = useI18n();
  const { t } = i18n;
  const share = i18n.share(item.current, item.total);
  const name = orUnknown(i18n, item.company);
  return (
    <button
      type="button"
      class="hbar"
      aria-pressed={selected}
      aria-label={t('chart.companies.row', { company: name, share, current: item.current, count: item.total })}
      title={t('chart.companies.rowHint', { company: name, current: item.current, count: item.total, behind: item.behind3plus })}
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
  const i18n = useI18n();
  const { t } = i18n;
  const [all, setAll] = useState(false);
  const { companies } = kpis;
  const largest = Math.max(1, ...companies.map((item) => item.total));
  // Selected companies stay visible, so that a selection can always be undone here.
  const visible = all ? companies : companies.filter((item, index) => index < COMPANIES_SHOWN || state.company.includes(item.company));
  return (
    <Card
      title={t('chart.companies')}
      sub={t('chart.companies.hint')}
      id="companies"
      table={
        <DataTable
          label={t('chart.companies.figures')}
          columns={[
            { label: t('field.company') },
            { label: t('field.devices'), number: true },
            { label: t('patch.current'), number: true },
            { label: t('patch.behind3plus'), number: true },
            { label: t('chart.companies.averageRisk'), number: true },
          ]}
          rows={companies.map((item) => ({
            key: item.company,
            cells: [orUnknown(i18n, item.company), i18n.number(item.total), i18n.share(item.current, item.total), i18n.number(item.behind3plus), item.averageRisk ?? '–'],
          }))}
        />
      }
    >
      {companies.length === 0 ? (
        <NoDevices />
      ) : (
        <>
          <div class="legend">
            <span>
              <span class="swatch good" /> {t('patch.current')}
            </span>
            <span>
              <span class="swatch" /> {t('chart.companies.rest')}
            </span>
            <span>{t('chart.companies.barLength')}</span>
          </div>
          <div class="hbars" role="group" aria-label={t('chart.companies.label')}>
            {visible.map((item) => (
              <CompanyRow key={item.company} item={item} largest={largest} selected={state.company.includes(item.company)} onToggle={() => update({ company: toggle(state.company, item.company) })} />
            ))}
          </div>
          {companies.length > COMPANIES_SHOWN && (
            <div>
              <button type="button" class="linkbtn" aria-expanded={all} onClick={() => setAll(!all)}>
                {all ? t('action.showLess') : t('chart.companies.showAll', { number: companies.length })}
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

/** Share of up-to-date and long outdated devices. Pointer and arrow keys select a day. */
export function TrendChart({ days }: { days: TrendDay[] }) {
  const i18n = useI18n();
  const { t } = i18n;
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
  const text = (key: (typeof LINES)[number], day: TrendDay) => (day[key] === null ? t('trend.notRecorded') : i18n.share(day[key], day.total));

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
        aria-label={t('trend.chart', { target: i18n.percent(TARGET), share: text('current', last) })}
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
              {i18n.percent(tick)}
            </text>
          </g>
        ))}
        {dates.map((date, index) => (
          <text key={date} x={dates.length === 1 ? width / 2 : PAD.left + (index / (dates.length - 1)) * (width - PAD.left - PAD.right)} y={HEIGHT - 6} text-anchor={dates.length === 1 ? 'middle' : index === 0 ? 'start' : index === dates.length - 1 ? 'end' : 'middle'}>
            {i18n.shortDay(date)}
          </text>
        ))}
        <line class="target" x1={PAD.left} x2={width - PAD.right} y1={y(TARGET)} y2={y(TARGET)} />
        <text x={PAD.left + 5} y={y(TARGET) + 13}>
          {t('trend.target', { target: i18n.percent(TARGET) })}
        </text>
        {LINES.map((key) => (
          <path key={key} class={PATCH_TONES[key]} d={path(key)} />
        ))}
        {active !== null && <line class="cross" x1={x(selected)} x2={x(selected)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
        {(active !== null || days.length === 1) &&
          LINES.map((key) => {
            const value = selected[key];
            return value === null ? null : <circle key={key} class={PATCH_TONES[key]} cx={x(selected)} cy={y(value / selected.total)} r={4.5} />;
          })}
      </svg>
      {active !== null && (
        <span class="tip open" style={x(selected) > width / 2 ? { right: `${width - x(selected) + 12}px` } : { left: `${x(selected) + 12}px` }}>
          <strong>{i18n.date(selected.date)}</strong>
          {LINES.map((key) => (
            <span key={key}>
              <span class={`swatch line ${PATCH_TONES[key]}`} /> {t(`patch.${key}`)} <b>{text(key, selected)}</b>
            </span>
          ))}
          <small>{t('devices.count', { count: selected.total })}</small>
        </span>
      )}
      <span class="sr-only" aria-live="polite">
        {active === null ? '' : t('trend.day', { date: i18n.date(selected.date), current: text('current', selected), behind: text('behind3plus', selected) })}
      </span>
    </div>
  );
}

/** Latest values. A click filters the devices with the same patch level. */
export function TrendLegend({ day, state, update }: { day: TrendDay; state: ViewState; update: Update }) {
  const i18n = useI18n();
  const { t } = i18n;
  return (
    <div class="legend" role="group" aria-label={t('trend.legend')}>
      {LINES.map((key) => (
        <button key={key} type="button" aria-pressed={state.status.includes(key)} onClick={() => update({ status: toggle(state.status, key) })}>
          <span class={`swatch line ${PATCH_TONES[key]}`} /> {t(`patch.${key}`)} <b>{day[key] === null ? '–' : i18n.share(day[key], day.total)}</b>
        </button>
      ))}
    </div>
  );
}
