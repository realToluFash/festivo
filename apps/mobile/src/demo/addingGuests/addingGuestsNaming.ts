import { type Guest, byName, stateOf, totalsOf } from '../guestList/guestListRules.ts';
import { DRAWN, GROUPS, SORTED } from '../guestList/guestListSample.ts';
import { longListAt } from '../guestList/longList.ts';
import type { Seen } from '../overviewStages/overviewStagesVisit.ts';
import type { EventRoom } from './addingGuestsRoom.ts';

/** An event nearly as full as its plan allows. */
export const NAMING = {
  id: 'naming-ceremony',
  name: 'Morayo’s naming ceremony',
  type: 'religious',
  hosts: ['Bello family'],
  startsAt: '2026-11-14T13:00:00Z',
  endsAt: '2026-11-14T18:00:00Z',
} as const;

export function namingAt(): Seen {
  const seen = longListAt('planning', 'manager');

  return { ...seen, told: { ...seen.told, event: { ...seen.told.event, ...NAMING } } };
}

const FAMILY: Readonly<Record<string, string>> = {
  [GROUPS.groom]: 'Family',
  [GROUPS.bride]: 'Friends',
  [GROUPS.school]: 'Neighbours',
};
const COMPANIONS = 7;

/** The guests the boards draw and six more: 86 guests who bring seven, 12 of them not yet invited. */
export function namingGuests(): readonly Guest[] {
  const drawn = new Set(
    Object.values(DRAWN)
      .flat()
      .map((one) => one.name),
  );
  const others = SORTED.filter((one) => !drawn.has(one.name) && one.companions.length === 0);
  const last = (state: 'coming' | 'notYetInvited', count: number) =>
    others.filter((one) => stateOf(one) === state).slice(-count);
  let brings = COMPANIONS;

  return byName([
    ...SORTED.filter((one) => drawn.has(one.name)),
    ...last('coming', 5),
    ...last('notYetInvited', 1),
  ]).map((one) => {
    const companions = one.companions.slice(0, brings);
    brings -= companions.length;

    return {
      ...one,
      id: `naming.${one.id}`,
      group: one.group == null ? null : (FAMILY[one.group] ?? one.group),
      companions,
    };
  });
}

const PLAN = { plan: 'free', allowed: 100 } as const;

/** Only this event is near what its plan allows; the wedding's has no figure to come to. */
export function roomOf(
  { id, name }: { id: string; name: string },
  guests: readonly Guest[],
): EventRoom | null {
  return id === NAMING.id ? { ...PLAN, event: name, listed: totalsOf(guests).people } : null;
}
