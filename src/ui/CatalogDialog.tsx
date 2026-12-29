import { isOutdated } from '../data/releases';
import type { Loadable } from '../data/useDashboard';
import { kbUrl } from '../domain/export';
import { isOver, latestPatchMonth, latestRequired, WINDOWS_10_END } from '../domain/patch';
import { localDay } from '../domain/snapshots';
import type { ReleaseCatalog, SupportEnd, WindowsVersion } from '../domain/types';
import { useI18n } from '../i18n/context';
import type { I18n } from '../i18n/i18n';
import type { PlainKey } from '../i18n/types';
import { DataTable, Dialog, Empty, ExternalLink } from './components';
import { supportEndLabel } from './labels';

const RELEASE_TYPES: Record<string, PlainKey> = { B: 'catalog.patchTuesday', OOB: 'catalog.outOfBand' };

const COLUMNS = ['field.version', 'field.build', 'catalog.latest', 'field.released', 'field.kb', 'catalog.endConsumer', 'catalog.endEnterprise', 'catalog.endLtsc', 'catalog.endIotLtsc'] as const satisfies PlainKey[];

const End = ({ end, today }: { end: SupportEnd; today: string }) => <span class={isOver(end, today) ? 'alarm nowrap' : 'nowrap'}>{supportEndLabel(useI18n(), end)}</span>;

function row(i18n: I18n, version: WindowsVersion, today: string) {
  const latest = latestRequired(version, today);
  const { support } = version;
  const type = RELEASE_TYPES[latest?.type ?? ''];
  return {
    key: String(version.build),
    cells: [
      <span key="name" class="nowrap">{`${version.product} ${version.version}`}</span>,
      version.build,
      latest ? `${version.build}.${latest.revision}` : '–',
      latest ? <span key="date" class="nowrap">{i18n.date(latest.date)} <span class="muted">({type ? i18n.t(type) : latest.type})</span></span> : '–',
      latest?.kb ? <ExternalLink key="kb" href={kbUrl(latest.kb)}>{latest.kb}</ExternalLink> : '–',
      <End key="consumer" end={support.consumer} today={today} />,
      <End key="enterprise" end={support.enterprise} today={today} />,
      <End key="ltsc" end={support.ltsc} today={today} />,
      <End key="iot" end={support.iotLtsc} today={today} />,
    ],
  };
}

export function CatalogDialog({ catalog, onClose }: { catalog: Loadable<ReleaseCatalog>; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const today = localDay(new Date());
  const { data } = catalog;
  return (
    <Dialog kind="modal" title={t('catalog.title')} onClose={onClose}>
      {!data ? (
        <Empty>{catalog.loading ? t('release.loading') : t('release.failed')}</Empty>
      ) : (
        <>
          <p class="note">{i18n.rich(isOutdated(data, new Date()) ? 'catalog.aboutOutdated' : 'catalog.about', { date: i18n.dateTime(data.generatedAt), month: i18n.month(latestPatchMonth(data, today)) })}</p>
          <DataTable
            label={t('catalog.table')}
            columns={COLUMNS.map((key) => ({ label: t(key) }))}
            rows={data.versions.map((version) => row(i18n, version, today))}
          />
          <p class="note">{t('catalog.esu', { date: WINDOWS_10_END })}</p>
        </>
      )}
    </Dialog>
  );
}
