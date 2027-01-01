import type { GuestMessageRow } from '@soirely/api-client';
import { listSection } from '@soirely/domain';

export type MessageSection = 'scheduled' | 'sending' | 'needsYou' | 'done';

/** The web's list section, with the app's Needs you: a change some guests have not had, or a row marked as needing the host. */
export function messageSection(
  newest: Pick<GuestMessageRow, 'state' | 'sending' | 'kind' | 'reached' | 'deliveries'>,
  marked: 'needsYou' | 'done' | undefined,
): MessageSection {
  const section = listSection(newest);

  if (section !== 'done') return section;
  if (newest.kind === 'change') return newest.reached < newest.deliveries ? 'needsYou' : 'done';

  return marked === 'needsYou' ? 'needsYou' : 'done';
}
