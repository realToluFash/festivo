import { ApiError, type LedEvent } from '@soirely/api-client';

import { api } from '../api.ts';
import { faceFor, faceOf, type MemberFace } from './membersSummary.ts';

/** The Ask shows this many, then "and {n} more"; it never scrolls inside itself (sc-614). */
export const SHOWN_AT_MOST = 5;

/** The server's handover.choose_recipient: somebody began leading an event while the Ask stood open. */
export function refusedHandTo(error: unknown): boolean {
  return error instanceof ApiError && error.status === 422 && 'handTo' in error.fieldErrors();
}

export function firstFew(events: readonly LedEvent[]): { shown: LedEvent[]; more: number } {
  return {
    shown: events.slice(0, SHOWN_AT_MOST),
    more: Math.max(0, events.length - SHOWN_AT_MOST),
  };
}

export interface Taker {
  id: string;
  name: string;
  face: MemberFace;
}

export type Work =
  | { state: 'checking' }
  | { state: 'notLoaded' }
  | { state: 'loaded'; events: LedEvent[]; offered: Taker[]; viewer: string | null };

export async function workOf(
  organisation: string,
  departing: string | 'self',
): Promise<Omit<Extract<Work, { state: 'loaded' }>, 'state'>> {
  if (departing === 'self') {
    const { events, takers } = await api.myWork(organisation);
    const offered = takers.map((one) => ({
      id: one.id,
      name: one.name,
      face: faceFor(one.name, one.userId),
    }));

    return { events, offered, viewer: null };
  }

  const [events, members] = await Promise.all([
    api.memberWork(organisation, departing),
    api.everyMember(organisation, 'active'),
  ]);
  const offered = members
    .filter((one) => one.status === 'active' && one.id !== departing)
    .map((one) => ({ id: one.id, name: one.user.name, face: faceOf(one) }));

  return { events, offered, viewer: members.find((one) => one.self)?.id ?? null };
}
