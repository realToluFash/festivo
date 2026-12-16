import {
  ApiError,
  type ChangeKind,
  type ChangeMessageAudience,
  type EventStatus,
  type UntoldChange,
  type UntoldChanges,
} from '@soirely/api-client';

const WHO: Record<ChangeKind, keyof typeof AUDIENCE | null> = {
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
  tables: 'whoTables',
  menu: 'whoMenu',
  link: null,
};

export function tellWhoKey(kind: ChangeKind): string | null {
  const key = WHO[kind];
  return key == null ? null : `tellGuests.${key}`;
}

export function tellItemKey(kind: ChangeKind): string {
  return `tellGuests.item.${kind}`;
}

const AUDIENCE = {
  whoChange: 'tellGuests.toInvited',
  whoEveryone: 'tellGuests.toEveryone',
  whoPaused: 'tellGuests.toPaused',
  whoTables: 'tellGuests.toTables',
  whoMenu: 'tellGuests.toMenu',
} as const;

export function changeAudienceWords(
  audience: ChangeMessageAudience | undefined,
  t: (key: string, options: { name?: string }) => string,
): string {
  if (audience?.gone === true) return t('tellGuests.toGone', {});
  if (audience?.name != null) return t('tellGuests.toName', { name: audience.name });
  if (audience?.mixed === true) return t('tellGuests.toMixed', {});
  const group = audience?.kind == null ? null : WHO[audience.kind];
  return group == null ? '' : t(AUDIENCE[group], {});
}

const LIFECYCLE_CHANGES: Partial<Record<EventStatus, readonly ChangeKind[]>> = {
  paused: ['paused'],
  live: ['resumed'],
  ended: ['calledOff', 'endedEarly'],
};

export function hasLifecycleNotice(status: EventStatus, items: readonly UntoldChange[]): boolean {
  return items.some(({ kind }) => LIFECYCLE_CHANGES[status]?.includes(kind) === true);
}

/** One audience line when every change has the same audience; otherwise each change under its banner item with its own (sc-4330, `tellMixed`). */
export function tellSheetParts({ items, guests }: Pick<UntoldChanges, 'items' | 'guests'>): {
  who: string | null;
  mixed: boolean;
  parts: { item: string; line: string; who: string | null; name?: string }[];
} {
  const mixed = items.some(
    (item) => item.guests !== guests || (item.kind === 'link' && item.guests > 1),
  );

  return {
    mixed,
    who: mixed || items[0] == null ? null : tellWhoKey(items[0].kind),
    parts: items.map((item) => {
      const part = { item: tellItemKey(item.kind), line: item.line };
      if (mixed && item.kind === 'link') {
        if (item.guests > 1) return { ...part, who: 'tellGuests.toMixed' };
        if (item.name != null) return { ...part, who: 'tellGuests.toName', name: item.name };
      }
      return { ...part, who: mixed ? tellWhoKey(item.kind) : null };
    }),
  };
}

export function tellWhatsAppHold(figures: {
  toldByEmail: number;
  toldByTexts: number;
  toldByWhatsApp: number;
  textsHeld: number;
  whatsAppHeld: number;
}) {
  const count = figures.textsHeld + figures.whatsAppHeld;
  if (figures.toldByWhatsApp === 0 || count === 0) return null;

  const channel = figures.toldByTexts > 0 ? 'bothHeld' : 'whatsAppHeld';
  const key = figures.toldByEmail > 0 ? channel : `${channel}NoEmail`;
  return { key, count };
}

export function tellHold(figures: Parameters<typeof tellWhatsAppHold>[0]) {
  const whatsApp = tellWhatsAppHold(figures);
  if (whatsApp != null) return whatsApp;
  if (figures.toldByTexts === 0 || figures.textsHeld === 0) return null;

  const key = figures.toldByEmail > 0 ? 'textsHeld' : 'textsHeldNoEmail';
  return { key, count: figures.textsHeld };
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
export function tellSendFailed(error: unknown): TellSendLine {
  if (!(error instanceof ApiError)) return 'failUnconfirmed';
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
