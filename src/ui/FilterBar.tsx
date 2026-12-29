import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FILTER_KEYS, isFiltered, noFilters, type FilterKey, type ViewState } from '../domain/view';
import { usePopup } from './components';
import { Icon } from './icons';
import { FILTER_LABELS, filterValueLabel, formatNumber } from './labels';

export type Update = (patch: Partial<ViewState>) => void;

const VISIBLE_OPTIONS = 200;
const SEARCH_FROM = 9;

/** Arrow keys move between the search box and the options. */
function moveFocus(event: KeyboardEvent) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const inputs = [...(event.currentTarget as HTMLElement).querySelectorAll('input')];
  const next = inputs[inputs.indexOf(event.target as HTMLInputElement) + step];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

/** Values of a filter with the number of devices. */
export type OptionsOf = (key: FilterKey) => [string, number][];

interface MultiSelectProps {
  name: FilterKey;
  optionsOf: OptionsOf;
  state: ViewState;
  update: Update;
  /** Shows the selection in the button and offers an entry for all values. */
  picker?: string;
}

function MultiSelect({ name, optionsOf, state, update, picker }: MultiSelectProps) {
  const { open, setOpen, root, button } = usePopup();
  const [search, setSearch] = useState('');
  const options = useMemo(() => (open ? optionsOf(name) : []), [open, optionsOf, name]);
  const selected = state[name];
  const label = FILTER_LABELS[name];
  const onChange = (values: string[]) => update({ [name]: values });
  const term = search.trim().toLowerCase();
  const matches = options.filter(([value]) => filterValueLabel(name, value).toLowerCase().includes(term));
  const [first = ''] = selected;
  return (
    <div class={picker ? 'select picker' : 'select'} ref={root}>
      <button ref={button} type="button" class="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {picker ? (
          <span class="row">
            <span class="muted small">{label}</span>
            <span class="value-label">{selected.length === 0 ? picker : selected.length === 1 ? filterValueLabel(name, first) : `${selected.length} ausgewählt`}</span>
          </span>
        ) : (
          <>
            {label}
            {selected.length > 0 && <span class="count-badge">{selected.length}</span>}
          </>
        )}
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div class="popover" role="group" aria-label={`${label} auswählen`} onKeyDown={moveFocus}>
          {options.length >= SEARCH_FROM && (
            <input type="search" aria-label={`${label} suchen`} placeholder={`${label} suchen`} value={search} onInput={(event) => setSearch(event.currentTarget.value)} />
          )}
          <div class="options">
            {picker && !term && (
              <label class="option strong">
                <input type="checkbox" checked={selected.length === 0} onChange={() => onChange([])} />
                <span>{picker}</span>
              </label>
            )}
            {matches.slice(0, VISIBLE_OPTIONS).map(([value, count]) => (
              <label key={value} class="option">
                <input type="checkbox" checked={selected.includes(value)} onChange={(event) => onChange(event.currentTarget.checked ? [...selected, value] : selected.filter((item) => item !== value))} />
                <span>{filterValueLabel(name, value)}</span>
                <small class="num">{formatNumber(count)}</small>
              </label>
            ))}
            {matches.length === 0 && <p class="empty">Keine Treffer</p>}
            {matches.length > VISIBLE_OPTIONS && <p class="note">Weitere Einträge über die Suche</p>}
          </div>
          <div class="foot">
            <span>{selected.length > 0 ? `${formatNumber(selected.length)} ausgewählt` : 'Keine Einschränkung'}</span>
            <span>
              {term !== '' && matches.length > 0 && (
                <button type="button" class="linkbtn" onClick={() => onChange([...new Set([...selected, ...matches.map(([value]) => value)])])}>
                  {formatNumber(matches.length)} Treffer auswählen
                </button>
              )}
              <button type="button" class="linkbtn" disabled={selected.length === 0} onClick={() => onChange([])}>
                Auswahl löschen
              </button>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

const DEBOUNCE_MS = 150;

function SearchBox({ value, update, results }: { value: string; update: Update; results: number }) {
  const [text, setText] = useState(value);
  const [help, setHelp] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Follows changes from outside, for example a removed chip.
  useEffect(() => {
    clearTimeout(timer.current);
    setText(value);
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    const focus = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && /^(input|select|textarea)$/i.test(event.target.tagName);
      const shortcut = (event.key === '/' && !typing) || (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey));
      if (!shortcut || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    document.addEventListener('keydown', focus);
    return () => document.removeEventListener('keydown', focus);
  }, []);

  const write = (next: string, delay: number) => {
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => update({ q: next }), delay);
  };
  return (
    <div class="search" ref={root} onFocusOut={(event) => !root.current?.contains(event.relatedTarget as Node | null) && setHelp(false)}>
      <Icon name="search" />
      <input
        ref={input}
        type="search"
        aria-label="Geräte durchsuchen"
        aria-describedby="search-help"
        placeholder="Gerät, Benutzer, Firma, Build, Seriennummer, KB …"
        value={text}
        onInput={(event) => write(event.currentTarget.value, DEBOUNCE_MS)}
        onFocus={() => setHelp(true)}
        onClick={() => setHelp(true)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') write(text, 0);
          if (event.key !== 'Escape') return;
          event.preventDefault();
          setHelp(false);
          if (text) write('', 0);
        }}
      />
      <span class="right">
        {text ? (
          <>
            <span class="small muted num">{formatNumber(results)}</span>
            <button
              type="button"
              class="clear"
              aria-label="Suche löschen"
              onClick={() => {
                write('', 0);
                input.current?.focus();
              }}
            >
              <Icon name="close" size={14} />
            </button>
          </>
        ) : (
          <kbd aria-hidden="true">/</kbd>
        )}
      </span>
      <div id="search-help" class={help && !text ? 'popover search-help' : 'sr-only'}>
        Alle Wörter müssen vorkommen, Groß- und Kleinschreibung ist egal.
        <ul>
          <li>
            <code>contoso 24h2</code> mehrere Wörter grenzen ein
          </li>
          <li>
            <code>benutzer:anna</code> <code>gerät:BER</code> <code>firma:retail</code> <code>build:26100.7</code> <code>sn:5CG</code> <code>kb:5143</code> <code>modell:book</code> sucht in einem Feld
          </li>
          <li>
            <code>"Contoso Retail"</code> genaue Wortfolge, <code>-win10</code> schließt aus
          </li>
        </ul>
      </div>
    </div>
  );
}

