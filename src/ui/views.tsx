import { useMemo, useState } from 'preact/hooks';
import { FEATURE_SCOPES, type Feature } from '../auth/scopes';
import type { DashboardData } from '../data/useDashboard';
import { ALERT_DAYS, ALERT_LIMIT } from '../graph/endpoints';
import { applyFilters, formatHash, isFiltered, type Filters } from '../domain/filters';
import { monthIndex } from '../domain/patch';
import type { Snapshot } from '../domain/snapshots';
import { PATCH_LEVELS, RISK_LEVELS, type AlertSeverity, type AlertStatus, type Device, type SecurityAlert } from '../domain/types';
import { BarList, SegmentBar, TrendChart, type Bar } from './charts';
import { Card, Empty, Loading, ProblemMessage, StatTile, StatusBadge, type ProblemHandlers } from './components';
import {
  ALERT_STATUS_LABELS,
  formatDate,
  formatDateTime,
  formatMonth,
  formatNumber,
  formatPercent,
  PATCH_LABELS,
  RISK_LABELS,
  SEVERITY_LABELS,
} from './labels';

export type HandlersFor = (feature: Feature) => ProblemHandlers;

interface ViewProps {
  data: DashboardData;
  devices: Device[];
  /** Alerts reduced to the filtered devices. */
  alerts: SecurityAlert[] | null;
  filters: Filters;
  handlers: HandlersFor;
}

const RISK_SOURCE =
  'Quelle: Bedrohungsstatus aus Intune (partnerReportedThreatState), gemeldet von Defender for Endpoint oder einem anderen Mobile-Threat-Defense-Anbieter. Dies ist nicht die Risikobewertung aus dem Defender-Portal.';

