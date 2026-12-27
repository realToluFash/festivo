import type {
  DeliveryState,
  GuestDetails,
  GuestEdit,
  GuestMessageCheck,
  NotSentReason,
} from '@soirely/api-client';

import { emailProblem } from './forms.ts';
import { phoneFields } from './phone.ts';

export type ReceiptGroup =
  | 'inProgress'
  | 'held'
  | 'bounced'
  | 'failed'
  | 'notConfirmed'
  | 'tooLate'
  | 'stopped'
  | 'optedOut'
  | 'skipped'
  | 'noEmail'
  | 'cant'
  | 'cantBeTold'
  | 'pageOnly'
  | 'reached';

export const RECEIPT_ORDER: readonly ReceiptGroup[] = [
  'inProgress',
  'held',
  'bounced',
  'failed',
  'notConfirmed',
  'tooLate',
  'stopped',
  'optedOut',
  'skipped',
  'noEmail',
  'cant',
  'cantBeTold',
  'pageOnly',
  'reached',
];

/** Each group's word, as a key under `eventMessages.receipt` that each client reads with its own `t`. */
export const RECEIPT_GROUP_KEY = {
  inProgress: 'inProgress',
  held: 'held',
  bounced: 'bounced',
  failed: 'failed',
  notConfirmed: 'notConfirmed',
  tooLate: 'tooLate',
  stopped: 'stopped',
  optedOut: 'optedOut',
  skipped: 'skipped',
  noEmail: 'noEmailAddress',
  cant: 'cantBeTold',
  cantBeTold: 'cantBeTold',
  pageOnly: 'pageOnly',
  reached: 'reached',
} as const satisfies Record<ReceiptGroup, string>;

export const NOT_CONFIRMED_AFTER_MS = 24 * 60 * 60 * 1000;

type Delivered = {
  state: DeliveryState;
  reason: NotSentReason | null;
  held?: string | null;
  channel?: string;
  at?: string | null;
};

/** `now` decides whether a Sent channel with no receipt is still In progress; left out, it is. */
export function receiptGroupOf(delivery: Delivered, now?: number): ReceiptGroup {
  switch (delivery.state) {
    case 'queued':
      return delivery.held === 'credits' ? 'held' : 'inProgress';
    case 'sent':
      return now != null &&
        delivery.at != null &&
        now - Date.parse(delivery.at) >= NOT_CONFIRMED_AFTER_MS
        ? 'notConfirmed'
        : 'inProgress';
    case 'bounced':
      return delivery.channel === 'sms' || delivery.channel === 'whatsapp' ? 'failed' : 'bounced';
    case 'not_sent':
      switch (delivery.reason) {
        case 'no_address':
          return 'cant';
        case 'sms_destination_unavailable':
        case 'no_whatsapp_consent':
        case 'us_number':
          return 'cantBeTold';
        case 'unsubscribed':
        case 'opted_out':
          return 'optedOut';
        case 'bouncing':
        case 'complained':
          return 'skipped';
        case 'messages_stopped':
          return 'stopped';
        case 'too_late':
        case 'stopped_after_24h':
          return 'tooLate';
        default:
          return 'failed';
      }
    default:
      return 'reached';
  }
}

/** Each guest's deliveries together, in the order they come, so a guest told two ways is one person (sc-3946). */
export function byGuest<T extends { guestId: string }>(deliveries: readonly T[]): T[][] {
  const guests = new Map<string, T[]>();

  for (const delivery of deliveries)
    guests.set(delivery.guestId, [...(guests.get(delivery.guestId) ?? []), delivery]);

  return [...guests.values()];
}

/** A guest told more than one way is Reached when any of them got there, or when the hosts marked them as told, and otherwise in the first group, in Who it reached order, that any of their lines is in (sc-112821, sc-3966). */
export function guestGroupOf(
  lines: readonly Delivered[],
  { now, told = false }: { now?: number | undefined; told?: boolean } = {},
): ReceiptGroup {
  const groups = new Set(lines.map((line) => receiptGroupOf(line, now)));
  if (groups.has('cantBeTold')) groups.delete('cant');

  return told || groups.has('reached')
    ? 'reached'
    : (RECEIPT_ORDER.find((group) => groups.has(group)) ?? 'reached');
}

/** The groups with anyone in them, in order, each guest once with every line of theirs, keeping the API's order: by the guest's name. A guest in `noEmail` that nothing reached is No email address, not No email or phone (Before you come, sc-159881). */
export function receiptGroups<T extends Delivered & { guestId: string }>(
  deliveries: readonly T[],
  {
    now,
    told = {},
    noEmail = [],
  }: {
    now?: number | undefined;
    told?: Readonly<Record<string, unknown>> | undefined;
    noEmail?: readonly string[] | undefined;
  } = {},
): { group: ReceiptGroup; guests: T[][] }[] {
  const guests = byGuest(deliveries);
  const groupOf = (lines: T[]) => {
    const group = guestGroupOf(lines, {
      now,
      told: lines[0] != null && lines[0].guestId in told,
    });

    return group === 'cant' && lines[0] != null && noEmail.includes(lines[0].guestId)
      ? 'noEmail'
      : group;
  };

  return RECEIPT_ORDER.map((group) => ({
    group,
    guests: guests.filter((lines) => groupOf(lines) === group),
  })).filter((one) => one.guests.length > 0);
}

