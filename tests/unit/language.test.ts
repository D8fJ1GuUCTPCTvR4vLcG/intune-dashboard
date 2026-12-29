import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserLanguages, detectLanguage, localeFor, readChoice, storeChoice } from '../../src/i18n/detect';

function stubStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  return values;
}
const blocked = () => {
  throw new DOMException('blocked', 'SecurityError');
};

afterEach(() => vi.unstubAllGlobals());

describe('language of the browser', () => {
  it.each([
    [['de-DE'], 'de', 'de-DE'],
    [['de-AT', 'en'], 'de', 'de-AT'],
    [['de-CH'], 'de', 'de-CH'],
    [['de_DE'], 'de', 'de-DE'],
    [['DE'], 'de', 'DE'],
    [['en-GB', 'de'], 'en', 'en-GB'],
    [['fr', 'de'], 'de', 'de'],
    [['fr-FR'], 'en', 'en-US'],
    [['den', 'deu'], 'en', 'en-US'],
    [[], 'en', 'en-US'],
    [[''], 'en', 'en-US'],
  ])('%j becomes %s with the format %s', (tags, language, locale) => {
    expect(detectLanguage(tags)).toBe(language);
    expect(localeFor(detectLanguage(tags), tags)).toBe(locale);
  });

  it('uses a fitting regional format for a language that the user chose', () => {
    expect(localeFor('en', ['de-DE', 'en-GB'])).toBe('en-GB');
    expect(localeFor('en', ['de-DE'])).toBe('en-US');
    expect(localeFor('de', ['de-!', 'de-AT'])).toBe('de-AT');
  });

  it('falls back to the single language of the browser', () => {
    vi.stubGlobal('navigator', { languages: [], language: 'de-DE' });
    expect(browserLanguages()).toEqual(['de-DE']);
  });
});

describe('choice of the user', () => {
  it('is stored, and "automatic" removes it', () => {
    const values = stubStorage();
    expect(readChoice()).toBe('auto');
    storeChoice('de');
    expect([readChoice(), [...values]]).toEqual(['de', [['wd.language', 'de']]]);
    storeChoice('auto');
    expect([readChoice(), values.size]).toEqual(['auto', 0]);
  });

  it.each(['fr', 'auto', '', 'DE', 'constructor'])('ignores the stored value "%s"', (value) => {
    stubStorage({ 'wd.language': value });
    expect(readChoice()).toBe('auto');
  });

  it('works without access to the storage', () => {
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(readChoice()).toBe('auto');
    expect(() => storeChoice('en')).not.toThrow();
    expect(() => storeChoice('auto')).not.toThrow();
  });
});