function countBy<T>(items: readonly T[], key: (item: T) => string | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const value = key(item);
    if (value !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

const isOpen = (alert: SecurityAlert) => alert.status !== 'resolved';
const hasRisk = (devices: Device[]) => devices.some((device) => device.risk !== 'unknown');

const PatchSegments = ({ devices }: { devices: Device[] }) => {
  const counts = countBy(devices, (device) => device.patchLevel);
  return <SegmentBar label="Patchstand" segments={PATCH_LEVELS.map((level) => ({ key: level, status: PATCH_LABELS[level], count: counts.get(level) ?? 0 }))} />;
};

const versionBars = (devices: Device[]): Bar[] =>
  [...countBy(devices, (device) => device.featureVersion)]
    .sort(([a], [b]) => b.localeCompare(a, 'de', { numeric: true }))
    .map(([label, count]) => ({ key: label, label, count }));

export function Overview({ data, devices, alerts, filters, handlers }: ViewProps) {
  const total = devices.length;
  const counts = countBy(devices, (device) => device.patchLevel);
  const current = counts.get('current') ?? 0;
  const outdated = (counts.get('behind1') ?? 0) + (counts.get('behind2') ?? 0) + (counts.get('unsupported') ?? 0);
  const highRisk = devices.filter((device) => device.risk === 'high').length;
  const patchesKnown = data.catalog.data !== null;
  const riskKnown = hasRisk(devices);
  return (
    <>
      <dl class="tiles">
        <StatTile label="Geräte gesamt" value={formatNumber(total)} href={formatHash('devices', filters)} />
        <StatTile label="Aktuelle Geräte" value={patchesKnown ? formatNumber(current) : '–'} detail={patchesKnown ? formatPercent(current, total) : 'Nicht verfügbar'} href={formatHash('patches', filters)} />
        <StatTile label="Veraltete Geräte" value={patchesKnown ? formatNumber(outdated) : '–'} detail={patchesKnown ? formatPercent(outdated, total) : 'Nicht verfügbar'} href={formatHash('patches', filters)} />
        <StatTile label="Geräte mit hohem Risiko" value={riskKnown ? formatNumber(highRisk) : '–'} detail={riskKnown ? 'Quelle: Intune' : 'Nicht gemeldet'} href={formatHash('risk', filters)} />
        <StatTile
          label="Offene Alarme"
          value={alerts ? formatNumber(alerts.filter(isOpen).length) : '–'}
          detail={alerts ? `Letzte ${ALERT_DAYS} Tage` : data.alerts.loading ? 'Wird geladen' : 'Nicht verfügbar'}
          href={formatHash('alerts', filters)}
        />
        <StatTile label="Letzte Aktualisierung" value={data.refreshedAt ? data.refreshedAt.toLocaleTimeString('de-DE', { timeStyle: 'short' }) : '–'} detail={data.refreshedAt ? formatDate(data.refreshedAt.toISOString()) : undefined} />
      </dl>
      <div class="grid2">
        <Card title="Patchstand">{total > 0 ? <PatchSegments devices={devices} /> : <Empty>Keine Geräte in der Auswahl.</Empty>}</Card>
        <Card title="Windows-Versionen">
          {total > 0 ? <BarList label="Geräte je Windows-Version" total={total} bars={versionBars(devices)} /> : <Empty>Keine Geräte in der Auswahl.</Empty>}
        </Card>
      </div>
      {data.alerts.problem && !alerts && (
        <Card title="Alarme">
          <ProblemMessage problem={data.alerts.problem} handlers={handlers('alerts')} />
        </Card>
      )}
    </>
  );
}

const MONTHS_SHOWN = 12;

function monthBars(devices: Device[]): Bar[] {
  const counts = countBy(devices, (device) => device.patchMonth);
  const months = [...counts.keys()].sort();
  const newest = months.at(-1);
  const bars: Bar[] = [];
  if (newest) {
    const top = monthIndex(newest);
    const oldest = Math.max(top - MONTHS_SHOWN + 1, monthIndex(months[0] ?? newest));
    for (let index = top; index >= oldest; index -= 1) {
      const month = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
      bars.push({ key: month, label: formatMonth(month), count: counts.get(month) ?? 0 });
    }
    const older = months.filter((month) => monthIndex(month) < oldest).reduce((sum, month) => sum + (counts.get(month) ?? 0), 0);
    if (older > 0) bars.push({ key: 'older', label: 'Älter', count: older });
  }
  const unknown = devices.filter((device) => !device.patchMonth).length;
  if (unknown > 0) bars.push({ key: 'unknown', label: 'Unbekannt', count: unknown });
  return bars;
}

const KB_SHOWN = 15;

export function Patches({ data, devices }: ViewProps) {
  const [all, setAll] = useState(false);
  const updates = useMemo(() => {
    const groups = new Map<string, { kb: string; date: string | null; builds: Set<string>; count: number }>();
    for (const device of devices) {
      if (!device.kb) continue;
      const group = groups.get(device.kb) ?? { kb: device.kb, date: device.kbDate, builds: new Set(), count: 0 };
      group.count += 1;
      group.builds.add(device.build);
      groups.set(device.kb, group);
    }
    return [...groups.values()].sort((a, b) => b.count - a.count || a.kb.localeCompare(b.kb));
  }, [devices]);
  if (!data.catalog.data) {
    return (
      <Card title="Patches">
        <Empty>{data.catalog.loading ? 'Releasedaten werden geladen …' : 'Die Windows-Releasedaten konnten nicht geladen werden. Patchstand, Patchmonat und KB sind deshalb nicht verfügbar.'}</Empty>
      </Card>
    );
  }
  if (devices.length === 0) {
    return (
      <Card title="Patches">
        <Empty>Keine Geräte in der Auswahl.</Empty>
      </Card>
    );
  }
  const withoutKb = devices.filter((device) => !device.kb).length;
  return (
    <>
      <Card
        title="Patchstand"
        note="Vergleich mit dem neuesten Sicherheits- oder Out-of-Band-Update der jeweiligen Version. Optionale Vorschauupdates zählen nicht als Pflicht."
      >
        <PatchSegments devices={devices} />
      </Card>
      <div class="grid2">
        <Card title="Patchmonate" note="Monat des installierten kumulativen Updates.">
          <BarList label="Geräte je Patchmonat" total={devices.length} bars={monthBars(devices)} />
        </Card>
        <Card title="Windows-Builds">
          <BarList
            label="Geräte je Build"
            total={devices.length}
            bars={[...countBy(devices, (device) => device.build)]
              .sort((a, b) => b[1] - a[1])
              .slice(0, KB_SHOWN)
              .map(([label, count]) => ({ key: label, label, count }))}
          />
        </Card>
      </div>
      <Card
        title="Installierte Updates (abgeleitet)"
        note={`Abgeleitet aus Build und Revision. Intune liefert kein vollständiges Inventar installierter KBs.${withoutKb > 0 ? ` Für ${formatNumber(withoutKb)} Geräte ist keine KB ableitbar.` : ''}`}
        actions={
          updates.length > KB_SHOWN && (
            <button type="button" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? 'Weniger anzeigen' : `Alle ${formatNumber(updates.length)} anzeigen`}
            </button>
          )
        }
      >
        {updates.length === 0 ? (
          <Empty>Für keines der Geräte ist eine KB ableitbar.</Empty>
        ) : (
          <div class="table-wrap" tabIndex={0} role="region" aria-label="Tabelle der abgeleiteten Updates">
            <table>
              <thead>
                <tr>
                  <th scope="col">KB</th>
                  <th scope="col">Veröffentlicht</th>
                  <th scope="col">Builds</th>
                  <th scope="col" class="number">
                    Geräte
                  </th>
                </tr>
              </thead>
              <tbody>
                {(all ? updates : updates.slice(0, KB_SHOWN)).map((update) => (
                  <tr key={update.kb}>
                    <th scope="row">
                      <a href={`https://support.microsoft.com/help/${update.kb.slice(2)}`} target="_blank" rel="noopener noreferrer">
                        {update.kb}
                      </a>
                    </th>
                    <td>{formatDate(update.date)}</td>
                    <td>{[...update.builds].sort().join(', ')}</td>
                    <td class="number">{formatNumber(update.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function trendPoints(snapshots: Snapshot[], filters: Filters) {
  return snapshots
    .map(({ date, rows }) => {
      const levels = new Map<string, number>();
      let total = 0;
      for (const row of applyFilters(rows, filters)) {
        levels.set(row.level, (levels.get(row.level) ?? 0) + row.count);
        total += row.count;
      }
      return { date, part: levels.get('current') ?? 0, total, levels };
    })
    .filter((point) => point.total > 0);
}

export function Trend({ data, filters, demo }: ViewProps & { demo: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const points = useMemo(() => trendPoints(data.history.data ?? [], filters), [data.history.data, filters]);
  const stored = data.history.data?.length ?? 0;
  return (
    <Card
      title="Verlauf des Patchstands"
      note={
        demo
          ? 'Synthetischer Verlauf. Im echten Betrieb beginnt er mit der ersten Nutzung in diesem Browser.'
          : 'Microsoft stellt keinen geeigneten historischen Verlauf bereit. Er beginnt deshalb mit der ersten Nutzung in diesem Browser: Ein Tageswert entsteht nur an Tagen, an denen Sie das Dashboard öffnen. Gespeichert werden ausschließlich zusammengefasste Zahlen, lokal und je Mandant, für höchstens 400 Tage.'
      }
      actions={
        confirming ? (
          <span class="row">
            <button
              type="button"
              class="danger"
              onClick={() => {
                setConfirming(false);
                void data.clearHistory();
              }}
            >
              Endgültig löschen
            </button>
            <button type="button" onClick={() => setConfirming(false)}>
              Abbrechen
            </button>
          </span>
        ) : (
          <button type="button" disabled={stored === 0} onClick={() => setConfirming(true)}>
            Verlauf löschen
          </button>
        )
      }
    >
      {data.history.loading && stored === 0 ? (
        <Loading />
      ) : data.history.problem ? (
        <Empty>Der lokale Verlauf ist nicht verfügbar. Möglicherweise blockiert der Browser die Speicherung, zum Beispiel im privaten Modus.</Empty>
      ) : points.length === 0 ? (
        <Empty>{stored === 0 ? 'Noch keine Tageswerte vorhanden.' : 'Keine Tageswerte für diese Filter.'}</Empty>
      ) : (
        <>
          <TrendChart points={points} label="Anteil aktueller Geräte im Zeitverlauf" />
          {points.length === 1 && <p class="note">Bisher liegt ein Tageswert vor. Eine Linie entsteht ab dem zweiten Tag.</p>}
          <details>
            <summary>Werte als Tabelle</summary>
            <div class="table-wrap" tabIndex={0} role="region" aria-label="Tageswerte">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Tag</th>
                    {PATCH_LEVELS.map((level) => (
                      <th key={level} scope="col" class="number">
                        {PATCH_LABELS[level].label}
                      </th>
                    ))}
                    <th scope="col" class="number">
                      Gesamt
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...points].reverse().map((point) => (
                    <tr key={point.date}>
                      <th scope="row">{formatDate(point.date)}</th>
                      {PATCH_LEVELS.map((level) => (
                        <td key={level} class="number">
                          {formatNumber(point.levels.get(level) ?? 0)}
                        </td>
                      ))}
                      <td class="number">{formatNumber(point.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </Card>
  );
}

export function Risk({ devices, onSelect }: ViewProps & { onSelect: (device: Device) => void }) {
  const counts = countBy(devices, (device) => device.risk);
  const risky = devices.filter((device) => device.risk === 'high' || device.risk === 'medium').sort((a, b) => RISK_LEVELS.indexOf(a.risk) - RISK_LEVELS.indexOf(b.risk));
  return (
    <Card title="Geräterisiko" note={RISK_SOURCE}>
      {devices.length === 0 ? (
        <Empty>Keine Geräte in der Auswahl.</Empty>
      ) : !hasRisk(devices) ? (
        <Empty>Kein Gerät meldet einen Bedrohungsstatus. Dafür muss Defender for Endpoint oder ein anderer Anbieter in Intune verbunden und lizenziert sein.</Empty>
      ) : (
        <>
          <SegmentBar label="Geräte je Risikostufe" segments={RISK_LEVELS.map((level) => ({ key: level, status: RISK_LABELS[level], count: counts.get(level) ?? 0 }))} />
          <h3>Geräte mit hohem oder mittlerem Risiko</h3>
          {risky.length === 0 ? (
            <p class="note">Keine</p>
          ) : (
            <ul class="plain columns">
              {risky.slice(0, 100).map((device) => (
                <li key={device.id}>
                  <StatusBadge status={RISK_LABELS[device.risk]} />{' '}
                  <button type="button" class="link" onClick={() => onSelect(device)}>
                    {device.name}
                  </button>{' '}
                  <small>{device.company}</small>
                </li>
              ))}
            </ul>
          )}
          {risky.length > 100 && <p class="note">Es werden 100 von {formatNumber(risky.length)} Geräten angezeigt. Die vollständige Liste steht unter „Geräte“.</p>}
        </>
      )}
    </Card>
  );
}

const SEVERITIES: AlertSeverity[] = ['high', 'medium', 'low', 'informational', 'unknown'];
const STATUSES: AlertStatus[] = ['new', 'inProgress', 'resolved', 'unknown'];
const ALERTS_SHOWN = 100;

export function Alerts({ data, devices, alerts, filters, handlers, onSelect }: ViewProps & { onSelect: (device: Device) => void }) {
  const byId = useMemo(() => new Map(devices.map((device) => [device.id, device])), [devices]);
  const [openOnly, setOpenOnly] = useState(true);
  if (!alerts) {
    return <Card title="Sicherheitsalarme">{data.alerts.problem ? <ProblemMessage problem={data.alerts.problem} handlers={handlers('alerts')} /> : <Loading />}</Card>;
  }
  const visible = alerts
    .filter((alert) => !openOnly || isOpen(alert))
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || (b.created ?? '').localeCompare(a.created ?? ''));
  const severities = countBy(alerts.filter(isOpen), (alert) => alert.severity);
  const statuses = countBy(alerts, (alert) => alert.status);
  return (
    <>
      <div class="grid2">
        <Card title="Offene Alarme nach Schweregrad">
          <SegmentBar
            label="Offene Alarme nach Schweregrad"
            segments={SEVERITIES.filter((key) => key !== 'unknown' || severities.has(key)).map((key) => ({ key, status: SEVERITY_LABELS[key], count: severities.get(key) ?? 0 }))}
          />
        </Card>
        <Card title="Alle Alarme nach Status">
          <BarList
            label="Alarme nach Status"
            total={alerts.length}
            bars={STATUSES.filter((key) => key !== 'unknown' || statuses.has(key)).map((key) => ({ key, label: ALERT_STATUS_LABELS[key], count: statuses.get(key) ?? 0 }))}
          />
        </Card>
      </div>
      <Card
        title="Alarme"
        note={`Alarme der letzten ${ALERT_DAYS} Tage.${data.alertsTruncated ? ` Es wurden nur die ersten ${formatNumber(ALERT_LIMIT)} geladen.` : ''}${isFiltered(filters) ? ' Bei aktiven Filtern erscheinen nur Alarme, die einem ausgewählten Gerät zugeordnet sind.' : ''}`}
        actions={
          <label class="check">
            <input type="checkbox" checked={openOnly} onChange={(event) => setOpenOnly(event.currentTarget.checked)} /> Nur offene
          </label>
        }
      >
        {visible.length === 0 ? (
          <Empty>Keine Alarme in dieser Auswahl.</Empty>
        ) : (
          <div class="table-wrap" tabIndex={0} role="region" aria-label="Alarmtabelle">
            <table>
              <thead>
                <tr>
                  {['Schweregrad', 'Titel', 'Status', 'Gerät', 'Quelle', 'Erstellt'].map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, ALERTS_SHOWN).map((alert) => {
                  const linked = alert.deviceIds.flatMap((id) => byId.get(id) ?? []);
                  return (
                    <tr key={alert.id}>
                      <td>
                        <StatusBadge status={SEVERITY_LABELS[alert.severity]} />
                      </td>
                      <th scope="row">
                        {alert.url ? (
                          <a href={alert.url} target="_blank" rel="noopener noreferrer">
                            {alert.title}
                          </a>
                        ) : (
                          alert.title
                        )}
                      </th>
                      <td>{ALERT_STATUS_LABELS[alert.status]}</td>
                      <td>
                        {linked.length > 0
                          ? linked.map((device) => (
                              <button key={device.id} type="button" class="link" onClick={() => onSelect(device)}>
                                {device.name}
                              </button>
                            ))
                          : alert.hosts.length > 0
                            ? `${alert.hosts.join(', ')} (nicht in Intune)`
                            : '–'}
                      </td>
                      <td>{alert.product}</td>
                      <td>{formatDateTime(alert.created)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {visible.length > ALERTS_SHOWN && (
          <p class="note">
            Es werden {ALERTS_SHOWN} von {formatNumber(visible.length)} Alarmen angezeigt, die schwersten zuerst.
          </p>
        )}
      </Card>
    </>
  );
}

const PURPOSE: Record<Feature, [string, string]> = {
  core: ['Geräte, Patchstand und Risiko', 'Intune-Rolle mit Leserechten, z. B. „Read Only Operator“'],
  company: ['Firma des Hauptbenutzers', 'Leserechte auf Benutzerprofile'],
  alerts: ['Sicherheitsalarme', 'Security Reader, Global Reader oder höher'],
};
const FEATURES: Feature[] = ['core', 'company', 'alerts'];

export function Permissions({ isGranted, handlers, onConsentAll }: { isGranted: (feature: Feature) => boolean; handlers: HandlersFor; onConsentAll: () => void }) {
  return (
    <Card
      title="Berechtigungen"
      note="Alle Berechtigungen sind delegiert und erlauben nur das Lesen. Fehlt eine optionale Berechtigung, bleibt der Rest des Dashboards nutzbar."
      actions={
        <button type="button" class="primary" onClick={onConsentAll}>
          Administratorzustimmung für alle erteilen
        </button>
      }
    >
      <div class="table-wrap" tabIndex={0} role="region" aria-label="Berechtigungen">
        <table>
          <thead>
            <tr>
              {['Berechtigung', 'Zweck', 'Benötigte Rolle', 'Status'].map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FEATURES.map((feature) => (
              <tr key={feature}>
                <th scope="row">{FEATURE_SCOPES[feature].join(', ')}</th>
                <td>{PURPOSE[feature][0]}</td>
                <td>{PURPOSE[feature][1]}</td>
                <td>
                  {isGranted(feature) ? (
                    <StatusBadge status={{ label: 'Erteilt', tone: 'good', icon: '✓' }} />
                  ) : (
                    <button type="button" onClick={handlers(feature).access}>
                      Zugriff anfordern
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