/** The legend leads with who it reached, then the groups below in their order, as the demo draws it. */
export function legendOrder<T extends { group: ReceiptGroup }>(groups: readonly T[]): T[] {
  return [
    ...groups.filter((one) => one.group === 'reached'),
    ...groups.filter((one) => one.group !== 'reached'),
  ];
}

export type WhoGroup = Exclude<ReceiptGroup, 'reached'> | 'told' | 'reached';

export const WHO_ORDER: readonly WhoGroup[] = [
  ...RECEIPT_ORDER.filter(
    (group): group is Exclude<ReceiptGroup, 'reached'> => group !== 'reached',
  ),
  'told',
  'reached',
];

export type Show = 'everyone' | 'notReached' | WhoGroup;

/** One person on Who it reached: their latest line on each channel, none when no channel was used for them (On their page only, sc-3966). */
export interface WhoRow<T> {
  guestId: string;
  name: string | null;
  lines: T[];
}

export interface WhoItReached<T> {
  groups: { group: WhoGroup; guests: WhoRow<T>[] }[];
  reached: number;
  of: number;
}

export function latestLines<T extends { channel: string }>(lines: readonly T[]): T[] {
  const latest = new Map<string, T>();

  for (const line of lines) latest.set(line.channel, line);

  return [...latest.values()];
}

/** Each guest once: Marked as told if marked, then Reached if any delivery arrived, then their not-reached group. A guest the message went to with no channel (`untold`) is On their page only (Decided, 14 Dec). */
export function whoItReached<
  T extends Delivered & { guestId: string; channel: string; name?: string | null },
>(
  deliveries: readonly T[],
  {
    now,
    told = {},
    pageSeen = {},
    untold = [],
    noEmail = [],
  }: {
    now?: number | undefined;
    told?: Readonly<Record<string, unknown>> | undefined;
    pageSeen?: Readonly<Record<string, string>> | undefined;
    noEmail?: readonly string[] | undefined;
    untold?: readonly { guestId: string; name: string | null }[] | undefined;
  } = {},
): WhoItReached<T> {
  const all = byGuest(deliveries);
  const arrived = new Set(
    all
      .filter((lines) => lines.some((line) => receiptGroupOf(line, now) === 'reached'))
      .map((lines) => lines[0]?.guestId),
  );
  const delivered = new Set(all.map((lines) => lines[0]?.guestId));
  const rows: WhoRow<T>[] = [
    ...all.map((lines) => ({
      guestId: lines[0]?.guestId ?? '',
      name: lines[0]?.name ?? null,
      lines: latestLines(lines),
    })),
    ...untold
      .filter((one) => !delivered.has(one.guestId))
      .map((one) => ({ guestId: one.guestId, name: one.name, lines: [] })),
  ];
  const sectionOf = ({ guestId, lines }: WhoRow<T>): WhoGroup => {
    if (guestId in told) return 'told';
    if (arrived.has(guestId) || Object.hasOwn(pageSeen, guestId)) return 'reached';
    const group = lines.length === 0 ? 'pageOnly' : guestGroupOf(lines, { now });
    return group === 'cant' && noEmail.includes(guestId) ? 'noEmail' : group;
  };
  const groups = WHO_ORDER.map((group) => ({
    group,
    guests: rows.filter((row) => sectionOf(row) === group),
  }));
  const count = (group: WhoGroup) => groups.find((one) => one.group === group)?.guests.length ?? 0;

  return { groups, reached: count('reached') + count('told'), of: rows.length };
}

function notReached(group: WhoGroup): boolean {
  return group !== 'told' && group !== 'reached';
}

export function showItems<T>(who: WhoItReached<T>): { key: Show; count: number }[] {
  const count = (group: WhoGroup) =>
    who.groups.find((one) => one.group === group)?.guests.length ?? 0;
  const groups = who.groups.filter((one) => notReached(one.group));

  return [
    { key: 'everyone', count: who.of },
    { key: 'notReached', count: groups.reduce((sum, one) => sum + one.guests.length, 0) },
    ...groups
      .filter((one) => one.guests.length > 0)
      .map((one) => ({ key: one.group, count: one.guests.length })),
    { key: 'reached', count: count('reached') + count('told') },
    { key: 'told', count: count('told') },
  ];
}

const ALWAYS: readonly Show[] = ['everyone', 'notReached', 'reached', 'told'];

