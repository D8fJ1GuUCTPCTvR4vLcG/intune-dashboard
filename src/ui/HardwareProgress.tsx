// State of the product names while they are read for one device at a time.
import type { AppleHardwareData } from '../data/useAppleHardware';
import type { PlatformDevice } from '../domain/platforms';
import { useI18n } from '../i18n/context';
import { Card, ProblemMessage, Throttled, type ProblemHandlers } from './components';

interface HardwareProgressProps {
  hardware: AppleHardwareData;
  /** All loaded devices of the open view. */
  devices: readonly PlatformDevice[];
  handlers: ProblemHandlers;
}

export function HardwareProgress({ hardware, devices, handlers }: HardwareProgressProps) {
  const { t, rich } = useI18n();
  const count = devices.length;
  const checked = devices.filter((device) => device.hardware !== undefined).length;
  const failed = devices.filter((device) => device.hardware === 'failed').length;
  const progress = { checked, count };
  if (hardware.problem) {
    return (
      <Card title={t('hardware.failed')}>
        <ProblemMessage problem={hardware.problem} handlers={{ ...handlers, retry: hardware.retry }} />
        <p class="note">{t('hardware.fallback')}</p>
      </Card>
    );
  }
  if (hardware.loading) {
    return (
      <div class="banner progress">
        <div class="row">
          <span>{rich('hardware.progress', progress)}</span>
          <span class="spacer" />
          <button type="button" class="btn" onClick={hardware.cancel}>
            {t('action.cancel')}
          </button>
        </div>
        <progress max={count} value={checked} aria-label={t('hardware.progress.label')} aria-valuetext={t('hardware.progress.text', progress)} />
        {hardware.throttledUntil !== null && <Throttled until={hardware.throttledUntil} />}
      </div>
    );
  }
  if (hardware.cancelled && checked < count) {
    return (
      <div class="banner row" role="status">
        <span>
          {t('hardware.cancelled', progress)} {t('hardware.fallback')}
        </span>
        <button type="button" class="btn" onClick={hardware.resume}>
          {t('apps.continue')}
        </button>
      </div>
    );
  }
  if (checked < count) return null;
  if (failed > 0) {
    return (
      <div class="banner row" role="status">
        <span>
          {t('hardware.someFailed', { count: failed })} {t('hardware.fallback')}
        </span>
        <button type="button" class="btn" onClick={hardware.retry}>
          {t('action.retry')}
        </button>
      </div>
    );
  }
  return (
    <p class="sr-only" role="status">
      {t('hardware.done')}
    </p>
  );
}
