import { useMemo } from 'preact/hooks';
import { parseSearch, type SearchField, type SearchTerm } from '../domain/search';
import type { Device } from '../domain/types';
import { sortDevices, type SortKey, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import type { I18n } from '../i18n/i18n';
import { Card, Empty, Highlight, StatusPill } from './components';
import type { Update } from './FilterBar';
import { ItemTable, type ItemColumn } from './table';
import { complianceStatus, fullBuild, hardwareLabel, orUnknown, patchStatus, UPDATE_RISK_TONES, versionLabelOf } from './labels';

/** Name of the primary user with the UPN below. */
export function UserCell({ device, terms }: { device: Pick<Device, 'user' | 'upn'>; terms: SearchTerm[] }) {
  const { t } = useI18n();
  return (
    <>
      {device.user || device.upn ? <Highlight text={device.user || device.upn} terms={terms} field="user" /> : <span class="muted">{t('value.noPrimaryUser')}</span>}
      {device.user && device.upn && (
        <div class="sub">
          <Highlight text={device.upn} terms={terms} field="user" />
        </div>
      )}
    </>
  );
}

export function SyncCell({ device }: { device: Pick<Device, 'lastSync' | 'stale'> }) {
  const i18n = useI18n();
  return (
    <>
      <span class={device.stale ? 'alarm' : ''}>{i18n.relative(device.lastSync)}</span>
      <div class="sub">{i18n.dateTime(device.lastSync)}</div>
    </>
  );
}

export function RiskMeter({ device }: { device: Device }) {
  const { t } = useI18n();
  if (!device.updateRisk) return <>–</>;
  const { score, level } = device.updateRisk;
  return (
    <span class="risk">
      <span class="meter" aria-hidden="true">
        <span class={`fill ${UPDATE_RISK_TONES[level]}`} style={{ width: `${score}%` }} />
      </span>
      {score}
      <span class="sr-only">{t(`updateRisk.${level}`)}</span>
    </span>
  );
}

/** Exact number of months instead of "3+ months behind" where it is known. */
export const patchPillLabel = ({ t }: I18n, { patchLevel, monthsBehind }: Device): string =>
  patchLevel === 'behind3plus' && monthsBehind !== null ? t('patch.monthsBehind', { count: monthsBehind }) : t(`patch.${patchLevel}`);

interface DeviceTableProps {
  devices: Device[];
  state: ViewState;
  update: Update;
  onSelect: (device: Device) => void;
}

export function DeviceTable({ devices, state, update, onSelect }: DeviceTableProps) {
  const i18n = useI18n();
  const { t, compare } = i18n;
  const { sort, descending } = state;
  const sorted = useMemo(() => sortDevices(devices, { sort, descending }, compare), [devices, sort, descending, compare]);
  const terms = useMemo(() => parseSearch(state.q), [state.q]);
  const mark = (text: string, field: SearchField) => <Highlight text={text} terms={terms} field={field} />;
  const columns: ItemColumn<Device, SortKey>[] = [
    { key: 'name', label: 'field.device', cell: (device) => mark(orUnknown(i18n, device.name), 'name') },
    { key: 'company', label: 'field.company', cell: (device) => mark(orUnknown(i18n, device.company), 'company') },
    { key: 'user', label: 'field.user', cell: (device) => <UserCell device={device} terms={terms} /> },
    {
      key: 'build',
      label: 'field.windowsAndBuild',
      descendingFirst: true,
      cell: (device) => (
        <>
          {mark(versionLabelOf(i18n, device), 'build')}{' '}
          {device.supported === false && (
            <span class="alarm small" title={t('table.supportEnded.hint')}>
              {t('field.supportEnd')}
            </span>
          )}
          <div class="sub">{mark(fullBuild(i18n, device.build), 'build')}</div>
        </>
      ),
    },
    {
      key: 'months',
      label: 'field.patchLevel',
      descendingFirst: true,
      cell: (device) => (
        <>
          <StatusPill status={patchStatus(i18n, device.patchLevel)} label={patchPillLabel(i18n, device)} />
          <div class="sub">
            {i18n.month(device.patchMonth)}
            {device.kb && (
              <>
                {' · '}
                {mark(device.kb, 'kb')}
              </>
            )}
          </div>
        </>
      ),
    },
    { key: 'sync', label: 'field.lastSync', descendingFirst: true, cell: (device) => <SyncCell device={device} /> },
    { key: 'compliance', label: 'field.compliance', cell: (device) => <StatusPill status={complianceStatus(i18n, device.compliance)} /> },
    { key: 'risk', label: 'field.updateRisk', descendingFirst: true, cell: (device) => <RiskMeter device={device} /> },
  ];
  return (
    <Card title={t('field.devices')} sub={<span role="status">{t('devices.hits', { count: devices.length })}</span>} id="devices">
      {devices.length === 0 ? (
        <Empty>{t('devices.noMatch')}</Empty>
      ) : (
        <ItemTable
          items={sorted}
          columns={columns}
          keyOf={(device) => device.id}
          below={(device) => (
            <>
              <div class="sub">{mark(hardwareLabel(i18n, device), 'model')}</div>
              {device.serialNumber && <div class="sub">{i18n.rich('table.serial', { serial: mark(device.serialNumber, 'serial') })}</div>}
            </>
          )}
          label={t('table.devices')}
          state={state}
          update={update}
          onSelect={onSelect}
        />
      )}
      <p class="note">{t('table.kbNote')}</p>
    </Card>
  );
}