/** The one time the Filter moves by itself: a group offered only while it has anyone, left with nobody, gives way to Not reached, or to Everyone once nobody is left not reached. */
export function showAfter<T>(who: WhoItReached<T>, show: Show): Show {
  const items = showItems(who);

  if (ALWAYS.includes(show) || items.some((item) => item.key === show)) return show;

  return (items.find((item) => item.key === 'notReached')?.count ?? 0) > 0
    ? 'notReached'
    : 'everyone';
}

export function shownGroups<T>(
  who: WhoItReached<T>,
  show: Show,
): { group: WhoGroup; guests: WhoRow<T>[] }[] {
  return who.groups.filter(
    (one) =>
      one.guests.length > 0 &&
      (show === 'everyone' ||
        (show === 'notReached' && notReached(one.group)) ||
        (show === 'reached' && (one.group === 'reached' || one.group === 'told')) ||
        one.group === show),
  );
}

export type AddressFix = 'fixEmail' | 'addEmail' | 'addPhone';

export type AddressUpdate = 'emailChanged' | 'emailAdded' | 'phoneAdded';

export const UPDATE_OF_FIX = {
  fixEmail: 'emailChanged',
  addEmail: 'emailAdded',
  addPhone: 'phoneAdded',
} as const satisfies Record<AddressFix, AddressUpdate>;

const NOT_SENT_FIXABLE: readonly (NotSentReason | null)[] = [
  'failed',
  'provider_blocked',
  'bouncing',
];

export function onlyEmailLackedPhone(lines: readonly { channel: string; lackedPhone?: boolean }[]) {
  return lines.length === 1 && lines[0]?.channel === 'email' && lines[0].lackedPhone === true;
}

export function showsMissingEmail(lines: readonly { channel: string; lacksEmail?: boolean }[]) {
  return !lines.some((line) => line.channel === 'email') && lines.some((line) => line.lacksEmail);
}

export function addressFixesOf(
  lines: readonly (Delivered & { channel: string; lackedPhone?: boolean; lacksEmail?: boolean })[],
  updated: readonly AddressUpdate[] = [],
): AddressFix[] {
  const email = lines.find((line) => line.channel === 'email');
  const phones = lines.filter((line) => line.channel !== 'email');
  const fixes: AddressFix[] = [];

  if (
    email != null &&
    (email.state === 'bounced' ||
      (email.state === 'not_sent' && NOT_SENT_FIXABLE.includes(email.reason)))
  )
    fixes.push('fixEmail');
  if ((email?.state === 'not_sent' && email.reason === 'no_address') || showsMissingEmail(lines))
    fixes.push('addEmail');
  if (
    onlyEmailLackedPhone(lines) ||
    phones.some((line) => line.state === 'not_sent' && line.reason === 'no_address')
  )
    fixes.push('addPhone');

  return fixes.filter((fix) => !updated.includes(UPDATE_OF_FIX[fix]));
}

export function againChannelsOf(
  fix: AddressFix,
  lines: readonly (Delivered & { channel: string })[],
): ('email' | 'sms' | 'whatsapp')[] {
  if (fix !== 'addPhone') return ['email'];

  const phones = lines
    .filter((line) => line.channel !== 'email' && line.reason === 'no_address')
    .map((line) => line.channel as 'sms' | 'whatsapp');

  return phones.length > 0 ? phones : ['sms'];
}

/** What a fix saves: the guest as they are, with only the address typed changed. Null when the address typed does not parse, for the field to say so. Companions go by id so each stays; a guest already on the list under that address is the same guest, so no duplicate is asked about. */
export function fixedGuestOf(
  guest: GuestDetails,
  fix: AddressFix,
  typed: string,
): GuestEdit | null {
  const address = typed.trim();
  const current = guest.mobile == null ? null : phoneFields(guest.mobile);
  const keep = {
    fullName: guest.fullName,
    email: guest.email,
    mobile: current == null ? null : { countryCode: current.country, number: current.number },
    companions: guest.companions.map((one) => ({ id: one.id, fullName: one.fullName })),
    allowDuplicate: true,
  };

  if (fix !== 'addPhone') return emailProblem(address) == null ? { ...keep, email: address } : null;

  const phone = address.startsWith('+') ? phoneFields(`+${address.replaceAll(/\D/gu, '')}`) : null;

  return phone == null
    ? null
    : { ...keep, mobile: { countryCode: phone.country, number: phone.number } };
}

/** The suppression that leaves a fixed address out of Send to {name} again, for its Not sent line; null when the check found them or the reason is one trying again can help. */
export function suppressedOf(
  check: Pick<GuestMessageCheck, 'cantBeTold'>,
  guestId: string,
): 'bouncing' | 'complained' | 'unsubscribed' | null {
  const reason = check.cantBeTold
    .find((one) => one.guestId === guestId)
    ?.reasons.find((one) => one.channel === 'email')?.reason;

  return reason === 'bouncing' || reason === 'complained' || reason === 'unsubscribed'
    ? reason
    : null;
}
