import type { ComponentChildren } from 'preact';
import type { Kpis } from '../domain/kpis';
import { CRITICAL_FROM, STALE_DAYS } from '../domain/risk';
import { PATCH_LEVELS, UPDATE_RISK_LEVELS, type PatchLevel } from '../domain/types';
import { noDrillDown, toggle, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import type { Update } from './FilterBar';
import { StatusIcon } from './icons';
import { PATCH_TONES, patchStatus, updateRiskStatus, type Status, type Tone } from './labels';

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
  const i18n = useI18n();
  const { t } = i18n;
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  return (
    <>
      <div class="segbar" aria-hidden="true">
        {segments
          .filter(({ count }) => count > 0)
          .map(({ key, status, count }) => {
            const text = t('segment.title', { name: status.label, number: count, share: i18n.share(count, total) });
            const props = {
              class: `seg ${status.tone}${selected.length > 0 && !selected.includes(key) ? ' dim' : ''}`,
              style: { flexGrow: count },
              title: text,
              children: count / total >= 0.07 ? i18n.percent(count / total) : '',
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
              {status.label} <b>{i18n.number(count)}</b>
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

export function PatchBar({ kpis, state, update }: { kpis: Kpis; state: ViewState; update: Update }) {
  const i18n = useI18n();
  const { t } = i18n;
  return (
    <SegmentedBar
      label={t('overview.patch.label')}
      segments={PATCH_LEVELS.map((key) => ({ key, status: patchStatus(i18n, key), count: kpis.level[key] }))}
      selected={state.status}
      onToggle={(key) => update({ status: toggle(state.status, key) })}
    />
  );
}

export function RiskBar({ kpis, state, update }: { kpis: Kpis; state: ViewState; update: Update }) {
  const i18n = useI18n();
  const { t } = i18n;
  return (
    <SegmentedBar
      label={t('overview.risk.label')}
      segments={UPDATE_RISK_LEVELS.map((key) => ({ key, status: updateRiskStatus(i18n, key), count: kpis.risk[key] }))}
      selected={state.risk}
      onToggle={(key) => update({ risk: toggle(state.risk, key) })}
    />
  );
}

interface TileProps {
  label: string;
  tone?: Tone;
  value: string;
  foot: ComponentChildren;
  pressed?: boolean;
  /** Without it the tile only shows its figure. */
  onClick?: () => void;
}

export function Tile({ label, tone, value, foot, pressed = false, onClick }: TileProps) {
  const content = (
    <>
      <span class="label">
        {tone && <StatusIcon tone={tone} />}
        {label}
      </span>
      <span class="value num">{value}</span>
      <span class="foot">{foot}</span>
    </>
  );
  return onClick ? (
    <button type="button" class="tile" aria-pressed={pressed} onClick={onClick}>
      {content}
    </button>
  ) : (
    <div class="tile">{content}</div>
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
  const i18n = useI18n();
  const { t } = i18n;
  const { total } = kpis;
  // Without release data these figures would be wrong, not zero.
  const known = latestMonth !== null;
  const figure = (value: number) => (known ? i18n.number(value) : '–');
  const share = (value: number) => i18n.share(value, total);
  const foot = (text: string) => (known ? text : t('release.missing'));
  const only = (list: readonly string[], value: string) => list.length === 1 && list[0] === value;
  const levelTile = (level: PatchLevel) => (
    <Tile
      label={patchStatus(i18n, level).label}
      tone={PATCH_TONES[level]}
      value={figure(kpis.level[level])}
      foot={foot(level === 'behind3plus' ? t('kpi.behind3plus.foot', { share: share(kpis.level[level]) }) : share(kpis.level[level]))}
      pressed={only(state.status, level)}
      onClick={() => update({ status: only(state.status, level) ? [] : [level] })}
    />
  );
  return (
    <div class="grid-kpi" role="group" aria-label={t('kpi.label')}>
      <div class="tile hero">
        <span class="label">
          <StatusIcon tone="good" /> {known ? t('kpi.current', { month: i18n.month(latestMonth) }) : t('kpi.currentUnknown')}
        </span>
        <span class="value num">{known ? i18n.share(kpis.level.current, total) : '–'}</span>
        <span class="foot">
          {foot(t('kpi.current.foot', { current: kpis.level.current, count: total, risk: kpis.averageRisk ?? '–' }))}
        </span>
        {known && (
          <span class="meter" aria-hidden="true">
            {PATCH_LEVELS.filter((level) => kpis.level[level] > 0).map((level) => (
              <span key={level} class={`fill ${PATCH_TONES[level]}`} style={{ flexGrow: kpis.level[level] }} />
            ))}
          </span>
        )}
      </div>
      <Tile
        label={t('kpi.total')}
        value={i18n.number(total)}
        foot={t('kpi.total.foot', { windows11: kpis.windows11, windows10: kpis.windows10 })}
        pressed={false}
        onClick={() => update(noDrillDown())}
      />
      {levelTile('behind1')}
      {levelTile('behind2')}
      {levelTile('behind3plus')}
      <Tile
        label={t('kpi.stale', { days: STALE_DAYS })}
        value={i18n.number(kpis.stale)}
        foot={t('kpi.stale.foot', { share: share(kpis.stale) })}
        pressed={state.sync === 'stale'}
        onClick={() => update({ sync: state.sync === 'stale' ? 'any' : 'stale' })}
      />
      <Tile
        label={t('kpi.windows10')}
        value={i18n.number(kpis.windows10)}
        foot={t('kpi.windows10.foot', { share: share(kpis.windows10) })}
        pressed={only(state.os, 'Windows 10')}
        onClick={() => update({ os: only(state.os, 'Windows 10') ? [] : ['Windows 10'] })}
      />
      <Tile
        label={t('filter.unsupported')}
        value={figure(kpis.unsupported)}
        foot={foot(t('kpi.unsupported.foot', { share: share(kpis.unsupported) }))}
        pressed={state.unsupported}
        onClick={() => update({ unsupported: !state.unsupported })}
      />
      <Tile
        label={t('kpi.critical')}
        value={figure(kpis.risk.critical)}
        foot={foot(t('kpi.critical.foot', { share: share(kpis.risk.critical), points: CRITICAL_FROM }))}
        pressed={only(state.risk, 'critical')}
        onClick={() => update({ risk: only(state.risk, 'critical') ? [] : ['critical'] })}
      />
    </div>
  );
}
