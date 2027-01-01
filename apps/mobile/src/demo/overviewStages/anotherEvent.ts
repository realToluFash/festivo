import type { SampleEvent } from '../events/EventsSample.ts';
import { MANAGER, TOLD, type Told } from './overviewStagesSample.ts';
import { type Visit, keepVisit, opened, readerOf, visitNow } from './overviewStagesVisit.ts';

const { event: DINNER, guests: DINNER_GUESTS, replyBy } = TOLD.small;

/** The bell's row about an event other than the one it is opened over. */
export const ANOTHER = {
  id: DINNER.id,
  name: DINNER.name,
  key: 'another',
  title: 'Ada Obi replied: coming',
} as const;

function joining(visit: Visit, state: 'planning' | 'setup', told: Partial<Told>): Visit {
  const now = visit.now ?? TOLD.planning.now;
  const first: Told = {
    ...TOLD.setup,
    now,
    reader: readerOf(visit) ?? MANAGER,
    ...told,
  };

  return {
    ...visit,
    now,
    events: {
      ...visit.events,
      [first.event.id]: { state, told: first, first, bar: null, allOpen: false },
    },
  };
}

/** Puts the other event in the visit before it is opened, which would otherwise end the visit to this one. */
export function keepAnother(): void {
  const visit = opened(visitNow(), DINNER.id);
  keepVisit(
    visit.events[DINNER.id] == null
      ? joining(visit, 'planning', { event: DINNER, guests: DINNER_GUESTS, replyBy })
      : visit,
  );
}

/** A copy joins the visit its original is in, with nobody on its guest list. Each has an id of its own. */
export function keepCopy(copy: SampleEvent): string {
  const visit = visitNow();
  let nth = 1;
  while (visit.events[`${copy.id}-copy-${nth}`] != null) nth += 1;
  const id = `${copy.id}-copy-${nth}`;
  const { guests } = TOLD.setup;
  const nobody = Object.fromEntries(Object.keys(guests).map((key) => [key, 0])) as typeof guests;
  const next = joining(visit, 'setup', { event: { ...copy, id }, guests: nobody });
  keepVisit({ ...next, lists: { ...next.lists, [id]: [] } });

  return id;
}
