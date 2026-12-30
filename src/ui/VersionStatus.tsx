// Version status of Macs, iPhones and iPads in the table and in the details.
import type { ComponentChildren } from 'preact';
import type { AppleData } from '../data/appleCatalog';
import { isOutdated } from '../data/releases';
import { latestFor, type AppleRating } from '../domain/appleRating';
import type { AppleRelease } from '../domain/appleVersions';
import type { PlatformDevice } from '../domain/platforms';
import { useI18n } from '../i18n/context';
import type { I18n } from '../i18n/i18n';
import { ExternalLink, StatusPill } from './components';
import { Facts } from './DeviceDrawer';
import { versionStatusOf } from './labels';

const SECURITY_RELEASES = 'https://support.apple.com/100100';

/** Whether the rating can only say that this is the newest version for the model. */
const isForModelOnly = ({ status, latestForModel, latestOverall }: AppleRating) => status === 'current' && latestForModel !== null && latestForModel.version !== latestOverall?.version;

export function VersionStatusCell({ device, apple }: { device: PlatformDevice; apple: AppleData }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { rating } = device;
  if (!rating) return <span class="muted">{t(apple.loading ? 'value.loading' : 'apple.noData')}</span>;
  // Without the product name, the status can still change.
  const notes = [
    isForModelOnly(rating) && t('versionStatus.forModel'),
    device.hardware === undefined ? t('hardware.provisional') : !rating.modelKnown && rating.status !== 'notAssessable' && t('versionStatus.unknownModel'),
  ].filter(Boolean);
  return (
    <>
      <span class="version-status">
        <StatusPill status={versionStatusOf(i18n, rating.status)} />
      </span>
      {notes.length > 0 && <div class="sub">{notes.join(' · ')}</div>}
    </>
  );
}

/** Days since the first newer version, or a text for devices without one. */
export function behindText({ t }: I18n, rating: AppleRating | undefined): string {
  if (!rating) return '–';
  if (rating.behindDays !== null) return t('apple.days', { count: rating.behindDays });
  return rating.behind === 'none' ? '–' : t('value.unknown');
}

export const latestVersionText = (rating: AppleRating | undefined): string => (rating && latestFor(rating)?.version) ?? '–';

/** Explains what the rating does not say. */
export function VersionNote() {
  const { t } = useI18n();
  return (
    <p class="note">
      {t('apple.checkInNote')} {t('apple.securityNote')}
    </p>
  );
}

/** Tells that the release data is missing or old. */
export function AppleDataBanner({ apple }: { apple: AppleData }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { loading, data, reload } = apple;
  if (loading) return null;
  if (!data) {
    return (
      <div class="banner row" role="alert">
        <span>{t('apple.missing')}</span>
        <button type="button" class="btn" onClick={reload}>
          {t('action.retry')}
        </button>
      </div>
    );
  }
  if (!isOutdated(data, new Date())) return null;
  return (
    <div class="banner" role="status">
      {t('apple.outdated', { date: i18n.dateTime(data.generatedAt) })}
    </div>
  );
}

export function VersionDetails({ device, apple }: { device: PlatformDevice; apple: AppleData }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { rating } = device;
  if (!rating) {
    return (
      <>
        <h3>{t('field.versionStatus')}</h3>
        <p class="note">{t(apple.loading ? 'value.loading' : 'apple.missing')}</p>
      </>
    );
  }
  const release = (item: AppleRelease | null) => (item ? t('apple.release', { version: item.version, date: i18n.date(item.date) }) : '–');
  const { installed, installedDays } = rating;
  const facts: [string, ComponentChildren][] = [[t('field.versionStatus'), <StatusPill key="status" status={versionStatusOf(i18n, rating.status)} />]];
  if (rating.status !== 'notAssessable') {
    facts.push(
      [t('apple.installed'), installed ? `${release(installed)} · ${t('apple.age', { count: installedDays ?? 0 })}` : t('apple.notInData')],
      [t('apple.latestOfMajor'), release(rating.latestOfMajor)],
      [t('apple.latestForModel'), rating.modelKnown ? release(rating.latestForModel) : t('versionStatus.unknownModel')],
      [t('apple.latestOverall'), release(rating.latestOverall)],
      [t('apple.lastSecurity'), i18n.date(rating.lastSecurity)],
      [t('field.behind'), rating.behindSince ? `${behindText(i18n, rating)} · ${t('apple.since', { date: i18n.date(rating.behindSince) })}` : behindText(i18n, rating)],
    );
  }
  facts.push([t('apple.source'), <ExternalLink key="source" href={SECURITY_RELEASES}>{t('apple.sourceLink')}</ExternalLink>]);
  return (
    <>
      <h3>{t('field.versionStatus')}</h3>
      <Facts facts={facts} />
      <p class="reason">{i18n.text(rating.reason)}</p>
      {rating.notes.map((note) => (
        <p key={note[0]} class="note">
          {i18n.text(note)}
        </p>
      ))}
      {device.stale && <p class="note alarm">{device.lastSync ? t('apple.staleNote', { date: i18n.date(device.lastSync) }) : t('apple.neverNote')}</p>}
      <VersionNote />
    </>
  );
}
