// Texts and formats of one language. Components get the active instance from useI18n.
import { h, type ComponentChildren } from 'preact';
import { LANGUAGES, type Language } from './languages';
import type { Args, Message, MessageKey, MessageRef, Value } from './types';

/** Shown where a value is missing. */
const NONE = '–';
const PLACEHOLDER = /\{(\w+)\}/;
const MARKUP = /<(b|code)>(.*?)<\/\1>/;

const toDate = (value: string | Date | null): Date | null => {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};
/** "2026-06-09" is a calendar day. It must not shift to the day before in time zones west of UTC. */
const isDay = (value: string | null) => value?.length === 10;

export interface I18n {
  language: Language;
  /** Regional formats, for example "de-AT". */
  locale: string;
  t: <K extends MessageKey>(key: K, ...args: Args<K>) => string;
  /** Text of a message that the domain returned. */
  text: (message: MessageRef) => string;
  /** Like t, with <b> and <code> of the message as elements. Parameters can be elements as well. */
  rich: <K extends MessageKey>(key: K, ...args: Args<K, ComponentChildren>) => ComponentChildren;
  number: (value: number) => string;
  /** Separator that Excel expects in CSV files with this regional format. */
  listSeparator: ',' | ';';
  /** Share of a total with one decimal place at most. */
  share: (part: number, total: number) => string;
  /** Whole percent, for axes and bars. */
  percent: (ratio: number) => string;
  date: (value: string | null) => string;
  dateTime: (value: string | Date | null) => string;
  /** Month of a value such as "2026-06". */
  month: (value: string | null) => string;
  /** Day and month without the year. */
  shortDay: (value: string) => string;
  /** "3 days ago", counted by calendar day. */
  daysAgo: (days: number | null) => string;
  /** Time since a moment, or "never". */
  relative: (value: string | Date | null, now?: number) => string;
  /** Order of names and versions. */
  compare: (a: string, b: string) => number;
}

export function createI18n(language: Language, locale: string = LANGUAGES[language].locale): I18n {
  const { messages } = LANGUAGES[language];
  // The dictionary decides about plurals, the region only about formats.
  const plural = new Intl.PluralRules(language);
  const numbers = new Intl.NumberFormat(locale);
  const shares = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const percents = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const days = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const dateTimes = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const months = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const shortDays = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const relatives = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });

  const pattern = (key: MessageKey, params: Record<string, unknown>): string => {
    const message: Message = messages[key];
    return typeof message === 'string' ? message : (message[plural.select(params.count as number)] ?? message.other);
  };
  const format = (value: Value): string => (typeof value === 'number' ? numbers.format(value) : value instanceof Date ? days.format(value) : value);
  const text = (key: MessageKey, params: Record<string, Value> = {}): string =>
    pattern(key, params)
      .split(PLACEHOLDER)
      .map((part, index) => (index % 2 === 0 ? part : format(params[part] ?? '')))
      .join('');
  const insert = (template: string, params: Record<string, ComponentChildren>): ComponentChildren[] =>
    template.split(PLACEHOLDER).map((part, index) => {
      if (index % 2 === 0) return part;
      const value = params[part];
      return typeof value === 'number' ? numbers.format(value) : value;
    });
  const rich = (key: MessageKey, params: Record<string, ComponentChildren> = {}): ComponentChildren => {
    const parts = pattern(key, params).split(MARKUP);
    // Text before, tag and text inside alternate. Only the two tags of the pattern can occur.
    return parts.flatMap((part, index) => {
      if (index % 3 === 0) return insert(part, params);
      return index % 3 === 1 ? [h(part, null, insert(parts[index + 1] ?? '', params))] : [];
    });
  };

  return {
    language,
    locale,
    t: text,
    text: ([key, params]) => text(key, params),
    rich: rich as I18n['rich'],
    number: (value) => numbers.format(value),
    // Switzerland and Liechtenstein write a decimal point, but separate lists by semicolon.
    listSeparator: numbers.format(1.1).includes(',') || /-(CH|LI)\b/i.test(locale) ? ';' : ',',
    share: (part, total) => (total > 0 ? shares.format(part / total) : NONE),
    percent: (ratio) => percents.format(ratio),
    date: (value) => {
      const date = toDate(value);
      return date ? (isDay(value) ? days : dates).format(date) : NONE;
    },
    dateTime: (value) => {
      const date = toDate(value);
      return date ? dateTimes.format(date) : NONE;
    },
    month: (value) => {
      const date = toDate(value && `${value}-01T00:00:00Z`);
      return date ? months.format(date) : NONE;
    },
    shortDay: (value) => shortDays.format(new Date(value)),
    daysAgo: (count) => (count === null ? NONE : relatives.format(-count, 'day')),
    relative: (value, now = Date.now()) => {
      const date = toDate(value);
      if (!date) return text('value.neverSynced');
      const minutes = Math.max(0, Math.round((now - date.getTime()) / 60_000));
      if (minutes < 1) return text('value.justNow');
      if (minutes < 60) return relatives.format(-minutes, 'minute');
      if (minutes < 36 * 60) return relatives.format(-Math.round(minutes / 60), 'hour');
      return relatives.format(-Math.floor(minutes / 1440), 'day');
    },
    compare: (a, b) => collator.compare(a, b),
  };
}
