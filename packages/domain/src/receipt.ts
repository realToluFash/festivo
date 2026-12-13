import type { DeliveryState, NotSentReason } from '@soirely/api-client';

/** A group of Who it reached (sc-3966), in its order: the guests still to settle first, Reached last. A not-reached guest counts in the first that any of their channels is in. */
export type ReceiptGroup =
  | 'inProgress'
  | 'held'
  | 'bounced'
  | 'failed'
  | 'notConfirmed'
  | 'tooLate'
  | 'optedOut'
  | 'skipped'
  | 'cant'
  | 'reached';

export const RECEIPT_ORDER: readonly ReceiptGroup[] = [
  'inProgress',
  'held',
  'bounced',
  'failed',
  'notConfirmed',
  'tooLate',
  'optedOut',
  'skipped',
  'cant',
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
  optedOut: 'optedOut',
  skipped: 'skipped',
  cant: 'cantBeTold',
  reached: 'reached',
} as const satisfies Record<ReceiptGroup, string>;

/** A channel Sent this long ago with no receipt is Not confirmed rather than In progress (sc-3966, Decided 1 Nov, point 2). */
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
      return delivery.channel === 'sms' ? 'failed' : 'bounced';
    case 'not_sent':
      switch (delivery.reason) {
        case 'no_address':
          return 'cant';
        case 'unsubscribed':
        case 'opted_out':
        case 'no_whatsapp_consent':
          return 'optedOut';
        case 'bouncing':
        case 'complained':
          return 'skipped';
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
  const groups = lines.map((line) => receiptGroupOf(line, now));

  return told || groups.includes('reached')
    ? 'reached'
    : (RECEIPT_ORDER.find((group) => groups.includes(group)) ?? 'reached');
}

/** The groups with anyone in them, in order, each guest once with every line of theirs, keeping the API's order: by the guest's name. */
export function receiptGroups<T extends Delivered & { guestId: string }>(
  deliveries: readonly T[],
  { now, told = {} }: { now?: number | undefined; told?: Readonly<Record<string, unknown>> } = {},
): { group: ReceiptGroup; guests: T[][] }[] {
  const guests = byGuest(deliveries);
  const groupOf = (lines: T[]) =>
    guestGroupOf(lines, { now, told: lines[0] != null && lines[0].guestId in told });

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
