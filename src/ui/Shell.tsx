import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { useI18n, useLanguageChoice } from '../i18n/context';
import type { LanguageChoice } from '../i18n/detect';
import { LANGUAGE_KEYS, LANGUAGES } from '../i18n/languages';
import { usePopup } from './components';
import { Icon } from './icons';

const THEMES = ['auto', 'light', 'dark'] as const;
type Theme = (typeof THEMES)[number];
const THEME_KEY = 'wd.theme';

function readTheme(): Theme {
  try {
    return THEMES.find((theme) => theme === localStorage.getItem(THEME_KEY)) ?? 'auto';
  } catch {
    return 'auto';
  }
}

export function applyTheme(theme: Theme = readTheme()): void {
  document.documentElement.dataset.theme = theme;
}

export function ThemeButton() {
  const { t } = useI18n();
  const [theme, setTheme] = useState(readTheme);
  const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length] ?? 'auto';
  const choose = () => {
    setTheme(next);
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // The choice then only lasts for this visit.
    }
  };
  return (
    <button type="button" class="btn icon" aria-label={t('theme.current', { theme: t(`theme.${theme}`) })} title={t('theme.switch', { theme: t(`theme.${theme}`), next: t(`theme.${next}`) })} onClick={choose}>
      <Icon name={theme} />
    </button>
  );
}

const CHOICES: LanguageChoice[] = ['auto', ...LANGUAGE_KEYS];

export function LanguageMenu() {
  const { t } = useI18n();
  const [choice, choose] = useLanguageChoice();
  const { open, setOpen, root, button } = usePopup();
  const name = (item: LanguageChoice) => (item === 'auto' ? t('language.auto') : LANGUAGES[item].name);
  const label = t('language.current', { language: name(choice) });
  return (
    <div class="select" ref={root}>
      <button ref={button} type="button" class="btn icon" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="globe" />
      </button>
      {open && (
        <div class="popover menu languages end" role="group" aria-label={t('language.choose')}>
          {CHOICES.map((item) => (
            <button
              key={item}
              type="button"
              lang={item === 'auto' ? undefined : item}
              aria-pressed={item === choice}
              onClick={() => {
                choose(item);
                setOpen(false);
                button.current?.focus();
              }}
            >
              {name(item)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const Logo = () => (
  <svg class="logo" viewBox="0 0 32 32" aria-hidden="true">
    <rect class="tile-1" x="2" y="2" width="13" height="13" rx="2" />
    <rect class="tile-1" x="17" y="2" width="13" height="13" rx="2" />
    <rect class="tile-1" x="2" y="17" width="13" height="13" rx="2" />
    <rect class="tile-2" x="17" y="17" width="13" height="13" rx="2" />
  </svg>
);

export const Footer = ({ children }: { children?: ComponentChildren }) => (
  <footer class="footer">
    {children}
    <span>{useI18n().t('app.version', { version: __APP_VERSION__ })}</span>
  </footer>
);
