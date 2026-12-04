import type { DeliveryState, NotSentReason } from '@soirely/api-client';

/** A group of an opened send's receipt (sc-3974), as Who it reached orders them: the guests still to settle first, Reached last. */
export type ReceiptGroup =
  'inProgress' | 'bounced' | 'failed' | 'notSent' | 'optedOut' | 'cant' | 'reached';

export const RECEIPT_ORDER: readonly ReceiptGroup[] = [
  'inProgress',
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
  bounced: 'bounced',
  failed: 'failed',
  notSent: 'notSent',
  optedOut: 'optedOut',
  cant: 'cantBeTold',
  reached: 'reached',
} as const satisfies Record<ReceiptGroup, string>;

type Delivered = { state: DeliveryState; reason: NotSentReason | null };

export function receiptGroupOf(delivery: Delivered): ReceiptGroup {
  switch (delivery.state) {
    case 'queued':
      return 'inProgress';
    case 'bounced':
      return 'bounced';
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

/** The groups with anyone in them, in order, each keeping the API's order: by the guest's name. */
export function receiptGroups<T extends Delivered>(
  deliveries: readonly T[],
): { group: ReceiptGroup; deliveries: T[] }[] {
  return RECEIPT_ORDER.map((group) => ({
    group,
    deliveries: deliveries.filter((delivery) => receiptGroupOf(delivery) === group),
  })).filter((one) => one.deliveries.length > 0);
}

/** The legend leads with who it reached, then the groups below in their order, as the demo draws it. */
export function legendOrder<T extends { group: ReceiptGroup }>(groups: readonly T[]): T[] {
  return [
    ...groups.filter((one) => one.group === 'reached'),
    ...groups.filter((one) => one.group !== 'reached'),
  ];
}
