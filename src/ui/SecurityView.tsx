import { useMemo, useState } from 'preact/hooks';
import type { DashboardData } from '../data/useDashboard';
import { THREAT_LEVELS, type AlertSeverity, type AlertStatus, type Device, type SecurityAlert } from '../domain/types';
import { isFiltered, toggle, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { ALERT_DAYS, ALERT_LIMIT } from '../graph/endpoints';
import { Card, DataTable, Empty, ProblemMessage, StatusPill, type HandlersFor } from './components';
import type { Update } from './FilterBar';
import { SegmentedBar } from './Kpis';
import { ALERT_STATUS_LABELS, alertTitle, formatDateTime, formatNumber, formatPercent, orUnknown, SEVERITY_LABELS, THREAT_LEVEL_LABELS } from './labels';

const SEVERITIES: AlertSeverity[] = ['high', 'medium', 'low', 'informational', 'unknown'];
const STATUSES: AlertStatus[] = ['new', 'inProgress', 'resolved', 'unknown'];
const ALERTS_SHOWN = 100;
const DEVICES_SHOWN = 100;

const isOpen = (alert: SecurityAlert) => alert.status !== 'resolved';

function countBy<T, K>(items: readonly T[], key: (item: T) => K): Map<K, number> {
  const counts = new Map<K, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

interface SecurityViewProps {
  data: DashboardData;
  devices: Device[];
  /** Devices that ignore the threat filter, so that the bar keeps all parts. */
  threatDevices: Device[];
  state: ViewState;
  update: Update;
  handlers: HandlersFor;
  onSelect: (device: Device) => void;
}

function Alerts({ data, devices, state, handlers, onSelect }: SecurityViewProps) {
  const i18n = useI18n();
  const [openOnly, setOpenOnly] = useState(true);
  const byId = useMemo(() => new Map(devices.map((device) => [device.id, device])), [devices]);
  const filtered = isFiltered(state);
  const all = data.alerts.data;
  const alerts = useMemo(() => (all && filtered ? all.filter((alert) => alert.deviceIds.some((id) => byId.has(id))) : all), [all, filtered, byId]);
  if (!alerts) {
    return (
      <Card title="Microsoft-Sicherheitsalarme" sub="aus Microsoft Defender">
        {data.alerts.problem ? <ProblemMessage problem={data.alerts.problem} handlers={handlers('alerts')} /> : <Empty>Wird geladen …</Empty>}
      </Card>
    );
  }
  const visible = alerts
    .filter((alert) => !openOnly || isOpen(alert))
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || (b.created ?? '').localeCompare(a.created ?? ''));
  const severities = countBy(alerts.filter(isOpen), (alert) => alert.severity);
  const statuses = countBy(alerts, (alert) => alert.status);
  return (
    <>
      <div class="grid-2">
        <Card title="Offene Alarme nach Schweregrad" sub="aus Microsoft Defender">
          <SegmentedBar
            label="Offene Alarme nach Schweregrad"
            segments={SEVERITIES.filter((key) => key !== 'unknown' || severities.has(key)).map((key) => ({ key, status: SEVERITY_LABELS[key], count: severities.get(key) ?? 0 }))}
          />
        </Card>
        <Card title="Alle Alarme nach Status" sub={`letzte ${ALERT_DAYS} Tage`}>
          <DataTable
            label="Alarme nach Status"
            columns={[{ label: 'Status' }, { label: 'Alarme', number: true }, { label: 'Anteil', number: true }]}
            rows={STATUSES.filter((key) => key !== 'unknown' || statuses.has(key)).map((key) => ({
              key,
              cells: [ALERT_STATUS_LABELS[key], formatNumber(statuses.get(key) ?? 0), formatPercent(statuses.get(key) ?? 0, alerts.length)],
            }))}
          />
        </Card>
      </div>
      <Card
        title="Microsoft-Sicherheitsalarme"
        sub={`${formatNumber(visible.length)} Treffer · letzte ${ALERT_DAYS} Tage`}
        actions={
          <label class="option">
            <input type="checkbox" checked={openOnly} onChange={(event) => setOpenOnly(event.currentTarget.checked)} /> Nur offene
          </label>
        }
      >
        {data.alertsTruncated && <p class="note">Es wurden nur die ersten {formatNumber(ALERT_LIMIT)} Alarme geladen.</p>}
        {filtered && <p class="note">Bei aktiven Filtern erscheinen nur Alarme, die einem ausgewählten Gerät zugeordnet sind.</p>}
        {visible.length === 0 ? (
          <Empty>Keine Alarme in dieser Auswahl.</Empty>
        ) : (
          <DataTable
            label="Alarmtabelle"
            columns={['Titel', 'Schweregrad', 'Status', 'Gerät', 'Quelle', 'Erstellt'].map((label) => ({ label }))}
            rows={visible.slice(0, ALERTS_SHOWN).map((alert) => {
              const linked = alert.deviceIds.flatMap((id) => byId.get(id) ?? []);
              return {
                key: alert.id,
                cells: [
                  alert.url ? (
                    <a href={alert.url} target="_blank" rel="noopener noreferrer">
                      {alertTitle(i18n, alert)}
                    </a>
                  ) : (
                    alertTitle(i18n, alert)
                  ),
                  <StatusPill key="severity" status={SEVERITY_LABELS[alert.severity]} />,
                  ALERT_STATUS_LABELS[alert.status],
                  linked.length > 0
                    ? linked.map((device) => (
                        <button key={device.id} type="button" class="linkbtn" onClick={() => onSelect(device)}>
                          {orUnknown(device.name)}
                        </button>
                      ))
                    : alert.hosts.length > 0
                      ? `${alert.hosts.join(', ')} (nicht in Intune)`
                      : '–',
                  orUnknown(alert.product),
                  formatDateTime(alert.created),
                ],
              };
            })}
          />
        )}
        {visible.length > ALERTS_SHOWN && (
          <p class="note">
            Es werden {ALERTS_SHOWN} von {formatNumber(visible.length)} Alarmen angezeigt, die schwersten zuerst.
          </p>
        )}
      </Card>
    </>
  );
}

function Threats({ devices, threatDevices, state, update, onSelect }: SecurityViewProps) {
  const counts = countBy(threatDevices, (device) => device.threat);
  const risky = devices.filter((device) => device.threat === 'high' || device.threat === 'medium').sort((a, b) => THREAT_LEVELS.indexOf(a.threat) - THREAT_LEVELS.indexOf(b.threat));
  return (
    <Card title="Bedrohungsstatus (Intune)" sub="nicht das berechnete Update-Risiko" id="threats">
      <p class="note">
        Quelle: partnerReportedThreatState aus Intune, gemeldet von Defender for Endpoint oder einem anderen Mobile-Threat-Defense-Anbieter. Dies ist nicht die Risikobewertung aus dem Defender-Portal.
      </p>
      {threatDevices.length === 0 ? (
        <Empty>Keine Geräte in der Auswahl.</Empty>
      ) : (counts.get('unknown') ?? 0) === threatDevices.length ? (
        <Empty>Kein Gerät meldet einen Bedrohungsstatus. Dafür muss Defender for Endpoint oder ein anderer Anbieter in Intune verbunden und lizenziert sein.</Empty>
      ) : (
        <>
          <SegmentedBar
            label="Geräte nach Bedrohungsstatus"
            segments={THREAT_LEVELS.map((key) => ({ key, status: THREAT_LEVEL_LABELS[key], count: counts.get(key) ?? 0 }))}
            selected={state.threat}
            onToggle={(key) => update({ threat: toggle(state.threat, key) })}
          />
          {risky.length > 0 && (
            <DataTable
              label="Geräte mit hohem oder mittlerem Bedrohungsstatus"
              columns={[{ label: 'Gerät' }, { label: 'Firma' }, { label: 'Bedrohungsstatus' }]}
              rows={risky.slice(0, DEVICES_SHOWN).map((device) => ({
                key: device.id,
                cells: [
                  <button key="name" type="button" class="linkbtn" onClick={() => onSelect(device)}>
                    {orUnknown(device.name)}
                  </button>,
                  orUnknown(device.company),
                  <StatusPill key="threat" status={THREAT_LEVEL_LABELS[device.threat]} />,
                ],
              }))}
            />
          )}
          {risky.length > DEVICES_SHOWN && (
            <p class="note">
              Es werden {DEVICES_SHOWN} von {formatNumber(risky.length)} Geräten angezeigt. Alle finden Sie mit einem Klick auf die Stufe in der Gerätetabelle der Übersicht.
            </p>
          )}
        </>
      )}
    </Card>
  );
}

export const SecurityView = (props: SecurityViewProps) => (
  <>
    <Alerts {...props} />
    {props.data.devices.data && <Threats {...props} />}
  </>
);
