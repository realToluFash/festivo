import { type CrewItem, type CrewItemState, type CrewPage } from '@soirely/api-client';

import { AT_SPEECHES, type CueLang, type CueWorld, doneAt, runningAt } from './cueLinks.ts';
import { LIVE_MARKS, type Mark, liveStarts, roundedToFive } from './guestProgramme.ts';
import { type Item, dayOf, sampleItems } from './schedule.ts';
import type { DemoLink } from './settings.ts';

export type CrewAnswer =
  { kind: 'gone' } | Pick<Extract<CrewPage, { kind: 'order' }>, 'kind' | 'days' | 'opensAt'>;

function stateOf(world: CueWorld, id: string): CrewItemState {
  if (world.skipped.includes(id)) return 'skipped';
  if (doneAt(world.marks[id], world.at)) return 'done';

  return world.started && runningAt(world.marks[id], world.at) ? 'now' : 'ahead';
}

const written = (part: string | null): string | null =>
  part == null || part.trim() === '' ? null : part.trim();

/** sc-212706's projection: every item, a list per event day in time order across places. */
export function crewPage(world: CueWorld): CrewAnswer {
  if (world.replaced || world.ended) return { kind: 'gone' };

  const starts = world.started
    ? liveStarts(
        world.items.filter((one) => !world.skipped.includes(one.id)),
        { at: world.at, marks: world.marks },
      )
    : null;
  const startOf = (one: Item) => starts?.get(one.id) ?? one.starts;
  // Sorted before rounding: 19:21 and 19:24 both read 19:20 and must keep their order.
  const sorted = [...world.items].sort(
    (a, b) => startOf(a).localeCompare(startOf(b)) || a.starts.localeCompare(b.starts),
  );
  const days = new Map<string, CrewItem[]>();

  for (const one of sorted) {
    const day = dayOf(one.starts);
    const item: CrewItem = {
      id: one.id,
      title: one.title,
      place: written(one.place),
      role: written(one.role),
      lengthMinutes: one.lasts,
      startsAt: starts == null ? one.starts : roundedToFive(startOf(one)),
      state: stateOf(world, one.id),
    };

    days.set(day, [...(days.get(day) ?? []), item]);
  }

  const today = dayOf(world.at);

  return {
    kind: 'order',
    days: [...days]
      .map(([day, items]) => ({ day, items }))
      .sort((a, b) => a.day.localeCompare(b.day)),
    opensAt: world.started && days.size > 1 && days.has(today) ? today : null,
  };
}

export function crewLinkOf(round = 0): string {
  return `https://soirely.app/crew/${round === 0 ? 'Rk7vQm2xTz9bWc4nHd6sYp' : `Rk7vQm2xTz9bWc4nHdr${round}`}`;
}

export interface CrewStart extends CueWorld {
  name: string;
  offline: boolean;
  lang: CueLang;
}

const IN_THE_GARDEN: Readonly<Record<string, Mark>> = {
  drinks: LIVE_MARKS.drinks as Mark,
  families: LIVE_MARKS.families as Mark,
  seated: LIVE_MARKS.seated as Mark,
  ceremony: LIVE_MARKS.ceremony as Mark,
  photos: { started: '2026-11-06T15:05' },
  reception: { started: '2026-11-06T15:05' },
};

const DINNER_ON: Readonly<Record<string, Mark>> = {
  ...LIVE_MARKS,
  entrance: { started: '2026-11-06T17:24', ended: '2026-11-06T17:41' },
  dinner: { started: '2026-11-06T17:41' },
};

const ALL_DONE: Readonly<Record<string, Mark>> = Object.fromEntries(
  sampleItems().map((one) => [one.id, { started: one.starts, ended: one.starts }]),
);

function longItems(title: string, place: string, role: string): Item[] {
  return sampleItems().map((one) =>
    one.id === 'reception' || one.id === 'dinner' ? { ...one, title, place, role } : one,
  );
}

function at(over: Partial<CrewStart> & { name: string }): CrewStart {
  return {
    items: sampleItems(),
    marks: IN_THE_GARDEN,
    skipped: [],
    at: '2026-11-06T15:20',
    started: true,
    ended: false,
    replaced: false,
    offline: false,
    lang: 'en',
    ...over,
  };
}

