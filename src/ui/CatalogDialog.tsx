import { isOutdated } from '../data/releases';
import type { Loadable } from '../data/useDashboard';
import { kbUrl } from '../domain/export';
import { isOver, latestPatchMonth, latestRequired } from '../domain/patch';
import { localDay } from '../domain/snapshots';
import type { ReleaseCatalog, SupportEnd, WindowsVersion } from '../domain/types';
import { DataTable, Dialog, Empty, ExternalLink } from './components';
import { formatDate, formatDateTime, formatMonth, supportEndLabel } from './labels';

const RELEASE_TYPES: Record<string, string> = { B: 'Patch Tuesday', OOB: 'Außerplanmäßig' };

const End = ({ end, today }: { end: SupportEnd; today: string }) => <span class={isOver(end, today) ? 'alarm nowrap' : 'nowrap'}>{supportEndLabel(end)}</span>;

function row(version: WindowsVersion, today: string) {
  const latest = latestRequired(version, today);
  const { support } = version;
  return {
    key: String(version.build),
    cells: [
      <span key="name" class="nowrap">{`${version.product} ${version.version}`}</span>,
      version.build,
      latest ? `${version.build}.${latest.revision}` : '–',
      latest ? <span key="date">{formatDate(latest.date)} <span class="muted">({RELEASE_TYPES[latest.type ?? ''] ?? latest.type})</span></span> : '–',
      latest?.kb ? <ExternalLink key="kb" href={kbUrl(latest.kb)}>{latest.kb}</ExternalLink> : '–',
      <End key="consumer" end={support.consumer} today={today} />,
      <End key="enterprise" end={support.enterprise} today={today} />,
      <End key="ltsc" end={support.ltsc} today={today} />,
      <End key="iot" end={support.iotLtsc} today={today} />,
    ],
  };
}

export function CatalogDialog({ catalog, onClose }: { catalog: Loadable<ReleaseCatalog>; onClose: () => void }) {
  const today = localDay(new Date());
  const { data } = catalog;
  return (
    <Dialog kind="modal" title="Windows-Build-Katalog" onClose={onClose}>
      {!data ? (
        <Empty>{catalog.loading ? 'Releasedaten werden geladen …' : 'Die Windows-Releasedaten konnten nicht geladen werden.'}</Empty>
      ) : (
        <>
          <p class="note">
            Ordnet Builds den Patchmonaten zu. Quelle: Microsoft Windows Release Health, Stand {formatDateTime(data.generatedAt)}
            {isOutdated(data, new Date()) ? ' (veraltet)' : ''}. Neuester Patch Tuesday: <strong>{formatMonth(latestPatchMonth(data, today))}</strong>. Die Daten werden mit jeder
            Bereitstellung der Seite aktualisiert.
          </p>
          <DataTable
            label="Windows-Versionen mit neuestem Sicherheitsupdate und Supportende"
            columns={['Version', 'Build', 'Neuester Stand', 'Veröffentlicht', 'KB', 'Supportende Home/Pro', 'Enterprise/Education', 'LTSC', 'IoT LTSC'].map((label) => ({ label }))}
            rows={data.versions.map((version) => row(version, today))}
          />
          <p class="note">Sicherheitsupdates für Windows 10 22H2 nach dem 14.10.2025 gibt es nur mit Extended Security Updates (ESU).</p>
        </>
      )}
    </Dialog>
  );
}
