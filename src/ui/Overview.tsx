import { useMemo } from 'preact/hooks';
import type { DashboardData } from '../data/useDashboard';
import { computeKpis } from '../domain/kpis';
import { latestPatchMonth } from '../domain/patch';
import { localDay } from '../domain/snapshots';
import type { Device } from '../domain/types';
import { computeUpdateAlerts } from '../domain/updateAlerts';
import { filterDevices, type ViewState } from '../domain/view';
import { AlertsPanel } from './AlertsPanel';
import { CompanyCard, MonthCard, VersionCard } from './charts';
import { Card, Empty } from './components';
import { DeviceTable } from './DeviceTable';
import type { Update } from './FilterBar';
import { KpiRow, PatchBar, RiskBar } from './Kpis';
import { formatMonth } from './labels';
import { TrendCard } from './TrendCard';

interface OverviewProps {
  data: DashboardData;
  all: Device[];
  devices: Device[];
  /** The state without sorting and paging, which do not change any figure. */
  filters: ViewState;
  state: ViewState;
  update: Update;
  demo: boolean;
  onSelect: (device: Device) => void;
}

/** Each element ignores the filter that it sets itself, so that its other values stay visible. */
function useFigures(all: Device[], state: ViewState) {
  return useMemo(() => {
    const figures = (ignored: Partial<ViewState>) => computeKpis(filterDevices(all, { ...state, ...ignored }));
    const base = filterDevices(all, { ...state, status: [], os: [], sync: 'any', unsupported: false, risk: [] });
    return {
      tiles: computeKpis(base),
      alerts: computeUpdateAlerts(base),
      patch: figures({ status: [] }),
      risk: figures({ risk: [] }),
      versions: figures({ version: [] }),
      months: figures({ month: [] }),
      companies: figures({ company: [] }),
    };
  }, [all, state]);
}

export function Overview({ data, all, devices, filters, state, update, demo, onSelect }: OverviewProps) {
  const catalog = data.catalog.data;
  const latestMonth = useMemo(() => catalog && latestPatchMonth(catalog, localDay(new Date())), [catalog]);
  const figures = useFigures(all, filters);
  const unavailable = <Empty>Die Windows-Releasedaten sind nicht verfügbar.</Empty>;
  return (
    <>
      <KpiRow kpis={figures.tiles} state={state} update={update} latestMonth={latestMonth} />
      <div class="grid-2">
        <Card title="Patchstand" sub={latestMonth ? `gegenüber Patch Tuesday ${formatMonth(latestMonth)} · anklicken zum Filtern` : undefined}>
          {latestMonth ? <PatchBar kpis={figures.patch} state={state} update={update} /> : unavailable}
        </Card>
        <Card title="Update-Risiko (berechnet)" sub="Rückstand, Support, Synchronisierung, Konformität · keine Defender-Bewertung">
          {latestMonth ? <RiskBar kpis={figures.risk} state={state} update={update} /> : unavailable}
        </Card>
      </div>
      <div class="grid-3">
        <TrendCard data={data} state={state} update={update} demo={demo} />
        <VersionCard kpis={figures.versions} state={state} update={update} />
        <MonthCard kpis={figures.months} state={state} update={update} latestMonth={latestMonth} />
      </div>
      <div class="grid-2">
        <CompanyCard kpis={figures.companies} state={state} update={update} />
        <AlertsPanel alerts={figures.alerts} known={latestMonth !== null} update={update} />
      </div>
      <DeviceTable devices={devices} state={state} update={update} onSelect={onSelect} />
    </>
  );
}
