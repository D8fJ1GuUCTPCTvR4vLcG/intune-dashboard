import type { ComponentChildren } from 'preact';
import { kbUrl } from '../domain/export';
import { isOver, versionName } from '../domain/patch';
import { localDay } from '../domain/snapshots';
import type { Device, SecurityAlert } from '../domain/types';
import { Dialog, ExternalLink, StatusPill } from './components';
import { patchPillLabel, RiskMeter } from './DeviceTable';
import {
  ALERT_STATUS_LABELS,
  COMPANY_SOURCE_LABELS,
  complianceStatus,
  EDITION_LABELS,
  formatDate,
  formatDateTime,
  formatMonth,
  OWNERSHIP_LABELS,
  PATCH_LABELS,
  relativeTime,
  SEVERITY_LABELS,
  supportEndLabel,
  THREAT_LABELS,
  THREAT_LEVEL_LABELS,
  UPDATE_RISK_LABELS,
} from './labels';

const RELEASE_PAGES: Record<string, string> = {
  'Windows 11': 'https://learn.microsoft.com/windows/release-health/windows11-release-information',
  'Windows 10': 'https://learn.microsoft.com/windows/release-health/release-information',
};

const intuneUrl = (id: string) => `https://intune.microsoft.com/#view/Microsoft_Intune_Devices/DeviceSettingsMenuBlade/~/overview/mdmDeviceId/${encodeURIComponent(id)}`;

const Facts = ({ facts }: { facts: [string, ComponentChildren][] }) => (
  <dl class="kv">
    {facts.map(([label, value]) => (
      <>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </>
    ))}
  </dl>
);

const KbLink = ({ kb }: { kb: string | null }) => (kb ? <ExternalLink href={kbUrl(kb)}>{kb}</ExternalLink> : <>keine KB ableitbar</>);

function supportText({ supported, supportEnd }: Device): ComponentChildren {
  if (supported === null) return 'Nicht ermittelbar';
  if (supported) return supportEnd ? supportEndLabel(supportEnd) : 'Wird unterstützt';
  const over = isOver(supportEnd, localDay(new Date())) && supportEnd !== 'ended';
  return <span class="alarm">{over ? `${supportEndLabel(supportEnd)} (abgelaufen)` : 'Beendet'}</span>;
}

interface DeviceDrawerProps {
  device: Device;
  alerts: SecurityAlert[] | null;
  tenantName: string | null;
  demo: boolean;
  onClose: () => void;
}

export function DeviceDrawer({ device, alerts, tenantName, demo, onClose }: DeviceDrawerProps) {
  const own = alerts?.filter((alert) => alert.deviceIds.includes(device.id));
  const risk = device.updateRisk;
  const releasePage = RELEASE_PAGES[device.osFamily];
  return (
    <Dialog kind="drawer" title={device.name} onClose={onClose}>
      <div class="row">
        <StatusPill status={PATCH_LABELS[device.patchLevel]} label={patchPillLabel(device)} />
        {risk && (
          <>
            <RiskMeter device={device} />
            <StatusPill status={UPDATE_RISK_LABELS[risk.level]} label={`Update-Risiko: ${UPDATE_RISK_LABELS[risk.level].label}`} />
          </>
        )}
      </div>
      <h3>Gründe für das Update-Risiko (berechnet)</h3>
      {!risk ? (
        <p class="muted">Ohne Releasedaten lässt sich kein Update-Risiko berechnen.</p>
      ) : risk.reasons.length === 0 ? (
        <p class="muted">Keine Auffälligkeiten.</p>
      ) : (
        <ul class="reasons">
          {risk.reasons.map((reason) => (
            <li key={reason.text}>
              <span>{reason.text}</span>
              <span class="num muted nowrap">+{reason.points}</span>
            </li>
          ))}
        </ul>
      )}
      <h3>Windows-Update</h3>
      <Facts
        facts={[
          ['Windows', versionName(device)],
          ['Edition', EDITION_LABELS[device.edition]],
          ['Vollständiger Build', `10.0.${device.build}`],
          [
            'Installiertes Update (abgeleitet)',
            <>
              {formatMonth(device.patchMonth)} · <KbLink kb={device.kb} />
              {device.kbDate && <span class="muted"> vom {formatDate(device.kbDate)}</span>}
            </>,
          ],
          ['Neuestes Update', device.latestBuild ? <>{device.latestBuild} · <KbLink kb={device.latestKb} /></> : 'Nicht ermittelbar'],
          ['Monate zurück', device.monthsBehind ?? 'Nicht ermittelbar'],
          ['Supportende', supportText(device)],
          ...(releasePage ? [['Versionshinweise', <ExternalLink key="release" href={releasePage}>{device.osFamily} Release Information</ExternalLink>] as [string, ComponentChildren]] : []),
        ]}
      />
      {device.patchNote && <p class="note">{device.patchNote}</p>}
      <h3>Gerät</h3>
      <Facts
        facts={[
          ['Firma', <>{device.company} <span class="muted small">({COMPANY_SOURCE_LABELS[device.companySource]})</span></>],
          ['Mandant', tenantName ?? '–'],
          ['Hauptbenutzer', [device.user, device.upn].filter(Boolean).join(' · ') || 'Kein Hauptbenutzer'],
          ['Hardware', `${device.manufacturer} ${device.model}`],
          ['Seriennummer', device.serialNumber || '–'],
          ['Besitz', OWNERSHIP_LABELS[device.ownership] ?? 'Unbekannt'],
          ['Konformität', <StatusPill key="compliance" status={complianceStatus(device.compliance)} />],
          ['Letzte Synchronisierung', device.lastSync ? <span class={device.stale ? 'alarm' : ''}>{`${formatDateTime(device.lastSync)} (${relativeTime(device.lastSync)})`}</span> : 'Nie'],
          ['Intune-Geräte-ID', device.id],
          ...(demo ? [] : [['Verwaltung', <ExternalLink key="intune" href={intuneUrl(device.id)}>Im Intune Admin Center öffnen</ExternalLink>] as [string, ComponentChildren]]),
        ]}
      />
      <h3>Sicherheit (Microsoft)</h3>
      <Facts
        facts={[['Bedrohungsstatus (Intune)', <><StatusPill status={THREAT_LEVEL_LABELS[device.threat]} /> <span class="muted small">{THREAT_LABELS[device.threatState] ?? ''}</span></>]]}
      />
      {!own ? (
        <p class="note">Sicherheitsalarme sind derzeit nicht verfügbar.</p>
      ) : own.length === 0 ? (
        <p class="note">Keine Sicherheitsalarme zu diesem Gerät im geladenen Zeitraum.</p>
      ) : (
        <ul class="stack">
          {own.map((alert) => (
            <li key={alert.id}>
              <StatusPill status={SEVERITY_LABELS[alert.severity]} /> {alert.title} <span class="muted">– {ALERT_STATUS_LABELS[alert.status]}, {formatDate(alert.created)}</span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
