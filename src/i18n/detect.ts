// Which language to show: the choice of the user, then the languages of the browser, then English.
import { LANGUAGE_KEYS, LANGUAGES, type Language } from './languages';

export type LanguageChoice = Language | 'auto';

const STORAGE_KEY = 'wd.language';
const FALLBACK: Language = 'en';

/** Only the first part counts: "de-AT" is German. */
const languageOf = (tag: string): Language | undefined => {
  const primary = tag.toLowerCase().split(/[-_]/)[0];
  return LANGUAGE_KEYS.find((language) => language === primary);
};

export const browserLanguages = (): readonly string[] => (navigator.languages.length > 0 ? navigator.languages : [navigator.language]);

export function detectLanguage(tags: readonly string[]): Language {
  for (const tag of tags) {
    const language = languageOf(tag);
    if (language) return language;
  }
  return FALLBACK;
}

function isValid(tag: string): boolean {
  try {
    return Intl.NumberFormat.supportedLocalesOf(tag).length > 0;
  } catch {
    return false;
  }
}

/** Regional format of the browser for this language, for example "en-GB". */
export const localeFor = (language: Language, tags: readonly string[]): string => tags.find((tag) => languageOf(tag) === language && isValid(tag)) ?? LANGUAGES[language].locale;

export function readChoice(): LanguageChoice {
  try {
    return LANGUAGE_KEYS.find((language) => language === localStorage.getItem(STORAGE_KEY)) ?? 'auto';
  } catch {
    return 'auto';
  }
}

export function storeChoice(choice: LanguageChoice): void {
  try {
    if (choice === 'auto') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // The choice then only lasts for this visit.
  }
}
