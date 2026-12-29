import { useMemo, useState } from 'preact/hooks';
import { isOutdated } from '../data/releases';
import type { BiosData } from '../data/useBios';
import { ageInDays, BIOS_STATUSES, biosByModel, biosKpis, biosName, NOT_ASSESSABLE, recentReleases, type BiosKpis, type BiosRelease, type DeviceBios } from '../domain/bios';
import { filterBios, severityOf, sortBios } from '../domain/biosView';
import { parseSearch } from '../domain/search';
import { localDay } from '../domain/snapshots';
import type { Device } from '../domain/types';
import { noDrillDown, paginate, toggle, type BiosSortKey, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { Card, DataTable, Empty, Highlight, ProblemMessage, StatusPill, type ProblemHandlers } from './components';
import type { Update } from './FilterBar';
import { SegmentedBar, Tile } from './Kpis';
import { BIOS_LABELS, BIOS_SEVERITY_LABELS, formatAge, formatDate, formatDateTime, formatNumber, formatPercent, orUnknown, relativeTime } from './labels';
import { Pager, SortHeader, type SortColumn } from './table';

export const INVENTORY_NOTE =
  'Intune aktualisiert Hardwaredaten laut Microsoft nur alle sieben Tage ab der Registrierung, also seltener als die Gerätesynchronisierung. Ein kürzlich installiertes BIOS-Update kann deshalb verzögert erscheinen.';

export const CATALOG_NOTE = '„Neuestes BIOS“ ist die neueste Version in den Katalogen von Lenovo. Auf der Support-Seite kann eine neue Version einige Tage früher stehen.';

export function BiosStatusPill({ item }: { item: DeviceBios }) {
  if (item.status) return <StatusPill status={BIOS_LABELS[item.status]} />;
  return <span class="muted">{item.pending ? 'Wird geprüft …' : 'Katalog nicht verfügbar'}</span>;
}

export function SeverityPill({ item }: { item: Pick<DeviceBios, 'latest'> }) {
  const severity = severityOf(item);
  return severity ? <StatusPill status={BIOS_SEVERITY_LABELS[severity]} /> : <>–</>;
}

const same = (list: readonly string[], values: readonly string[]) => list.length === values.length && values.every((value) => list.includes(value));

interface TilesProps {
  kpis: BiosKpis;
  models: number;
  hasCatalog: boolean;
  state: ViewState;
  update: Update;
}

function Tiles({ kpis, models, hasCatalog, state, update }: TilesProps) {
  const partial = kpis.checked < kpis.total;
  const figure = (value: number) => (hasCatalog ? formatNumber(value) : '–');
  const foot = (text: string) => (!hasCatalog ? 'Lenovo-Daten nicht verfügbar' : partial ? `Zwischenstand · ${text}` : text);
  const share = (value: number) => `${formatPercent(value, kpis.assessable)} von ${formatNumber(kpis.assessable)} bewertbaren`;
  const pressed = (bios: readonly string[], severity: readonly string[] = []) => same(state.bios, bios) && same(state.severity, severity);
  const choose = (bios: readonly string[], severity: readonly string[] = []) => () => update(pressed(bios, severity) ? { bios: [], severity: [] } : { bios: [...bios], severity: [...severity] });
  return (
    <div class="grid-kpi even" role="group" aria-label="BIOS-Kennzahlen">
      <Tile label="Lenovo-Geräte" value={formatNumber(kpis.total)} foot={`${formatNumber(models)} Maschinentypen · ohne ThinkSystem-Server`} pressed={false} onClick={() => update(noDrillDown())} />
      <Tile label="BIOS aktuell" tone="good" value={figure(kpis.status.current)} foot={foot(share(kpis.status.current))} pressed={pressed(['current'])} onClick={choose(['current'])} />
      <Tile label="BIOS veraltet" tone="critical" value={figure(kpis.status.outdated)} foot={foot(share(kpis.status.outdated))} pressed={pressed(['outdated'])} onClick={choose(['outdated'])} />
      <Tile
        label="Veraltet, Update kritisch"
        tone="critical"
        value={figure(kpis.outdatedCritical)}
        foot={foot('Schweregrad laut Lenovo')}
        pressed={pressed(['outdated'], ['critical'])}
        onClick={choose(['outdated'], ['critical'])}
      />
      <Tile label="Nicht bewertbar" tone="neutral" value={figure(kpis.notAssessable)} foot={foot('zählen nicht im Prozentwert')} pressed={pressed(NOT_ASSESSABLE)} onClick={choose(NOT_ASSESSABLE)} />
    </div>
  );
}

function Progress({ kpis }: { kpis: BiosKpis }) {
  if (kpis.checked >= kpis.total) return <p class="sr-only" role="status">{`Alle ${formatNumber(kpis.total)} Lenovo-Geräte geprüft`}</p>;
  const text = `${formatNumber(kpis.checked)} von ${formatNumber(kpis.total)} Geräten geprüft`;
  return (
    <div class="banner progress">
      <span>
        <strong>BIOS-Versionen werden geladen:</strong> {text}. Alle Zahlen sind bis dahin ein Zwischenstand.
      </span>
      <progress max={kpis.total} value={kpis.checked} aria-label="Fortschritt der BIOS-Prüfung" aria-valuetext={text} />
    </div>
  );
}

const MODELS_SHOWN = 10;

function ModelCard({ items, state, update, today }: { items: DeviceBios[]; state: ViewState; update: Update; today: string }) {
  const [all, setAll] = useState(false);
  const rows = useMemo(() => biosByModel(items), [items]);
  const visible = all ? rows : rows.filter((row, index) => index < MODELS_SHOWN || state.machine.includes(row.machineType));
  return (
    <Card
      title="Neuestes BIOS je Modell"
      sub="Maschinentyp anklicken zum Filtern"
      actions={
        rows.length > MODELS_SHOWN && (
          <button type="button" class="linkbtn" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Weniger anzeigen' : `Alle ${formatNumber(rows.length)} anzeigen`}
          </button>
        )
      }
    >
      {rows.length === 0 ? (
        <Empty>Für die Auswahl gibt es keine BIOS-Daten von Lenovo.</Empty>
      ) : (
        <DataTable
          label="Neuestes BIOS je Modell"
          columns={[
            { label: 'Maschinentyp' },
            { label: 'Modell' },
            { label: 'Neuestes BIOS' },
            { label: 'Veröffentlicht' },
            { label: 'Alter in Tagen', number: true },
            { label: 'Schweregrad' },
            { label: 'Geräte', number: true },
            { label: 'Veraltet', number: true },
          ]}
          rows={visible.map(({ key, machineType, modelName, latest, devices, outdated }) => ({
            key,
            cells: [
              <button key="type" type="button" class="linkbtn" aria-pressed={state.machine.includes(machineType)} onClick={() => update({ machine: toggle(state.machine, machineType) })}>
                {machineType}
              </button>,
              modelName,
              biosName(latest),
              formatDate(latest.date),
              ageInDays(latest.date, today) ?? '–',
              <SeverityPill key="severity" item={{ latest }} />,
              formatNumber(devices),
              formatNumber(outdated),
            ],
          }))}
        />
      )}
    </Card>
  );
}

function RecentCard({ items, today }: { items: DeviceBios[]; today: string }) {
  const rows = useMemo(() => biosByModel(items), [items]);
  const total = new Set(rows.map((row) => row.machineType)).size;
  return (
    <Card title="Neue BIOS-Versionen" sub={`Maschinentypen der Auswahl, deren neuestes BIOS höchstens so alt ist · ${formatNumber(total)} insgesamt`}>
      {total === 0 ? (
        <Empty>Für die Auswahl gibt es keine BIOS-Daten von Lenovo.</Empty>
      ) : (
        <dl class="ages">
          {recentReleases(rows, today).map(({ days, types }) => (
            <div key={days}>
              <dt>{days} Tage</dt>
              <dd class="num">{formatNumber(types)}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

const COLUMNS: SortColumn<BiosSortKey>[] = [
  { key: 'name', label: 'Gerät' },
  { key: 'company', label: 'Firma' },
  { key: 'user', label: 'Benutzer' },
  { key: 'model', label: 'Modell' },
  { key: 'machine', label: 'Maschinentyp' },
  { key: 'serial', label: 'Seriennummer' },
  { key: 'installed', label: 'Installiertes BIOS' },
  { key: 'latest', label: 'Neuestes BIOS' },
  { key: 'released', label: 'Veröffentlicht', descendingFirst: true },
  { key: 'severity', label: 'Schweregrad' },
  { key: 'bios', label: 'BIOS-Status' },
  { key: 'sync', label: 'Letzte Synchronisierung', descendingFirst: true },
];

const releaseAge = ({ date }: BiosRelease, today: string) => formatAge(ageInDays(date, today));

function BiosTable({ items, state, update, today, onSelect }: { items: DeviceBios[]; state: ViewState; update: Update; today: string; onSelect: (device: Device) => void }) {
  const { text } = useI18n();
  const { sort, descending } = state;
  const sorted = useMemo(() => sortBios(items, { sort, descending }), [items, sort, descending]);
  const page = paginate(sorted, state.page, state.size);
  const terms = useMemo(() => parseSearch(state.q), [state.q]);
  return (
    <Card title="Lenovo-Geräte" sub={<span role="status">{`${formatNumber(items.length)} Treffer · Zeile anklicken für Details`}</span>} id="devices">
      {items.length === 0 ? (
        <Empty>Keine Geräte entsprechen der Suche und den Filtern.</Empty>
      ) : (
        <>
          <div class="table-wrap" tabIndex={0} role="region" aria-label="BIOS-Tabelle, horizontal scrollbar">
            <table class="devices compact">
              <thead>
                <tr>
                  {COLUMNS.map((column) => (
                    <SortHeader key={column.key} column={column} state={state} update={update} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => {
                  const { device, latest } = item;
                  return (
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
                          <Highlight text={orUnknown(device.name)} terms={terms} field="name" />
                        </button>
                      </th>
                      <td>
                        <Highlight text={orUnknown(device.company)} terms={terms} field="company" />
                      </td>
                      <td>
                        {device.user || device.upn ? <Highlight text={device.user || device.upn} terms={terms} field="user" /> : <span class="muted">Kein Hauptbenutzer</span>}
                        {device.user && device.upn && (
                          <div class="sub">
                            <Highlight text={device.upn} terms={terms} field="user" />
                          </div>
                        )}
                      </td>
                      <td>
                        {item.modelName}
                        <div class={item.modelName ? 'sub' : ''}>
                          <Highlight text={orUnknown(device.model)} terms={terms} field="model" />
                        </div>
                      </td>
                      <td>{item.machineType ?? '–'}</td>
                      <td>{device.serialNumber ? <Highlight text={device.serialNumber} terms={terms} field="serial" /> : '–'}</td>
                      <td>{item.installed ?? '–'}</td>
                      <td>{latest ? biosName(latest) : '–'}</td>
                      <td>
                        {formatDate(latest?.date ?? null)}
                        {latest?.date && <div class="sub">{releaseAge(latest, today)}</div>}
                      </td>
                      <td>
                        <SeverityPill item={item} />
                      </td>
                      <td title={item.note ? text(item.note) : undefined}>
                        <BiosStatusPill item={item} />
                      </td>
                      <td>
                        <span class={device.stale ? 'alarm' : ''}>{relativeTime(device.lastSync)}</span>
                        <div class="sub">{formatDateTime(device.lastSync)}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager total={items.length} page={page.page} pages={page.pages} size={state.size} update={update} />
        </>
      )}
      <p class="note">
        {INVENTORY_NOTE} {CATALOG_NOTE}
      </p>
    </Card>
  );
}

interface BiosViewProps {
  bios: BiosData;
  /** All Lenovo devices. */
  all: DeviceBios[];
  /** Devices that match all filters. */
  items: DeviceBios[];
  /** The state without sorting and paging, which do not change any figure. */
  filters: ViewState;
  state: ViewState;
  update: Update;
  handlers: ProblemHandlers;
  onSelect: (device: Device) => void;
}

export function BiosView({ bios, all, items, filters, state, update, handlers, onSelect }: BiosViewProps) {
  const catalog = bios.catalog.data;
  const today = localDay(new Date());
  // Each element ignores the filter that it sets itself, so that its other values stay visible.
  const figures = useMemo(() => {
    const base = filterBios(all, { ...filters, bios: [], severity: [] });
    return {
      tiles: biosKpis(base),
      types: new Set(base.flatMap((item) => item.machineType ?? [])).size,
      status: biosKpis(filterBios(all, { ...filters, bios: [] })),
      models: filterBios(all, { ...filters, machine: [] }),
    };
  }, [all, filters]);
  const loading = useMemo(() => biosKpis(all), [all]);

  if (all.length === 0) {
    return (
      <Card title="Lenovo-Geräte">
        <Empty>In diesem Mandanten sind keine Lenovo-Clients mit Windows in Intune registriert.</Empty>
      </Card>
    );
  }
  const failed = loading.status.failed;
  return (
    <>
      <Progress kpis={loading} />
      {bios.throttledSeconds !== null && (
        <div class="banner" role="status">
          Microsoft Graph begrenzt die Anfragen. Die Prüfung wird in {bios.throttledSeconds} Sekunden fortgesetzt.
        </div>
      )}
      {bios.problem && (
        <Card title="BIOS-Versionen konnten nicht geladen werden">
          <ProblemMessage problem={bios.problem} handlers={handlers} />
        </Card>
      )}
      {!bios.problem && failed > 0 && loading.checked === loading.total && (
        <div class="banner row" role="status">
          <span>{failed === 1 ? 'Für ein Gerät' : `Für ${formatNumber(failed)} Geräte`} konnte die BIOS-Version nicht abgerufen werden.</span>
          <button type="button" class="btn" onClick={bios.retry}>
            Erneut versuchen
          </button>
        </div>
      )}
      {!catalog && !bios.catalog.loading && (
        <div class="banner row" role="alert">
          <span>Die BIOS-Daten von Lenovo sind nicht verfügbar. Installierte Versionen werden angezeigt, aber nicht bewertet.</span>
          <button type="button" class="btn" onClick={bios.retry}>
            Erneut versuchen
          </button>
        </div>
      )}
      {catalog && isOutdated(catalog, new Date()) && (
        <div class="banner" role="status">
          Die BIOS-Daten von Lenovo sind veraltet (Stand {formatDateTime(catalog.generatedAt)}). Neuere BIOS-Versionen können fehlen.
        </div>
      )}
      <Tiles kpis={figures.tiles} models={figures.types} hasCatalog={catalog !== null} state={state} update={update} />
      <div class="grid-2">
        <Card title="BIOS-Status" sub="anklicken zum Filtern">
          {catalog ? (
            <SegmentedBar
              label="Lenovo-Geräte nach BIOS-Status"
              segments={BIOS_STATUSES.map((key) => ({ key, status: BIOS_LABELS[key], count: figures.status.status[key] }))}
              selected={state.bios}
              onToggle={(key) => update({ bios: toggle(state.bios, key) })}
            />
          ) : (
            <Empty>{bios.catalog.loading ? 'BIOS-Daten von Lenovo werden geladen …' : 'Die BIOS-Daten von Lenovo sind nicht verfügbar.'}</Empty>
          )}
        </Card>
        <RecentCard items={items} today={today} />
      </div>
      <ModelCard items={figures.models} state={state} update={update} today={today} />
      <BiosTable items={items} state={state} update={update} today={today} onSelect={onSelect} />
    </>
  );
}