function ShareButton() {
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(''), 2500);
    return () => clearTimeout(timer);
  }, [message]);
  return (
    <button
      type="button"
      class="btn"
      title="Link zu dieser Ansicht kopieren, mit Filtern, Suche und Sortierung"
      onClick={() => {
        // Without clipboard access the address bar still holds the same link.
        void Promise.resolve()
          .then(() => navigator.clipboard.writeText(window.location.href))
          .then(
            () => setMessage('Link kopiert'),
            () => setMessage('Bitte Adresse kopieren'),
          );
      }}
    >
      <Icon name="link" /> <span role="status">{message || 'Ansicht teilen'}</span>
    </button>
  );
}

export type ExportFormat = 'xlsx' | 'csv-semicolon' | 'csv-comma';
const EXPORT_OPTIONS: [ExportFormat, string, string][] = [
  ['xlsx', 'Excel (.xlsx)', 'Gefiltert und sortiert, mit einem Blatt zu den Filtern'],
  ['csv-semicolon', 'CSV (Semikolon)', 'Für Excel mit deutschen Ländereinstellungen'],
  ['csv-comma', 'CSV (Komma)', 'UTF-8, für andere Programme'],
];

function ExportMenu({ count, onExport }: { count: number; onExport: (format: ExportFormat) => void }) {
  const { open, setOpen, root, button } = usePopup();
  return (
    <div class="select" ref={root}>
      <button ref={button} type="button" class="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="download" /> Exportieren
      </button>
      {open && (
        <div class="popover menu end" role="group" aria-label="Exportformat">
          <p>Aktuelle Auswahl: {formatNumber(count)} Geräte</p>
          {EXPORT_OPTIONS.map(([format, label, hint]) => (
            <button
              key={format}
              type="button"
              disabled={count === 0}
              onClick={() => {
                setOpen(false);
                button.current?.focus();
                onExport(format);
              }}
            >
              {label}
              <small>{hint}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const Chip = ({ label, value, onRemove }: { label: string; value?: string; onRemove: () => void }) => (
  <li class="chip">
    {value === undefined ? <b>{label}</b> : <span class="muted">{label}</span>}
    {value !== undefined && <b>{value}</b>}
    <button type="button" class="clear" aria-label={`Filter ${label}${value === undefined ? '' : ` ${value}`} entfernen`} onClick={onRemove}>
      <Icon name="close" size={12} />
    </button>
  </li>
);

function Chips({ state, update }: { state: ViewState; update: Update }) {
  const chips: ComponentChildren[] = FILTER_KEYS.flatMap((key) =>
    state[key].map((value) => (
      <Chip key={`${key}:${value}`} label={FILTER_LABELS[key]} value={filterValueLabel(key, value)} onRemove={() => update({ [key]: state[key].filter((item) => item !== value) })} />
    )),
  );
  if (state.q.trim()) chips.push(<Chip key="q" label="Suche" value={state.q} onRemove={() => update({ q: '' })} />);
  if (state.sync !== 'any') {
    chips.push(<Chip key="sync" label={state.sync === 'stale' ? 'Ohne aktuelle Synchronisierung' : 'Synchronisiert aktuell'} onRemove={() => update({ sync: 'any' })} />);
  }
  if (state.unsupported) chips.push(<Chip key="unsupported" label="Nicht unterstützte Version" onRemove={() => update({ unsupported: false })} />);
  return (
    <ul class="chips" aria-label="Aktive Filter">
      {chips}
      <li>
        <button
          type="button"
          class="linkbtn"
          onClick={() => update(noFilters())}
        >
          Filter zurücksetzen
        </button>
      </li>
    </ul>
  );
}

interface FilterBarProps {
  /** Filters behind the button "Weitere Filter". */
  more: readonly FilterKey[];
  optionsOf: OptionsOf;
  state: ViewState;
  update: Update;
  results: number;
  onExport: (format: ExportFormat) => void;
}

export function FilterBar({ more, optionsOf, state, update, results, onExport }: FilterBarProps) {
  const [open, setOpen] = useState(false);
  const active = more.reduce((sum, key) => sum + state[key].length, 0);
  return (
    <div class="filterbar" role="search" aria-label="Filter und Suche">
      <MultiSelect name="company" optionsOf={optionsOf} state={state} update={update} picker="Alle Firmen" />
      <SearchBox value={state.q} update={update} results={results} />
      <button type="button" class="btn" aria-expanded={open} aria-controls="more-filters" onClick={() => setOpen(!open)}>
        <Icon name="filter" /> Weitere Filter
        {active > 0 && <span class="count-badge">{active}</span>}
      </button>
      <ShareButton />
      <ExportMenu count={results} onExport={onExport} />
      <div id="more-filters" class="more" hidden={!open}>
        {more.map((key) => (
          <MultiSelect key={key} name={key} optionsOf={optionsOf} state={state} update={update} />
        ))}
      </div>
      {isFiltered(state) && <Chips state={state} update={update} />}
    </div>
  );
}
