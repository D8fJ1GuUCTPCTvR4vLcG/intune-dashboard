import { FEATURE_SCOPES, type Feature } from '../auth/scopes';
import { Card, DataTable, StatusPill, type HandlersFor } from './components';

const PURPOSE: Record<Feature, [string, string]> = {
  core: ['Geräte, Patchstand und Bedrohungsstatus', 'Intune-Rolle mit Leserechten, z. B. „Read Only Operator“'],
  company: ['Firma des Hauptbenutzers', 'Leserechte auf Benutzerprofile'],
  alerts: ['Microsoft-Sicherheitsalarme', 'Security Reader, Global Reader oder höher'],
};
const FEATURES: Feature[] = ['core', 'company', 'alerts'];

export function PermissionsView({ isGranted, handlers, onConsentAll }: { isGranted: (feature: Feature) => boolean; handlers: HandlersFor; onConsentAll: () => void }) {
  return (
    <Card title="Berechtigungen">
      <p class="note">Alle Berechtigungen sind delegiert und erlauben nur das Lesen. Fehlt eine optionale Berechtigung, bleibt der Rest des Dashboards nutzbar.</p>
      <DataTable
        label="Berechtigungen"
        columns={['Berechtigung', 'Zweck', 'Benötigte Rolle', 'Status'].map((label) => ({ label }))}
        rows={FEATURES.map((feature) => ({
          key: feature,
          cells: [
            FEATURE_SCOPES[feature].join(', '),
            ...PURPOSE[feature],
            isGranted(feature) ? (
              <StatusPill key="status" status={{ label: 'Erteilt', tone: 'good' }} />
            ) : (
              <button key="status" type="button" class="btn" onClick={handlers(feature).access}>
                Zugriff anfordern
              </button>
            ),
          ],
        }))}
      />
      <div>
        <button type="button" class="btn primary" onClick={onConsentAll}>
          Administratorzustimmung für alle erteilen
        </button>
      </div>
    </Card>
  );
}
