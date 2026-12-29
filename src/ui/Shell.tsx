import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Icon } from './icons';

const THEMES = ['auto', 'light', 'dark'] as const;
type Theme = (typeof THEMES)[number];
const THEME_KEY = 'wd.theme';
const THEME_LABELS: Record<Theme, string> = { auto: 'System', light: 'Hell', dark: 'Dunkel' };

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
    <button type="button" class="btn icon" aria-label={`Design: ${THEME_LABELS[theme]}`} title={`Design: ${THEME_LABELS[theme]} (weiter zu ${THEME_LABELS[next]})`} onClick={choose}>
      <Icon name={theme} />
    </button>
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
    <span>Version {__APP_VERSION__}</span>
  </footer>
);
