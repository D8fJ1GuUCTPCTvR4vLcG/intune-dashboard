import type { AppleData } from '../data/appleCatalog';
import { isOutdated } from '../data/releases';
import type { Loadable } from '../data/useDashboard';
import { majorsOf, SECURITY_PAUSE_DAYS } from '../domain/appleRating';
import { APPLE_CLASSES, type AppleCatalog, type AppleClass } from '../domain/appleVersions';
import { kbUrl } from '../domain/export';
import { isOver, latestPatchMonth, latestRequired, WINDOWS_10_END } from '../domain/patch';
import { localDay } from '../domain/snapshots';
import type { ReleaseCatalog, SupportEnd, WindowsVersion } from '../domain/types';
import { useI18n } from '../i18n/context';
import type { I18n } from '../i18n/i18n';
import type { PlainKey } from '../i18n/types';
import { DataTable, Dialog, Empty, ExternalLink, StatusPill } from './components';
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

function WindowsVersions({ catalog }: { catalog: Loadable<ReleaseCatalog> }) {
  const i18n = useI18n();
  const { t } = i18n;
  const today = localDay(new Date());
  const { data } = catalog;
  return (
    <>
      <h3>{t('nav.windows')}</h3>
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
    </>
  );
}

const APPLE_COLUMNS = ['catalog.major', 'field.latestVersion', 'field.released', 'catalog.lastSecurity', 'catalog.receives'] as const satisfies PlainKey[];

/** "macOS 26 Tahoe" or "iOS 26". Until version 12, iPads ran iOS. */
function majorName(catalog: AppleCatalog, item: AppleClass, major: number): string {
  if (item === 'mac') return `macOS ${major} ${catalog.systemNames[major] ?? ''}`.trim();
  return `${item === 'ipad' && major > 12 ? 'iPadOS' : 'iOS'} ${major}`;
}

function AppleVersions({ apple }: { apple: AppleData }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { data } = apple;
  if (!data) {
    return (
      <>
        <h3>{t('catalog.apple')}</h3>
        <Empty>{t(apple.loading ? 'release.loading' : 'apple.missing')}</Empty>
      </>
    );
  }
  return (
    <>
      {APPLE_CLASSES.map((item) => (
        <section key={item}>
          <h3>{t(`catalog.${item}`)}</h3>
          <DataTable
            label={t('catalog.appleTable', { system: t(`catalog.${item}`) })}
            columns={APPLE_COLUMNS.map((key) => ({ label: t(key) }))}
            rows={majorsOf(data, item).map(({ major, latest, lastSecurity, receives }) => ({
              key: String(major),
              cells: [
                <span key="name" class="nowrap">{majorName(data, item, major)}</span>,
                latest.version,
                <span key="released" class="nowrap">{i18n.date(latest.date)}</span>,
                <span key="security" class="nowrap">{i18n.date(lastSecurity)}</span>,
                <StatusPill key="receives" status={receives ? { label: t('catalog.receives.yes'), tone: 'good' } : { label: t('catalog.receives.no'), tone: 'critical' }} />,
              ],
            }))}
          />
        </section>
      ))}
      <p class="note">{t(isOutdated(data, new Date()) ? 'catalog.aboutAppleOutdated' : 'catalog.aboutApple', { date: i18n.dateTime(data.generatedAt) })}</p>
      <p class="note">{t('catalog.estimate', { days: SECURITY_PAUSE_DAYS })} {t('apple.securityNote')}</p>
    </>
  );
}

interface CatalogDialogProps {
  catalog: Loadable<ReleaseCatalog>;
  apple: AppleData;
  /** The versions of the open view come first. */
  appleFirst: boolean;
  onClose: () => void;
}

export function CatalogDialog({ catalog, apple, appleFirst, onClose }: CatalogDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog kind="modal" title={t('catalog.title')} onClose={onClose}>
      {appleFirst && <AppleVersions apple={apple} />}
      <WindowsVersions catalog={catalog} />
      {!appleFirst && <AppleVersions apple={apple} />}
    </Dialog>
  );
}
