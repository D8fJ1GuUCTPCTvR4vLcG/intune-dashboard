// Search syntax: words are combined with AND, "exact phrase", field:value and -exclude.
import { inEveryLanguage } from '../i18n/languages';
import { versionName } from './patch';
import { UNKNOWN, type Device } from './types';

/** Finds devices with a missing value. The words of all languages always work, so that a shared search keeps its result. */
const UNKNOWN_WORDS = inEveryLanguage('value.unknown').join(' ').toLowerCase();
const known = (value: string) => value || UNKNOWN_WORDS;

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

export type SearchField = keyof typeof FIELDS;
const FIELD_NAMES = Object.keys(FIELDS) as SearchField[];

/** Names before the colon. Those of all languages are accepted, whatever language is active. */
const ALIASES = new Map<string, SearchField>(
  FIELD_NAMES.flatMap((field) => inEveryLanguage(`searchField.${field}`).flatMap((names) => names.split(' ').map((name) => [name, field] as const))),
);

export interface SearchTerm {
  value: string;
  field: SearchField | null;
  negate: boolean;
}

export function parseSearch(query: string, aliases: ReadonlyMap<string, SearchField> = ALIASES): SearchTerm[] {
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
export const parseWords = (query: string): SearchTerm[] => parseSearch(query, new Map());

/** Whether the terms occur in any of the texts. */
export function matchesWords(texts: readonly string[], terms: readonly SearchTerm[]): boolean {
  if (terms.length === 0) return true;
  const text = texts.join('\n').toLowerCase();
  return terms.every(({ value, negate }) => text.includes(value) !== negate);
}

const cache = new WeakMap<Device, Record<SearchField, string>>();

function searchText(device: Device): Record<SearchField, string> {
  let text = cache.get(device);
  if (!text) {
    text = Object.fromEntries(FIELD_NAMES.map((field) => [field, FIELDS[field](device).toLowerCase()])) as Record<SearchField, string>;
    cache.set(device, text);
  }
  return text;
}

export function matchesSearch(device: Device, terms: readonly SearchTerm[]): boolean {
  if (terms.length === 0) return true;
  const text = searchText(device);
  return terms.every(({ value, field, negate }) => (field ? text[field].includes(value) : FIELD_NAMES.some((name) => text[name].includes(value))) !== negate);
}

export interface TextSegment {
  text: string;
  match: boolean;
}

/** Splits a text into matching and other parts. A term with a field only marks its own field. */
export function highlight(text: string, terms: readonly SearchTerm[], field: SearchField): TextSegment[] {
  const needles = terms.filter((term) => !term.negate && (!term.field || term.field === field)).map((term) => term.value);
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
