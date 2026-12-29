import { useMemo, useState } from 'preact/hooks';
import { kbUrl } from '../domain/export';
import type { Loadable } from '../data/useDashboard';
import type { Device, ReleaseCatalog } from '../domain/types';
import { toggle, type Compare, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { Card, DataTable, Empty, ExternalLink } from './components';
import type { Update } from './FilterBar';
import { monthLabel, orUnknown } from './labels';

const SHOWN = 15;

interface InstalledUpdate {
  kb: string;
  date: string | null;
  month: string | null;
  builds: Set<string>;
  count: number;
}

function groupByKb(devices: Device[]): InstalledUpdate[] {
  const groups = new Map<string, InstalledUpdate>();
  for (const device of devices) {
    if (!device.kb) continue;
    const group = groups.get(device.kb) ?? { kb: device.kb, date: device.kbDate, month: device.patchMonth, builds: new Set(), count: 0 };
    group.count += 1;
    group.builds.add(device.build);
    groups.set(device.kb, group);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.kb.localeCompare(b.kb));
}

function groupByBuild(devices: Device[], compare: Compare): [string, number][] {
  const counts = new Map<string, number>();
  for (const device of devices) counts.set(device.build, (counts.get(device.build) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || compare(b[0], a[0]));
}

function MoreButton({ all, count, onClick }: { all: boolean; count: number; onClick: () => void }) {
  const { t } = useI18n();
  if (count <= SHOWN) return null;
  return (
    <button type="button" class="linkbtn" aria-expanded={all} onClick={onClick}>
      {all ? t('action.showLess') : t('action.showAll', { number: count })}
    </button>
  );
}

interface UpdatesViewProps {
  catalog: Loadable<ReleaseCatalog>;
  devices: Device[];
  /** Devices that ignore the build filter, so that other builds stay selectable. */
  buildDevices: Device[];
  state: ViewState;
  update: Update;
}

export function UpdatesView({ catalog, devices, buildDevices, state, update }: UpdatesViewProps) {
  const i18n = useI18n();
  const { t, compare } = i18n;
  const [allKbs, setAllKbs] = useState(false);
  const [allBuilds, setAllBuilds] = useState(false);
  const updates = useMemo(() => groupByKb(devices), [devices]);
  const builds = useMemo(() => groupByBuild(buildDevices, compare), [buildDevices, compare]);
  const withoutKb = devices.filter((device) => !device.kb).length;
  const visibleBuilds = allBuilds ? builds : builds.filter(([build], index) => index < SHOWN || state.build.includes(build));
  const largest = builds[0]?.[1] ?? 1;
  return (
    <div class="grid-2">
      <Card title={t('updates.installed')} sub={t('updates.kbCount', { count: updates.length })} actions={<MoreButton all={allKbs} count={updates.length} onClick={() => setAllKbs(!allKbs)} />}>
        <p class="note">
          {t('updates.note')}
          {withoutKb > 0 && ` ${t('updates.withoutKb', { count: withoutKb })}`}
        </p>
        {!catalog.data ? (
          <Empty>
            {catalog.loading ? t('release.loading') : t('release.failedPatches')}
          </Empty>
        ) : updates.length === 0 ? (
          <Empty>{t('updates.noKb')}</Empty>
        ) : (
          <DataTable
            label={t('updates.table')}
            columns={[{ label: t('field.kb') }, { label: t('field.patchMonth') }, { label: t('field.released') }, { label: t('field.builds') }, { label: t('field.devices'), number: true }]}
            rows={(allKbs ? updates : updates.slice(0, SHOWN)).map((item) => ({
              key: item.kb,
              cells: [
                <ExternalLink key="kb" href={kbUrl(item.kb)}>
                  {item.kb}
                </ExternalLink>,
                <span key="month" class="nowrap">{item.month ? monthLabel(i18n, item.month) : '–'}</span>,
                <span key="date" class="nowrap">{i18n.date(item.date)}</span>,
                [...item.builds].sort().join(', '),
                i18n.number(item.count),
              ],
            }))}
          />
        )}
      </Card>
      <Card
        title={t('updates.builds')}
        sub={t('hint.filter')}
        actions={<MoreButton all={allBuilds} count={builds.length} onClick={() => setAllBuilds(!allBuilds)} />}
        table={
          <DataTable
            label={t('updates.builds.label')}
            columns={[{ label: t('field.build') }, { label: t('field.devices'), number: true }, { label: t('field.share'), number: true }]}
            rows={builds.map(([build, count]) => ({ key: build, cells: [orUnknown(i18n, build), i18n.number(count), i18n.share(count, buildDevices.length)] }))}
          />
        }
      >
        {builds.length === 0 ? (
          <Empty>{t('devices.noneSelected')}</Empty>
        ) : (
          <div class="hbars" role="group" aria-label={t('updates.builds.label')}>
            {visibleBuilds.map(([build, count]) => {
              const selected = state.build.includes(build);
              return (
                <button
                  key={build}
                  type="button"
                  class={`hbar${state.build.length > 0 && !selected ? ' dim' : ''}`}
                  aria-pressed={selected}
                  aria-label={t('updates.build', { build: orUnknown(i18n, build), count })}
                  onClick={() => update({ build: toggle(state.build, build) })}
                >
                  <span class="name num">{orUnknown(i18n, build)}</span>
                  <span class="track lane">
                    <span class="bar" style={{ width: `${(count / largest) * 100}%` }} />
                  </span>
                  <span class="pct">{i18n.number(count)}</span>
                </button>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
