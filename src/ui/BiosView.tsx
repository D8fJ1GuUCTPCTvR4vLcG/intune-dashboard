import { useMemo, useState } from 'preact/hooks';
import { isOutdated } from '../data/releases';
import type { BiosData } from '../data/useBios';
import { ageInDays, BIOS_STATUSES, biosByModel, biosKpis, biosName, NOT_ASSESSABLE, recentReleases, type BiosKpis, type DeviceBios } from '../domain/bios';
import { filterBios, severityOf, sortBios } from '../domain/biosView';
import { parseSearch } from '../domain/search';
import { localDay } from '../domain/snapshots';
import type { Device } from '../domain/types';
import { noDrillDown, paginate, toggle, type BiosSortKey, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { Card, DataTable, Empty, Highlight, ProblemMessage, StatusPill, Throttled, type ProblemHandlers } from './components';
import type { Update } from './FilterBar';
import { SegmentedBar, Tile } from './Kpis';
import { biosSeverityStatus, biosStatusOf, orUnknown } from './labels';
import { Pager, SortHeader, type SortColumn } from './table';

/** Explains why the installed and the latest version can lag behind. */
export function BiosNote() {
  const { t } = useI18n();
  return (
    <p class="note">
      {t('bios.inventoryNote')} {t('bios.catalogNote')}
    </p>
  );
}

export function BiosStatusPill({ item }: { item: DeviceBios }) {
  const i18n = useI18n();
  const { t } = i18n;
  if (item.status) return <StatusPill status={biosStatusOf(i18n, item.status)} />;
  return <span class="muted">{item.pending ? t('bios.checking') : t('bios.noCatalog')}</span>;
}

export function SeverityPill({ item }: { item: Pick<DeviceBios, 'latest'> }) {
  const i18n = useI18n();
  const severity = severityOf(item);
  return severity ? <StatusPill status={biosSeverityStatus(i18n, severity)} /> : <>–</>;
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
  const i18n = useI18n();
  const { t } = i18n;
  const partial = kpis.checked < kpis.total;
  const figure = (value: number) => (hasCatalog ? i18n.number(value) : '–');
  const foot = (text: string) => (!hasCatalog ? t('bios.kpi.unavailable') : partial ? t('bios.kpi.partial', { text }) : text);
  const share = (value: number) => t('bios.kpi.share', { share: i18n.share(value, kpis.assessable), count: kpis.assessable });
  const pressed = (bios: readonly string[], severity: readonly string[] = []) => same(state.bios, bios) && same(state.severity, severity);
  const choose = (bios: readonly string[], severity: readonly string[] = []) => () => update(pressed(bios, severity) ? { bios: [], severity: [] } : { bios: [...bios], severity: [...severity] });
  return (
    <div class="grid-kpi even" role="group" aria-label={t('bios.kpi.label')}>
      <Tile label={t('bios.kpi.devices')} value={i18n.number(kpis.total)} foot={t('bios.kpi.devices.foot', { count: models })} pressed={false} onClick={() => update(noDrillDown())} />
      <Tile label={t('bios.kpi.current')} tone="good" value={figure(kpis.status.current)} foot={foot(share(kpis.status.current))} pressed={pressed(['current'])} onClick={choose(['current'])} />
      <Tile label={t('bios.kpi.outdated')} tone="critical" value={figure(kpis.status.outdated)} foot={foot(share(kpis.status.outdated))} pressed={pressed(['outdated'])} onClick={choose(['outdated'])} />
      <Tile
        label={t('bios.kpi.critical')}
        tone="critical"
        value={figure(kpis.outdatedCritical)}
        foot={foot(t('bios.kpi.critical.foot'))}
        pressed={pressed(['outdated'], ['critical'])}
        onClick={choose(['outdated'], ['critical'])}
      />
      <Tile label={t('bios.kpi.notAssessable')} tone="neutral" value={figure(kpis.notAssessable)} foot={foot(t('bios.kpi.notAssessable.foot'))} pressed={pressed(NOT_ASSESSABLE)} onClick={choose(NOT_ASSESSABLE)} />
    </div>
  );
}

function Progress({ kpis }: { kpis: BiosKpis }) {
  const { t, rich } = useI18n();
  const progress = { checked: kpis.checked, count: kpis.total };
  if (kpis.checked >= kpis.total) return <p class="sr-only" role="status">{t('bios.progress.done', { number: kpis.total })}</p>;
  return (
    <div class="banner progress">
      <span>{rich('bios.progress.banner', progress)}</span>
      <progress max={kpis.total} value={kpis.checked} aria-label={t('bios.progress.label')} aria-valuetext={t('bios.progress.text', progress)} />
    </div>
  );
}

const MODELS_SHOWN = 10;

function ModelCard({ items, state, update, today }: { items: DeviceBios[]; state: ViewState; update: Update; today: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [all, setAll] = useState(false);
  const rows = useMemo(() => biosByModel(items), [items]);
  const visible = all ? rows : rows.filter((row, index) => index < MODELS_SHOWN || state.machine.includes(row.machineType));
  return (
    <Card
      title={t('bios.models')}
      sub={t('bios.models.hint')}
      actions={
        rows.length > MODELS_SHOWN && (
          <button type="button" class="linkbtn" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? t('action.showLess') : t('action.showAll', { number: rows.length })}
          </button>
        )
      }
    >
      {rows.length === 0 ? (
        <Empty>{t('bios.noLenovoData')}</Empty>
      ) : (
        <DataTable
          label={t('bios.models')}
          columns={[
            { label: t('field.machineType') },
            { label: t('field.model') },
            { label: t('field.latestBios') },
            { label: t('field.released') },
            { label: t('bios.models.age'), number: true },
            { label: t('field.severity') },
            { label: t('field.devices'), number: true },
            { label: t('field.outdated'), number: true },
          ]}
          rows={visible.map(({ key, machineType, modelName, latest, devices, outdated }) => ({
            key,
            cells: [
              <button key="type" type="button" class="linkbtn" aria-pressed={state.machine.includes(machineType)} onClick={() => update({ machine: toggle(state.machine, machineType) })}>
                {machineType}
              </button>,
              modelName,
              biosName(latest),
              <span key="date" class="nowrap">{i18n.date(latest.date)}</span>,
              ageInDays(latest.date, today) ?? '–',
              <SeverityPill key="severity" item={{ latest }} />,
              i18n.number(devices),
              i18n.number(outdated),
            ],
          }))}
        />
      )}
    </Card>
  );
}

function RecentCard({ items, today }: { items: DeviceBios[]; today: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const rows = useMemo(() => biosByModel(items), [items]);
  const total = new Set(rows.map((row) => row.machineType)).size;
  return (
    <Card title={t('bios.recent')} sub={t('bios.recent.hint', { total })}>
      {total === 0 ? (
        <Empty>{t('bios.noLenovoData')}</Empty>
      ) : (
        <dl class="ages">
          {recentReleases(rows, today).map(({ days, types }) => (
            <div key={days}>
              <dt>{t('bios.recent.days', { count: days })}</dt>
              <dd class="num">{i18n.number(types)}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

const COLUMNS: SortColumn<BiosSortKey>[] = [
  { key: 'name', label: 'field.device' },
  { key: 'company', label: 'field.company' },
  { key: 'user', label: 'field.user' },
  { key: 'model', label: 'field.model' },
  { key: 'machine', label: 'field.machineType' },
  { key: 'serial', label: 'field.serialNumber' },
  { key: 'installed', label: 'field.installedBios' },
  { key: 'latest', label: 'field.latestBios' },
  { key: 'released', label: 'field.released', descendingFirst: true },
  { key: 'severity', label: 'field.severity' },
  { key: 'bios', label: 'field.biosStatus' },
  { key: 'sync', label: 'field.lastSync', descendingFirst: true },
];

function BiosTable({ items, state, update, today, onSelect }: { items: DeviceBios[]; state: ViewState; update: Update; today: string; onSelect: (device: Device) => void }) {
  const i18n = useI18n();
  const { t, compare } = i18n;
  const { sort, descending } = state;
  const sorted = useMemo(() => sortBios(items, { sort, descending }, compare), [items, sort, descending, compare]);
  const page = paginate(sorted, state.page, state.size);
  const terms = useMemo(() => parseSearch(state.q), [state.q]);
  return (
    <Card title={t('bios.kpi.devices')} sub={<span role="status">{t('devices.hits', { count: items.length })}</span>} id="devices">
      {items.length === 0 ? (
        <Empty>{t('devices.noMatch')}</Empty>
      ) : (
        <>
          <div class="table-wrap" tabIndex={0} role="region" aria-label={t('bios.table')}>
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
                          <Highlight text={orUnknown(i18n, device.name)} terms={terms} field="name" />
                        </button>
                      </th>
                      <td>
                        <Highlight text={orUnknown(i18n, device.company)} terms={terms} field="company" />
                      </td>
                      <td>
                        {device.user || device.upn ? <Highlight text={device.user || device.upn} terms={terms} field="user" /> : <span class="muted">{t('value.noPrimaryUser')}</span>}
                        {device.user && device.upn && (
                          <div class="sub">
                            <Highlight text={device.upn} terms={terms} field="user" />
                          </div>
                        )}
                      </td>
                      <td>
                        {item.modelName}
                        <div class={item.modelName ? 'sub' : ''}>
                          <Highlight text={orUnknown(i18n, device.model)} terms={terms} field="model" />
                        </div>
                      </td>
                      <td>{item.machineType ?? '–'}</td>
                      <td>{device.serialNumber ? <Highlight text={device.serialNumber} terms={terms} field="serial" /> : '–'}</td>
                      <td>{item.installed ?? '–'}</td>
                      <td>{latest ? biosName(latest) : '–'}</td>
                      <td>
                        {i18n.date(latest?.date ?? null)}
                        {latest?.date && <div class="sub">{i18n.daysAgo(ageInDays(latest.date, today))}</div>}
                      </td>
                      <td>
                        <SeverityPill item={item} />
                      </td>
                      <td title={item.note ? i18n.text(item.note) : undefined}>
                        <BiosStatusPill item={item} />
                      </td>
                      <td>
                        <span class={device.stale ? 'alarm' : ''}>{i18n.relative(device.lastSync)}</span>
                        <div class="sub">{i18n.dateTime(device.lastSync)}</div>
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
      <BiosNote />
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
  const i18n = useI18n();
  const { t } = i18n;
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
      <Card title={t('bios.kpi.devices')}>
        <Empty>{t('bios.none')}</Empty>
      </Card>
    );
  }
  const failed = loading.status.failed;
  return (
    <>
      {!bios.problem && <Progress kpis={loading} />}
      {bios.throttledUntil !== null && (
        <div class="banner">
          <Throttled until={bios.throttledUntil} />
        </div>
      )}
      {bios.problem && (
        <Card title={t('bios.failed')}>
          <ProblemMessage problem={bios.problem} handlers={handlers} />
        </Card>
      )}
      {!bios.problem && failed > 0 && loading.checked === loading.total && (
        <div class="banner row" role="status">
          <span>{t('bios.someFailed', { count: failed })}</span>
          <button type="button" class="btn" onClick={bios.retry}>
            {t('action.retry')}
          </button>
        </div>
      )}
      {!catalog && !bios.catalog.loading && (
        <div class="banner row" role="alert">
          <span>{t('bios.catalogMissing')}</span>
          <button type="button" class="btn" onClick={bios.retry}>
            {t('action.retry')}
          </button>
        </div>
      )}
      {catalog && isOutdated(catalog, new Date()) && (
        <div class="banner" role="status">
          {t('bios.catalogOutdated', { date: i18n.dateTime(catalog.generatedAt) })}
        </div>
      )}
      <Tiles kpis={figures.tiles} models={figures.types} hasCatalog={catalog !== null} state={state} update={update} />
      <div class="grid-2">
        <Card title={t('field.biosStatus')} sub={t('hint.filter')}>
          {catalog ? (
            <SegmentedBar
              label={t('bios.status.label')}
              segments={BIOS_STATUSES.map((key) => ({ key, status: biosStatusOf(i18n, key), count: figures.status.status[key] }))}
              selected={state.bios}
              onToggle={(key) => update({ bios: toggle(state.bios, key) })}
            />
          ) : (
            <Empty>{bios.catalog.loading ? t('bios.catalogLoading') : t('bios.catalogUnavailable')}</Empty>
          )}
        </Card>
        <RecentCard items={items} today={today} />
      </div>
      <ModelCard items={figures.models} state={state} update={update} today={today} />
      <BiosTable items={items} state={state} update={update} today={today} onSelect={onSelect} />
    </>
  );
}
