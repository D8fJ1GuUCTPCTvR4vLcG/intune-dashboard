import { FEATURE_SCOPES, type Feature } from '../auth/scopes';
import { useI18n } from '../i18n/context';
import { Card, DataTable, StatusPill, type HandlersFor } from './components';

const COLUMNS = ['permissions.permission', 'permissions.purpose', 'permissions.role', 'field.status'] as const;
const FEATURES: Feature[] = ['core', 'company', 'alerts'];

export function PermissionsView({ isGranted, handlers, onConsentAll }: { isGranted: (feature: Feature) => boolean; handlers: HandlersFor; onConsentAll: () => void }) {
  const { t } = useI18n();
  return (
    <Card title={t('view.permissions')}>
      <p class="note">{t('permissions.about')}</p>
      <DataTable
        label={t('view.permissions')}
        columns={COLUMNS.map((key) => ({ label: t(key) }))}
        rows={FEATURES.map((feature) => ({
          key: feature,
          cells: [
            FEATURE_SCOPES[feature].join(', '),
            t(`permissions.${feature}.purpose`),
            t(`permissions.${feature}.role`),
            isGranted(feature) ? (
              <StatusPill key="status" status={{ label: t('permissions.granted'), tone: 'good' }} />
            ) : (
              <button key="status" type="button" class="btn" onClick={handlers(feature).access}>
                {t('action.access')}
              </button>
            ),
          ],
        }))}
      />
      <div>
        <button type="button" class="btn primary" onClick={onConsentAll}>
          {t('permissions.consentAll')}
        </button>
      </div>
    </Card>
  );
}
