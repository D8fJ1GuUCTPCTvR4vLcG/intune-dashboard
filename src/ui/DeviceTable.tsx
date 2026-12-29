import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { versionName } from '../domain/patch';
import { parseSearch } from '../domain/search';
import type { Device } from '../domain/types';
import { PAGE_SIZES, paginate, sortDevices, type SortKey, type ViewState } from '../domain/view';
import { Card, Empty, Highlight, StatusPill } from './components';
import type { Update } from './FilterBar';
import { complianceStatus, formatDateTime, formatMonth, formatNumber, PATCH_LABELS, relativeTime, UPDATE_RISK_LABELS } from './labels';

const COLUMNS: { key: SortKey; label: string; descendingFirst?: boolean }[] = [
  { key: 'name', label: 'Gerät' },
  { key: 'company', label: 'Firma' },
  { key: 'user', label: 'Benutzer' },
  { key: 'build', label: 'Windows / Build', descendingFirst: true },
  { key: 'months', label: 'Patchstand', descendingFirst: true },
  { key: 'sync', label: 'Letzte Synchronisierung', descendingFirst: true },
  { key: 'compliance', label: 'Konformität' },
  { key: 'risk', label: 'Update-Risiko', descendingFirst: true },
];

export function RiskMeter({ device }: { device: Device }) {
  if (!device.updateRisk) return <>–</>;
  const { score, level } = device.updateRisk;
  return (
    <span class="risk">
      <span class="meter" aria-hidden="true">
        <span class={`fill ${UPDATE_RISK_LABELS[level].tone}`} style={{ width: `${score}%` }} />
      </span>
      {score}
      <span class="sr-only">{UPDATE_RISK_LABELS[level].label}</span>
    </span>
  );
}

export const patchPillLabel = ({ patchLevel, monthsBehind }: Device): string =>
  patchLevel === 'behind3plus' && monthsBehind !== null ? `${monthsBehind} Monate zurück` : PATCH_LABELS[patchLevel].label;

interface DeviceTableProps {
  devices: Device[];
  state: ViewState;
  update: Update;
  onSelect: (device: Device) => void;
}

export function DeviceTable({ devices, state, update, onSelect }: DeviceTableProps) {
  const { sort, descending } = state;
  const sorted = useMemo(() => sortDevices(devices, { sort, descending }), [devices, sort, descending]);
  const { items, page, pages } = paginate(sorted, state.page, state.size);
  const terms = useMemo(() => parseSearch(state.q), [state.q]);
  const first = (page - 1) * state.size;
  const turn = (next: number) => {
    update({ page: next });
    document.getElementById('devices')?.scrollIntoView();
  };
  const sub = (content: ComponentChildren) => <div class="sub">{content}</div>;
  return (
    <Card title="Geräte" sub={<span role="status">{`${formatNumber(devices.length)} Treffer · Zeile anklicken für Details`}</span>} id="devices">
      {devices.length === 0 ? (
        <Empty>Keine Geräte entsprechen der Suche und den Filtern.</Empty>
      ) : (
        <>
          <div class="table-wrap" tabIndex={0} role="region" aria-label="Gerätetabelle, horizontal scrollbar">
            <table class="devices">
              <thead>
                <tr>
                  {COLUMNS.map(({ key, label, descendingFirst = false }) => {
                    const active = sort === key;
                    return (
                      <th key={key} scope="col" class={active ? 'sorted' : ''} aria-sort={active ? (descending ? 'descending' : 'ascending') : 'none'}>
                        <button type="button" onClick={() => update({ sort: key, descending: active ? !descending : descendingFirst })}>
                          {label} <span aria-hidden="true">{active && !descending ? '▲' : '▼'}</span>
                        </button>
                      </th>
                    );
                  })}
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
                        <Highlight text={device.name} terms={terms} field="name" />
                      </button>
                      {sub(<Highlight text={`${device.manufacturer} ${device.model}`} terms={terms} field="model" />)}
                      {device.serialNumber && sub(<>SN <Highlight text={device.serialNumber} terms={terms} field="serial" /></>)}
                    </th>
                    <td>
                      <Highlight text={device.company} terms={terms} field="company" />
                    </td>
                    <td>
                      {device.user || device.upn ? <Highlight text={device.user || device.upn} terms={terms} field="user" /> : <span class="muted">Kein Hauptbenutzer</span>}
                      {device.user && device.upn && sub(<Highlight text={device.upn} terms={terms} field="user" />)}
                    </td>
                    <td>
                      <Highlight text={versionName(device)} terms={terms} field="build" />{' '}
                      {device.supported === false && (
                        <span class="alarm small" title="Der Support für diese Version und Edition ist beendet">
                          Supportende
                        </span>
                      )}
                      {sub(<Highlight text={`10.0.${device.build}`} terms={terms} field="build" />)}
                    </td>
                    <td>
                      <StatusPill status={PATCH_LABELS[device.patchLevel]} label={patchPillLabel(device)} />
                      {sub(
                        <>
                          {formatMonth(device.patchMonth)}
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
                      <span class={device.stale ? 'alarm' : ''}>{relativeTime(device.lastSync)}</span>
                      {sub(formatDateTime(device.lastSync))}
                    </td>
                    <td>
                      <StatusPill status={complianceStatus(device.compliance)} />
                    </td>
                    <td>
                      <RiskMeter device={device} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav class="pager" aria-label="Seiten">
            <span class="num">
              {formatNumber(first + 1)}–{formatNumber(first + items.length)} von {formatNumber(devices.length)}
            </span>
            <span class="spacer" />
            <label>
              Zeilen{' '}
              <select value={state.size} onChange={(event) => update({ size: Number(event.currentTarget.value) })}>
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" class="btn" disabled={page === 1} onClick={() => turn(page - 1)}>
              Zurück
            </button>
            <span class="num">
              Seite {formatNumber(page)} von {formatNumber(pages)}
            </span>
            <button type="button" class="btn" disabled={page === pages} onClick={() => turn(page + 1)}>
              Weiter
            </button>
          </nav>
        </>
      )}
      <p class="note">Die KB-Nummer ist aus Build und Revision abgeleitet. Intune liefert kein vollständiges Inventar installierter Updates.</p>
    </Card>
  );
}
