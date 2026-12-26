import {
  AT_SPEECHES,
  type CueLang,
  type CueWorld,
  cueTime,
  doneAt,
  runningAt,
} from './cueLinks.ts';
import { LIVE_MARKS, type Mark, liveStarts, roundedToFive } from './guestProgramme.ts';
import { type Item, dayOf, sampleItems } from './schedule.ts';
import type { DemoLink } from './settings.ts';

export type CrewState = 'ahead' | 'now' | 'done' | 'skipped';

/** One item as the crew link's token endpoint answers it: never the owner's name, the note, a guest or lateness. */
export interface CrewRow {
  id: string;
  title: string;
  place: string | null;
  role: string | null;
  lasts: number | null;
  /** Before the event the planned start; during it the cue page's expected start, rounded down to 5 minutes. */
  startsAt: string;
  state: CrewState;
}

export interface CrewDay {
  day: string;
  rows: readonly CrewRow[];
}

export type CrewAnswer = { kind: 'gone' } | { kind: 'order'; days: readonly CrewDay[] };

function stateOf(world: CueWorld, id: string): CrewState {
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
  const days = new Map<string, CrewRow[]>();

  for (const one of sorted) {
    const day = dayOf(one.starts);
    const row: CrewRow = {
      id: one.id,
      title: one.title,
      place: written(one.place),
      role: written(one.role),
      lasts: one.lasts,
      startsAt: starts == null ? one.starts : roundedToFive(startOf(one)),
      state: stateOf(world, one.id),
    };

    days.set(day, [...(days.get(day) ?? []), row]);
  }

  return {
    kind: 'order',
    days: [...days]
      .map(([day, rows]) => ({ day, rows }))
      .sort((a, b) => a.day.localeCompare(b.day)),
  };
}

const LOCALES: Record<CueLang, string> = {
  en: 'en-GB',
  es: 'es-ES',
  fr: 'fr-FR',
  pt: 'pt-PT',
};

const inUtc = (day: string): Date => new Date(`${day}T12:00:00Z`);

export function crewDayName(day: string, lang: CueLang): string {
  const name = new Intl.DateTimeFormat(LOCALES[lang], {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(inUtc(day));

  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** A start past midnight carries its weekday, since it sits under the event day before, as on the Schedule page. */
export function crewTime(row: CrewRow, day: string, lang: CueLang): string {
  const time = cueTime(row.startsAt, lang);
  const date = row.startsAt.slice(0, 10);

  if (date === day) return time;
  const weekday = new Intl.DateTimeFormat(LOCALES[lang], {
    timeZone: 'UTC',
    weekday: 'short',
  }).format(inUtc(date));

  return `${weekday} ${time}`;
}

export function underTitle(row: CrewRow): string {
  return [row.place, row.role].filter((part) => part != null).join(' · ');
}

interface Words {
  title: string;
  moves: string;
  lasts: (minutes: number) => string;
  states: Record<Exclude<CrewState, 'ahead'>, string>;
  empty: string;
  emptyNext: string;
}

/** English is the working copy; es, fr and pt in brackets stand in for [l10n]'s, at their length, to check the fit. */
export const CREW_WORDS: Record<CueLang, Words> = {
  en: {
    title: 'Running order',
    moves: 'Times move as the event moves.',
    lasts: (n) => `${n} min`,
    states: { now: 'Now', done: 'Done', skipped: 'Skipped' },
    empty: 'Nothing is on the running order.',
    emptyNext: 'Items show here as they are added.',
  },
  es: {
    title: '[Orden del evento]',
    moves: '[Las horas cambian según avanza el evento.]',
    lasts: (n) => `${n} min`,
    states: { now: '[Ahora]', done: '[Hecho]', skipped: '[Omitido]' },
    empty: '[No hay nada en el orden del evento.]',
    emptyNext: '[Los elementos aparecen aquí a medida que se añaden.]',
  },
  fr: {
    title: '[Déroulé de l’événement]',
    moves: '[Les horaires évoluent au fil de l’événement.]',
    lasts: (n) => `${n} min`,
    states: { now: '[En cours]', done: '[Terminé]', skipped: '[Passé, non fait]' },
    empty: '[Le déroulé ne contient aucun élément.]',
    emptyNext: '[Les éléments s’affichent ici dès qu’ils sont ajoutés.]',
  },
  pt: {
    title: '[Alinhamento do evento]',
    moves: '[Os horários mudam à medida que o evento avança.]',
    lasts: (n) => `${n} min`,
    states: { now: '[Agora]', done: '[Concluído]', skipped: '[Não realizado]' },
    empty: '[Não há nada no alinhamento do evento.]',
    emptyNext: '[Os elementos aparecem aqui à medida que são adicionados.]',
  },
};

export const CREW_LINK_WORDS = {
  open: 'Crew links',
  title: 'Crew links',
  line: 'Copy a link and send it yourself. Each one opens in a browser, with no sign-in.',
  crew: 'Crew link',
  crewLine:
    'One link for everyone working the event. It shows the whole running order, at the times the event is running to.',
  warning:
    'Anyone with this link can see the whole running order, including items hidden from guests. Titles, places and roles show as you typed them, so a person’s name in one of them shows too.',
  copy: 'Copy crew link',
  preview: 'Preview',
  replace: 'Replace link',
  copied: 'Crew link copied. It shows the whole running order.',
  copyRefused: 'Could not copy here. The crew link is selected: press Ctrl+C or Command+C.',
  replaceTitle: 'Replace the crew link?',
  replaceBody:
    'A phone showing the old crew link changes within a minute to say the link does not work, with nothing about the event on it. Cue links keep working. Copy the new crew link and send it again.',
  replacedSaid: 'Crew link replaced.',
  notReplaced: 'The crew link was not replaced, so the old link still works. Try again.',
  cues: 'Cue links',
  cuesLine:
    'One link for each owner. It shows only their own cues, at the times the event is running to.',
  loading: 'Loading the links…',
  notLoaded: 'The links did not load.',
  previewLine:
    'What everyone sees on the crew link, in your language. Their phone shows it in theirs. Nothing here changes the event.',
} as const;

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
  live: at({ name: 'Live over two days: Drinks reception and Photos both on now in the Garden' }),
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
    states: (Object.keys(CREW_STATES) as CrewStateName[]).map((state) => ({
      to: crewAt(state),
      name: CREW_STATES[state].name,
    })),
  },
  {
    name: 'Preview, from the Schedule page, at 1280 × 800 in the member’s language',
    states: [
      { to: crewPreviewAt(), name: 'Preview of the crew link, live' },
      { to: crewPreviewAt('state=before'), name: 'Preview before the event starts' },
      { to: crewPreviewAt('locale=fr-FR'), name: 'Preview, read in fr-FR' },
      { to: crewPreviewAt('load=failed'), name: 'The preview did not load, with Try again' },
    ],
  },
];
