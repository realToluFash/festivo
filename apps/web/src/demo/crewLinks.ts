import i18next from 'i18next';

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

export type CrewAnswer =
  | { kind: 'gone' }
  | {
      kind: 'order';
      days: readonly CrewDay[];
      /** The event day the page opens at; none before the event, on a single day or when today has no items. */
      opensAt: string | null;
    };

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

  const today = dayOf(world.at);

  return {
    kind: 'order',
    days: [...days]
      .map(([day, rows]) => ({ day, rows }))
      .sort((a, b) => a.day.localeCompare(b.day)),
    opensAt: world.started && days.size > 1 && days.has(today) ? today : null,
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
  open: string;
  crew: string;
  warning: string;
  copy: string;
  preview: string;
  replace: string;
  copied: string;
  copyRefused: string;
  replaceTitle: string;
  replaceBody: string;
  replacedSaid: string;
  notReplaced: string;
  loading: string;
  notLoaded: string;
  previewLine: string;
  title: string;
  empty: string;
}

/** [l10n]'s copy from sc-212774. The three in brackets are not in it yet, and stand in at their length. */
export const CREW_WORDS: Record<CueLang, Words> = {
  en: {
    open: 'Schedule links',
    crew: 'Crew link',
    warning:
      'Anyone with this link can see the full schedule, including items hidden from guests. Titles, places and roles appear as entered and may contain people’s names.',
    copy: 'Copy crew link',
    preview: 'Preview',
    replace: 'Replace link',
    copied: 'Crew link copied.',
    copyRefused: 'Could not copy here. The crew link is selected. Press Ctrl+C or Command+C.',
    replaceTitle: 'Replace the crew link?',
    replaceBody: 'The old crew link will stop working. Copy and share the new link with the crew.',
    replacedSaid: 'Crew link replaced.',
    notReplaced: 'The crew link was not replaced, so the old link still works. Try again.',
    loading: 'Loading the schedule links…',
    notLoaded: 'The schedule links did not load.',
    previewLine: 'This is what the crew sees, in your language.',
    title: 'Event schedule',
    empty: 'Nothing is on the schedule yet.',
  },
  es: {
    open: 'Enlaces del programa',
    crew: 'Enlace para el equipo',
    warning:
      'Cualquier persona que tenga este enlace puede ver el programa completo, incluidos los elementos ocultos para los invitados. Los títulos, los espacios y las funciones se muestran tal como se han escrito y pueden incluir nombres de personas.',
    copy: 'Copiar enlace',
    preview: 'Vista previa',
    replace: 'Sustituir enlace',
    copied: 'Se ha copiado el enlace para el equipo.',
    copyRefused:
      'No se ha podido copiar el enlace para el equipo. Está seleccionado. Pulse Ctrl+C o Comando+C.',
    replaceTitle: '¿Sustituir el enlace para el equipo?',
    replaceBody:
      'El enlace anterior dejará de funcionar. Copie el nuevo enlace y compártalo con el equipo.',
    replacedSaid: 'Se ha sustituido el enlace para el equipo.',
    notReplaced:
      '[No se ha sustituido el enlace para el equipo, así que el anterior sigue funcionando. Inténtelo de nuevo.]',
    loading: '[Cargando los enlaces del programa…]',
    notLoaded: '[No se han podido cargar los enlaces del programa.]',
    previewLine: 'Así verá el equipo el programa. Esta vista se muestra en su idioma.',
    title: 'Programa del evento',
    empty: 'Aún no hay elementos en el programa.',
  },
  fr: {
    open: 'Liens du programme',
    crew: 'Lien pour l’équipe',
    warning:
      'Toute personne qui dispose de ce lien peut consulter le programme complet, y compris les éléments masqués aux invités. Les titres, les espaces et les rôles s’affichent tels qu’ils ont été saisis et peuvent contenir des noms de personnes.',
    copy: 'Copier le lien',
    preview: 'Aperçu',
    replace: 'Remplacer le lien',
    copied: 'Le lien pour l’équipe a été copié.',
    copyRefused:
      'Impossible de copier le lien pour l’équipe. Le lien est sélectionné. Appuyez sur Ctrl+C ou Commande+C.',
    replaceTitle: 'Remplacer le lien pour l’équipe ?',
    replaceBody:
      'L’ancien lien cessera de fonctionner. Copiez le nouveau lien et partagez-le avec l’équipe.',
    replacedSaid: 'Le lien pour l’équipe a été remplacé.',
    notReplaced:
      '[Le lien pour l’équipe n’a pas été remplacé : l’ancien fonctionne toujours. Veuillez réessayer.]',
    loading: '[Chargement des liens du programme…]',
    notLoaded: '[Les liens du programme n’ont pas pu être chargés.]',
    previewLine: 'Voici ce que verra l’équipe. L’aperçu s’affiche dans votre langue.',
    title: 'Programme de l’événement',
    empty: 'Le programme ne contient encore aucun élément.',
  },
  pt: {
    open: 'Ligações do programa',
    crew: 'Ligação para a equipa',
    warning:
      'Qualquer pessoa com esta ligação pode consultar o programa completo, incluindo os itens ocultos para os convidados. Os títulos, os espaços e as funções aparecem tal como foram escritos e podem incluir nomes de pessoas.',
    copy: 'Copiar ligação',
    preview: 'Pré-visualização',
    replace: 'Substituir ligação',
    copied: 'Ligação para a equipa copiada.',
    copyRefused:
      'Não foi possível copiar a ligação para a equipa. A ligação está selecionada. Prima Ctrl+C ou Comando+C.',
    replaceTitle: 'Substituir a ligação para a equipa?',
    replaceBody:
      'A ligação anterior deixará de funcionar. Copie a nova ligação e partilhe-a com a equipa.',
    replacedSaid: 'Ligação para a equipa substituída.',
    notReplaced:
      '[A ligação para a equipa não foi substituída, por isso a antiga continua a funcionar. Tente novamente.]',
    loading: '[A carregar as ligações do programa…]',
    notLoaded: '[Não foi possível carregar as ligações do programa.]',
    previewLine: 'É este o programa que a equipa vê. A pré-visualização está no seu idioma.',
    title: 'Programa do evento',
    empty: 'Ainda não há itens no programa.',
  },
};

/** Words the product already ships, read from its locale files so the two cannot drift. */
export function stateWord(state: Exclude<CrewState, 'ahead'>, lang: CueLang): string {
  const t = i18next.getFixedT(lang);

  if (state === 'now') return t('runView.now');

  return state === 'done' ? t('runView.done') : t('night.rowSkipped');
}

export function lastsWord(minutes: number, lang: CueLang): string {
  return i18next.getFixedT(lang)('schedule.minutes', { count: minutes });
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
