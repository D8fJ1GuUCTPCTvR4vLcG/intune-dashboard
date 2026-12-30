import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import type { AppleData } from '../data/appleCatalog';
import type { AppleHardwareData } from '../data/useAppleHardware';
import type { PlatformsData } from '../data/usePlatforms';
import { BEHIND_LIMIT, LONG_BEHIND, mismatchOf, VERSION_STATUSES } from '../domain/appleRating';
import { filterPlatform, platformKpis, platformOptions, platformSearch, sortPlatform, statusByVersion, type PlatformKpis } from '../domain/platformView';
import { isApple, productNameOf, unassigned, type Platform, type PlatformDevice } from '../domain/platforms';
import { STALE_DAYS } from '../domain/risk';
import type { SearchField } from '../domain/search';
import { filterKey, LATE_SORT_KEYS, noDrillDown, toggle, type PlatformSortKey, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { BarCard } from './charts';
import { Card, Dialog, Empty, ExternalLink, Highlight, ProblemMessage, StatusPill, type HandlersFor } from './components';
import { Facts, intuneUrl } from './DeviceDrawer';
import { SyncCell } from './DeviceTable';
import type { Update } from './FilterBar';
import { SegmentedBar, Tile } from './Kpis';
import { complianceStatus, managedByLabel, orUnknown, ownershipLabel, versionStatusOf, type Tone } from './labels';
import { HardwareProgress } from './HardwareProgress';
import { ListProgress } from './ListProgress';
import { ModelDetails, ProductNameCell, UnmatchedCard } from './ModelMatch';
import { useSteadyOrder } from './steadyOrder';
import { ItemTable, type ItemColumn } from './table';
import { AppleDataBanner, behindText, latestVersionText, VersionDetails, VersionNote, VersionStatusCell } from './VersionStatus';

interface TilesProps {
  platform: string;
  kpis: PlatformKpis;
  /** Whether the versions are rated: always for Apple devices, never for Android. Null while the release data is missing. */
  rated: boolean | null;
  /** Says that the version figures can still change. */
  provisional: string | null;
  state: ViewState;
  update: Update;
}

function Tiles({ platform, kpis, rated, provisional, state, update }: TilesProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const only = (list: readonly string[], value: string) => list.length === 1 && list[0] === value;
  const tile = (label: string, tone: Tone | undefined, count: number, pressed: boolean, patch: Partial<ViewState>) => (
    <Tile label={label} {...(tone ? { tone } : {})} value={i18n.number(count)} foot={t('platform.share', { share: i18n.share(count, kpis.total), count: kpis.total })} pressed={pressed} onClick={() => update(patch)} />
  );
  const complianceTile = (value: 'compliant' | 'noncompliant') => {
    const { label, tone } = complianceStatus(i18n, value);
    const pressed = only(state.compliance, value);
    return tile(label, tone, kpis[value], pressed, { compliance: pressed ? [] : [value] });
  };
  const { assessable, status, longBehind } = kpis.versions;
  const versionTile = (label: string, tone: Tone, count: number, pressed: boolean, patch: Partial<ViewState>, share = false) => {
    const basis = share ? t('apple.kpi.current.foot', { number: count, count: assessable }) : t('apple.kpi.foot', { share: i18n.share(count, assessable), count: assessable });
    return (
      <Tile
        label={label}
        tone={tone}
        value={rated ? (share ? i18n.share(count, assessable) : i18n.number(count)) : '–'}
        foot={!rated ? t('apple.noData') : provisional ? `${basis} · ${provisional}` : basis}
        pressed={pressed}
        onClick={() => update(patch)}
      />
    );
  };
  const statusTile = (value: 'current' | 'outdated' | 'unsupported') => {
    const { label, tone } = versionStatusOf(i18n, value);
    const pressed = only(state.versionStatus, value);
    return versionTile(label, tone, status[value], pressed, { versionStatus: pressed ? [] : [value] }, value === 'current');
  };
  const behind = state.behind.length === LONG_BEHIND.length && LONG_BEHIND.every((key) => state.behind.includes(key));
  const personal = only(state.ownership, 'personal');
  const stale = state.sync === 'stale';
  return (
    <div class="grid-kpi even" role="group" aria-label={t('kpi.label')}>
      <Tile label={t('platform.devices', { platform })} value={i18n.number(kpis.total)} foot={t('platform.total.foot')} onClick={() => update(noDrillDown())} />
      {rated !== false && (
        <>
          {statusTile('current')}
          {statusTile('outdated')}
          {statusTile('unsupported')}
          {versionTile(t('apple.kpi.behind', { days: BEHIND_LIMIT }), 'serious', longBehind, behind, { behind: behind ? [] : [...LONG_BEHIND] })}
        </>
      )}
      {complianceTile('compliant')}
      {complianceTile('noncompliant')}
      {tile(t('kpi.stale', { days: STALE_DAYS }), 'warning', kpis.stale, stale, { sync: stale ? 'any' : 'stale' })}
      {tile(t('platform.personal'), undefined, kpis.personal, personal, { ownership: personal ? [] : ['personal'] })}
    </div>
  );
}

interface PlatformTableProps extends Pick<PlatformViewProps, 'platform' | 'apple' | 'hardware' | 'devices' | 'state' | 'update' | 'onSelect'> {
  /** Whether product names have arrived, which can change the order. */
  arriving: boolean;
}

function PlatformTable({ platform, apple, hardware, devices, arriving, state, update, onSelect }: PlatformTableProps) {
  const i18n = useI18n();
  const { t, compare } = i18n;
  const { sort, descending } = state;
  const sorted = useMemo(() => sortPlatform(devices, { sort, descending }, compare), [devices, sort, descending, compare]);
  const steady = useSteadyOrder(sorted, arriving && LATE_SORT_KEYS.includes(sort), `${filterKey(platform, state)} ${sort} ${String(descending)}`);
  const terms = useMemo(() => platformSearch.parse(state.q), [state.q]);
  const name = t(`view.${platform}`);
  const mark = (text: string, field: SearchField) => <Highlight text={text} terms={terms} field={field} />;
  const columns: ItemColumn<PlatformDevice, PlatformSortKey>[] = [
    { key: 'name', label: 'field.device', cell: (device) => mark(orUnknown(i18n, device.name), 'name') },
    { key: 'managed', label: 'field.managedBy', cell: (device) => mark(managedByLabel(i18n, device.managedBy), 'managed') },
    { key: 'ownership', label: 'field.ownership', cell: (device) => mark(ownershipLabel(i18n, device.ownership), 'ownership') },
    {
      key: 'compliance',
      label: 'field.compliance',
      cell: (device) => {
        const status = complianceStatus(i18n, device.compliance);
        return <StatusPill status={status} label={mark(status.label, 'compliance')} />;
      },
    },
    { key: 'osVersion', label: 'field.osVersion', descendingFirst: true, cell: (device) => mark(orUnknown(i18n, device.osVersion), 'build') },
    { key: 'sync', label: 'field.lastSync', descendingFirst: true, cell: (device) => <SyncCell device={device} />, title: (device) => i18n.dateTime(device.lastSync) },
    { key: 'model', label: 'field.model', cell: (device) => mark(orUnknown(i18n, device.model), 'model') },
    {
      key: 'serial',
      label: 'field.serialNumber',
      cell: (device) => (device.serialNumber ? mark(device.serialNumber, 'serial') : <span class="muted">{t('value.notAvailable')}</span>),
      title: (device) => (device.serialNumber ? undefined : t(`platform.serial.${platform}`)),
    },
  ];
  if (isApple(platform)) {
    columns.splice(columns.findIndex(({ key }) => key === 'model') + 1, 0, {
      key: 'productName',
      label: 'field.productName',
      cell: (device) => <ProductNameCell device={device} loading={hardware.loading} mark={(text) => mark(text, 'product')} />,
      title: (device) => {
        const mismatch = mismatchOf(device);
        return mismatch ? t(`mismatch.${mismatch}`, { name: productNameOf(device) }) : undefined;
      },
    });
    columns.push(
      { key: 'versionStatus', label: 'field.versionStatus', cell: (device) => <VersionStatusCell device={device} apple={apple} />, title: ({ rating }) => rating && i18n.text(rating.reason) },
      { key: 'latestVersion', label: 'field.latestVersion', descendingFirst: true, cell: ({ rating }) => latestVersionText(rating) },
      { key: 'behind', label: 'field.behind', descendingFirst: true, cell: ({ rating }) => behindText(i18n, rating), title: ({ rating }) => (rating?.behindSince ? t('apple.since', { date: i18n.date(rating.behindSince) }) : undefined) },
    );
  }
  return (
    <Card title={t('platform.devices', { platform: name })} sub={<span role="status">{t('devices.hits', { count: devices.length })}</span>}
      id="devices"
      actions={
        steady.outdated && (
          <button type="button" class="linkbtn" title={t('platform.steady')} onClick={steady.sort}>
            {t('platform.sortAgain')}
          </button>
        )
      }
    >
      {devices.length === 0 ? (
        <Empty>{t('devices.noMatch')}</Empty>
      ) : (
        <ItemTable items={steady.items} columns={columns} keyOf={(device) => device.id} label={t('platform.table', { platform: name })} compact state={state} update={update} onSelect={onSelect} />
      )}
      {isApple(platform) && (
        <>
          <p class="note">{t('productName.note')}</p>
          <VersionNote />
        </>
      )}
      <p class="note">{t(`platform.serial.${platform}`)}</p>
    </Card>
  );
}

/** Versions that are visible before the user asks for all. */
const SHOWN_VERSIONS = 12;

interface PlatformViewProps {
  platform: Platform;
  data: PlatformsData;
  apple: AppleData;
  hardware: AppleHardwareData;
  /** All loaded devices of this platform. */
  all: PlatformDevice[];
  /** Devices that match the filters. */
  devices: PlatformDevice[];
  /** The state without sorting and paging, which do not change any figure. */
  filters: ViewState;
  state: ViewState;
  update: Update;
  handlers: HandlersFor;
  onSelect: (device: PlatformDevice) => void;
}

export function PlatformView({ platform, data, apple, hardware, all, devices, filters, state, update, handlers, onSelect }: PlatformViewProps) {
  const i18n = useI18n();
  const { t, compare } = i18n;
  const name = t(`view.${platform}`);
  const { list, companiesProblem } = data;
  const { received } = list;
  // Each element ignores the filters that it sets itself, so that its other values stay visible.
  const kpis = useMemo(() => platformKpis(filterPlatform(all, { ...filters, compliance: [], ownership: [], sync: 'any', versionStatus: [], behind: [] })), [all, filters]);
  const statuses = useMemo(() => platformKpis(filterPlatform(all, { ...filters, versionStatus: [] })).versions.status, [all, filters]);
  const parts = useMemo(() => statusByVersion(all, filters), [all, filters]);
  const rated = isApple(platform) ? apple.data !== null || null : false;
  const provisional = rated && all.some((device) => device.hardware === undefined) ? t('hardware.provisional') : null;
  const versions = useMemo(() => platformOptions(all, filters, 'osVersion', compare), [all, filters, compare]);
  const others = useMemo(() => unassigned(data.devices ?? []), [data.devices]);
  return (
    <>
      <ListProgress
        list={list}
        handlers={handlers('core')}
        texts={{
          loading: t('platform.loading'),
          loaded: t('platform.loaded', { count: received }),
          cancelled: t('platform.cancelled', { count: received }),
          partial: t('apps.partial'),
          old: (loadedAt) => t('apps.oldList', { date: i18n.dateTime(loadedAt) }),
          failed: t('platform.failed'),
          stopped: t('platform.stopped'),
          kept: t('platform.kept', { count: received }),
        }}
      />
      {data.companiesLoading && (
        <p class="note" role="status">
          {t('platform.companiesLoading')}
        </p>
      )}
      {companiesProblem && all.length > 0 && (
        <details class="banner">
          <summary>{t('app.companiesLimited', { reason: t(companiesProblem.title) })}</summary>
          <ProblemMessage problem={companiesProblem} handlers={{ ...handlers('company'), retry: data.retryCompanies }} />
        </details>
      )}
      {others.length > 0 && (
        <div class="banner" role="status">
          {t('platform.unassigned', { count: others.reduce((sum, [, count]) => sum + count, 0), systems: others.map(([os, count]) => `${orUnknown(i18n, os)} (${i18n.number(count)})`).join(', ') })}
        </div>
      )}
      {all.length === 0 && list.shown.complete && (
        <Card title={t('platform.devices', { platform: name })}>
          <Empty>{t('platform.none', { count: list.shown.entries?.length ?? 0, platform: name })}</Empty>
        </Card>
      )}
      {all.length > 0 && (
        <>
          {isApple(platform) && (
            <>
              <AppleDataBanner apple={apple} />
              <HardwareProgress hardware={hardware} devices={all} handlers={handlers('core')} />
            </>
          )}
          <Tiles platform={name} kpis={kpis} rated={rated} provisional={provisional} state={state} update={update} />
          {rated && (
            <Card title={t('field.versionStatus')} sub={provisional ? `${provisional} · ${t('hint.filter')}` : t('hint.filter')}>
              <SegmentedBar
                label={t('apple.status.label')}
                segments={VERSION_STATUSES.map((key) => ({ key, status: versionStatusOf(i18n, key), count: statuses[key] }))}
                selected={state.versionStatus}
                onToggle={(key) => update({ versionStatus: toggle(state.versionStatus, key) })}
              />
            </Card>
          )}
          <BarCard
            title={t('platform.versions', { platform: name })}
            label={t('platform.versions.label', { platform: name })}
            column={t('field.version')}
            bars={versions.map(([key, count]) => ({ key, name: orUnknown(i18n, key), count, ...(rated ? { parts: (parts.get(key) ?? []).map(([status, part]) => ({ status: versionStatusOf(i18n, status), count: part })) } : {}) }))}
            {...(rated ? { partsLabel: t('field.versionStatus'), statuses: VERSION_STATUSES.map((status) => versionStatusOf(i18n, status)) } : {})}
            total={versions.reduce((sum, [, count]) => sum + count, 0)}
            selected={state.osVersion}
            onToggle={(key) => update({ osVersion: toggle(state.osVersion, key) })}
            shown={SHOWN_VERSIONS}
            provisional={provisional}
          />
          {rated && <UnmatchedCard all={all} filters={filters} loading={hardware.loading} provisional={provisional} update={update} />}
          <PlatformTable platform={platform} apple={apple} hardware={hardware} arriving={all.some((device) => device.hardware !== undefined)} devices={devices} state={state} update={update} onSelect={onSelect} />
        </>
      )}
    </>
  );
}

interface PlatformDrawerProps {
  platform: Platform;
  device: PlatformDevice;
  apple: AppleData;
  hardware: AppleHardwareData;
  tenantName: string | null;
  demo: boolean;
  onClose: () => void;
}

/** Details of a device. Patch level, BIOS, update risk and apps are only known for Windows. */
export function PlatformDrawer({ platform, device, apple, hardware, tenantName, demo, onClose }: PlatformDrawerProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const facts: [string, ComponentChildren][] = [
    [t('field.managedBy'), managedByLabel(i18n, device.managedBy)],
    [t('field.ownership'), ownershipLabel(i18n, device.ownership)],
    [t('field.compliance'), <StatusPill key="compliance" status={complianceStatus(i18n, device.compliance)} />],
    [t('field.osVersion'), orUnknown(i18n, device.osVersion)],
    [t('field.lastSync'), device.lastSync ? <span class={device.stale ? 'alarm' : ''}>{`${i18n.dateTime(device.lastSync)} (${i18n.relative(device.lastSync)})`}</span> : t('value.never')],
    ...(isApple(platform) ? [] : ([[t('field.model'), orUnknown(i18n, device.model)]] as [string, string][])),
    [t('field.serialNumber'), device.serialNumber || t('value.notAvailable')],
    [t('field.primaryUser'), [device.user, device.upn].filter(Boolean).join(' · ') || t('value.noPrimaryUser')],
    [t('field.company'), <>{orUnknown(i18n, device.company)} <span class="muted small">({t(`companySource.${device.companySource}`)})</span></>],
    [t('field.manufacturer'), orUnknown(i18n, device.manufacturer)],
    [t('field.os'), orUnknown(i18n, device.os)],
    [t('field.tenant'), tenantName ?? '–'],
    [t('field.intuneDeviceId'), device.id],
  ];
  if (!demo) facts.push([t('details.management'), <ExternalLink key="intune" href={intuneUrl(device.id)}>{t('details.intuneLink')}</ExternalLink>]);
  return (
    <Dialog kind="drawer" title={orUnknown(i18n, device.name)} onClose={onClose}>
      {isApple(platform) && <VersionDetails device={device} apple={apple} />}
      <ModelDetails device={device} hardware={hardware} />
      <h3>{t('platform.properties')}</h3>
      <Facts facts={facts} />
      {!device.serialNumber && <p class="note">{t(`platform.serial.${platform}`)}</p>}
    </Dialog>
  );
}
