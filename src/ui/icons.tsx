import type { Tone } from './labels';

/** Every status has its own shape, so that it can be recognized without colour. */
export function StatusIcon({ tone }: { tone: Tone }) {
  const shape = {
    good: <circle class="shape" cx="8" cy="8" r="7" />,
    warning: <path class="shape" d="M8 1.5l7 12.5H1z" />,
    serious: <rect class="shape" x="1.5" y="1.5" width="13" height="13" rx="3" />,
    critical: <path class="shape" d="M5.2 1h5.6L15 5.2v5.6L10.8 15H5.2L1 10.8V5.2z" />,
    neutral: <circle class="shape" cx="8" cy="8" r="7" />,
    info: <circle class="shape" cx="8" cy="8" r="7" />,
  }[tone];
  const glyph = {
    good: 'M4.8 8.2l2.1 2.1 4.3-4.5',
    warning: 'M8 6v3.6',
    serious: 'M8 4.5v4.3',
    critical: 'M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8',
    neutral: 'M6.2 6.2a1.9 1.9 0 113 1.5c-.8.5-1.2.9-1.2 1.7',
    info: 'M8 7.4v4',
  }[tone];
  const point = { good: null, warning: 11.8, serious: 11.4, critical: null, neutral: 11.8, info: 4.8 }[tone];
  return (
    <svg class={`status-icon ${tone}`} viewBox="0 0 16 16" aria-hidden="true">
      {shape}
      <path class="glyph" d={glyph} />
      {point !== null && <circle class="point" cx="8" cy={point} r="0.95" />}
    </svg>
  );
}

const PATHS = {
  search: 'M18 11a7 7 0 11-14 0 7 7 0 0114 0zM20 20l-3.5-3.5',
  refresh: 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  light: 'M16 12a4 4 0 11-8 0 4 4 0 018 0zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  dark: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
  auto: 'M5 4h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2zM8 20h8M12 16v4',
  globe: 'M21 12a9 9 0 11-18 0 9 9 0 0118 0zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9s1.3-6.4 3.8-9z',
  close: 'M6 6l12 12M18 6L6 18',
  chevron: 'M6 9l6 6 6-6',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5',
  filter: 'M3 5h18l-7 8v6l-4-2v-4z',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5',
} as const;

export const Icon = ({ name, size = 16 }: { name: keyof typeof PATHS; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);
