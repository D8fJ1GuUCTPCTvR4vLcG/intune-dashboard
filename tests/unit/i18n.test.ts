import { describe, expect, it } from 'vitest';
import { de } from '../../src/i18n/de';
import { createI18n } from '../../src/i18n/i18n';
import { translation } from '../../src/i18n/types';

const german = createI18n('de', 'de-DE');

describe('messages', () => {
  it('inserts parameters, formats numbers and days, and follows the plural rules', () => {
    expect(german.t('devices.count', { count: 1 })).toBe('1 Gerät');
    expect(german.t('devices.count', { count: 0 })).toBe('0 Geräte');
    expect(german.t('devices.count', { count: 5000 })).toBe('5.000 Geräte');
    expect(german.text(['patchNote.newerUpdate', { kb: 'KB1', date: new Date('2026-06-09'), revision: '4652' }])).toBe('Aktueller Monat, aber KB1 vom 09.06.2026 (Revision 4652) ist neuer.');
  });

  it('turns markup of the message into elements, but never markup of a parameter', () => {
    const parts = german.rich('catalog.about', { date: '<b>x</b>', month: '<img>' }) as (string | { type: string; props: { children: unknown } })[];
    expect(parts.filter((part) => typeof part === 'object').map(({ type, props }) => [type, props.children])).toEqual([['b', ['', '<img>', '']]]);
    expect(parts.filter((part) => typeof part === 'string').join('')).toContain('Stand <b>x</b>.');
  });

  // The type check fails if one of these mistakes is accepted.
  it('rejects wrong keys and parameters at build time', () => {
    const { 'app.skip': skip, ...incomplete } = de;
    // @ts-expect-error -- missing key
    translation(incomplete);
    // @ts-expect-error -- unknown key
    translation({ ...de, 'app.unknown': 'x' });
    // @ts-expect-error -- missing parameter
    translation({ ...de, 'devices.count': 'devices' });
    // @ts-expect-error -- misspelled parameter
    translation({ ...de, 'app.version': 'Version {versoin}' });
    // @ts-expect-error -- the call needs a parameter
    german.t('devices.count');
    expect(translation(de)['app.skip']).toBe(skip);
  });
});

describe('formats', () => {
  it('keeps calendar days in every time zone and marks missing values', () => {
    expect(german.date('2026-06-09')).toBe('09.06.2026');
    expect([german.date(null), german.dateTime('invalid'), german.month(null), german.daysAgo(null), german.share(1, 0)]).toEqual(['–', '–', '–', '–', '–']);
    expect(german.share(1, 3)).toBe('33,3\u00a0%');
  });

  it.each([
    ['de', 'de-DE', ';'],
    ['de', 'de-CH', ';'],
    ['en', 'en-US', ','],
    ['en', 'en-GB', ','],
    ['en', 'en-CH', ';'],
  ] as const)('knows the list separator of %s with %s', (language, locale, separator) => {
    expect(createI18n(language, locale).listSeparator).toBe(separator);
  });

  it('describes the time since a moment', () => {
    const now = Date.parse('2026-06-30T12:00:00Z');
    const ago = (minutes: number) => german.relative(new Date(now - minutes * 60_000), now);
    expect([0, 5, 60 * 5, 60 * 24 * 3].map(ago)).toEqual(['gerade eben', 'vor 5 Minuten', 'vor 5 Stunden', 'vor 3 Tagen']);
    expect(german.relative(null)).toBe('nie');
  });
});
