import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { emptyFilters, FILTER_KEYS, filterOptions, isFiltered, type FilterKey, type Filters } from '../domain/filters';
import type { Device } from '../domain/types';
import { FILTER_LABELS, formatNumber } from './labels';

const VISIBLE_OPTIONS = 200;
const SEARCH_FROM = 9;

function MultiSelect({ name, options, selected, onChange }: { name: FilterKey; options: [string, number][]; selected: string[]; onChange: (values: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
    };
  }, [open]);

  const term = search.trim().toLowerCase();
  const matches = options.filter(([value]) => value.toLowerCase().includes(term));
  const label = FILTER_LABELS[name];
  return (
    <div
      class="select"
      ref={root}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button ref={button} type="button" aria-expanded={open} class={selected.length > 0 ? 'active' : ''} onClick={() => setOpen(!open)}>
        {label}
        {selected.length > 0 && <span class="count">{selected.length}</span>}
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <fieldset class="popover">
          <legend>{label}</legend>
          {options.length >= SEARCH_FROM && (
            <input type="search" aria-label={`${label} suchen`} placeholder="Suchen" value={search} onInput={(event) => setSearch(event.currentTarget.value)} />
          )}
          <div class="options">
            {matches.slice(0, VISIBLE_OPTIONS).map(([value, count]) => (
              <label key={value}>
                <input
                  type="checkbox"
                  checked={selected.includes(value)}
                  onChange={(event) => onChange(event.currentTarget.checked ? [...selected, value] : selected.filter((item) => item !== value))}
                />
                <span>{value}</span>
                <small>{formatNumber(count)}</small>
              </label>
            ))}
            {matches.length === 0 && <p class="note">Keine Treffer</p>}
            {matches.length > VISIBLE_OPTIONS && <p class="note">Weitere Einträge über die Suche</p>}
          </div>
        </fieldset>
      )}
    </div>
  );
}

export function FilterBar({ devices, filters, shown, onChange }: { devices: Device[]; filters: Filters; shown: number; onChange: (filters: Filters) => void }) {
  const options = useMemo(() => FILTER_KEYS.map((key) => [key, filterOptions(devices, filters, key)] as const), [devices, filters]);
  return (
    <div class="filters" role="group" aria-label="Filter">
      {options.map(([key, values]) => (
        <MultiSelect key={key} name={key} options={values} selected={filters[key]} onChange={(selected) => onChange({ ...filters, [key]: selected })} />
      ))}
      <button type="button" disabled={!isFiltered(filters)} onClick={() => onChange(emptyFilters())}>
        Filter zurücksetzen
      </button>
      <span class="note" role="status">
        {formatNumber(shown)} von {formatNumber(devices.length)} Geräten
      </span>
      {isFiltered(filters) && (
        <ul class="chips" aria-label="Aktive Filter">
          {FILTER_KEYS.flatMap((key) =>
            filters[key].map((value) => (
              <li key={`${key}:${value}`}>
                <button type="button" aria-label={`Filter ${FILTER_LABELS[key]} ${value} entfernen`} onClick={() => onChange({ ...filters, [key]: filters[key].filter((item) => item !== value) })}>
                  {FILTER_LABELS[key]}: {value} <span aria-hidden="true">×</span>
                </button>
              </li>
            )),
          )}
        </ul>
      )}
    </div>
  );
}
