import {
  MESSAGES_AT,
  changed,
  draftOf,
  freshId,
  keepInbox,
  keptInbox,
  setAside,
} from './messages.ts';
import { adopt, choseAudience, idOf } from './messagesChoose.ts';
import {
  type Party,
  type PicksStart,
  type PicksWorld,
  asksNothing,
  chooseFor,
  isClosed,
  pickOf,
  shownCourses,
  spotOf,
} from './seePicks.ts';

/** sc-216604: Write to them, from Who hasn't picked to New message and back. */
interface Owed {
  party: string;
  person: string;
  course: string;
}

/** The picks guests can still make themselves on this list: a first pick, or a Menu changed one, on a course they choose that is open. */
function owedOn(world: PicksWorld, courseId: string | null): Owed[] {
  const courses = shownCourses(world).filter(
    (course) =>
      !asksNothing(course) &&
      !isClosed(world, course.id) &&
      (courseId == null || course.id === courseId),
  );

  return world.people.flatMap((person) =>
    courses.flatMap((course) => {
      const { kind } = spotOf(world, course, person);

      return kind === 'none' || kind === 'changed'
        ? [{ party: person.party, person: person.id, course: course.id }]
        : [];
    }),
  );
}

/** Who Write to them chooses: each party's lead once, never a companion. */
export function leadsOwing(world: PicksWorld, courseId: string | null): Party[] {
  const owing = new Set(owedOn(world, courseId).map((one) => one.party));

  return world.parties.filter((party) => owing.has(party.id));
}

export const writeOffered = (
  first: Pick<PicksStart, 'access' | 'writes'>,
  world: PicksWorld,
  courseId: string | null,
): boolean => first.writes && first.access !== 'counts' && leadsOwing(world, courseId).length > 0;

/** Everyone who still could has answered. */
export function allAnswered(world: PicksWorld): PicksWorld {
  return owedOn(world, null).reduce(
    (now, { course, person }) =>
      pickOf(now, course, person)?.kind === 'kitchen'
        ? now
        : chooseFor(now, course, person, { kind: 'kitchen' }),
    world,
  );
}

const mailOf = (name: string): string =>
  `${name
    .normalize('NFD')
    .replace(/[^A-Za-z ]/gu, '')
    .toLowerCase()
    .replaceAll(' ', '.')}@example.com`;

/** Opens New message with these leads chosen, Subject and Message blank, and ‹ See picks back to the list at `from`; a message already started waits in Messages. Returns where to go. */
export function openWriteTo(leads: readonly Party[], from: string): string {
  adopt(
    leads.map(({ id, replier }) => ({
      id: `picks-${id}`,
      name: replier,
      email: mailOf(replier),
      mobile: true,
      flag: null,
    })),
  );
  const inbox = setAside(keptInbox());
  const to = choseAudience(leads.map((lead) => idOf(lead.replier)));

  keepInbox(
    changed(inbox, {
      kind: 'compose',
      draft: { ...draftOf(to, 'write', false, freshId(inbox)), from },
    }),
  );

  return MESSAGES_AT;
}

let left: { at: string; world: PicksWorld } | null = null;

/** The list as it was left for the composer, read again on the way back. */
export function leaveList(at: string, world: PicksWorld): void {
  left = { at, world };
}

export function listLeft(at: string): PicksWorld | null {
  return left?.at === at ? left.world : null;
}

/** What the two pages tell each other with the address: arriving in the composer, and back on the list. */
export const TO_COMPOSER = { writeToThem: 'composer' } as const;
export const TO_LIST = { writeToThem: 'list' } as const;

export function cameFor(state: unknown, to: typeof TO_COMPOSER | typeof TO_LIST): boolean {
  return (
    typeof state === 'object' &&
    state != null &&
    'writeToThem' in state &&
    state.writeToThem === to.writeToThem
  );
}
