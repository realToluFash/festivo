import { chosenAudience } from '../messages/ToAudience.ts';
import { type Action } from '../messages/MessagesModel.ts';
import { PICKABLE, seat } from '../messages/ToSample.ts';
import {
  type MenuStart,
  type MenuWorld,
  type Party,
  choose,
  isClosed,
  slug,
  spotOf,
} from './menuPicksModel.ts';

/** sc-216604: Write to them, from Who hasn't picked to New message and back. */
/** The picks guests can still make themselves: a first pick, or a Menu changed one, on a course they choose that is open. */
function owed(world: MenuWorld): { party: string; person: string; course: string }[] {
  const courses = world.courses.filter(
    (course) => course.asksNothing !== true && !isClosed(world, course),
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
export function leadsOwing(world: MenuWorld): Party[] {
  const owing = new Set(owed(world).map((one) => one.party));

  return world.parties.filter((party) => owing.has(party.id));
}

export const writeOffered = (
  start: { access: MenuStart['access']; writes: boolean },
  world: MenuWorld,
): boolean => start.writes && start.access !== 'counts' && leadsOwing(world).length > 0;

/** Everyone who still could has answered. */
export function allAnswered(world: MenuWorld): MenuWorld {
  return owed(world).reduce(
    (now, { course, person }) => choose(now, course, person, { kind: 'kitchen' }),
    world,
  );
}

const pickableId = (lead: Party): string =>
  PICKABLE.find((guest) => guest.name === lead.replier)?.id ?? `picks-${lead.id}`;

/** New message with these leads chosen, Subject and Message blank, as Send reminder opens it (sc-155983). */
export function writeActions(leads: readonly Party[]): Action[] {
  const listed = new Set(PICKABLE.map((guest) => guest.name));

  seat(
    leads
      .filter((lead) => !listed.has(lead.replier))
      .map((lead) => ({
        id: pickableId(lead),
        name: lead.replier,
        email: `${slug(lead.replier).replaceAll('-', '.')}@example.com`,
        mobile: true,
        flag: null,
      })),
  );

  return [
    { type: 'remind', name: '' },
    { type: 'audience', audience: chosenAudience(leads.map(pickableId)) },
  ];
}
