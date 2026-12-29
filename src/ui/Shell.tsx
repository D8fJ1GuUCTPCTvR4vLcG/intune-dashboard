import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';

const THEMES = ['auto', 'light', 'dark'] as const;
type Theme = (typeof THEMES)[number];
const THEME_KEY = 'wd.theme';
const THEME_LABELS: Record<Theme, string> = { auto: 'Automatisch', light: 'Hell', dark: 'Dunkel' };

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
  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // The choice then only lasts for this visit.
    }
  }, [theme]);
  return (
    <button type="button" onClick={() => setTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length] ?? 'auto')}>
      Design: {THEME_LABELS[theme]}
    </button>
  );
}

export const Footer = ({ children }: { children?: ComponentChildren }) => (
  <footer>
    {children}
    <span>Version {__APP_VERSION__}</span>
  </footer>
);
