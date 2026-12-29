import type { ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';
import type { Problem, ProblemAction } from '../data/problems';
import type { Status } from './labels';

export function Card({ title, note, actions, children }: { title: string; note?: ComponentChildren; actions?: ComponentChildren; children: ComponentChildren }) {
  const id = useId();
  return (
    <section class="card" aria-labelledby={id}>
      <header class="card-head">
        <h2 id={id}>{title}</h2>
        {actions}
      </header>
      {children}
      {note && <p class="note">{note}</p>}
    </section>
  );
}

export const StatusBadge = ({ status }: { status: Status }) => (
  <span class="badge">
    <span class={`mark ${status.tone}`} aria-hidden="true">
      {status.icon}
    </span>
    {status.label}
  </span>
);

export function StatTile({ label, value, detail, href }: { label: string; value: string; detail?: ComponentChildren; href?: string }) {
  return (
    <div class="tile">
      <dt>{href ? <a href={href}>{label}</a> : label}</dt>
      <dd>
        <span class="value">{value}</span>
        {detail && <span class="detail">{detail}</span>}
      </dd>
    </div>
  );
}

export const Loading = ({ text = 'Daten werden geladen …' }: { text?: string }) => (
  <div class="state" role="status">
    <span class="spinner" aria-hidden="true" />
    {text}
  </div>
);

export const Empty = ({ children }: { children: ComponentChildren }) => <div class="state">{children}</div>;

const ACTION_LABELS: Record<ProblemAction, string> = {
  signIn: 'Erneut anmelden',
  consent: 'Administratorzustimmung erteilen',
  access: 'Zugriff anfordern',
  retry: 'Erneut versuchen',
};

export type ProblemHandlers = Record<ProblemAction, () => void>;

export function ProblemMessage({ problem, handlers }: { problem: Problem; handlers: ProblemHandlers }) {
  return (
    <div class="state problem" role="alert">
      <strong>{problem.title}</strong>
      <p>{problem.text}</p>
      <div class="row">
        {problem.actions.map((action, index) => (
          <button key={action} type="button" class={index === 0 ? 'primary' : ''} onClick={handlers[action]}>
            {ACTION_LABELS[action]}
          </button>
        ))}
      </div>
      {problem.reference && <p class="note">Fehlercode: {problem.reference}</p>}
    </div>
  );
}
