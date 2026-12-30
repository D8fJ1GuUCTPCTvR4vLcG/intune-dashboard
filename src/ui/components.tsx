import type { ComponentChildren } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Feature } from '../auth/scopes';
import type { Problem, ProblemAction } from '../data/problems';
import { useI18n } from '../i18n/context';
import type { PlainKey } from '../i18n/types';
import { highlight, type SearchField, type SearchTerm } from '../domain/search';
import { Icon, StatusIcon } from './icons';
import type { Status } from './labels';

interface CardProps {
  title: string;
  sub?: ComponentChildren;
  id?: string;
  actions?: ComponentChildren;
  /** Text alternative of a chart, shown on request. */
  table?: ComponentChildren;
  children: ComponentChildren;
}

export function Card({ title, sub, id, actions, table, children }: CardProps) {
  const { t } = useI18n();
  const heading = useId();
  const [showTable, setShowTable] = useState(false);
  return (
    <section class="card" id={id} aria-labelledby={heading}>
      <header class="card-head">
        <h2 id={heading}>{title}</h2>
        {sub && <span class="sub">{sub}</span>}
        <span class="spacer" />
        {actions}
        {table && (
          <button type="button" class="toggle-table" aria-pressed={showTable} aria-label={t('card.showTable', { title })} onClick={() => setShowTable(!showTable)}>
            {showTable ? t('card.chart') : t('card.table')}
          </button>
        )}
      </header>
      <div class="card-body">{showTable && table ? table : children}</div>
    </section>
  );
}

export interface TableColumn {
  label: string;
  number?: boolean;
}

/** Simple data table. The first cell of each row is its header. */
export function DataTable({ label, columns, rows }: { label: string; columns: TableColumn[]; rows: { key: string; cells: ComponentChildren[] }[] }) {
  return (
    <div class="table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table class="mini-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.label} scope="col" class={column.number ? 'number' : ''}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, index) =>
                index === 0 ? (
                  <th key={index} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={index} class={columns[index]?.number ? 'number' : ''}>
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const StatusPill = ({ status, label = status.label }: { status: Status; label?: ComponentChildren }) => (
  <span class="pill">
    <StatusIcon tone={status.tone} />
    {label}
  </span>
);

export const Empty = ({ children }: { children: ComponentChildren }) => <p class="empty">{children}</p>;

export const ExternalLink = ({ href, children }: { href: string; children: ComponentChildren }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children} <Icon name="external" size={13} />
  </a>
);

export function Highlight({ text, terms, field }: { text: string; terms: SearchTerm[]; field: SearchField }) {
  if (terms.length === 0) return <>{text}</>;
  return <>{highlight(text, terms, field).map((part, index) => (part.match ? <mark key={index}>{part.text}</mark> : part.text))}</>;
}

/** Placeholder in the shape of the page while the first data is loading. */
export const Skeletons = ({ text }: { text: string }) => (
  <div class="skeletons">
    <p class="muted small" role="status">
      {text}
    </p>
    <div class="skeleton low" />
    <div class="grid-3">
      <div class="skeleton mid" />
      <div class="skeleton mid" />
      <div class="skeleton mid" />
    </div>
    <div class="skeleton high" />
  </div>
);

/** Modal dialog. The browser keeps the focus inside and returns it on close. */
export function Dialog({ kind, title, onClose, children }: { kind: 'drawer' | 'modal'; title: string; onClose: () => void; children: ComponentChildren }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} class={kind} aria-labelledby={heading} onClose={onClose} onClick={(event) => event.target === dialog.current && dialog.current?.close()}>
      <header>
        <h2 id={heading}>{title}</h2>
        <button type="button" class="btn icon ghost" aria-label={t('action.close')} onClick={() => dialog.current?.close()}>
          <Icon name="close" />
        </button>
      </header>
      <div class="content">{children}</div>
    </dialog>
  );
}

const EDGE = 8;

/** Opens and closes a popup: a click or focus elsewhere closes it, Escape also returns the focus. */
export function usePopup() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Moves the popup back into the window where its button is close to the edge.
  useLayoutEffect(() => {
    const popup = open && root.current?.querySelector<HTMLElement>('.popover');
    if (!popup) return;
    const { left, right } = popup.getBoundingClientRect();
    const shift = left < EDGE ? EDGE - left : Math.min(0, document.documentElement.clientWidth - EDGE - right);
    if (shift !== 0) popup.style.transform = `translateX(${shift}px)`;
  }, [open]);
  // Without a delay, so that a key pressed right after opening is not lost.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const leave = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Closes only the popup, not a dialog around it.
      event.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', leave);
    document.addEventListener('focusin', leave);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', leave);
      document.removeEventListener('focusin', leave);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return { open, setOpen, root, button };
}

/** Counts down to the next request. Screen readers announce the pause, but not every second. */
export function Throttled({ until }: { until: number }) {
  const { t } = useI18n();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const count = Math.max(0, Math.ceil((until - now) / 1000));
  return (
    <div class="throttled">
      <span role="status">{t('app.throttled')}</span>{' '}
      <span role="timer" class="num">
        {count > 0 ? t('app.nextAttempt', { count }) : t('app.nextAttempt.now')}
      </span>
    </div>
  );
}

export type ProblemHandlers = Record<ProblemAction, () => void>;
export type HandlersFor = (feature: Feature) => ProblemHandlers;

interface ProblemMessageProps {
  problem: Problem;
  handlers: ProblemHandlers;
  /** Name of the action "retry", if it does more precise things. */
  retryLabel?: PlainKey;
}

export function ProblemMessage({ problem, handlers, retryLabel = 'action.retry' }: ProblemMessageProps) {
  const { t } = useI18n();
  return (
    <div class="problem" role="alert">
      <strong>{t(problem.title)}</strong>
      <p>{t(problem.text)}</p>
      <div class="row">
        {problem.actions.map((action, index) => (
          <button key={action} type="button" class={index === 0 ? 'btn primary' : 'btn'} onClick={handlers[action]}>
            {t(action === 'retry' ? retryLabel : `action.${action}`)}
          </button>
        ))}
      </div>
      {problem.reference && <p class="note">{t('problem.reference', { code: problem.reference })}</p>}
    </div>
  );
}
