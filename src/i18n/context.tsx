import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import { createI18n } from './i18n';

const I18nContext = createContext(createI18n('de'));

/** Texts and formats of the active language. */
export const useI18n = () => useContext(I18nContext);
