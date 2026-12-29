import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { toCsv } from '../domain/export';
import { localDay } from '../domain/snapshots';
import { PATCH_LEVELS, THREAT_LEVELS, type Device, type SecurityAlert } from '../domain/types';
import { Card, Empty, StatusBadge } from './components';
import {
  ALERT_STATUS_LABELS,
  COMPANY_SOURCE_LABELS,
  complianceStatus,
  EDITION_LABELS,
  formatDate,
  formatDateTime,
  formatMonth,
  formatNumber,
  OWNERSHIP_LABELS,
  PATCH_LABELS,
  THREAT_LEVEL_LABELS,
  SEVERITY_LABELS,
  THREAT_LABELS,
} from './labels';

const PAGE_SIZE = 50;
const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

type Column = { key: string; label: string; text: (device: Device) => string; sort?: (device: Device) => string | number };

const COLUMNS: Column[] = [
  { key: 'name', label: 'Gerät', text: (d) => d.name },
  { key: 'user', label: 'Benutzer', text: (d) => d.user },
  { key: 'company', label: 'Firma', text: (d) => d.company },
  { key: 'manufacturer', label: 'Hersteller', text: (d) => d.manufacturer },
  { key: 'model', label: 'Modell', text: (d) => d.model },
  { key: 'version', label: 'Version', text: (d) => d.featureVersion },
  { key: 'build', label: 'Build', text: (d) => d.build },
  { key: 'level', label: 'Patchstand', text: (d) => PATCH_LABELS[d.patchLevel].label, sort: (d) => PATCH_LEVELS.indexOf(d.patchLevel) },
  { key: 'month', label: 'Patchmonat', text: (d) => formatMonth(d.patchMonth), sort: (d) => d.patchMonth ?? '' },
  { key: 'kb', label: 'KB (abgeleitet)', text: (d) => d.kb ?? '–' },
  { key: 'compliance', label: 'Konformität', text: (d) => complianceStatus(d.compliance).label },
  { key: 'risk', label: 'Risiko (Intune)', text: (d) => THREAT_LEVEL_LABELS[d.threat].label, sort: (d) => THREAT_LEVELS.indexOf(d.threat) },
  { key: 'sync', label: 'Letzte Synchronisierung', text: (d) => formatDateTime(d.lastSync), sort: (d) => d.lastSync ?? '' },
];

const BADGES: Record<string, (device: Device) => (typeof PATCH_LABELS)['current']> = {
  level: (d) => PATCH_LABELS[d.patchLevel],
  compliance: (d) => complianceStatus(d.compliance),
  risk: (d) => THREAT_LEVEL_LABELS[d.threat],
};

