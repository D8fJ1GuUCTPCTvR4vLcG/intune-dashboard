import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import type { AppsData } from '../data/useApps';
import type { BiosData } from '../data/useBios';
import { ageInDays, biosName, lenovoSupportUrl, type DeviceBios } from '../domain/bios';
import { kbUrl } from '../domain/export';
import { isOver } from '../domain/patch';
import { matchesWords, parseWords } from '../domain/search';
import { localDay } from '../domain/snapshots';
import type { Device, SecurityAlert } from '../domain/types';
import { useI18n } from '../i18n/context';
import type { I18n } from '../i18n/i18n';
import { AppsNote } from './AppsView';
import { BiosNote, BiosStatusPill, SeverityPill } from './BiosView';
import { DataTable, Dialog, ExternalLink, Highlight, StatusPill, Throttled } from './components';
import { patchPillLabel, RiskMeter } from './DeviceTable';
import { alertSeverityStatus, alertTitle, complianceStatus, fullBuild, hardwareLabel, orNotSpecified, orUnknown, ownershipLabel, patchStatus, supportEndLabel, threatStateLabel, threatStatus, updateRiskStatus, versionLabelOf } from './labels';

const RELEASE_PAGES: Record<string, string> = {
  'Windows 11': 'https://learn.microsoft.com/windows/release-health/windows11-release-information',
  'Windows 10': 'https://learn.microsoft.com/windows/release-health/release-information',
};

export const intuneUrl = (id: string) => `https://intune.microsoft.com/#view/Microsoft_Intune_Devices/DeviceSettingsMenuBlade/~/overview/mdmDeviceId/${encodeURIComponent(id)}`;

export const Facts = ({ facts }: { facts: [string, ComponentChildren][] }) => (
  <dl class="kv">
    {facts.map(([label, value]) => (
      <>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </>
    ))}
  </dl>
);

const KbLink = ({ kb }: { kb: string | null }) => {
  const { t } = useI18n();
  return kb ? <ExternalLink href={kbUrl(kb)}>{kb}</ExternalLink> : <>{t('details.noKb')}</>;
};

function supportText(i18n: I18n, { supported, supportEnd }: Device): ComponentChildren {
  const { t } = i18n;
  if (supported === null) return t('value.undetermined');
  if (supported) return supportEnd ? supportEndLabel(i18n, supportEnd) : t('details.supported');
  const over = isOver(supportEnd, localDay(new Date())) && supportEnd !== 'ended';
  return <span class="alarm">{over ? t('details.supportOver', { date: supportEndLabel(i18n, supportEnd) }) : t('details.supportEnded')}</span>;
}

