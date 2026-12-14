import { ApiError, type ChangeKind, type UntoldChange } from '@soirely/api-client';

const WHO: Record<ChangeKind, string> = {
  date: 'whoChange',
  startTime: 'whoChange',
  venue: 'whoChange',
  venueAdded: 'whoChange',
  venueGone: 'whoChange',
  venueAddressAdded: 'whoChange',
  paused: 'whoChange',
  endedEarly: 'whoChange',
  calledOff: 'whoEveryone',
  resumed: 'whoPaused',
};

export function tellWhoKey(kind: ChangeKind): string {
  return `tellGuests.${WHO[kind]}`;
}

export function tellItemKey(kind: ChangeKind): string {
  return `tellGuests.item.${kind}`;
}

/** One audience line when every change has the same audience; otherwise each change under its banner item with its own (sc-4330, `tellMixed`). */
export function tellSheetParts(items: readonly UntoldChange[]): {
  who: string | null;
  parts: { item: string; line: string; who: string | null }[];
} {
  const whos = new Set(items.map((item) => tellWhoKey(item.kind)));
  const one = whos.size <= 1;

  return {
    who: one ? (items[0] == null ? null : tellWhoKey(items[0].kind)) : null,
    parts: items.map((item) => ({
      item: tellItemKey(item.kind),
      line: item.line,
      who: one ? null : tellWhoKey(item.kind),
    })),
  };
}

export type TellSendLine =
  | 'failOffline'
  | 'failUnconfirmed'
  | 'failRole'
  | 'failDraft'
  | 'failFinished'
  | 'failDeleted'
  | 'failRefused'
  | 'pressedEarly'
  | 'figuresFailed';

/** A failed Send's line, one meaning per case: an answer lost or late never says nothing was sent, since a press again tells nobody twice. */
export function tellSendFailed(error: unknown, online: boolean): TellSendLine {
  if (!(error instanceof ApiError)) return online ? 'failUnconfirmed' : 'failOffline';
  if (error.status >= 500 || error.status === 408) return 'failUnconfirmed';
  if (error.status === 403) return 'failRole';
  if (error.status === 404) return 'failDeleted';

  const phase = (error.problem as { phase?: unknown }).phase;

  if (error.status === 409 && phase === 'draft') return 'failDraft';
  if (error.status === 409 && phase === 'finished') return 'failFinished';

  return 'failRefused';
}

export function tellLineAlerts(line: TellSendLine): boolean {
  return line !== 'pressedEarly';
}
