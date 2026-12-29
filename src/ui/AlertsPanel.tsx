import type { UpdateAlert } from '../domain/updateAlerts';
import { noDrillDown } from '../domain/view';
import { Card, Empty } from './components';
import type { Update } from './FilterBar';
import { StatusIcon } from './icons';

const SEVERITY: Record<UpdateAlert['severity'], string> = { critical: 'Kritisch', serious: 'Schwerwiegend', warning: 'Warnung' };

/** Rule-based notices of this app. Microsoft security alerts have their own view. */
export function AlertsPanel({ alerts, known, update }: { alerts: UpdateAlert[]; known: boolean; update: Update }) {
  return (
    <Card title="Update-Hinweise" sub="berechnet für die aktuelle Auswahl · anklicken zeigt die Geräte" id="update-alerts">
      {alerts.length === 0 ? (
        <Empty>{known ? 'Keine Auffälligkeiten in dieser Auswahl.' : 'Ohne Releasedaten sind keine Hinweise zum Patchstand möglich.'}</Empty>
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
                  <span class="severity">{SEVERITY[alert.severity]}</span>
                  <strong>{alert.title}</strong>
                  <span class="detail">{alert.detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
