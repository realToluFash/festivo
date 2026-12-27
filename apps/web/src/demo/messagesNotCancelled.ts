/** sc-134174: a Cancel that did not stop the message, said in one line under its bubble until the next send. */
export type NotCancelled = 'offline' | 'retry' | 'went';

export const NOT_CANCELLED_GROUP = 'A Cancel that did not stop it (sc-134174)';

export const NOT_CANCELLED_STATES = [
  { key: 'notCancelledOffline', name: 'Not cancelled: offline, a follow-up' },
  { key: 'notCancelledRetry', name: 'Not cancelled: another refusal, a follow-up' },
  { key: 'notCancelledWent', name: 'Not cancelled: it had already gone, a follow-up' },
  { key: 'notCancelledNew', name: 'Not cancelled: offline, New' },
  { key: 'notCancelledNewWent', name: 'Not cancelled: it had already gone, New' },
  { key: 'notCancelledSendNow', name: 'Not cancelled: another refusal, Send now' },
  { key: 'notCancelledSendNowWent', name: 'Not cancelled: it had already gone, Send now' },
] as const;

export type NotCancelledState = (typeof NOT_CANCELLED_STATES)[number]['key'];

export function isNotCancelledState(state: string | null): state is NotCancelledState {
  return NOT_CANCELLED_STATES.some((one) => one.key === state);
}

export const NCW = {
  offline: 'Not cancelled. Check your connection and try again.',
  retry: 'Not cancelled. Try again in a moment.',
  went: 'Not cancelled. It went before your Cancel reached Soirely.',
} as const satisfies Record<NotCancelled, string>;

/** At 0 a Cancel that did not reach Soirely in time has lost: it went. */
export function atZero(line: NotCancelled | undefined): NotCancelled | undefined {
  return line == null ? undefined : 'went';
}

/** Where a state starts: its line, how far the ten seconds have run, and which message it is. */
export function notCancelledOf(state: NotCancelledState): {
  line: NotCancelled;
  counting: boolean;
  of: 'followUp' | 'new' | 'sendNow';
} {
  switch (state) {
    case 'notCancelledOffline':
      return { line: 'offline', counting: true, of: 'followUp' };
    case 'notCancelledRetry':
      return { line: 'retry', counting: true, of: 'followUp' };
    case 'notCancelledWent':
      return { line: 'went', counting: false, of: 'followUp' };
    case 'notCancelledNew':
      return { line: 'offline', counting: true, of: 'new' };
    case 'notCancelledNewWent':
      return { line: 'went', counting: false, of: 'new' };
    case 'notCancelledSendNow':
      return { line: 'retry', counting: true, of: 'sendNow' };
    case 'notCancelledSendNowWent':
      return { line: 'went', counting: false, of: 'sendNow' };
  }
}

/** The seconds left when a state opens with its countdown running, as the board draws it. */
export const LEFT_AT_OPEN = 7;
