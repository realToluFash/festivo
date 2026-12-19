import type { WhoGroup } from './receipt.ts';

interface BeforeDelivery {
  channel: string;
  state: string;
  reason: string | null;
  held?: string | null;
  recovery?: boolean;
}

export function beforeAddressFixesAllowed(group: WhoGroup): boolean {
  return group !== 'held' && group !== 'tooLate';
}

export type BeforeLineKind = 'held' | 'tooLate' | 'notReached';

export type BeforeUnder = 'heldNoCredits' | 'tooLateNoCredits';

export type BeforeInsetKind = 'held' | 'tooLate';

const heldOf = (delivery: BeforeDelivery): boolean =>
  delivery.state === 'queued' && delivery.held === 'credits';

const tooLateOf = (delivery: BeforeDelivery): boolean =>
  delivery.state === 'not_sent' && delivery.reason === 'too_late';

const creditsRanOut = (delivery: BeforeDelivery): boolean =>
  tooLateOf(delivery) && delivery.held === 'credits';

const noEmailOf = (delivery: BeforeDelivery): boolean =>
  delivery.channel === 'email' && delivery.state === 'not_sent' && delivery.reason === 'no_address';

/** Before you come's own lines in Who it reached (sc-4329): a text held for credits, or dropped once the credits ran out, says why under its status, under a key in `eventMessages.automatic`, and a guest it could not email reads Not reached. Null reads as any send's line. */
export function beforeLineOf(
  delivery: BeforeDelivery,
): { kind: BeforeLineKind; under: BeforeUnder | null } | null {
  if (heldOf(delivery)) return { kind: 'held', under: 'heldNoCredits' };
  if (tooLateOf(delivery))
    return { kind: 'tooLate', under: creditsRanOut(delivery) ? 'tooLateNoCredits' : null };
  if (noEmailOf(delivery)) return { kind: 'notReached', under: null };

  return null;
}

/** A guest it texted reads by their texts alone; the email it had no address for shows only when nothing else went. */
export function beforeLines<D extends BeforeDelivery>(lines: readonly D[]): readonly D[] {
  if (lines.some((line) => line.recovery)) {
    return [...lines.filter((line) => !noEmailOf(line)), ...lines.filter(noEmailOf)];
  }
  const others = lines.filter((delivery) => !noEmailOf(delivery));

  return others.length > 0 ? others : lines;
}

/** Over the list while its texts wait for credits, or once the credits ran out at the start; its line is the key in `eventMessages.automatic` its kind's lines have under them. */
export function beforeInsetOf(
  deliveries: readonly BeforeDelivery[],
): { kind: BeforeInsetKind; line: BeforeUnder } | null {
  if (deliveries.some(heldOf)) return { kind: 'held', line: 'heldNoCredits' };
  if (deliveries.some(creditsRanOut)) return { kind: 'tooLate', line: 'tooLateNoCredits' };

  return null;
}
