import { type SeatNote, brokenNotes } from './seatingNotes.ts';
import { type Needs, brokenNeeds } from './roomFeatures.ts';
import {
  type Chair,
  type Item,
  type Party,
  type Plan,
  firstFree,
  isTable,
  membersOf,
  samplePlan,
  sampleTray,
  sideBySide,
} from './seating.ts';
import {
  type Check,
  type Choices,
  type ListPerson,
  type ListRead,
  type ListWorld,
  plain,
} from './seatList.ts';

export interface OtherGuest {
  id: string;
  name: string;
  host: string | null;
  reply: 'notSure' | 'noReply' | 'notComing';
}

export interface GuestsBeyond {
  others: readonly OtherGuest[];
  held: readonly string[];
}

export const WEDDING_BEYOND: GuestsBeyond = {
  others: [
    { id: 'fatima2', name: 'Fatima Bello', host: 'Aisha Bello', reply: 'notSure' },
    { id: 'yusuf', name: 'Yusuf Danjuma', host: null, reply: 'notComing' },
  ],
  held: [],
};

/** The sample's seated guests came in twos, in chair order; the plan itself does not say who with. */
const CAME_WITH = new Map(
  samplePlan()
    .items.filter((item) => item.kind !== 'row')
    .flatMap((item) => {
      const names = item.chairs.flatMap((chair) => (chair.who == null ? [] : [chair.who]));

      return names.flatMap((name, at): [string, string][] => {
        const before = names[at - 1];
        return at % 2 === 1 && before != null ? [[name, before]] : [];
      });
    }),
);
const LEADS = new Map(sampleTray().map((party) => [party.id, party.name]));

function hostOf(chair: Chair): string | null {
  if (chair.host != null) return chair.host;
  if (chair.party == null) return CAME_WITH.get(chair.who ?? '') ?? null;
  const lead = LEADS.get(chair.party);

  return lead == null || lead === chair.who ? null : lead;
}

interface Found extends Omit<ListPerson, 'host'> {
  hostName: string | null;
}

function seatedAt(item: Item): Found[] {
  return item.chairs.flatMap((chair, index): Found[] => {
    if (chair.state !== 'taken' && chair.state !== 'held') return [];
    const beside = item.chairs
      .slice(0, index)
      .reverse()
      .find((one) => one.state === 'taken' && one.who != null)?.who;
    const hostName = chair.who == null ? (beside ?? null) : hostOf(chair);

    return [
      {
        id: `${item.id}.${index}`,
        name: chair.who ?? `Guest of ${beside ?? item.name}`,
        hostName,
        seat: item.id,
        chair: index,
        party: chair.party ?? null,
        reply: chair.state === 'held' ? 'held' : (chair.reply ?? 'coming'),
        unnamed: chair.who == null || chair.unnamed === true,
      },
    ];
  });
}

function waiting(party: Party, held: readonly string[]): Found[] {
  const lead = party.behind !== true;
  const members = membersOf(party);
  const named = members.length - (party.unnamed ?? 0);

  return members.map((name, at) => ({
    id: lead && at === 0 ? party.id : `${party.id}-${name}-${at}`,
    name,
    hostName: lead && at === 0 ? null : party.name,
    seat: null,
    chair: null,
    party: party.id,
    reply: held.includes(name) ? 'held' : party.reply,
    unnamed: at >= named,
  }));
}

export function worldOf(plan: Plan, tray: readonly Party[], beyond: GuestsBeyond): ListWorld {
  const onPlan = new Set(plan.items.flatMap((item) => item.chairs.map((chair) => chair.party)));
  const found: Found[] = [
    ...plan.items.flatMap(seatedAt),
    ...tray.flatMap((party) => waiting(party, beyond.held)),
    ...beyond.others
      .filter((one) => !onPlan.has(one.id))
      .map(({ host, ...one }) => ({
        ...one,
        hostName: host,
        seat: null,
        chair: null,
        party: one.id,
        unnamed: false,
      })),
  ];
  const idOf = new Map([...found].reverse().map((one) => [one.name, one.id]));

  return {
    tables: plan.items.filter(isTable).map((item) => ({
      id: item.id,
      name: item.name,
      chairs: item.chairs.length,
      unusable: item.chairs.filter((chair) => chair.state === 'unusable').length,
    })),
    people: found.map(({ hostName, ...one }) => ({
      ...one,
      host: hostName == null ? null : (idOf.get(hostName) ?? null),
    })),
    places: Object.fromEntries(plan.items.map((item) => [item.id, item.name])),
  };
}

