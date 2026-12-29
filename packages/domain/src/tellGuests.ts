import {
  ApiError,
  type ChangeKind,
  type ChangeMessageAudience,
  type EventStatus,
  type UntoldChange,
} from '@soirely/api-client';

import { numberFormat } from './locales.ts';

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

export function changeAudienceCountWords(
  count: number | null,
  t: (key: string, options: { count?: number }) => string,
): string {
  return count == null
    ? t('tellGuests.audienceUnknown', {})
    : t('tellGuests.guestsAffected', { count });
}

export function changeItemAudience(
  item: { kind: ChangeKind; guests: number | null; name?: string | null },
  itemCount: number,
): { who: string; name?: string } | { who: null; count: number | null } {
  if (item.kind === 'link') {
    if (item.name != null) return { who: 'tellGuests.toName', name: item.name };
    if (itemCount === 1) return { who: 'tellGuests.toMixed' };
  }
  return { who: null, count: item.guests };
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

const FOLLOW_UP_AUDIENCE = {
  whoChange: 'tellGuests.chipInvited',
  whoEveryone: 'eventMessages.allGuests',
  whoPaused: 'tellGuests.chipPaused',
  whoTables: 'tellGuests.chipTables',
  whoMenu: 'tellGuests.chipMenu',
} satisfies Record<keyof typeof AUDIENCE, string>;

function changeFollowUpAudience(
  audience: ChangeMessageAudience | undefined,
  t: (key: string) => string,
): string {
  if (audience?.gone === true) return t('tellGuests.goneAudience');
  if (audience?.name != null) return audience.name;
  if (audience?.mixed === true) return t('tellGuests.chipEach');
  const group = audience?.kind == null ? null : WHO[audience.kind];
  return group == null ? '' : t(FOLLOW_UP_AUDIENCE[group]);
}

export function changeFollowUpChip(
  audience: ChangeMessageAudience | undefined,
  remaining: number,
  locale: string,
  t: (key: string) => string,
): string {
  const label = changeFollowUpAudience(audience, t);
  if (label === '' || audience?.gone === true || remaining === 0) return label;
  return withRecipientCount(label, remaining, locale);
}

/** No-break spaces around the last dot, so a wrapping audience never leaves the dot or its count alone on a line (sc-199213). */
export function withRecipientCount(audience: string, count: number, locale: string): string {
  return `${audience}\u00a0·\u00a0${numberFormat(locale).format(count)}`;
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
export function tellSheetParts(
  {
    items,
    guests,
  }: {
    items: readonly (Omit<UntoldChange, 'guests'> & { guests: number | null })[];
    guests: number;
  },
  receipt?: ChangeMessageAudience,
): {
  who: string | null;
  mixed: boolean;
  parts: { item: string; line: string; who: string | null; name?: string; count?: number | null }[];
} {
  const mixed =
    receipt?.mixed ??
    items.some(
      (item) => item.guests !== guests || (item.kind === 'link' && (item.guests ?? 0) > 1),
    );

  return {
    mixed,
    who: mixed || items[0] == null ? null : tellWhoKey(items[0].kind),
    parts: items.map((item) => {
      const part = { item: tellItemKey(item.kind), line: item.line };
      if (!mixed) return { ...part, who: null };
      const audience = changeItemAudience(item, items.length);
      if (receipt != null && audience.who == null) {
        return {
          ...part,
          who: item.kind === 'link' ? 'tellGuests.toMixed' : tellWhoKey(item.kind),
        };
      }
      return { ...part, ...audience };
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
