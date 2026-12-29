import { AUTH_MESSAGES, classifyAuthError, errorReference } from '../auth/errors';
import type { Feature } from '../auth/scopes';
import { GraphError } from '../graph/client';

export type ProblemAction = 'signIn' | 'consent' | 'access' | 'retry';

export interface Problem {
  title: string;
  text: string;
  actions: ProblemAction[];
  reference: string;
}

/** Thrown instead of a request when an optional permission was not requested yet. */
export class NotGrantedError extends Error {}

const FORBIDDEN: Record<Feature, string> = {
  core: 'Ihrem Konto fehlt eine Intune-Rolle mit Leserechten für verwaltete Geräte, zum Beispiel „Read Only Operator“, oder der Mandant hat keine aktive Intune-Lizenz.',
  company: 'Ihr Konto darf die Benutzerprofile dieses Mandanten nicht lesen. Die Firma wird deshalb aus der Gerätekategorie ermittelt.',
  alerts: 'Ihrem Konto fehlt eine Rolle wie „Sicherheitsleseberechtigter“ (Security Reader), oder der Mandant hat keine Lizenz für ein Defender-Produkt.',
};

export const OPTIONAL_REASON: Record<Exclude<Feature, 'core'>, string> = {
  company: 'Für die Firma des Hauptbenutzers wird die Leseberechtigung User.Read.All benötigt. Bis dahin gilt die Gerätekategorie.',
  alerts: 'Für Sicherheitsalarme wird die Leseberechtigung SecurityAlert.Read.All benötigt.',
};

export function toProblem(error: unknown, feature: Feature): Problem {
  if (error instanceof NotGrantedError && feature !== 'core') {
    return { title: 'Berechtigung noch nicht angefordert', text: OPTIONAL_REASON[feature], actions: ['access', 'consent'], reference: '' };
  }
  if (error instanceof GraphError) {
    const reference = `HTTP ${error.status || '–'} ${error.code}`.trim();
    switch (error.kind) {
      case 'unauthorized':
        return { ...AUTH_MESSAGES.expired, actions: ['signIn'], reference };
      case 'forbidden':
        return { title: 'Zugriff verweigert', text: FORBIDDEN[feature], actions: ['consent', 'retry'], reference };
      case 'throttled':
        return { title: 'Zu viele Anfragen', text: 'Microsoft Graph begrenzt derzeit die Anfragen. Bitte versuchen Sie es in einigen Minuten erneut.', actions: ['retry'], reference };
      case 'network':
        return { title: 'Microsoft Graph nicht erreichbar', text: 'Prüfen Sie die Netzwerkverbindung und versuchen Sie es erneut.', actions: ['retry'], reference: '' };
      default:
        return { title: 'Daten nicht verfügbar', text: 'Microsoft Graph konnte die Anfrage nicht beantworten. Der Dienst ist gestört oder für den Mandanten nicht lizenziert.', actions: ['retry'], reference };
    }
  }
  const kind = classifyAuthError(error);
  const known = AUTH_MESSAGES[kind];
  if (kind === 'unknown') {
    return { title: 'Daten nicht verfügbar', text: 'Beim Laden ist ein unerwarteter Fehler aufgetreten.', actions: ['retry'], reference: errorReference(error) };
  }
  const actions: ProblemAction[] = kind === 'consent' ? ['consent', 'access'] : kind === 'network' ? ['retry'] : ['signIn'];
  return { ...known, actions, reference: errorReference(error) };
}