interface Seat {
  table: string;
  chair: number;
}

export interface SeatMove {
  who: string;
  party: string | null;
  to: Seat;
  was: (Seat & { held: Chair }) | null;
}

const emptied = (chair: Chair): Chair => ({
  state: 'empty',
  ...(chair.space === true && { space: true }),
});

function withChairs(plan: Plan, changes: readonly (readonly [Seat, Chair])[]): Plan {
  return {
    ...plan,
    items: plan.items.map((item) => {
      const here = new Map(
        changes.filter(([at]) => at.table === item.id).map(([at, chair]) => [at.chair, chair]),
      );

      return here.size === 0
        ? item
        : { ...item, chairs: item.chairs.map((chair, index) => here.get(index) ?? chair) };
    }),
  };
}

const chairAt = (plan: Plan, seat: Seat): Chair | undefined =>
  plan.items.find((item) => item.id === seat.table)?.chairs[seat.chair];

function seatsHeld(plan: Plan): Map<string, number> {
  const count = new Map<string, number>();

  for (const chair of plan.items.flatMap((item) => item.chairs)) {
    if (chair.who == null || chair.party == null) continue;
    const key = `${chair.party}|${chair.who}`;
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  return count;
}

export function trayAfter(tray: readonly Party[], before: Plan, after: Plan): Party[] {
  const was = seatsHeld(before);
  const seated = seatsHeld(after);

  return tray.flatMap((party) => {
    const left = new Map<string, number>();
    const stays = (name: string): boolean => {
      const key = `${party.id}|${name}`;
      const n = left.get(key) ?? (seated.get(key) ?? 0) - (was.get(key) ?? 0);
      left.set(key, n - 1);
      return n <= 0;
    };
    const behind = party.behind === true || !stays(party.name);
    const named = party.companions.length - (party.unnamed ?? 0);
    const rest = party.companions
      .map((name, at) => ({ name, at }))
      .filter((one) => stays(one.name));

    if (rest.length === party.companions.length && behind === (party.behind === true))
      return [party];
    if (behind && rest.length === 0) return [];
    const { unnamed: _unnamed, ...kept } = party;
    const unnamed = rest.filter((one) => one.at >= named).length;

    return [
      {
        ...kept,
        companions: rest.map((one) => one.name),
        ...(behind && { behind: true }),
        ...(unnamed > 0 && { unnamed }),
      },
    ];
  });
}

/** One save: everyone who changes seat leaves their old chair first, then each party sits side by side where there is room. */
export function seatedFromList(
  plan: Plan,
  tray: readonly Party[],
  check: Check,
): { plan: Plan; tray: Party[]; moves: SeatMove[] } {
  const movers = check.changed.flatMap((pid) => {
    const person = check.people.get(pid);
    const to = check.places.get(pid)?.to;

    return person == null || to == null ? [] : [{ person, to }];
  });
  const fromOf = (person: ListPerson): Seat | null =>
    person.seat == null || person.chair == null
      ? null
      : { table: person.seat, chair: person.chair };
  let next = withChairs(
    plan,
    movers.flatMap(({ person }) => {
      const seat = fromOf(person);
      const chair = seat == null ? null : chairAt(plan, seat);

      return seat == null || chair == null ? [] : [[seat, emptied(chair)] as const];
    }),
  );
  const parties = new Map<string, { to: string; who: ListPerson[] }>();

  for (const { person, to } of movers) {
    const key = `${to}|${person.host ?? person.id}`;
    const party = parties.get(key) ?? { to, who: [] };
    party.who.push(person);
    parties.set(key, party);
  }
  /** Chairs this save empties go last, so an Undo finds as many of them free as it can. */
  const unleft = (item: Item): Item => ({
    ...item,
    chairs: item.chairs.map((chair, index) =>
      movers.some(({ person }) => person.seat === item.id && person.chair === index)
        ? { ...chair, state: 'unusable' }
        : chair,
    ),
  });
  const moves: SeatMove[] = [];

  for (const { to, who } of [...parties.values()].sort((a, b) => b.who.length - a.who.length)) {
    const item = next.items.find((one) => one.id === to);
    if (item == null) continue;
    const chairs =
      sideBySide(unleft(item), who.length) ??
      sideBySide(item, who.length) ??
      firstFree(item, who.length);
    const seats = who.flatMap((person, at): (readonly [Seat, Chair])[] => {
      const index = chairs[at];
      if (index == null) return [];
      const seat = { table: to, chair: index };
      const from = fromOf(person);
      const held = from == null ? undefined : chairAt(plan, from);
      const host = person.host == null ? null : check.people.get(person.host)?.name;

      moves.push({
        who: person.name,
        party: person.party,
        to: seat,
        was: from == null || held == null ? null : { ...from, held },
      });
      return [
        [
          seat,
          {
            state: person.reply === 'held' ? 'held' : 'taken',
            who: person.name,
            ...(person.party != null && { party: person.party }),
            ...(host != null && { host }),
            ...((person.reply === 'notSure' || person.reply === 'noReply') && {
              reply: person.reply,
            }),
            ...(person.unnamed && { unnamed: true as const }),
            ...(item.chairs[index]?.space === true && { space: true }),
          },
        ],
      ];
    });
    next = withChairs(next, seats);
  }

  return { plan: next, tray: trayAfter(tray, plan, next), moves };
}

/** The marks of an open Auto-seat proposal, back on the chairs that are free again. */
function proposedAgain(plan: Plan, was: Plan): Plan {
  return withChairs(
    plan,
    was.items.flatMap((item) =>
      item.chairs.flatMap(({ proposed, proposedParty }, index) => {
        const seat = { table: item.id, chair: index };
        const chair = chairAt(plan, seat);

        return proposed == null || chair?.state !== 'empty'
          ? []
          : [[seat, { ...chair, proposed, proposedParty }] as const];
      }),
    ),
  );
}

export interface Stay {
  who: string;
  at: string;
  /** Their old chair was taken, at this table; null when their own seat changed since. */
  taken: string | null;
}

/** Undo puts back everyone it can (sc-4025): whoever's seat changed since stays, and so does anyone whose old chair is taken, even by someone from this list who had to stay. */
export function listUndone(
  now: Plan,
  saved: { plan: Plan; tray: readonly Party[]; moves: readonly SeatMove[] },
): { plan: Plan; tray: Party[]; back: number; stays: Stay[] } {
  const isThere = (move: SeatMove): boolean => {
    const chair = chairAt(now, move.to);
    return chair?.who === move.who && (chair.party ?? null) === move.party;
  };
  const nameAt = (table: string): string =>
    now.items.find((item) => item.id === table)?.name ?? table;
  const seatNow = (move: SeatMove): string | null =>
    now.items.find((item) =>
      item.chairs.some((chair) => chair.who === move.who && (chair.party ?? null) === move.party),
    )?.name ?? null;
  const same = (a: Seat, b: Seat): boolean => a.table === b.table && a.chair === b.chair;
  const stays: Stay[] = saved.moves
    .filter((move) => !isThere(move))
    .flatMap((move) => {
      const at = seatNow(move);
      return at == null ? [] : [{ who: move.who, at, taken: null }];
    });
  let back = saved.moves.filter(isThere);

  for (;;) {
    const free = (seat: Seat): boolean =>
      chairAt(now, seat)?.state === 'empty' || back.some((move) => same(move.to, seat));
    const blocked = back.filter((move) => move.was != null && !free(move.was));

    if (blocked.length === 0) break;
    back = back.filter((move) => !blocked.includes(move));
    for (const move of blocked)
      stays.push({
        who: move.who,
        at: nameAt(move.to.table),
        taken: nameAt(move.was?.table ?? ''),
      });
  }
  const cleared = withChairs(
    now,
    back.flatMap((move) => {
      const chair = chairAt(now, move.to);
      return chair == null ? [] : [[move.to, emptied(chair)] as const];
    }),
  );
  const plan = proposedAgain(
    withChairs(
      cleared,
      back.flatMap((move) => (move.was == null ? [] : [[move.was, move.was.held] as const])),
    ),
    saved.plan,
  );

  return { plan, tray: trayAfter(saved.tray, saved.plan, plan), back: back.length, stays };
}

/** The notes and needs the result would break, in Seating's own words, only where this list moved someone. */
export function brokenByList(
  after: Plan,
  check: Check,
  notes: readonly SeatNote[],
  needs: Needs,
): string[] {
  const moved = new Set(check.changed.map((pid) => check.people.get(pid)?.name));

  return [
    ...brokenNotes(after, notes)
      .filter(({ note }) => moved.has(note.a) || moved.has(note.b))
      .map((one) => one.words),
    ...brokenNeeds(after, needs)
      .filter((one) => moved.has(one.guest))
      .map((one) => `${one.guest}: ${one.words}`),
  ];
}

export type PlanChange =
  | { kind: 'gone'; table: string }
  | { kind: 'renamed'; table: string; to: string }
  | { kind: 'filled'; table: string; more: number }
  | { kind: 'notComing' | 'removed' | 'unseated'; who: string }
  | { kind: 'moved'; who: string; table: string };

/** Who each person is in the plan as it is now: a seated guest's id is their chair's, so it changes when they move. */
function sameNow(
  before: Iterable<ListPerson>,
  after: Iterable<ListPerson>,
): ReadonlyMap<string, ListPerson> {
  const keyOf = (one: ListPerson): string => `${one.party ?? ''}|${one.name}`;
  const waiting = new Map<string, ListPerson[]>();

  for (const one of after) waiting.set(keyOf(one), [...(waiting.get(keyOf(one)) ?? []), one]);
  return new Map(
    [...before].flatMap((one) => {
      const now = waiting.get(keyOf(one))?.shift();
      return now == null ? [] : [[one.id, now] as const];
    }),
  );
}

/** The planner's choices on the plan as it is now; a choice about someone no longer on the guest list goes. */
export function choicesKept(choices: Choices, before: ListWorld, after: ListWorld): Choices {
  const now = sameNow(before.people, after.people);
  const known = new Set(before.people.map((one) => one.id));
  const rekeyed = <T>(part: Readonly<Record<string, T>>): Record<string, T> =>
    Object.fromEntries(
      Object.entries(part).flatMap(([pid, value]) => {
        const id = now.get(pid)?.id;
        return id == null ? [] : [[id, value]];
      }),
    );

  return {
    ...choices,
    person: Object.fromEntries(
      Object.entries(choices.person).flatMap(([line, picked]) => {
        const id = known.has(picked) ? now.get(picked)?.id : picked;
        return id == null ? [] : [[line, id]];
      }),
    ),
    twice: rekeyed(choices.twice),
    out: rekeyed(choices.out),
    move: rekeyed(choices.move),
  };
}

/** What changed since the review that this list touches; nothing here means the save still fits. */
export function planChanges(
  read: ListRead,
  before: Check,
  after: Check,
  places: ListWorld['places'],
): PlanChange[] {
  const used = new Set([...before.places.values()].map((place) => place.to));
  const written = new Set(
    read.lines.flatMap((line) => (line.kind === 'name' ? [plain(line.written)] : [])),
  );
  const tables = [...before.tables.values()]
    .filter((table) => used.has(table.id))
    .flatMap((table): PlanChange[] => {
      const now = after.tables.get(table.id);
      const more =
        [...after.people.values()].filter((one) => one.seat === table.id).length -
        [...before.people.values()].filter((one) => one.seat === table.id).length;
      const room = after.room.get(table.id);

      if (now == null) return [{ kind: 'gone', table: table.name }];
      if (now.name !== table.name) return [{ kind: 'renamed', table: table.name, to: now.name }];
      return more > 0 && room != null && room.need > room.cap
        ? [{ kind: 'filled', table: table.name, more }]
        : [];
    });
  const now = sameNow(before.people.values(), after.people.values());
  const people = [...before.people.values()]
    .filter((one) => before.places.has(one.id) || written.has(plain(one.name)))
    .flatMap((one): PlanChange[] => {
      const who = one.name;
      const is = now.get(one.id);

      if (is == null) return [{ kind: 'removed', who }];
      if (is.reply === 'notComing')
        return one.reply === 'notComing' ? [] : [{ kind: 'notComing', who }];
      if (is.seat === one.seat) return [];
      if (is.seat != null) return [{ kind: 'moved', who, table: places[is.seat] ?? '' }];
      return one.seat != null && places[one.seat] != null ? [{ kind: 'unseated', who }] : [];
    });

  return [...tables, ...people];
}