function BiosSection({ item, bios, demo }: { item: DeviceBios; bios: BiosData; demo: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { machineType, latest } = item;
  const failed = item.status === 'failed' || (item.pending && bios.problem !== null) || (!bios.catalog.data && !bios.catalog.loading);
  return (
    <>
      <h3>{t('details.bios')}</h3>
      <Facts
        facts={[
          [t('field.biosStatus'), <BiosStatusPill key="status" item={item} />],
          [t('field.installedBios'), item.installed ?? (item.pending ? t('value.loading') : '–')],
          [t('field.latestBios'), latest ? biosName(latest) : bios.catalog.loading ? t('value.loading') : '–'],
          ...(latest
            ? ([
                [t('field.released'), latest.date ? `${i18n.date(latest.date)} (${i18n.daysAgo(ageInDays(latest.date, localDay(new Date())))})` : '–'],
                [t('field.severityLenovo'), <SeverityPill key="severity" item={item} />],
              ] as [string, ComponentChildren][])
            : []),
          [t('field.machineType'), machineType ? [machineType, item.modelName].filter(Boolean).join(' · ') : t('filter.noMachineType')],
          ...(machineType && !demo
            ? ([[t('details.support'), <ExternalLink key="support" href={lenovoSupportUrl(machineType)}>{t('details.lenovoLink')}</ExternalLink>]] as [string, ComponentChildren][])
            : []),
        ]}
      />
      {item.note && <p class="note">{i18n.text(item.note)}</p>}
      {bios.problem && <p class="note">{t(bios.problem.text)}</p>}
      {failed && (
        <p>
          <button type="button" class="linkbtn" onClick={bios.retry}>
            {t('action.retry')}
          </button>
        </p>
      )}
      <BiosNote />
    </>
  );
}

function InstalledApps({ deviceId, apps }: { deviceId: string; apps: AppsData['devices'] }) {
  const i18n = useI18n();
  const { t, compare } = i18n;
  const [query, setQuery] = useState('');
  const result = apps.results.get(deviceId);
  const list = useMemo(() => (Array.isArray(result) ? [...result].sort((a, b) => compare(a.name, b.name) || compare(b.version, a.version)) : []), [result, compare]);
  const terms = useMemo(() => parseWords(query), [query]);
  const visible = useMemo(() => list.filter((app) => matchesWords([app.name, app.version, app.publisher], terms)), [list, terms]);
  if (result === undefined && !apps.problem) {
    return (
      <>
        <p class="muted" role="status">
          {t('apps.loading')}
        </p>
        {apps.throttledUntil !== null && <Throttled until={apps.throttledUntil} />}
      </>
    );
  }
  if (result === undefined || result === 'failed') {
    return (
      <div role="alert">
        <p>{t('details.apps.failed')}</p>
        {apps.problem && <p class="note">{t(apps.problem.text)}</p>}
        <button type="button" class="linkbtn" onClick={apps.retry}>
          {t('action.retry')}
        </button>
      </div>
    );
  }
  return (
    <>
      {list.length === 0 ? (
        <p class="muted">{t('details.apps.none')}</p>
      ) : (
        <>
          <div class="row">
            <input type="search" class="field" aria-label={t('details.apps.search')} placeholder={t('search.apps.placeholder')} value={query} onInput={(event) => setQuery(event.currentTarget.value)} />
            <span class="small muted" role="status">
              {t('details.apps.count', { count: visible.length })}
            </span>
          </div>
          {visible.length === 0 ? (
            <p class="empty">{t('filter.noHits')}</p>
          ) : (
            <DataTable
              label={t('details.apps')}
              columns={[{ label: t('field.app') }, { label: t('field.version') }, { label: t('field.publisher') }]}
              rows={visible.map((app, index) => ({
                key: String(index),
                cells: [orNotSpecified(i18n, app.name), orNotSpecified(i18n, app.version), orNotSpecified(i18n, app.publisher)].map((text) => <Highlight key={text} text={text} terms={terms} field="name" />),
              }))}
            />
          )}
        </>
      )}
      <AppsNote />
    </>
  );
}

interface DeviceDrawerProps {
  device: Device;
  /** Only for Lenovo clients. */
  biosItem: DeviceBios | null;
  bios: BiosData;
  apps: AppsData['devices'];
  /** Apps are only loaded when their section is open. */
  appsOpen: boolean;
  onAppsToggle: (open: boolean) => void;
  alerts: SecurityAlert[] | null;
  tenantName: string | null;
  demo: boolean;
  onClose: () => void;
}

export function DeviceDrawer({ device, biosItem, bios, apps, appsOpen, onAppsToggle, alerts, tenantName, demo, onClose }: DeviceDrawerProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const own = alerts?.filter((alert) => alert.deviceIds.includes(device.id));
  const risk = device.updateRisk;
  const releasePage = RELEASE_PAGES[device.osFamily];
  return (
    <Dialog kind="drawer" title={orUnknown(i18n, device.name)} onClose={onClose}>
      <div class="row">
        <StatusPill status={patchStatus(i18n, device.patchLevel)} label={patchPillLabel(i18n, device)} />
        {risk && (
          <>
            <RiskMeter device={device} />
            <StatusPill status={updateRiskStatus(i18n, risk.level)} label={t('details.risk', { level: t(`updateRisk.${risk.level}`) })} />
          </>
        )}
      </div>
      <h3>{t('details.reasons')}</h3>
      {!risk ? (
        <p class="muted">{t('details.noRisk')}</p>
      ) : risk.reasons.length === 0 ? (
        <p class="muted">{t('details.noReasons')}</p>
      ) : (
        <ul class="reasons">
          {risk.reasons.map((reason) => (
            <li key={reason.text[0]}>
              <span>{i18n.text(reason.text)}</span>
              <span class="num muted nowrap">+{reason.points}</span>
            </li>
          ))}
        </ul>
      )}
      <h3>{t('details.windowsUpdate')}</h3>
      <Facts
        facts={[
          [t('details.windows'), versionLabelOf(i18n, device)],
          [t('field.edition'), t(`edition.${device.edition}`)],
          [t('details.fullBuild'), fullBuild(i18n, device.build)],
          [
            t('details.installedUpdate'),
            <>
              {i18n.month(device.patchMonth)} · {device.kbDate ? i18n.rich('details.kbReleased', { kb: <KbLink kb={device.kb} />, date: i18n.date(device.kbDate) }) : <KbLink kb={device.kb} />}
            </>,
          ],
          [t('details.latestUpdate'), device.latestBuild ? <>{device.latestBuild} · <KbLink kb={device.latestKb} /></> : t('value.undetermined')],
          [t('field.monthsBehind'), device.monthsBehind ?? t('value.undetermined')],
          [t('field.supportEnd'), supportText(i18n, device)],
          ...(releasePage ? [[t('details.releaseNotes'), <ExternalLink key="release" href={releasePage}>{t('details.releaseLink', { os: device.osFamily })}</ExternalLink>] as [string, ComponentChildren]] : []),
        ]}
      />
      {device.patchNote && <p class="note">{i18n.text(device.patchNote)}</p>}
      <h3>{t('field.device')}</h3>
      <Facts
        facts={[
          [t('field.company'), <>{orUnknown(i18n, device.company)} <span class="muted small">({t(`companySource.${device.companySource}`)})</span></>],
          [t('field.tenant'), tenantName ?? '–'],
          [t('field.primaryUser'), [device.user, device.upn].filter(Boolean).join(' · ') || t('value.noPrimaryUser')],
          [t('field.hardware'), hardwareLabel(i18n, device)],
          [t('field.serialNumber'), device.serialNumber || '–'],
          [t('field.ownership'), ownershipLabel(i18n, device.ownership)],
          [t('field.compliance'), <StatusPill key="compliance" status={complianceStatus(i18n, device.compliance)} />],
          [t('field.lastSync'), device.lastSync ? <span class={device.stale ? 'alarm' : ''}>{`${i18n.dateTime(device.lastSync)} (${i18n.relative(device.lastSync)})`}</span> : t('value.never')],
          [t('field.intuneDeviceId'), device.id],
          ...(demo ? [] : [[t('details.management'), <ExternalLink key="intune" href={intuneUrl(device.id)}>{t('details.intuneLink')}</ExternalLink>] as [string, ComponentChildren]]),
        ]}
      />
      {biosItem && <BiosSection item={biosItem} bios={bios} demo={demo} />}
      <details class="section" open={appsOpen} onToggle={(event) => onAppsToggle(event.currentTarget.open)}>
        <summary>
          <h3>{t('details.apps')}</h3>
        </summary>
        {appsOpen && <InstalledApps deviceId={device.id} apps={apps} />}
      </details>
      <h3>{t('details.security')}</h3>
      <Facts
        facts={[[t('field.threatIntune'), <><StatusPill status={threatStatus(i18n, device.threat)} /> <span class="muted small">{threatStateLabel(i18n, device.threatState)}</span></>]]}
      />
      {!own ? (
        <p class="note">{t('details.alertsUnavailable')}</p>
      ) : own.length === 0 ? (
        <p class="note">{t('details.noAlerts')}</p>
      ) : (
        <ul class="stack">
          {own.map((alert) => (
            <li key={alert.id}>
              <StatusPill status={alertSeverityStatus(i18n, alert.severity)} /> {alertTitle(i18n, alert)} <span class="muted">– {t(`alertStatus.${alert.status}`)}, {i18n.date(alert.created)}</span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