export const CREW_STATES = {
  live: at({
    name: 'Live on day two: opens at Friday, Thursday above it, two items on now in the Garden',
  }),
  marks: at({
    name: 'Now, Done and Skipped together: Speeches skipped, Dinner still on',
    marks: DINNER_ON,
    skipped: ['speeches'],
    at: '2026-11-06T19:10',
  }),
  afterMidnight: at({
    name: 'Saturday 02:00, before the day turns at 05:00: still opens at Friday',
    marks: { ...AT_SPEECHES, late: { started: '2026-11-07T00:40' } },
    at: '2026-11-07T02:00',
  }),
  noHeading: at({
    name: 'Saturday has no items, so no heading: opens at the top',
    items: [
      ...sampleItems(),
      {
        ...(sampleItems().find((one) => one.id === 'drinks') as Item),
        id: 'farewell',
        title: 'Farewell lunch',
        starts: '2026-11-08T12:00',
      },
    ],
    marks: ALL_DONE,
    at: '2026-11-07T12:00',
  }),
  oneDay: at({
    name: 'A single day: opens at the top',
    items: sampleItems().filter((one) => dayOf(one.starts) === '2026-11-06'),
  }),
  skipped: at({
    name: 'Live, Speeches skipped: it stays in the order, marked Skipped',
    marks: Object.fromEntries(Object.entries(AT_SPEECHES).filter(([id]) => id !== 'speeches')),
    skipped: ['speeches'],
    at: '2026-11-06T19:24',
  }),
  rounded: at({
    name: 'Live, Speeches started at 19:22: it reads 19:20, as on the cue page',
    marks: AT_SPEECHES,
    at: '2026-11-06T19:24',
  }),
  before: at({
    name: 'Before the event starts: the planned times, nothing marked',
    marks: {},
    at: '2026-11-04T12:00',
    started: false,
  }),
  sparse: at({
    name: 'Items with no place, no role or no length: the part and its dot left out',
    items: sampleItems().map((one) => {
      if (one.id === 'photos') return { ...one, place: null, lasts: null };
      if (one.id === 'entrance') return { ...one, role: null };
      if (one.id === 'dinner') return { ...one, place: null, role: null, lasts: null };

      return one;
    }),
  }),
  longFr: at({
    name: 'A long title, place and role, read in fr-FR',
    items: longItems(
      'Vin d’honneur et photographies de groupe avec les deux familles',
      'Salle des fêtes du château de Villeneuve',
      'Maîtresse de cérémonie',
    ),
    lang: 'fr',
  }),
  longPt: at({
    name: 'A long title, place and role, read in pt-PT',
    items: longItems(
      'Receção aos convidados e fotografias com as duas famílias',
      'Salão nobre da Quinta das Lágrimas',
      'Mestre de cerimónias',
    ),
    lang: 'pt',
  }),
  empty: at({
    name: 'The planner cleared the schedule after sharing the link',
    items: [],
    marks: {},
  }),
  offline: at({ name: 'Offline: the last order kept, Times as of 15:20', offline: true }),
  replaced: at({ name: 'The link was replaced: This link does not work.', replaced: true }),
  ended: at({
    name: 'The event Finished or called off: the same page, nothing about the event',
    ended: true,
  }),
} satisfies Record<string, CrewStart>;

export type CrewStateName = keyof typeof CREW_STATES;

export function crewStart(raw: string | null): CrewStart {
  return raw != null && Object.hasOwn(CREW_STATES, raw)
    ? CREW_STATES[raw as CrewStateName]
    : CREW_STATES.live;
}

export function crewAt(state?: CrewStateName): string {
  return `/demo/crew${state == null ? '' : `?state=${state}`}`;
}

export function crewPreviewAt(query = ''): string {
  return `/demo/events/evt-wed-4/schedule/crew${query === '' ? '' : `?${query}`}`;
}

export const CREW_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The crew page, phone first (390 px), at tablet widths and 1280 too: narrow or widen the window',
    states: [
      ...(Object.keys(CREW_STATES) as CrewStateName[]).map((state) => ({
        to: crewAt(state),
        name: CREW_STATES[state].name,
      })),
      { to: `${crewAt('offline')}&lang=es-ES`, name: 'Offline, read in es-ES' },
      { to: `${crewAt('empty')}&lang=fr-FR`, name: 'The schedule cleared, read in fr-FR' },
    ],
  },
  {
    name: 'Preview, from the Schedule page, at 1280 × 800 in the member’s language',
    states: [
      { to: crewPreviewAt(), name: 'Preview of the crew link, live' },
      { to: crewPreviewAt('state=marks'), name: 'Preview with Now, Done and Skipped' },
      { to: crewPreviewAt('state=noHeading'), name: 'Preview, today without items: at the top' },
      { to: crewPreviewAt('state=before'), name: 'Preview before the event starts' },
      { to: crewPreviewAt('locale=es-ES'), name: 'Preview, read in es-ES' },
      { to: crewPreviewAt('locale=fr-FR'), name: 'Preview, read in fr-FR' },
      { to: crewPreviewAt('locale=pt-PT'), name: 'Preview, read in pt-PT' },
      { to: crewPreviewAt('load=failed'), name: 'The preview did not load, with Try again' },
    ],
  },
];
