// Product name of an Apple device, and what it says about the model.
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import type { AppleHardwareData } from '../data/useAppleHardware';
import { mismatchOf } from '../domain/appleRating';
import { filterPlatform, unmatchedModels } from '../domain/platformView';
import { isApple, productNameOf, type PlatformDevice } from '../domain/platforms';
import type { ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { Card, DataTable } from './components';
import { Facts } from './DeviceDrawer';
import type { Update } from './FilterBar';
import { orUnknown, productNameText } from './labels';

/** Product name with the model that it stands for. The second line always takes its space, so that no row grows while values arrive. */
export function ProductNameCell({ device, loading, mark }: { device: PlatformDevice; loading: boolean; mark: (text: string) => ComponentChildren }) {
  const i18n = useI18n();
  const { t } = i18n;
  const name = productNameOf(device);
  const { marketingName = null } = device.rating?.match ?? {};
  const text = productNameText(i18n, device, loading);
  return (
    <div class="product-name">
      {name ? mark(name) : <span class="muted">{text}</span>}
      {name && device.rating && <div class="sub">{marketingName === null ? t('productName.notInData') : i18n.rich('productName.apple', { name: mark(marketingName) })}</div>}
    </div>
  );
}

const MODELS_SHOWN = 10;

interface UnmatchedCardProps {
  all: readonly PlatformDevice[];
  filters: ViewState;
  loading: boolean;
  provisional: string | null;
  update: Update;
}

/** Devices whose model is still unknown, by the values that Intune reports. */
export function UnmatchedCard({ all, filters, loading, provisional, update }: UnmatchedCardProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const [open, setOpen] = useState(false);
  const [everything, setEverything] = useState(false);
  const devices = useMemo(() => filterPlatform(all, { ...filters, match: [] }), [all, filters]);
  const models = useMemo(() => unmatchedModels(devices), [devices]);
  const count = models.reduce((sum, model) => sum + model.count, 0);
  const label = t('unmatched.models');
  return (
    <Card
      title={t('field.match')}
      sub={provisional}
      actions={
        count > 0 && (
          <button type="button" class="linkbtn" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t(open ? 'unmatched.hide' : 'unmatched.show', { number: models.length })}
          </button>
        )
      }
    >
      <p>{count === 0 ? t('unmatched.none', { count: devices.length }) : t('unmatched.count', { number: count, count: devices.length })}</p>
      {open && count > 0 && (
        <>
          <DataTable
            label={label}
            columns={[{ label: t('field.model') }, { label: t('field.productName') }, { label: t('field.devices'), number: true }]}
            rows={models.slice(0, everything ? undefined : MODELS_SHOWN).map(({ model, device, count: number }, index) => ({
              key: String(index),
              cells: [
                <button key="model" type="button" class="linkbtn" onClick={() => update({ match: ['none'], model: [model], productName: [productNameOf(device)] })}>
                  {orUnknown(i18n, model)}
                </button>,
                productNameText(i18n, device, loading),
                i18n.number(number),
              ],
            }))}
          />
          {models.length > MODELS_SHOWN && (
            <button type="button" class="linkbtn" aria-expanded={everything} onClick={() => setEverything(!everything)}>
              {everything ? t('action.showLess') : t('action.showAll', { number: models.length })}
            </button>
          )}
        </>
      )}
      <p class="note">{t('hardware.note')}</p>
    </Card>
  );
}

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
