import { useMemo, useState } from 'preact/hooks';
import { kbUrl } from '../domain/export';
import type { Loadable } from '../data/useDashboard';
import type { Device, ReleaseCatalog } from '../domain/types';
import { toggle, type ViewState } from '../domain/view';
import { Card, DataTable, Empty, ExternalLink } from './components';
import type { Update } from './FilterBar';
import { formatDate, formatNumber, formatPercent, monthLabel, orUnknown } from './labels';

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

function groupByBuild(devices: Device[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const device of devices) counts.set(device.build, (counts.get(device.build) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0], 'de', { numeric: true }));
}

const MoreButton = ({ all, count, onClick }: { all: boolean; count: number; onClick: () => void }) =>
  count > SHOWN ? (
    <button type="button" class="linkbtn" aria-expanded={all} onClick={onClick}>
      {all ? 'Weniger anzeigen' : `Alle ${formatNumber(count)} anzeigen`}
    </button>
  ) : null;

interface UpdatesViewProps {
  catalog: Loadable<ReleaseCatalog>;
  devices: Device[];
  /** Devices that ignore the build filter, so that other builds stay selectable. */
  buildDevices: Device[];
  state: ViewState;
  update: Update;
}

export function UpdatesView({ catalog, devices, buildDevices, state, update }: UpdatesViewProps) {
  const [allKbs, setAllKbs] = useState(false);
  const [allBuilds, setAllBuilds] = useState(false);
  const updates = useMemo(() => groupByKb(devices), [devices]);
  const builds = useMemo(() => groupByBuild(buildDevices), [buildDevices]);
  const withoutKb = devices.filter((device) => !device.kb).length;
  const visibleBuilds = allBuilds ? builds : builds.filter(([build], index) => index < SHOWN || state.build.includes(build));
  const largest = builds[0]?.[1] ?? 1;
  return (
    <div class="grid-2">
      <Card title="Installierte Updates (abgeleitet)" sub={`${formatNumber(updates.length)} KBs`} actions={<MoreButton all={allKbs} count={updates.length} onClick={() => setAllKbs(!allKbs)} />}>
        <p class="note">
          Abgeleitet aus Build und Revision. Intune liefert kein vollständiges Inventar installierter KBs.
          {withoutKb > 0 && ` Für ${formatNumber(withoutKb)} Geräte ist keine KB ableitbar.`}
        </p>
        {!catalog.data ? (
          <Empty>
            {catalog.loading ? 'Releasedaten werden geladen …' : 'Die Windows-Releasedaten konnten nicht geladen werden. Patchstand, Patchmonat und KB sind deshalb nicht verfügbar.'}
          </Empty>
        ) : updates.length === 0 ? (
          <Empty>Für keines der Geräte ist eine KB ableitbar.</Empty>
        ) : (
          <DataTable
            label="Tabelle der abgeleiteten Updates"
            columns={[{ label: 'KB' }, { label: 'Patchmonat' }, { label: 'Veröffentlicht' }, { label: 'Builds' }, { label: 'Geräte', number: true }]}
            rows={(allKbs ? updates : updates.slice(0, SHOWN)).map((item) => ({
              key: item.kb,
              cells: [
                <ExternalLink key="kb" href={kbUrl(item.kb)}>
                  {item.kb}
                </ExternalLink>,
                item.month ? monthLabel(item.month) : '–',
                formatDate(item.date),
                [...item.builds].sort().join(', '),
                formatNumber(item.count),
              ],
            }))}
          />
        )}
      </Card>
      <Card
        title="Windows-Builds"
        sub="anklicken zum Filtern"
        actions={<MoreButton all={allBuilds} count={builds.length} onClick={() => setAllBuilds(!allBuilds)} />}
        table={
          <DataTable
            label="Geräte je Build"
            columns={[{ label: 'Build' }, { label: 'Geräte', number: true }, { label: 'Anteil', number: true }]}
            rows={builds.map(([build, count]) => ({ key: build, cells: [orUnknown(build), formatNumber(count), formatPercent(count, buildDevices.length)] }))}
          />
        }
      >
        {builds.length === 0 ? (
          <Empty>Keine Geräte in der Auswahl.</Empty>
        ) : (
          <div class="hbars" role="group" aria-label="Geräte je Build">
            {visibleBuilds.map(([build, count]) => {
              const selected = state.build.includes(build);
              return (
                <button
                  key={build}
                  type="button"
                  class={`hbar${state.build.length > 0 && !selected ? ' dim' : ''}`}
                  aria-pressed={selected}
                  aria-label={`${orUnknown(build)}: ${formatNumber(count)} Geräte`}
                  onClick={() => update({ build: toggle(state.build, build) })}
                >
                  <span class="name num">{orUnknown(build)}</span>
                  <span class="track lane">
                    <span class="bar" style={{ width: `${(count / largest) * 100}%` }} />
                  </span>
                  <span class="pct">{formatNumber(count)}</span>
                </button>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
