import { type Guest, byName, stateOf, totalsOf } from '../guestList/guestListRules.ts';
import { DRAWN, GROUPS, SORTED } from '../guestList/guestListSample.ts';
import { longListAt } from '../guestList/longList.ts';
import type { Seen } from '../overviewStages/overviewStagesVisit.ts';
import type { EventRoom } from './addingGuestsRoom.ts';

/** An event nearly as full as its plan allows. */
const NAMING = {
  id: 'naming-ceremony',
  name: 'Morayo’s naming ceremony',
  type: 'religious',
  hosts: ['Bello family'],
  startsAt: '2026-11-14T13:00:00Z',
  endsAt: '2026-11-14T18:00:00Z',
} as const;

/** One nearly as full as any event can be, on a plan with no limit. */
const GALA = {
  ...NAMING,
  id: 'gala-of-tables',
  name: 'Lagos children’s hospital gala',
  type: 'gala',
  hosts: ['Bello Foundation'],
} as const;

const FAMILY: Readonly<Record<string, string>> = {
  [GROUPS.groom]: 'Family',
  [GROUPS.bride]: 'Friends',
  [GROUPS.school]: 'Neighbours',
};
const PATRONS: Readonly<Record<string, string>> = {
  [GROUPS.groom]: 'Sponsors',
  [GROUPS.bride]: 'Patrons',
  [GROUPS.school]: 'Volunteers',
};
const COMPANIONS = 7;
/** A table of ten: a guest and nine companions. */
const AT_A_TABLE = 9;
const GALA_COMPANIONS = 8993;

/** The guests the boards draw and `coming` more, with one not yet invited, who bring seven companions between them. */
function namingGuests(coming: number): readonly Guest[] {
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
    ...last('coming', coming),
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

/** A thousand guests, nearly all with a table of their own: 9,993 people. */
function galaGuests(): readonly Guest[] {
  let brings = GALA_COMPANIONS;

  return SORTED.map((one) => {
    const id = `gala.${one.id}`;
    const count = Math.min(AT_A_TABLE, brings);
    brings -= count;

    return {
      ...one,
      id,
      group: one.group == null ? null : (PATRONS[one.group] ?? one.group),
      companions: Array.from(
        { length: count },
        (_unused, at) => one.companions[at] ?? { id: `${id}.${at + 1}`, name: null, allergies: [] },
      ),
    };
  });
}

type Limits = Omit<EventRoom, 'event' | 'listed'>;

const MOST_ON_ANY_PLAN = 10_000;

const FREE: Limits = {
  plan: 'free',
  allowed: 100,
  raised: null,
  lift: { plan: 'solo', allowed: MOST_ON_ANY_PLAN },
  mostOnAnyPlan: MOST_ON_ANY_PLAN,
  mayChangePlan: false,
};

interface Full {
  event: { id: string } & Partial<Seen['told']['event']>;
  guests: () => readonly Guest[];
  limits: Limits;
}

export type FullEvent = 'naming' | 'billing' | 'raised' | 'ceiling';

/** The events seven more people would fill, each an event of its own so that one visit keeps them apart. */
const FULL: Readonly<Record<FullEvent, Full>> = {
  naming: { event: NAMING, guests: () => namingGuests(5), limits: FREE },
  billing: {
    event: { ...NAMING, id: 'naming-ceremony-billing' },
    guests: () => namingGuests(5),
    limits: { ...FREE, mayChangePlan: true },
  },
  raised: {
    event: { ...NAMING, id: 'naming-ceremony-raised' },
    guests: () => namingGuests(55),
    limits: {
      ...FREE,
      allowed: 150,
      raised: { planAllowed: 100, endsAt: '2026-12-19T00:00:00Z' },
      lift: null,
    },
  },
  ceiling: {
    event: GALA,
    guests: galaGuests,
    limits: { ...FREE, plan: 'enterprise', allowed: null, lift: null },
  },
};

export function fullAt(key: FullEvent): Seen {
  const seen = longListAt('planning', 'manager');

  return { ...seen, told: { ...seen.told, event: { ...seen.told.event, ...FULL[key].event } } };
}

export function fullGuests(key: FullEvent): readonly Guest[] {
  return FULL[key].guests();
}

/** Only these events are near what they can have; the wedding's has no figure to come to. */
export function roomOf(
  { id, name }: { id: string; name: string },
  guests: readonly Guest[],
): EventRoom | null {
  const full = Object.values(FULL).find(({ event }) => event.id === id);

  return full == null ? null : { ...full.limits, event: name, listed: totalsOf(guests).people };
}
