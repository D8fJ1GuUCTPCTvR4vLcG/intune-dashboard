import { useMemo, useState } from 'preact/hooks';
import type { DashboardData } from '../data/useDashboard';
import { THREAT_LEVELS, type AlertSeverity, type AlertStatus, type Device, type SecurityAlert } from '../domain/types';
import { isFiltered, toggle, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { ALERT_DAYS, ALERT_LIMIT } from '../graph/endpoints';
import { Card, DataTable, Empty, ProblemMessage, StatusPill, type HandlersFor } from './components';
import type { Update } from './FilterBar';
import { SegmentedBar } from './Kpis';
import { alertSeverityStatus, alertTitle, orUnknown, threatStatus } from './labels';

const SEVERITIES: AlertSeverity[] = ['high', 'medium', 'low', 'informational', 'unknown'];
const STATUSES: AlertStatus[] = ['new', 'inProgress', 'resolved', 'unknown'];
const ALERTS_SHOWN = 100;
const DEVICES_SHOWN = 100;
const COLUMNS = ['field.title', 'field.severity', 'field.status', 'field.device', 'field.source', 'field.created'] as const;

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
  const { t } = i18n;
  const [openOnly, setOpenOnly] = useState(true);
  const byId = useMemo(() => new Map(devices.map((device) => [device.id, device])), [devices]);
  const filtered = isFiltered(state);
  const all = data.alerts.data;
  const alerts = useMemo(() => (all && filtered ? all.filter((alert) => alert.deviceIds.some((id) => byId.has(id))) : all), [all, filtered, byId]);
  if (!alerts) {
    return (
      <Card title={t('security.alerts')} sub={t('security.source')}>
        {data.alerts.problem ? <ProblemMessage problem={data.alerts.problem} handlers={handlers('alerts')} /> : <Empty>{t('value.loading')}</Empty>}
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
        <Card title={t('security.bySeverity')} sub={t('security.source')}>
          <SegmentedBar
            label={t('security.bySeverity')}
            segments={SEVERITIES.filter((key) => key !== 'unknown' || severities.has(key)).map((key) => ({ key, status: alertSeverityStatus(i18n, key), count: severities.get(key) ?? 0 }))}
          />
        </Card>
        <Card title={t('security.byStatus')} sub={t('security.period', { days: ALERT_DAYS })}>
          <DataTable
            label={t('security.byStatus.label')}
            columns={[{ label: t('field.status') }, { label: t('field.alerts'), number: true }, { label: t('field.share'), number: true }]}
            rows={STATUSES.filter((key) => key !== 'unknown' || statuses.has(key)).map((key) => ({
              key,
              cells: [t(`alertStatus.${key}`), i18n.number(statuses.get(key) ?? 0), i18n.share(statuses.get(key) ?? 0, alerts.length)],
            }))}
          />
        </Card>
      </div>
      <Card
        title={t('security.alerts')}
        sub={t('security.hits', { count: visible.length, days: ALERT_DAYS })}
        actions={
          <label class="option">
            <input type="checkbox" checked={openOnly} onChange={(event) => setOpenOnly(event.currentTarget.checked)} /> {t('security.openOnly')}
          </label>
        }
      >
        {data.alertsTruncated && <p class="note">{t('security.truncated', { number: ALERT_LIMIT })}</p>}
        {filtered && <p class="note">{t('security.filtered')}</p>}
        {visible.length === 0 ? (
          <Empty>{t('security.none')}</Empty>
        ) : (
          <DataTable
            label={t('security.table')}
            columns={COLUMNS.map((key) => ({ label: t(key) }))}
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
                  <StatusPill key="severity" status={alertSeverityStatus(i18n, alert.severity)} />,
                  t(`alertStatus.${alert.status}`),
                  linked.length > 0
                    ? linked.map((device) => (
                        <button key={device.id} type="button" class="linkbtn" onClick={() => onSelect(device)}>
                          {orUnknown(i18n, device.name)}
                        </button>
                      ))
                    : alert.hosts.length > 0
                      ? t('security.notInIntune', { hosts: alert.hosts.join(', ') })
                      : '–',
                  orUnknown(i18n, alert.product),
                  <span key="created" class="nowrap">{i18n.dateTime(alert.created)}</span>,
                ],
              };
            })}
          />
        )}
        {visible.length > ALERTS_SHOWN && (
          <p class="note">{t('security.shown', { shown: ALERTS_SHOWN, total: visible.length })}</p>
        )}
      </Card>
    </>
  );
}

function Threats({ devices, threatDevices, state, update, onSelect }: SecurityViewProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const counts = countBy(threatDevices, (device) => device.threat);
  const risky = devices.filter((device) => device.threat === 'high' || device.threat === 'medium').sort((a, b) => THREAT_LEVELS.indexOf(a.threat) - THREAT_LEVELS.indexOf(b.threat));
  return (
    <Card title={t('field.threatIntune')} sub={t('security.threats.hint')} id="threats">
      <p class="note">
        {t('security.threats.source')}
      </p>
      {threatDevices.length === 0 ? (
        <Empty>{t('devices.noneSelected')}</Empty>
      ) : (counts.get('unknown') ?? 0) === threatDevices.length ? (
        <Empty>{t('security.threats.none')}</Empty>
      ) : (
        <>
          <SegmentedBar
            label={t('security.threats.label')}
            segments={THREAT_LEVELS.map((key) => ({ key, status: threatStatus(i18n, key), count: counts.get(key) ?? 0 }))}
            selected={state.threat}
            onToggle={(key) => update({ threat: toggle(state.threat, key) })}
          />
          {risky.length > 0 && (
            <DataTable
              label={t('security.threats.table')}
              columns={[{ label: t('field.device') }, { label: t('field.company') }, { label: t('field.threat') }]}
              rows={risky.slice(0, DEVICES_SHOWN).map((device) => ({
                key: device.id,
                cells: [
                  <button key="name" type="button" class="linkbtn" onClick={() => onSelect(device)}>
                    {orUnknown(i18n, device.name)}
                  </button>,
                  orUnknown(i18n, device.company),
                  <StatusPill key="threat" status={threatStatus(i18n, device.threat)} />,
                ],
              }))}
            />
          )}
          {risky.length > DEVICES_SHOWN && (
            <p class="note">{t('security.threats.shown', { shown: DEVICES_SHOWN, total: risky.length })}</p>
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
