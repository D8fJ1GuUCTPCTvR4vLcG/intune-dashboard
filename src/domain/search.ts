// Search syntax: words are combined with AND, "exact phrase", field:value and -exclude.
import { inEveryLanguage } from '../i18n/languages';
import { versionName } from './patch';
import { UNKNOWN, type Device } from './types';

/** Finds devices with a missing value. The words of all languages always work, so that a shared search keeps its result. */
const UNKNOWN_WORDS = inEveryLanguage('value.unknown').join(' ').toLowerCase();
export const known = (value: string) => value || UNKNOWN_WORDS;

const FIELDS = {
  name: (d: Device) => known(d.name),
  user: (d: Device) => `${d.user} ${d.upn}`,
  company: (d: Device) => known(d.company),
  // The short form makes searches such as "-win10" work.
  build: (d: Device) => `${d.build === UNKNOWN ? '' : `10.0.${d.build}`} ${versionName(d.featureVersion) ?? `${d.osFamily} ${UNKNOWN_WORDS}`} ${d.osFamily.replace('Windows ', 'win')}`,
  serial: (d: Device) => d.serialNumber,
  kb: (d: Device) => d.kb ?? '',
  model: (d: Device) => `${known(d.manufacturer)} ${known(d.model)}`,
} as const;

/** Fields of devices with another operating system. They exist in addition to those of Windows devices. */
export type PlatformField = 'managed' | 'ownership' | 'compliance' | 'product';
export type SearchField = keyof typeof FIELDS | PlatformField;
/** Words without a field do not search here, because "int" would find every device that Intune manages. */
const ONLY_BY_NAME: ReadonlySet<SearchField> = new Set<PlatformField>(['managed', 'ownership', 'compliance']);

export interface SearchTerm {
  value: string;
  field: SearchField | null;
  negate: boolean;
}

function parseTerms(query: string, aliases: ReadonlyMap<string, SearchField>): SearchTerm[] {
  const terms: SearchTerm[] = [];
  for (const match of query.matchAll(/(-?)(?:([\p{L}\d_]+):)?(?:"([^"]*)"?|(\S+))/gu)) {
    const qualifier = match[2]?.toLowerCase();
    const text = (match[3] ?? match[4] ?? '').toLowerCase();
    const field = (qualifier && aliases.get(qualifier)) ?? null;
    // Text with a colon that is no known field, such as "10:30", is searched as it is.
    const value = qualifier && !field ? `${qualifier}:${text}` : text;
    if (value) terms.push({ value, field: field || null, negate: match[1] === '-' });
  }
  return terms;
}

/** The same syntax for lists without named fields. */
export const parseWords = (query: string): SearchTerm[] => parseTerms(query, new Map());

/** Whether the terms occur in any of the texts. */
export function matchesWords(texts: readonly string[], terms: readonly SearchTerm[]): boolean {
  if (terms.length === 0) return true;
  const text = texts.join('\n').toLowerCase();
  return terms.every(({ value, negate }) => text.includes(value) !== negate);
}

/** Search in items with named fields. The text of an item is only put together once. */
export function createSearch<T extends object>(fields: Partial<Record<SearchField, (item: T) => string>>) {
  const names = Object.keys(fields) as SearchField[];
  const general = names.filter((name) => !ONLY_BY_NAME.has(name));
  // Names before the colon. Those of all languages are accepted, whatever language is active.
  const aliases = new Map(names.flatMap((field) => inEveryLanguage(`searchField.${field}`).flatMap((words) => words.split(' ').map((word) => [word, field] as const))));
  const cache = new WeakMap<T, Map<SearchField, string>>();
  const textOf = (item: T) => {
    let text = cache.get(item);
    if (!text) {
      text = new Map(names.map((name) => [name, fields[name]?.(item).toLowerCase() ?? '']));
      cache.set(item, text);
    }
    return text;
  };
  return {
    parse: (query: string): SearchTerm[] => parseTerms(query, aliases),
    matches: (item: T, terms: readonly SearchTerm[]): boolean => {
      if (terms.length === 0) return true;
      const text = textOf(item);
      return terms.every(({ value, field, negate }) => (field ? !!text.get(field)?.includes(value) : general.some((name) => text.get(name)?.includes(value))) !== negate);
    },
  };
}

/** Search in Windows devices. */
export const { parse: parseSearch, matches: matchesSearch } = createSearch<Device>(FIELDS);

export interface TextSegment {
  text: string;
  match: boolean;
}

/** Splits a text into matching and other parts. A term with a field only marks its own field. */
export function highlight(text: string, terms: readonly SearchTerm[], field: SearchField): TextSegment[] {
  const needles = terms.filter((term) => !term.negate && (term.field ? term.field === field : !ONLY_BY_NAME.has(field))).map((term) => term.value);
  const lower = text.toLowerCase();
  // Lower case can change the length of a few characters, so positions would no longer fit.
  if (needles.length === 0 || lower.length !== text.length) return [{ text, match: false }];
  const marks = new Array<boolean>(text.length).fill(false);
  for (const needle of needles) {
    for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, at + needle.length)) marks.fill(true, at, at + needle.length);
  }
  const parts: TextSegment[] = [];
  marks.forEach((match, index) => {
    const last = parts.at(-1);
    if (last?.match === match) last.text += text.charAt(index);
    else parts.push({ text: text.charAt(index), match });
  });
  return parts;
}
