import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { parseSearch } from '../domain/search';
import type { Device } from '../domain/types';
import { paginate, sortDevices, type SortKey, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import type { I18n } from '../i18n/i18n';
import { Card, Empty, Highlight, StatusPill } from './components';
import type { Update } from './FilterBar';
import { Pager, SortHeader, type SortColumn } from './table';
import { complianceStatus, fullBuild, hardwareLabel, orUnknown, patchStatus, UPDATE_RISK_TONES, versionLabelOf } from './labels';

const COLUMNS: SortColumn<SortKey>[] = [
  { key: 'name', label: 'field.device' },
  { key: 'company', label: 'field.company' },
  { key: 'user', label: 'field.user' },
  { key: 'build', label: 'field.windowsAndBuild', descendingFirst: true },
  { key: 'months', label: 'field.patchLevel', descendingFirst: true },
  { key: 'sync', label: 'field.lastSync', descendingFirst: true },
  { key: 'compliance', label: 'field.compliance' },
  { key: 'risk', label: 'field.updateRisk', descendingFirst: true },
];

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
  const { items, page, pages } = paginate(sorted, state.page, state.size);
  const terms = useMemo(() => parseSearch(state.q), [state.q]);
  const sub = (content: ComponentChildren) => <div class="sub">{content}</div>;
  return (
    <Card title={t('field.devices')} sub={<span role="status">{t('devices.hits', { count: devices.length })}</span>} id="devices">
      {devices.length === 0 ? (
        <Empty>{t('devices.noMatch')}</Empty>
      ) : (
        <>
          <div class="table-wrap" tabIndex={0} role="region" aria-label={t('table.devices')}>
            <table class="devices">
              <thead>
                <tr>
                  {COLUMNS.map((column) => (
                    <SortHeader key={column.key} column={column} state={state} update={update} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((device) => (
                  <tr key={device.id} onClick={() => !window.getSelection()?.toString() && onSelect(device)}>
                    <th scope="row">
                      <button
                        type="button"
                        class="device-name"
                        onClick={(event) => {
                          event.stopPropagation();
                          onSelect(device);
                        }}
                      >
                        <Highlight text={orUnknown(i18n, device.name)} terms={terms} field="name" />
                      </button>
                      {sub(<Highlight text={hardwareLabel(i18n, device)} terms={terms} field="model" />)}
                      {device.serialNumber && sub(i18n.rich('table.serial', { serial: <Highlight text={device.serialNumber} terms={terms} field="serial" /> }))}
                    </th>
                    <td>
                      <Highlight text={orUnknown(i18n, device.company)} terms={terms} field="company" />
                    </td>
                    <td>
                      {device.user || device.upn ? <Highlight text={device.user || device.upn} terms={terms} field="user" /> : <span class="muted">{t('value.noPrimaryUser')}</span>}
                      {device.user && device.upn && sub(<Highlight text={device.upn} terms={terms} field="user" />)}
                    </td>
                    <td>
                      <Highlight text={versionLabelOf(i18n, device)} terms={terms} field="build" />{' '}
                      {device.supported === false && (
                        <span class="alarm small" title={t('table.supportEnded.hint')}>
                          {t('field.supportEnd')}
                        </span>
                      )}
                      {sub(<Highlight text={fullBuild(i18n, device.build)} terms={terms} field="build" />)}
                    </td>
                    <td>
                      <StatusPill status={patchStatus(i18n, device.patchLevel)} label={patchPillLabel(i18n, device)} />
                      {sub(
                        <>
                          {i18n.month(device.patchMonth)}
                          {device.kb && (
                            <>
                              {' · '}
                              <Highlight text={device.kb} terms={terms} field="kb" />
                            </>
                          )}
                        </>,
                      )}
                    </td>
                    <td>
                      <span class={device.stale ? 'alarm' : ''}>{i18n.relative(device.lastSync)}</span>
                      {sub(i18n.dateTime(device.lastSync))}
                    </td>
                    <td>
                      <StatusPill status={complianceStatus(i18n, device.compliance)} />
                    </td>
                    <td>
                      <RiskMeter device={device} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager total={devices.length} page={page} pages={pages} size={state.size} update={update} />
        </>
      )}
      <p class="note">{t('table.kbNote')}</p>
    </Card>
  );
}
