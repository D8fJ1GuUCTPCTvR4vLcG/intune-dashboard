import { WINDOWS_10_END } from '../domain/patch';
import { STALE_DAYS } from '../domain/risk';
import type { UpdateAlert } from '../domain/updateAlerts';
import { noDrillDown } from '../domain/view';
import { useI18n } from '../i18n/context';
import { Card, Empty } from './components';
import type { Update } from './FilterBar';
import { StatusIcon } from './icons';

/** Rule-based notices of this app. Microsoft security alerts have their own view. */
export function AlertsPanel({ alerts, known, update }: { alerts: UpdateAlert[]; known: boolean; update: Update }) {
  const { t } = useI18n();
  return (
    <Card title={t('updateAlerts.title')} sub={t('updateAlerts.hint')} id="update-alerts">
      {alerts.length === 0 ? (
        <Empty>{known ? t('updateAlerts.none') : t('updateAlerts.noReleases')}</Empty>
      ) : (
        <ul class="alerts">
          {alerts.map((alert) => (
            <li key={alert.id}>
              <button
                type="button"
                class="alert"
                onClick={() => {
                  update({ ...noDrillDown(), ...alert.filter });
                  document.getElementById('devices')?.scrollIntoView();
                }}
              >
                <StatusIcon tone={alert.severity} />
                <span>
                  <span class="severity">{t(`updateAlerts.${alert.severity}`)}</span>
                  <strong>{t(`updateAlert.${alert.id}.title`, { count: alert.count, days: STALE_DAYS })}</strong>
                  <span class="detail">{t(`updateAlert.${alert.id}.detail`, { date: WINDOWS_10_END })}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
