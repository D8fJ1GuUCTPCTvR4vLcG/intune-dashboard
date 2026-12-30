import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { APP_KEYS, DEVICE_KEYS, isFiltered, noAppFilters, noDeviceFilters, type FilterKey, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import type { I18n } from '../i18n/i18n';
import { usePopup } from './components';
import { Icon } from './icons';
import { FILTER_LABELS, filterValueLabel } from './labels';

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

/** Values of a filter with the number of devices or apps. */
export type OptionsOf = (key: FilterKey) => [string, number][];

interface MultiSelectProps {
  name: FilterKey;
  optionsOf: OptionsOf;
  state: ViewState;
  update: Update;
  /** Shows the selection in the button and offers an entry for all values. */
  picker?: string;
}

export function MultiSelect({ name, optionsOf, state, update, picker }: MultiSelectProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { open, setOpen, root, button } = usePopup();
  const [search, setSearch] = useState('');
  const options = useMemo(() => (open ? optionsOf(name) : []), [open, optionsOf, name]);
  const selected = state[name];
  const label = t(FILTER_LABELS[name]);
  const onChange = (values: string[]) => update({ [name]: values });
  const term = search.trim().toLowerCase();
  const matches = options.filter(([value]) => filterValueLabel(i18n, name, value).toLowerCase().includes(term));
  const [first = ''] = selected;
  return (
    <div class={picker ? 'select picker' : 'select'} ref={root}>
      <button ref={button} type="button" class="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {picker ? (
          <span class="row">
            <span class="muted small">{label}</span>
            <span class="value-label">{selected.length === 0 ? picker : selected.length === 1 ? filterValueLabel(i18n, name, first) : t('filter.selected', { number: selected.length })}</span>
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
        <div class="popover" role="group" aria-label={t('filter.choose', { field: label })} onKeyDown={moveFocus}>
          {options.length >= SEARCH_FROM && (
            <input type="search" aria-label={t('filter.search', { field: label })} placeholder={t('filter.search', { field: label })} value={search} onInput={(event) => setSearch(event.currentTarget.value)} />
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
                <span>{filterValueLabel(i18n, name, value)}</span>
                <small class="num">{i18n.number(count)}</small>
              </label>
            ))}
            {matches.length === 0 && <p class="empty">{t('filter.noHits')}</p>}
            {matches.length > VISIBLE_OPTIONS && <p class="note">{t('filter.moreHits')}</p>}
          </div>
          <div class="foot">
            <span>{selected.length > 0 ? t('filter.selected', { number: selected.length }) : t('filter.unrestricted')}</span>
            <span>
              {term !== '' && matches.length > 0 && (
                <button type="button" class="linkbtn" onClick={() => onChange([...new Set([...selected, ...matches.map(([value]) => value)])])}>
                  {t('filter.selectHits', { count: matches.length })}
                </button>
              )}
              <button type="button" class="linkbtn" disabled={selected.length === 0} onClick={() => onChange([])}>
                {t('filter.clear')}
              </button>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

const DEBOUNCE_MS = 150;

interface SearchBoxProps {
  value: string;
  results: number;
  label: string;
  placeholder: string;
  /** Examples of the search syntax. */
  help: ComponentChildren[];
  onSearch: (query: string) => void;
}

export function SearchBox({ value, results, label, placeholder, help: examples, onSearch }: SearchBoxProps) {
  const i18n = useI18n();
  const { t } = i18n;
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
    timer.current = setTimeout(() => onSearch(next), delay);
  };
  return (
    <div class="search" ref={root} onFocusOut={(event) => !root.current?.contains(event.relatedTarget as Node | null) && setHelp(false)}>
      <Icon name="search" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        aria-describedby="search-help"
        placeholder={placeholder}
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
            <span class="small muted num">{i18n.number(results)}</span>
            <button
              type="button"
              class="clear"
              aria-label={t('search.clear')}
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
        {t('search.help.intro')}
        <ul>
          {examples.map((example, index) => (
            <li key={index}>{example}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function ShareButton() {
  const { t } = useI18n();
  const [message, setMessage] = useState<'share.copied' | 'share.manual' | null>(null);
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(null), 2500);
    return () => clearTimeout(timer);
  }, [message]);
  return (
    <button
      type="button"
      class="btn"
      title={t('share.hint')}
      onClick={() => {
        // Without clipboard access the address bar still holds the same link.
        void Promise.resolve()
          .then(() => navigator.clipboard.writeText(window.location.href))
          .then(
            () => setMessage('share.copied'),
            () => setMessage('share.manual'),
          );
      }}
    >
      <Icon name="link" /> <span role="status">{t(message ?? 'share.label')}</span>
    </button>
  );
}

export type ExportFormat = 'xlsx' | 'csv-semicolon' | 'csv-comma';
/** The CSV variant that fits the regional format comes first. */
const exportFormats = ({ listSeparator }: I18n): ExportFormat[] => ['xlsx', ...(listSeparator === ';' ? (['csv-semicolon', 'csv-comma'] as const) : (['csv-comma', 'csv-semicolon'] as const))];

/** The text says what the file will contain. */
export function ExportMenu({ text, disabled, onExport }: { text: string; disabled: boolean; onExport: (format: ExportFormat) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { open, setOpen, root, button } = usePopup();
  return (
    <div class="select" ref={root}>
      <button ref={button} type="button" class="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="download" /> {t('exportMenu.button')}
      </button>
      {open && (
        <div class="popover menu end" role="group" aria-label={t('exportMenu.label')}>
          <p>{text}</p>
          {exportFormats(i18n).map((format) => (
            <button
              key={format}
              type="button"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                button.current?.focus();
                onExport(format);
              }}
            >
              {t(`exportMenu.${format}`)}
              <small>{t(`exportMenu.${format}.hint`)}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Chip({ label, value, onRemove }: { label: string; value?: string; onRemove: () => void }) {
  const { t } = useI18n();
  return (
    <li class="chip">
      {value === undefined ? <b>{label}</b> : <span class="muted">{label}</span>}
      {value !== undefined && <b>{value}</b>}
      <button type="button" class="clear" aria-label={value === undefined ? t('filter.remove', { name: label }) : t('filter.removeValue', { field: label, value })} onClick={onRemove}>
        <Icon name="close" size={12} />
      </button>
    </li>
  );
}

/** Active filters of the devices or of the apps. */
export function Chips({ of, state, update }: { of: 'devices' | 'apps'; state: ViewState; update: Update }) {
  const i18n = useI18n();
  const { t } = i18n;
  const keys: readonly FilterKey[] = of === 'apps' ? APP_KEYS : DEVICE_KEYS;
  const chips: ComponentChildren[] = keys.flatMap((key) =>
    state[key].map((value) => (
      <Chip key={`${key}:${value}`} label={t(FILTER_LABELS[key])} value={filterValueLabel(i18n, key, value)} onRemove={() => update({ [key]: state[key].filter((item) => item !== value) })} />
    )),
  );
  if (of === 'apps') {
    if (state.app.trim()) chips.push(<Chip key="app" label={t('filter.appQuery')} value={state.app} onRemove={() => update({ app: '' })} />);
    if (state.several) chips.push(<Chip key="several" label={t('filter.several')} onRemove={() => update({ several: false })} />);
  } else {
  if (state.q.trim()) chips.push(<Chip key="q" label={t('filter.query')} value={state.q} onRemove={() => update({ q: '' })} />);
  if (state.sync !== 'any') {
    chips.push(<Chip key="sync" label={state.sync === 'stale' ? t('filter.stale') : t('filter.recent')} onRemove={() => update({ sync: 'any' })} />);
  }
  if (state.unsupported) chips.push(<Chip key="unsupported" label={t('filter.unsupported')} onRemove={() => update({ unsupported: false })} />);
  }
  return (
    <ul class="chips" aria-label={t('filter.active')}>
      {chips}
      <li>
        <button
          type="button"
          class="linkbtn"
          onClick={() => update(of === 'apps' ? noAppFilters() : noDeviceFilters())}
        >
          {t('filter.reset')}
        </button>
      </li>
    </ul>
  );
}

interface FiltersProps {
  /** Filters behind the button "More filters". */
  more: readonly FilterKey[];
  optionsOf: OptionsOf;
  state: ViewState;
  update: Update;
}

export const CompanyPicker = ({ optionsOf, state, update }: Omit<FiltersProps, 'more'>) => {
  const { t } = useI18n();
  return <MultiSelect name="company" optionsOf={optionsOf} state={state} update={update} picker={t('filter.allCompanies')} />;
};

/** Filter for the last check-in. */
function CheckInFilter({ state, update }: Pick<FiltersProps, 'state' | 'update'>) {
  const { t } = useI18n();
  return (
    <label class="btn check-in">
      {t('field.lastSync')}
      <select value={state.sync} onChange={(event) => update({ sync: event.currentTarget.value as ViewState['sync'] })}>
        <option value="any">{t('filter.unrestricted')}</option>
        <option value="active">{t('filter.recent')}</option>
        <option value="stale">{t('filter.stale')}</option>
      </select>
    </label>
  );
}

export function MoreFilters({ more, checkIn = false, optionsOf, state, update }: FiltersProps & { checkIn?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const active = more.reduce((sum, key) => sum + state[key].length, checkIn && state.sync !== 'any' ? 1 : 0);
  return (
    <>
      <button type="button" class="btn" aria-expanded={open} aria-controls="more-filters" onClick={() => setOpen(!open)}>
        <Icon name="filter" /> {t('filter.more')}
        {active > 0 && <span class="count-badge">{active}</span>}
      </button>
      <div id="more-filters" class="more" hidden={!open}>
        {more.map((key) => (
          <MultiSelect key={key} name={key} optionsOf={optionsOf} state={state} update={update} />
        ))}
        {checkIn && <CheckInFilter state={state} update={update} />}
      </div>
    </>
  );
}

interface FilterBarProps extends FiltersProps {
  /** The views for other platforms have other fields to search in, and a filter for the last check-in. */
  platform?: boolean;
  /** Apple devices also have a product name. */
  apple?: boolean;
  results: number;
  onExport: (format: ExportFormat) => void;
}

export function FilterBar({ more, platform = false, apple = false, optionsOf, state, update, results, onExport }: FilterBarProps) {
  const { t, rich } = useI18n();
  return (
    <div class="filterbar" role="search" aria-label={t('filter.label')}>
      <CompanyPicker optionsOf={optionsOf} state={state} update={update} />
      <SearchBox
        value={state.q}
        results={results}
        label={t('search.label')}
        placeholder={t(platform ? 'search.platform.placeholder' : 'search.placeholder')}
        help={platform ? [rich('search.platform.words'), rich('search.platform.fields'), ...(apple ? [rich('search.platform.apple')] : []), rich('search.platform.phrase')] : [rich('search.help.words'), rich('search.help.fields'), rich('search.help.phrase')]}
        onSearch={(q) => update({ q })}
      />
      <MoreFilters more={more} checkIn={platform} optionsOf={optionsOf} state={state} update={update} />
      <ShareButton />
      <ExportMenu text={t('exportMenu.selection', { count: results })} disabled={results === 0} onExport={onExport} />
      {isFiltered(state) && <Chips of="devices" state={state} update={update} />}
    </div>
  );
}
