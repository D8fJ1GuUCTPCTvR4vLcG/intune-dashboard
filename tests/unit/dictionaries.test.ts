import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../../src/i18n/i18n';
import { LANGUAGE_KEYS, LANGUAGES } from '../../src/i18n/languages';
import type { Message, MessageKey } from '../../src/i18n/types';

const KEYS = Object.keys(LANGUAGES.de.messages) as MessageKey[];
const forms = (message: Message): string[] => (typeof message === 'string' ? [message] : Object.values(message));
const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? '').sort();
const markup = (text: string) => (text.match(/<\/?\w+>/g) ?? []).sort();

describe.each(LANGUAGE_KEYS)('dictionary %s', (language) => {
  const messages: Readonly<Record<string, Message>> = LANGUAGES[language].messages;

  it('has the same keys, parameters and markup as the German one', () => {
    expect(Object.keys(messages)).toEqual(KEYS);
    for (const key of KEYS) {
      const [first = ''] = forms(LANGUAGES.de.messages[key]).slice(-1);
      for (const text of forms(messages[key] ?? '')) {
        expect({ key, names: [...new Set([...names(text), 'count'])].sort() }).toEqual({ key, names: [...new Set([...names(first), 'count'])].sort() });
        expect({ key, markup: markup(text) }).toEqual({ key, markup: markup(first) });
        expect({ key, text }).toEqual({ key, text: text.trim() });
        expect({ key, complete: text !== '' }).toEqual({ key, complete: true });
      }
    }
  });

  it('has every plural form that the language needs', () => {
    const categories = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
    for (const key of KEYS) {
      const message = messages[key];
      if (typeof message === 'object') expect({ key, forms: Object.keys(message).sort() }).toEqual({ key, forms: [...categories].sort() });
    }
  });
});

it('contains no German words in the English dictionary', () => {
  const german = Object.values(LANGUAGES.en.messages as Readonly<Record<string, Message>>).flatMap(forms).filter((text) => /[äöüß„]|\b(der|die|das|und|nicht|von|für|mit|ist|sind|werden|Sie)\b/i.test(text));
  expect(german).toEqual([]);
});

describe('source code', () => {
  /** Product names, queries, link attributes, messages for developers and the word that links of older versions contain. */
  const ALLOWED = new Set(['Intune Dashboard', 'Windows', "operatingSystem eq 'Windows'", "operatingSystem ne 'Windows'", 'createdDateTime ge', 'id in (', 'noopener noreferrer', 'BIOS data: HTTP', 'Release data: HTTP', 'Unbekannt']);
  /** The dictionaries themselves, names in the demo that stand for data from an API, tools for developers, and the XML of workbooks. */
  const IGNORED_FILES = /[\\/]i18n[\\/]|[\\/]demo[\\/]|[\\/]dev[\\/]|xlsx\.ts$/;
  const ATTRIBUTES = new Set(['title', 'aria-label', 'aria-valuetext', 'placeholder', 'alt', 'label', 'sub', 'foot', 'picker']);
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name)).map((name) => `src/${name}`);
  const parse = (file: string) => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const texts = new Set(LANGUAGE_KEYS.flatMap((language) => Object.values(LANGUAGES[language].messages as Readonly<Record<string, Message>>)).flatMap(forms));

  const inClass = (node: ts.Node): boolean => ts.isJsxAttribute(node) ? node.name.getText() === 'class' : !ts.isJsxElement(node) && !ts.isBlock(node) && !ts.isSourceFile(node) && inClass(node.parent);

  function visit(node: ts.Node, found: (node: ts.Node, text: string, visible: boolean) => void): void {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isJsxText(node)) found(node, node.text.trim(), true);
    else if (ts.isStringLiteralLike(node)) {
      const attribute = ts.isJsxAttribute(node.parent) ? node.parent.name.getText() : '';
      found(node, node.text.trim(), ATTRIBUTES.has(attribute));
    } else if (ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) found(node, node.text.trim(), false);
    ts.forEachChild(node, (child) => visit(child, found));
  }

  it('contains no visible text outside the dictionaries', () => {
    const hardcoded: string[] = [];
    for (const file of files.filter((name) => !IGNORED_FILES.test(name))) {
      const source = parse(file);
      visit(source, (node, text, visible) => {
        if (ALLOWED.has(text)) return;
        const sentence = (/\p{L}{2,}[,.:]?\s+\p{L}{2,}/u.test(text) && !inClass(node)) || /[äöüßÄÖÜ]/.test(text);
        if ((visible && /\p{L}{2,}/u.test(text)) || sentence || (/^\p{Lu}/u.test(text) && texts.has(text))) {
          hardcoded.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${text}`);
        }
      });
    }
    expect(hardcoded).toEqual([]);
  });

  it('uses every message', () => {
    const literals = new Set<string>();
    const patterns: RegExp[] = [];
    for (const file of files.filter((name) => !/i18n[\\/](de|en)\.ts$/.test(name))) {
      visit(parse(file), (node, text) => {
        literals.add(text);
        if (ts.isTemplateHead(node) && /^\w+\./.test(text) && ts.isTemplateExpression(node.parent)) {
          const parts = [text, ...node.parent.templateSpans.map((span) => span.literal.text)];
          patterns.push(new RegExp(`^${parts.map((part) => part.replaceAll('.', '\\.')).join('[\\w-]+')}$`));
        }
      });
    }
    expect(KEYS.filter((key) => !literals.has(key) && !patterns.some((pattern) => pattern.test(key)))).toEqual([]);
  });

  it('formats nothing with a fixed locale', () => {
    const fixed = files.filter((name) => !name.includes('i18n')).filter((name) => /new Intl\.|toLocale(Date|Time)?String|localeCompare\([^)]*,/.test(readFileSync(name, 'utf8')));
    expect(fixed).toEqual([]);
  });
});

it('formats the same values in German and English', () => {
  const german = createI18n('de', 'de-DE');
  const english = createI18n('en', 'en-US');
  const british = createI18n('en', 'en-GB');
  const noon = new Date(2026, 5, 9, 13, 5);
  expect([german, english, british].map((i18n) => i18n.date('2026-06-09'))).toEqual(['09.06.2026', 'Jun 9, 2026', '9 Jun 2026']);
  expect([german, english, british].map((i18n) => i18n.dateTime(noon).replaceAll('\u202f', ' '))).toEqual(['09.06.2026, 13:05', 'Jun 9, 2026, 1:05 PM', '9 Jun 2026, 13:05']);
  expect([german, english].map((i18n) => i18n.number(1234.5))).toEqual(['1.234,5', '1,234.5']);
  expect([german, english].map((i18n) => i18n.share(1, 3))).toEqual(['33,3\u00a0%', '33.3%']);
  expect([german, english].map((i18n) => i18n.month('2026-05'))).toEqual(['Mai 2026', 'May 2026']);
  expect([german, english].map((i18n) => i18n.daysAgo(0))).toEqual(['heute', 'today']);
  expect([german, english].map((i18n) => i18n.relative(null))).toEqual(['nie', 'never']);
  expect(english.t('devices.count', { count: 1 })).toBe('1 device');
  expect(english.t('devices.count', { count: 5000 })).toBe('5,000 devices');
});
