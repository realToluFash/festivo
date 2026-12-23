import type {
  AutomaticSendDetails,
  GuestMessageDelivery,
  GuestMessageDetails,
  TrySmsCheck,
} from '@soirely/api-client';
import {
  type AddressFix,
  type AddressUpdate,
  RECEIPT_GROUP_KEY,
  type Show,
  type WhoGroup,
  type WhoItReached,
  type WhoRow,
  addressFixesOf,
  onlyEmailLackedPhone,
  showsMissingEmail,
  beforeAddressFixesAllowed,
  beforeLineOf,
  beforeLines,
  notSentOnKey,
  numberFormat,
  showAfter,
  showItems,
  shownGroups,
  whoItReached,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import type { MarkKey } from '../components/MessageMarks.tsx';
import { type ReachLine, morningTime, namesChannels, reachLinesOf } from './guestMessages.ts';

/** What a member may do on Who it reached (sc-3966): messages.manage sends and marks, guests.manage fixes an address; messages.read alone reads every row and acts on none. */
export interface WhoCan {
  manages: boolean;
  addresses: boolean;
}

export type RowAction = 'trySms' | AddressFix | 'markTold' | 'undoTold';

export type WhoReachLine = ReachLine & { under?: string };

export interface WhoPerson {
  guestId: string;
  name: string;
  lines: WhoReachLine[];
  deliveries: GuestMessageDelivery[];
  updated: AddressUpdate[];
  actions: RowAction[];
  email: { address: string; bounced: boolean } | null;
  told: { by: string; at: string } | null;
  pageSeenAt?: string | null;
}

export interface WhoSection {
  group: WhoGroup;
  people: WhoPerson[];
}

export interface WhoPart {
  key: WhoGroup;
  mark: MarkKey;
  held: boolean;
  count: number;
}

export interface WhoView {
  reached: number;
  of: number;
  parts: WhoPart[];
  show: Show;
  items: { key: Show; count: number }[];
  sections: WhoSection[];
  /** Resend to the {n} not reached: everyone not reached but those in progress or held; none for a member who cannot send. */
  resend: number;
}

const MARK: Record<WhoGroup, MarkKey> = {
  inProgress: 'sending',
  held: 'sending',
  bounced: 'bounced',
  failed: 'bounced',
  notConfirmed: 'unconfirmed',
  tooLate: 'notsent',
  stopped: 'notsent',
  optedOut: 'optout',
  skipped: 'notsent',
  noEmail: 'none',
  cant: 'none',
  cantBeTold: 'none',
  pageOnly: 'none',
  told: 'delivered',
  reached: 'delivered',
};

const ON_THEIR_WAY: readonly WhoGroup[] = ['inProgress', 'held'];

export function notReached(group: WhoGroup): boolean {
  return group !== 'told' && group !== 'reached';
}

export function firstShow<T>(who: WhoItReached<T>): Show {
  return who.reached < who.of ? 'notReached' : 'everyone';
}

/** The Filter as shown: the one kept, unless its group is left with nobody, when it gives way as the domain says; the pane keeps what this gives, so it never moves back by itself. */
export function showOf<T>(who: WhoItReached<T>, picked: Show | null): Show {
  return showAfter(who, picked ?? firstShow(who));
}

function actionsOf(
  message: Pick<GuestMessageDetails, 'textable'>,
  group: WhoGroup,
  guestId: string,
  lines: readonly GuestMessageDelivery[],
  updated: readonly AddressUpdate[],
  can: WhoCan,
  refix: boolean,
): RowAction[] {
  if (group === 'reached') return [];
  if (group === 'told') return can.manages ? ['undoTold'] : [];
  const actions: RowAction[] = [
    ...(can.manages && message.textable.includes(guestId) ? (['trySms'] as const) : []),
    ...(can.addresses ? addressFixesOf(lines, updated) : []),
    ...(can.manages ? (['markTold'] as const) : []),
  ];

  return refix && can.addresses ? withFixEmail(actions) : actions;
}

export function whoView(
  t: TFunction,
  message: Pick<
    GuestMessageDetails,
    'deliveries' | 'told' | 'textable' | 'updated' | 'untold' | 'pageSeen'
  > &
    Pick<AutomaticSendDetails, 'noEmailGuests' | 'recoveryGuests'>,
  {
    picked,
    before = false,
    sends = true,
    now,
    can,
    when,
    locale,
    refix = null,
  }: {
    picked: Show | null;
    before?: boolean;
    sends?: boolean;
    now: number;
    can: WhoCan;
    when: (at: string, group: WhoGroup) => string;
    locale: string;
    /** The guest whose fixed address Soirely can't email. */
    refix?: string | null;
  },
): WhoView {
  const who = whoItReached(message.deliveries, {
    now,
    told: message.told,
    pageSeen: message.pageSeen,
    noEmail: message.noEmailGuests,
    untold: message.untold,
  });
  const show = showOf(who, picked ?? (before ? 'everyone' : null));
  const named = !before || namesChannels(message.deliveries);
  const personOf = (
    group: WhoGroup,
    { guestId, name, lines }: WhoRow<GuestMessageDelivery>,
  ): WhoPerson => {
    const updated = notReached(group) ? (message.updated[guestId] ?? []) : [];
    const email = lines.find((line) => line.channel === 'email');

    const shown = before ? beforeLines(lines) : lines;
    const deliveryLines: ReachLine[] = onlyEmailLackedPhone(lines)
      ? [
          {
            channel: 'email',
            mark: 'none',
            held: false,
            word: t('eventMessages.noEmail'),
            details: [],
          },
          {
            channel: 'sms',
            mark: 'none',
            held: false,
            word: t('eventMessages.noPhone'),
            details: [],
          },
        ]
      : reachLinesOf(t, shown, (at) => when(at, group), named || group === 'reached', {
          now,
          locale,
          showAddress: before,
          arrivedOnly: !before,
        });
    const actions = actionsOf(
      message,
      group,
      guestId,
      lines,
      updated,
      { ...can, addresses: can.addresses && (!before || beforeAddressFixesAllowed(group)) },
      refix === guestId,
    );
    return {
      guestId,
      name: name ?? '',
      lines:
        group === 'pageOnly'
          ? [pageOnlyLine(t)]
          : [
              ...(showsMissingEmail(lines)
                ? [
                    {
                      channel: 'email',
                      mark: 'none',
                      held: false,
                      word: t('eventMessages.noEmail'),
                      details: [],
                    } satisfies WhoReachLine,
                  ]
                : []),
              ...deliveryLines.map<WhoReachLine>((line, index) => {
                const delivery = shown[index];
                const own = before && delivery ? beforeLineOf(delivery) : null;
                if (!own || !delivery) return line;
                if (own.kind === 'notReached' && lines.some((delivery) => delivery.recovery))
                  return {
                    ...line,
                    mark: 'none',
                    word: t(`eventMessages.${notSentOnKey(delivery.channel, delivery.reason)}`),
                    details: [],
                  };
                const channel = t(
                  delivery.channel === 'whatsapp'
                    ? 'eventMessages.whatsApp'
                    : `eventMessages.${delivery.channel}`,
                );
                const word =
                  own.kind === 'held'
                    ? `${channel} · ${t('eventMessages.receipt.held')}`
                    : own.kind === 'tooLate'
                      ? `${channel} · ${t('eventMessages.notSentTooLate')}`
                      : t('eventMessages.automatic.notReached');
                return {
                  ...line,
                  mark: own.kind === 'held' ? line.mark : 'none',
                  word,
                  details:
                    own.kind === 'notReached'
                      ? [t(`eventMessages.${notSentOnKey(delivery.channel, delivery.reason)}`)]
                      : [],
                  ...(own.under == null
                    ? {}
                    : { under: t(`eventMessages.automatic.${own.under}`) }),
                };
              }),
            ],
      deliveries: lines,
      updated,
      actions: sends ? actions : actions.filter((action) => action !== 'trySms'),
      email:
        email?.address == null
          ? null
          : { address: email.address, bounced: email.state === 'bounced' },
      told: group === 'told' ? (message.told[guestId] ?? null) : null,
      ...(message.pageSeen == null ? {} : { pageSeenAt: message.pageSeen[guestId] ?? null }),
    };
  };
  const groups = who.groups.filter(({ group, guests }) => notReached(group) && guests.length > 0);

  return {
    reached: who.reached,
    of: who.of,
    parts: groups.map(({ group, guests }) => ({
      key: group,
      mark: before && group === 'tooLate' ? 'none' : MARK[group],
      held: group === 'held',
      count: guests.length,
    })),
    show,
    items: showItems(who),
    sections: shownGroups(who, show).map(({ group, guests }) => ({
      group,
      people: guests.map((row) => personOf(group, row)),
    })),
    resend:
      sends && can.manages
        ? groups
            .filter(({ group }) => !ON_THEIR_WAY.includes(group))
            .reduce(
              (sum, { guests }) =>
                sum +
                guests.filter(({ guestId }) => message.recoveryGuests?.includes(guestId) !== false)
                  .length,
              0,
            )
        : 0,
  };
}

/** A person no channel was used for: one line, in place of channel lines, with no mark (Decided, 14 Dec). */
function pageOnlyLine(t: TFunction): ReachLine {
  return {
    channel: 'email',
    mark: 'none',
    held: false,
    word: t('eventMessages.receipt.pageOnly'),
    details: [],
  };
}

export function showWord(t: TFunction, show: Show): string {
  switch (show) {
    case 'everyone':
      return t('eventMessages.who.everyone');
    case 'notReached':
      return t('eventMessages.who.notReachedWord');
    case 'told':
      return t('eventMessages.who.markedAsTold');
    case 'cant':
      return t('eventMessages.who.noEmailOrPhone');
    default:
      return t(`eventMessages.receipt.${RECEIPT_GROUP_KEY[show]}`);
  }
}

export function showHead(t: TFunction, view: WhoView, locale: string): string {
  const count = view.items.find((item) => item.key === view.show)?.count ?? 0;

  return view.show === 'notReached'
    ? t('eventMessages.notReached', { count })
    : `${showWord(t, view.show)} · ${numberFormat(locale).format(count)}`;
}

export function sumLine(t: TFunction, view: WhoView, locale: string): string {
  return view.parts
    .map(({ key, count }) => {
      if (key === 'noEmail') return t('eventMessages.withNoEmail', { count });
      if (key === 'stopped') return `${showWord(t, key)} · ${numberFormat(locale).format(count)}`;
      return t(`eventMessages.who.${key as Exclude<WhoGroup, 'told' | 'reached'>}Count`, { count });
    })
    .join(' · ');
}

export const EMPTY_SHOW: Partial<Record<Show, string>> = {
  notReached: 'eventMessages.who.nobodyLeft',
  reached: 'eventMessages.who.nobodyReached',
  told: 'eventMessages.who.nobodyMarked',
};

export const FIX_WORD: Record<AddressFix, string> = {
  fixEmail: 'eventMessages.who.fixEmail',
  addEmail: 'eventMessages.who.addEmail',
  addPhone: 'eventMessages.who.addPhone',
};

export const ACTION_WORD: Record<RowAction, string> = {
  ...FIX_WORD,
  trySms: 'eventMessages.who.trySms',
  markTold: 'eventMessages.who.toldInPerson',
  undoTold: 'eventMessages.who.undo',
};

export const UPDATE_WORD: Record<AddressUpdate, string> = {
  emailChanged: 'eventMessages.who.emailChangedSince',
  emailAdded: 'eventMessages.who.emailAddedSince',
  phoneAdded: 'eventMessages.who.phoneAddedSince',
};

export function isFix(action: RowAction): action is AddressFix {
  return action in FIX_WORD;
}

/** A row whose fixed address Soirely can't email offers Fix email address again, after Try SMS instead as the row's own order has it. */
export function withFixEmail(actions: readonly RowAction[]): RowAction[] {
  if (actions.includes('fixEmail')) return [...actions];
  const at = actions[0] === 'trySms' ? 1 : 0;

  return [...actions.slice(0, at), 'fixEmail', ...actions.slice(at)];
}

export interface TrySmsWords {
  count: string | null;
  uses: string;
  quiet: string | null;
  waits: string | null;
}

/** Try SMS instead, pressed: the guest's own text counted, what it uses, and either wait; nothing is sent until Send by SMS. */
export function trySmsWords(t: TFunction, check: TrySmsCheck, locale: string): TrySmsWords {
  const held = check.textsHeld > 0;
  const uses = t('eventMessages.who.textUses', {
    count: check.smsCredits,
  });

  return {
    count:
      check.sms == null
        ? null
        : [
            t('eventMessages.sms'),
            t('eventMessages.smsParts', { count: check.sms.parts }),
            check.sms.unicode ? 'Unicode' : 'GSM-7',
            t('eventMessages.smsCharacters', { count: check.sms.characters }),
          ].join(' · '),
    uses:
      held || check.credits == null
        ? uses
        : `${uses} ${t('eventMessages.creditsAfter', { count: check.credits.after })}`,
    quiet:
      check.textsWaiting > 0
        ? t('eventMessages.who.textWaitsUntil', { time: morningTime(locale) })
        : null,
    waits: held ? t('eventMessages.smsHeld', { count: check.textsHeld }) : null,
  };
}
