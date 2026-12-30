// Product name of an Apple device, and what it says about the model.
import type { ComponentChildren } from 'preact';
import type { AppleHardwareData } from '../data/useAppleHardware';
import { mismatchOf } from '../domain/appleRating';
import { isApple, productNameOf, type PlatformDevice } from '../domain/platforms';
import { useI18n } from '../i18n/context';
import { Facts } from './DeviceDrawer';
import { orUnknown, productNameText } from './labels';

/** Explains which device the rating is based on. */
export function ModelDetails({ device, hardware }: { device: PlatformDevice; hardware: AppleHardwareData }) {
  const i18n = useI18n();
  const { t } = i18n;
  if (!isApple(device.platform)) return null;
  const match = device.rating?.match;
  const mismatch = mismatchOf(device);
  const facts: [string, ComponentChildren][] = [
    [t('field.model'), orUnknown(i18n, device.model)],
    [t('field.productName'), productNameText(i18n, device, hardware.loading)],
    [t('field.marketingName'), match?.marketingName ?? '–'],
  ];
  if (match) facts.push([t('match.basis'), t(`match.${match.by}`)]);
  return (
    <>
      <h3>{t('field.match')}</h3>
      <Facts facts={facts} />
      {mismatch && (
        <p class="note" role="status">
          {t(`mismatch.${mismatch}`, { name: productNameOf(device) })} {match?.by === 'model' && t('mismatch.model')}
        </p>
      )}
      {device.hardware === 'failed' && (
        <button type="button" class="btn" onClick={hardware.retry}>
          {t('action.retry')}
        </button>
      )}
      {match?.contradiction && <p class="note">{t('match.contradiction')}</p>}
      <p class="note">{t('hardware.note')}</p>
    </>
  );
}