function download(devices: Device[]) {
  const csv = toCsv([COLUMNS.map((column) => column.label), ...devices.map((device) => COLUMNS.map((column) => column.text(device)))], ';');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `windows-geraete-${localDay(new Date())}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function DevicesView({ devices, alerts, onSelect }: { devices: Device[]; alerts: SecurityAlert[] | null; onSelect: (device: Device) => void }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<{ key: string; descending: boolean }>({ key: 'name', descending: false });
  const [page, setPage] = useState(0);

  const index = useMemo(
    () => devices.map((device) => ({ device, text: [...COLUMNS.map((column) => column.text(device)), device.upn].join('\n').toLowerCase() })),
    [devices],
  );
  const rows = useMemo(() => {
    const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
    const column = COLUMNS.find((item) => item.key === sort.key);
    const value = column?.sort ?? column?.text ?? ((device: Device) => device.name);
    const direction = sort.descending ? -1 : 1;
    return index
      .filter(({ text }) => terms.every((term) => text.includes(term)))
      .map(({ device }) => ({ device, value: value(device) }))
      .sort((a, b) => direction * (typeof a.value === 'number' && typeof b.value === 'number' ? a.value - b.value : collator.compare(String(a.value), String(b.value))))
      .map(({ device }) => device);
  }, [index, search, sort]);

  useEffect(() => setPage(0), [devices, search, sort]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  return (
    <Card
      title="Geräte"
      note="Die KB-Nummer ist aus Build und Revision abgeleitet. Intune liefert kein vollständiges Inventar installierter Updates."
      actions={
        <button type="button" disabled={rows.length === 0} onClick={() => download(rows)}>
          CSV exportieren
        </button>
      }
    >
      <div class="row">
        <input type="search" aria-label="Geräte durchsuchen" placeholder="Gerät, Benutzer, Firma, KB …" value={search} onInput={(event) => setSearch(event.currentTarget.value)} />
        <span class="note" role="status">
          {formatNumber(rows.length)} Treffer
        </span>
      </div>
      {rows.length === 0 ? (
        <Empty>Keine Geräte entsprechen der Suche und den Filtern.</Empty>
      ) : (
        <>
          <div class="table-wrap" tabIndex={0} role="region" aria-label="Gerätetabelle, horizontal scrollbar">
            <table>
              <thead>
                <tr>
                  {COLUMNS.map(({ key, label }) => {
                    const active = sort.key === key;
                    return (
                      <th key={key} scope="col" aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : 'none'}>
                        <button type="button" onClick={() => setSort({ key, descending: active && !sort.descending })}>
                          {label} <span aria-hidden="true">{active ? (sort.descending ? '▼' : '▲') : '↕'}</span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visible.map((device) => (
                  <tr key={device.id}>
                    {COLUMNS.map(({ key, text }) => {
                      const badge = BADGES[key];
                      if (key === 'name') {
                        return (
                          <th key={key} scope="row">
                            <button type="button" class="link" onClick={() => onSelect(device)}>
                              {device.name}
                            </button>
                          </th>
                        );
                      }
                      return <td key={key}>{badge ? <StatusBadge status={badge(device)} /> : text(device)}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav class="row pager" aria-label="Seiten">
            <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>
              Zurück
            </button>
            <span>
              Seite {formatNumber(current + 1)} von {formatNumber(pages)}
            </span>
            <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
              Weiter
            </button>
          </nav>
        </>
      )}
      {alerts === null && <p class="note">Alarme je Gerät sind derzeit nicht verfügbar.</p>}
    </Card>
  );
}

export function DeviceDialog({ device, alerts, onClose }: { device: Device; alerts: SecurityAlert[] | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  const own = alerts?.filter((alert) => alert.deviceIds.includes(device.id));
  const facts: [string, preact.ComponentChildren][] = [
    ['Benutzer', device.upn && device.upn !== device.user ? `${device.user} (${device.upn})` : device.user],
    ['Firma', `${device.company} – ${COMPANY_SOURCE_LABELS[device.companySource]}`],
    ['Hersteller und Modell', `${device.manufacturer}, ${device.model}`],
    ['Seriennummer', device.serialNumber || '–'],
    ['Besitz', OWNERSHIP_LABELS[device.ownership] ?? 'Unbekannt'],
    ['Windows-Version', device.featureVersion],
    ['Edition', EDITION_LABELS[device.edition]],
    ['Vollständiger Build', device.build],
    ['Patchstand', <StatusBadge key="level" status={PATCH_LABELS[device.patchLevel]} />],
    ['Support', device.supported === null ? 'Nicht ermittelbar' : device.supported ? 'Wird unterstützt' : 'Beendet'],
    ['Patchmonat', formatMonth(device.patchMonth)],
    ['Installiertes Update (abgeleitet)', device.kb ? `${device.kb} vom ${formatDate(device.kbDate)}` : 'Nicht ableitbar'],
    ['Konformität', <StatusBadge key="compliance" status={complianceStatus(device.compliance)} />],
    ['Risiko (Intune-Bedrohungsstatus)', `${THREAT_LEVEL_LABELS[device.threat].label} – ${THREAT_LABELS[device.threatState] ?? 'Nicht gemeldet'}`],
    ['Letzte Synchronisierung', formatDateTime(device.lastSync)],
  ];
  return (
    <dialog ref={dialog} aria-labelledby="device-title" onClose={onClose} onClick={(event) => event.target === dialog.current && dialog.current?.close()}>
      <div class="dialog-body">
        <header class="card-head">
          <h2 id="device-title">{device.name}</h2>
          <button type="button" onClick={() => dialog.current?.close()}>
            Schließen
          </button>
        </header>
        <dl class="facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {device.patchNote && <p class="note">{device.patchNote}</p>}
        <h3>Sicherheitsalarme</h3>
        {!own ? (
          <p class="note">Alarme sind derzeit nicht verfügbar.</p>
        ) : own.length === 0 ? (
          <p class="note">Keine Alarme zu diesem Gerät im geladenen Zeitraum.</p>
        ) : (
          <ul class="plain">
            {own.map((alert) => (
              <li key={alert.id}>
                <StatusBadge status={SEVERITY_LABELS[alert.severity]} /> {alert.title} – {ALERT_STATUS_LABELS[alert.status]}, {formatDate(alert.created)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}
