import { de } from './de';
import { en } from './en';
import type { Message, MessageKey, PlainKey } from './types';

interface LanguageDefinition {
  /** Name in the language itself. */
  name: string;
  /** Regional format if the browser does not name one for this language. */
  locale: string;
  messages: Readonly<Record<MessageKey, Message>>;
}

const define = <const L extends Record<string, LanguageDefinition>>(languages: L) => languages;

/** All supported languages. A new one needs a dictionary and an entry here. */
export const LANGUAGES = define({
  de: { name: 'Deutsch', locale: 'de-DE', messages: de },
  en: { name: 'English', locale: 'en-US', messages: en },
});

export type Language = keyof typeof LANGUAGES;
export const LANGUAGE_KEYS = Object.keys(LANGUAGES) as Language[];

/** The same text in every language, for input that must work whatever language is active. */
export const inEveryLanguage = (key: PlainKey): string[] => LANGUAGE_KEYS.map((language) => LANGUAGES[language].messages[key] as string);
