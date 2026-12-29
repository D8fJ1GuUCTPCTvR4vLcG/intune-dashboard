import type { ComponentChildren } from 'preact';
import type { Kpis } from '../domain/kpis';
import { STALE_DAYS } from '../domain/risk';
import { PATCH_LEVELS, UPDATE_RISK_LEVELS, type PatchLevel } from '../domain/types';
import { noDrillDown, toggle, type ViewState } from '../domain/view';
import type { Update } from './FilterBar';
import { StatusIcon } from './icons';
import { formatMonth, formatNumber, formatPercent, PATCH_LABELS, UPDATE_RISK_LABELS, type Status, type Tone } from './labels';

interface Segment<K extends string> {
  key: K;
  status: Status;
  count: number;
}

interface SegmentedBarProps<K extends string> {
  label: string;
  segments: Segment<K>[];
  selected?: readonly string[];
  /** Without it the bar only shows values. */
  onToggle?: (key: K) => void;
}

/** One whole split into parts. The legend carries icon, name and count of every part. */
export function SegmentedBar<K extends string>({ label, segments, selected = [], onToggle }: SegmentedBarProps<K>) {
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  return (
    <>
      <div class="segbar" aria-hidden="true">
        {segments
          .filter(({ count }) => count > 0)
          .map(({ key, status, count }) => {
            const text = `${status.label}: ${formatNumber(count)} (${formatPercent(count, total)})`;
            const props = {
              class: `seg ${status.tone}${selected.length > 0 && !selected.includes(key) ? ' dim' : ''}`,
              style: { flexGrow: count },
              title: text,
              children: count / total >= 0.07 ? `${Math.round((count / total) * 100)} %` : '',
            };
            // The legend offers the same action to the keyboard.
            return onToggle ? <button key={key} type="button" tabIndex={-1} onClick={() => onToggle(key)} {...props} /> : <span key={key} {...props} />;
          })}
      </div>
      <div class="legend" role="group" aria-label={label}>
        {segments.map(({ key, status, count }) => {
          const content = (
            <>
              <StatusIcon tone={status.tone} />
              {status.label} <b>{formatNumber(count)}</b>
            </>
          );
          return onToggle ? (
            <button key={key} type="button" aria-pressed={selected.includes(key)} onClick={() => onToggle(key)}>
              {content}
            </button>
          ) : (
            <span key={key}>{content}</span>
          );
        })}
      </div>
    </>
  );
}

export const PatchBar = ({ kpis, state, update }: { kpis: Kpis; state: ViewState; update: Update }) => (
  <SegmentedBar
    label="Geräte nach Patchstand"
    segments={PATCH_LEVELS.map((key) => ({ key, status: PATCH_LABELS[key], count: kpis.level[key] }))}
    selected={state.status}
    onToggle={(key) => update({ status: toggle(state.status, key) })}
  />
);

export const RiskBar = ({ kpis, state, update }: { kpis: Kpis; state: ViewState; update: Update }) => (
  <SegmentedBar
    label="Geräte nach Update-Risiko"
    segments={UPDATE_RISK_LEVELS.map((key) => ({ key, status: UPDATE_RISK_LABELS[key], count: kpis.risk[key] }))}
    selected={state.risk}
    onToggle={(key) => update({ risk: toggle(state.risk, key) })}
  />
);

export function Tile({ label, tone, value, foot, pressed, onClick }: { label: string; tone?: Tone; value: string; foot: ComponentChildren; pressed: boolean; onClick: () => void }) {
  return (
    <button type="button" class="tile" aria-pressed={pressed} onClick={onClick}>
      <span class="label">
        {tone && <StatusIcon tone={tone} />}
        {label}
      </span>
      <span class="value num">{value}</span>
      <span class="foot">{foot}</span>
    </button>
  );
}

interface KpiRowProps {
  /** Figures that ignore the filters set by the tiles themselves. */
  kpis: Kpis;
  state: ViewState;
  update: Update;
  latestMonth: string | null;
}

export function KpiRow({ kpis, state, update, latestMonth }: KpiRowProps) {
  const { total } = kpis;
  // Without release data these figures would be wrong, not zero.
  const known = latestMonth !== null;
  const figure = (value: number) => (known ? formatNumber(value) : '–');
  const share = (value: number, hint = '') => (known ? `${formatPercent(value, total)}${hint}` : 'Releasedaten nicht verfügbar');
  const only = (list: readonly string[], value: string) => list.length === 1 && list[0] === value;
  const levelTile = (level: PatchLevel, hint = '') => (
    <Tile
      label={PATCH_LABELS[level].label}
      tone={PATCH_LABELS[level].tone}
      value={figure(kpis.level[level])}
      foot={share(kpis.level[level], hint)}
      pressed={only(state.status, level)}
      onClick={() => update({ status: only(state.status, level) ? [] : [level] })}
    />
  );
  return (
    <div class="grid-kpi" role="group" aria-label="Kennzahlen">
      <div class="tile hero">
        <span class="label">
          <StatusIcon tone="good" /> {known ? `Aktuell mit Sicherheitsupdate ${formatMonth(latestMonth)}` : 'Aktuelle Geräte'}
        </span>
        <span class="value num">{known ? formatPercent(kpis.level.current, total) : '–'}</span>
        <span class="foot">
          {known
            ? `${formatNumber(kpis.level.current)} von ${formatNumber(total)} Geräten · Update-Risiko im Mittel ${kpis.averageRisk ?? '–'}`
            : 'Releasedaten nicht verfügbar'}
        </span>
        {known && (
          <span class="meter" aria-hidden="true">
            {PATCH_LEVELS.filter((level) => kpis.level[level] > 0).map((level) => (
              <span key={level} class={`fill ${PATCH_LABELS[level].tone}`} style={{ flexGrow: kpis.level[level] }} />
            ))}
          </span>
        )}
      </div>
      <Tile
        label="Geräte gesamt"
        value={formatNumber(total)}
        foot={`${formatNumber(kpis.windows11)} Windows 11 · ${formatNumber(kpis.windows10)} Windows 10`}
        pressed={false}
        onClick={() => update(noDrillDown())}
      />
      {levelTile('behind1')}
      {levelTile('behind2')}
      {levelTile('behind3plus', ' · größter Rückstand')}
      <Tile
        label={`Nicht synchronisiert > ${STALE_DAYS} Tage`}
        value={formatNumber(kpis.stale)}
        foot={`${formatPercent(kpis.stale, total)} · Daten evtl. veraltet`}
        pressed={state.sync === 'stale'}
        onClick={() => update({ sync: state.sync === 'stale' ? 'any' : 'stale' })}
      />
      <Tile
        label="Noch Windows 10"
        value={formatNumber(kpis.windows10)}
        foot={`${formatPercent(kpis.windows10, total)} · Support nur mit ESU oder LTSC`}
        pressed={only(state.os, 'Windows 10')}
        onClick={() => update({ os: only(state.os, 'Windows 10') ? [] : ['Windows 10'] })}
      />
      <Tile
        label="Nicht unterstützte Version"
        value={figure(kpis.unsupported)}
        foot={share(kpis.unsupported, ' · Supportende überschritten')}
        pressed={state.unsupported}
        onClick={() => update({ unsupported: !state.unsupported })}
      />
      <Tile
        label="Kritisches Update-Risiko"
        value={figure(kpis.risk.critical)}
        foot={share(kpis.risk.critical, ' · berechnet, ab 75 Punkten')}
        pressed={only(state.risk, 'critical')}
        onClick={() => update({ risk: only(state.risk, 'critical') ? [] : ['critical'] })}
      />
    </div>
  );
}
