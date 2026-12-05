import type { DeliveryState, NotSentReason } from '@soirely/api-client';

/** A group of an opened send's receipt (sc-3974), as Who it reached orders them: the guests still to settle first, Reached last. */
export type ReceiptGroup =
  'inProgress' | 'held' | 'bounced' | 'failed' | 'notSent' | 'optedOut' | 'cant' | 'reached';

export const RECEIPT_ORDER: readonly ReceiptGroup[] = [
  'inProgress',
  'held',
  'bounced',
  'failed',
  'notSent',
  'optedOut',
  'cant',
  'reached',
];

/** Each group's word, as a key under `eventMessages.receipt` that each client reads with its own `t`. */
export const RECEIPT_GROUP_KEY = {
  inProgress: 'inProgress',
  held: 'held',
  bounced: 'bounced',
  failed: 'failed',
  notSent: 'notSent',
  optedOut: 'optedOut',
  cant: 'cantBeTold',
  reached: 'reached',
} as const satisfies Record<ReceiptGroup, string>;

type Delivered = {
  state: DeliveryState;
  reason: NotSentReason | null;
  held?: string | null;
  channel?: string;
};

export function receiptGroupOf(delivery: Delivered): ReceiptGroup {
  switch (delivery.state) {
    case 'queued':
      return delivery.held === 'credits' ? 'held' : 'inProgress';
    case 'bounced':
      return delivery.channel === 'sms' ? 'failed' : 'bounced';
    case 'not_sent':
      switch (delivery.reason) {
        case 'no_address':
        case 'no_whatsapp_consent':
          return 'cant';
        case 'unsubscribed':
        case 'opted_out':
          return 'optedOut';
        case 'bouncing':
        case 'complained':
        case 'provider_blocked':
        case 'too_late':
          return 'notSent';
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

/** A guest told more than one way is Reached when any of them got there, and otherwise in the first group, in Who it reached order, that any of their lines is in (sc-112821). */
export function guestGroupOf(lines: readonly Delivered[]): ReceiptGroup {
  const groups = lines.map(receiptGroupOf);

  return groups.includes('reached')
    ? 'reached'
    : (RECEIPT_ORDER.find((group) => groups.includes(group)) ?? 'reached');
}

/** The groups with anyone in them, in order, each guest once with every line of theirs, keeping the API's order: by the guest's name. */
export function receiptGroups<T extends Delivered & { guestId: string }>(
  deliveries: readonly T[],
): { group: ReceiptGroup; guests: T[][] }[] {
  const guests = byGuest(deliveries);

  return RECEIPT_ORDER.map((group) => ({
    group,
    guests: guests.filter((lines) => guestGroupOf(lines) === group),
  })).filter((one) => one.guests.length > 0);
}

/** The legend leads with who it reached, then the groups below in their order, as the demo draws it. */
export function legendOrder<T extends { group: ReceiptGroup }>(groups: readonly T[]): T[] {
  return [
    ...groups.filter((one) => one.group === 'reached'),
    ...groups.filter((one) => one.group !== 'reached'),
  ];
}
