import type { GuestMessageRow } from '@soirely/api-client';

export type ListSection = 'scheduled' | 'sending' | 'needsYou' | 'done';

/** Where a conversation's row sits, from its newest message whichever session sent it (sc-182578). */
export function messageSection(
  newest: Pick<GuestMessageRow, 'state' | 'sending' | 'kind' | 'reached' | 'deliveries'>,
  marked: 'needsYou' | 'done' | undefined,
): ListSection {
  if (newest.state === 'scheduled') return 'scheduled';
  if (newest.state === 'countdown' || newest.sending) return 'sending';
  if (newest.kind === 'change') return newest.reached < newest.deliveries ? 'needsYou' : 'done';

  return marked === 'needsYou' ? 'needsYou' : 'done';
}
