import { authMessage, classifyAuthError, errorReference } from '../auth/errors';
import type { Feature } from '../auth/scopes';
import { GraphError } from '../graph/client';
import type { PlainKey } from '../i18n/types';

export type ProblemAction = 'signIn' | 'consent' | 'access' | 'retry';

/** Describes a failed source. The texts are message keys, so that they follow the language. */
export interface Problem {
  title: PlainKey;
  text: PlainKey;
  actions: ProblemAction[];
  reference: string;
}

/** Thrown instead of a request when an optional permission was not requested yet. */
export class NotGrantedError extends Error {}

export function toProblem(error: unknown, feature: Feature): Problem {
  if (error instanceof NotGrantedError && feature !== 'core') {
    return { title: 'problem.notGranted.title', text: `problem.notGranted.${feature}`, actions: ['access', 'consent'], reference: '' };
  }
  if (error instanceof GraphError) {
    const reference = `HTTP ${error.status || '–'} ${error.code}`.trim();
    switch (error.kind) {
      case 'unauthorized':
        return { ...authMessage('expired'), actions: ['signIn'], reference };
      case 'forbidden':
        return { title: 'problem.forbidden.title', text: `problem.forbidden.${feature}`, actions: ['consent', 'retry'], reference };
      case 'throttled':
        return { title: 'problem.throttled.title', text: 'problem.throttled.text', actions: ['retry'], reference };
      case 'network':
        return { title: 'problem.network.title', text: 'problem.network.text', actions: ['retry'], reference: '' };
      default:
        return { title: 'problem.unavailable.title', text: 'problem.unavailable.service', actions: ['retry'], reference };
    }
  }
  const kind = classifyAuthError(error);
  if (kind === 'unknown') {
    return { title: 'problem.unavailable.title', text: 'problem.unavailable.unexpected', actions: ['retry'], reference: errorReference(error) };
  }
  const actions: ProblemAction[] = kind === 'consent' ? ['consent', 'access'] : kind === 'network' ? ['retry'] : ['signIn'];
  return { ...authMessage(kind), actions, reference: errorReference(error) };
}
