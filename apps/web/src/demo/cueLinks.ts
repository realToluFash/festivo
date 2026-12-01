import { writtenTime } from './clock.ts';
import { LIVE_MARKS, type Mark, liveStarts, roundedToFive } from './guestProgramme.ts';
import { type Item, sampleItems } from './schedule.ts';
import type { DemoLink } from './settings.ts';

export const CUE_ORGANISATION = 'Ire Events';
export const CUE_CLOCK = '2026-11-06T17:25';

export type CueLang = 'en' | 'es' | 'fr' | 'pt';

/** One cue as the cue link's token endpoint answers it: never another owner's item, a guest, lateness or a planned time beside an expected one. */
export interface Cue {
  id: string;
  title: string;
  place: string | null;
  note: string | null;
  /** The expected start, rounded down to 5 minutes; before the night starts, the planned one. */
  about: string;
}

export type CueAnswer =
  | { kind: 'gone' }
  | { kind: 'ended'; name: string }
  | { kind: 'allDone'; name: string; organiser: string }
  | {
      kind: 'cues';
      name: string;
      role: string | null;
      place: string | null;
      left: number;
      on: Cue;
      later: readonly Cue[];
    };

export interface CueWorld {
  items: readonly Item[];
  marks: Readonly<Record<string, Mark>>;
  skipped: readonly string[];
  at: string;
  started: boolean;
  ended: boolean;
  replaced: boolean;
}

export interface Owner {
  key: string;
  name: string;
}

export function ownerKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function carried(one: Item): boolean {
  return one.owner != null && one.owner.trim() !== '';
}

export function ownersOf(items: readonly Item[]): Owner[] {
  const owners = new Map<string, Owner>();

  for (const one of [...items].filter(carried).sort((a, b) => a.starts.localeCompare(b.starts))) {
    const key = ownerKey(one.owner as string);

    if (!owners.has(key)) owners.set(key, { key, name: (one.owner as string).trim() });
  }

  return [...owners.values()];
}

function doneAt(mark: Mark | undefined, at: string): boolean {
  return mark?.ended != null && mark.ended <= at;
}

function runningAt(mark: Mark | undefined, at: string): boolean {
  return mark != null && mark.started <= at && !doneAt(mark, at);
}

/** sc-3896's projection: the owner's own cues, not done and not skipped, at their expected starts. */
export function cuePage(world: CueWorld, key: string): CueAnswer {
  const theirs = world.items.filter((one) => carried(one) && ownerKey(one.owner as string) === key);
  const owner = ownersOf(theirs)[0];

  if (world.replaced || owner == null) return { kind: 'gone' };
  if (world.ended) return { kind: 'ended', name: owner.name };

  const skipped = new Set(world.skipped);
  const starts = world.started
    ? liveStarts(
        world.items.filter((one) => !skipped.has(one.id)),
        { at: world.at, marks: world.marks },
      )
    : new Map<string, string>();
  const ahead = theirs
    .filter((one) => !skipped.has(one.id) && !doneAt(world.marks[one.id], world.at))
    .map((one) => ({
      one,
      running: world.started && runningAt(world.marks[one.id], world.at),
      cue: {
        id: one.id,
        title: one.title,
        place: one.place,
        note: one.note,
        about: roundedToFive(starts.get(one.id) ?? one.starts),
      },
    }))
    .sort(
      (a, b) => a.cue.about.localeCompare(b.cue.about) || a.one.starts.localeCompare(b.one.starts),
    );

  if (ahead.length === 0) return { kind: 'allDone', name: owner.name, organiser: CUE_ORGANISATION };

  const on = ahead.find((one) => one.running) ?? (ahead[0] as (typeof ahead)[number]);

  return {
    kind: 'cues',
    name: owner.name,
    role: on.one.role,
    place: on.one.place,
    left: ahead.length,
    on: on.cue,
    later: ahead.filter((one) => one !== on).map((one) => one.cue),
  };
}

export function headerLine(answer: Extract<CueAnswer, { kind: 'cues' }>, lang: CueLang): string {
  return [answer.role, answer.place, CUE_WORDS[lang].left(answer.left)]
    .filter((part): part is string => part != null && part.trim() !== '')
    .join(' · ');
}

/** Every time on the cue page is on the 24-hour clock, in every locale, as on the room screen. */
export function cueTime(wall: string, lang: CueLang): string {
  return writtenTime(wall, LOCALES[lang]);
}

const LOCALES: Record<CueLang, string> = {
  en: 'en-GB',
  es: 'es-ES',
  fr: 'fr-FR',
  pt: 'pt-BR',
};

export function langOf(locale: string | null): CueLang {
  const two = (locale ?? 'en').slice(0, 2);

  return two === 'es' || two === 'fr' || two === 'pt' ? two : 'en';
}

interface Words {
  title: (name: string) => string;
  left: (n: number) => string;
  on: string;
  later: string;
  about: (time: string) => string;
  asOf: (time: string) => string;
  wakeHeld: string;
  wakeNone: string;
  noMore: string;
  thanks: (name: string) => string;
  willMessage: (organiser: string) => string;
  goneTitle: string;
  goneBody: string;
  goneNext: string;
  foot: string;
}

/** English is the board's; es, fr and pt in brackets stand in for [l10n]'s, at their length, to check the fit. */
export const CUE_WORDS: Record<CueLang, Words> = {
  en: {
    title: (name) => `Your cues, ${name}`,
    left: (n) => (n === 1 ? '1 left tonight' : `${n} left tonight`),
    on: 'You’re on',
    later: 'Later',
    about: (time) => `about ${time}`,
    asOf: (time) => `Times as of ${time}`,
    wakeHeld: 'Times move as the night moves. This screen stays on and stays bright.',
    wakeNone:
      'Times move as the night moves. This browser cannot keep the screen on, so set your phone not to lock until your cues are done.',
    noMore: 'No more cues tonight.',
    thanks: (name) => `Thank you, ${name}.`,
    willMessage: (organiser) => `${organiser} will message you if anything changes.`,
    goneTitle: 'This link does not work.',
    goneBody: 'It may have been replaced, or it is no longer in use.',
    goneNext: 'Open the newest link you were sent, or ask the person who sent it.',
    foot: 'Nothing stays on this device.',
  },
  es: {
    title: (name) => `[Tus entradas, ${name}]`,
    left: (n) => (n === 1 ? '[Queda 1 esta noche]' : `[Quedan ${n} esta noche]`),
    on: '[Te toca]',
    later: '[Después]',
    about: (time) => `[hacia las ${time}]`,
    asOf: (time) => `[Horas de las ${time}]`,
    wakeHeld:
      '[Las horas cambian según avanza la noche. Esta pantalla se queda encendida y con brillo.]',
    wakeNone:
      '[Las horas cambian según avanza la noche. Este navegador no puede mantener la pantalla encendida: evita que tu teléfono se bloquee hasta terminar.]',
    noMore: '[No hay más entradas esta noche.]',
    thanks: (name) => `[Gracias, ${name}.]`,
    willMessage: (organiser) => `[${organiser} te escribirá si algo cambia.]`,
    goneTitle: 'Este enlace no funciona.',
    goneBody: 'Puede que se haya sustituido o que ya no esté en uso.',
    goneNext: 'Abre el enlace más reciente que recibiste o pregunta a quien te lo envió.',
    foot: 'No queda nada guardado en este dispositivo.',
  },
  fr: {
    title: (name) => `[Vos interventions, ${name}]`,
    left: (n) => (n === 1 ? '[1 restante ce soir]' : `[${n} restantes ce soir]`),
    on: '[C’est à vous]',
    later: '[Ensuite]',
    about: (time) => `[vers ${time}]`,
    asOf: (time) => `[Horaires à ${time}]`,
    wakeHeld: '[Les horaires évoluent au fil de la soirée. Cet écran reste allumé et lumineux.]',
    wakeNone:
      '[Les horaires évoluent au fil de la soirée. Ce navigateur ne peut pas garder l’écran allumé : empêchez votre téléphone de se verrouiller jusqu’à la fin de vos interventions.]',
    noMore: '[Plus d’intervention ce soir.]',
    thanks: (name) => `[Merci, ${name}.]`,
    willMessage: (organiser) => `[${organiser} vous écrira si quelque chose change.]`,
    goneTitle: 'Ce lien ne fonctionne pas.',
    goneBody: 'Il a peut-être été remplacé, ou il n’est plus utilisé.',
    goneNext:
      'Ouvrez le lien le plus récent que vous avez reçu, ou adressez-vous à la personne qui vous l’a envoyé.',
    foot: 'Rien n’est conservé sur cet appareil.',
  },
  pt: {
    title: (name) => `[Suas deixas, ${name}]`,
    left: (n) => (n === 1 ? '[Falta 1 hoje à noite]' : `[Faltam ${n} hoje à noite]`),
    on: '[É a sua vez]',
    later: '[Depois]',
    about: (time) => `[por volta das ${time}]`,
    asOf: (time) => `[Horários das ${time}]`,
    wakeHeld: '[Os horários mudam conforme a noite avança. Esta tela fica ligada e com brilho.]',
    wakeNone:
      '[Os horários mudam conforme a noite avança. Este navegador não consegue manter a tela ligada: impeça o celular de bloquear até terminar suas deixas.]',
    noMore: '[Não há mais deixas hoje à noite.]',
    thanks: (name) => `[Obrigado, ${name}.]`,
    willMessage: (organiser) => `[${organiser} vai avisar você se algo mudar.]`,
    goneTitle: 'Este link não funciona.',
    goneBody: 'Ele pode ter sido substituído ou não estar mais em uso.',
    goneNext: 'Abra o link mais recente que você recebeu ou pergunte a quem o enviou.',
    foot: 'Nada fica salvo neste dispositivo.',
  },
};

export const CUE_LINK_WORDS = {
  open: 'Cue links',
  title: 'Cue links',
  line: 'One link for each owner. They open it on their own phone, with no sign-in, and see only their own cues, at the times the night is running to.',
  copy: 'Copy cue link',
  preview: (name: string) => `Preview as ${name}`,
  replace: 'Replace link',
  close: 'Close',
  copied: (name: string) => `Cue link for ${name} copied.`,
  copyRefused: (name: string) =>
    `Could not copy here. The link for ${name} is selected: press Ctrl+C or Command+C.`,
  replaceTitle: (name: string) => `Replace the cue link for ${name}?`,
  replaceBody:
    'A phone showing the old link changes within a minute to say the link does not work, with nothing about the event on it. Copy the new link and send it again.',
  keep: 'Keep this link',
  replacedAt: (time: string) => `Replaced at ${time}. The old link shows nothing.`,
  replacedSaid: (name: string) => `Cue link for ${name} replaced.`,
  loading: 'Loading the cue links…',
  notLoaded: 'The cue links did not load.',
  tryAgain: 'Try again',
} as const;

export const PREVIEW_WORDS = {
  badge: 'Preview',
  line: (name: string) =>
    `What ${name} sees on their cue link, in your language. Their phone shows it in theirs. Nothing here changes the night.`,
  back: 'Back to the schedule',
} as const;

export function slugOf(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** A fixed sample in a token's shape; the product mints 128 random bits on the server. */
export function cueLinkOf(key: string, round = 0): string {
  const alphabet = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let seed = [...key].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7);
  let token = '';

  for (let at = 0; at < 22; at += 1) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    token += alphabet[seed % alphabet.length];
  }

  return `https://soirely.app/c/${round === 0 ? token : `${token.slice(0, 18)}r${round}`}`;
}

export type Wake = 'held' | 'none';

interface CueStart {
  name: string;
  who: string;
  items: () => Item[];
  marks: Readonly<Record<string, Mark>>;
  skipped: readonly string[];
  at: string;
  started: boolean;
  ended: boolean;
  replaced: boolean;
  offline: boolean;
  wake: Wake | null;
  lang: CueLang;
}

const KEMI = 'kemi-adebayo';
const KEMI_KEY = 'kemi adebayo';

const BEFORE_ENTRANCE: Readonly<Record<string, Mark>> = Object.fromEntries(
  Object.entries(LIVE_MARKS).filter(([id]) => id !== 'entrance'),
);

const AFTER_DINNER: Readonly<Record<string, Mark>> = {
  ...LIVE_MARKS,
  entrance: { started: '2026-11-06T17:24', ended: '2026-11-06T17:41' },
  dinner: { started: '2026-11-06T17:41', ended: '2026-11-06T19:18' },
};

const AT_SPEECHES: Readonly<Record<string, Mark>> = {
  ...AFTER_DINNER,
  speeches: { started: '2026-11-06T19:22' },
};

function kemiAs(change: Partial<Item>, only?: string): () => Item[] {
  return () =>
    sampleItems().map((one) =>
      one.owner != null && ownerKey(one.owner) === KEMI_KEY && (only == null || one.id === only)
        ? { ...one, ...change }
        : one,
    );
}

const LONG_FR = {
  owner: 'Marie-Clémence de La Tour d’Auvergne-Lauraguais',
  role: 'Maîtresse de cérémonie',
  place: 'Salle des fêtes du château de Villeneuve',
};

const LONG_PT = {
  owner: 'Maria da Conceição Albuquerque de Vasconcelos',
  role: 'Mestre de cerimônias',
  place: 'Salão nobre da Quinta das Lágrimas',
};

function longItems(who: typeof LONG_FR, note: string): () => Item[] {
  return () =>
    sampleItems().map((one) => {
      if (one.owner == null || ownerKey(one.owner) !== KEMI_KEY) return one;

      return { ...one, ...who, ...(one.id === 'entrance' ? { note } : {}) };
    });
}

function at(over: Partial<CueStart> & { name: string }): CueStart {
  return {
    who: KEMI,
    items: sampleItems,
    marks: LIVE_MARKS,
    skipped: [],
    at: CUE_CLOCK,
    started: true,
    ended: false,
    replaced: false,
    offline: false,
    wake: 'held',
    lang: 'en',
    ...over,
  };
}

export const CUE_STATES = {
  running: at({
    name: 'Live, Grand entrance running: You’re on with no note, Speeches under Later',
  }),
  runningNote: at({
    name: 'Live, Speeches running: the note in large text, nothing Later',
    marks: AT_SPEECHES,
    at: '2026-11-06T19:24',
  }),
  next: at({
    name: 'Live, before their first cue: You’re on is the next one',
    marks: BEFORE_ENTRANCE,
    at: '2026-11-06T16:55',
  }),
  before: at({
    name: 'Before the night starts: the planned times',
    marks: {},
    at: '2026-11-04T12:00',
    started: false,
  }),
  noRole: at({
    name: 'The You’re on cue has no role: “Ballroom · 2 left tonight”',
    items: kemiAs({ role: null }, 'entrance'),
  }),
  noPlace: at({
    name: 'The You’re on cue has no place: “MC · 2 left tonight”',
    items: kemiAs({ place: null }, 'entrance'),
  }),
  sameName: at({
    name: '“ kemi  adebayo ” on a third item: one owner, named as on the earliest',
    items: () => [
      ...sampleItems(),
      {
        ...(sampleItems().find((one) => one.id === 'speeches') as Item),
        id: 'toast',
        title: 'A toast to the couple',
        starts: '2026-11-06T21:30',
        lasts: 10,
        owner: ' kemi  adebayo ',
        note: null,
      },
    ],
  }),
  longFr: at({
    name: 'A long name, place and note, read in fr-FR',
    who: slugOf(ownerKey(LONG_FR.owner)),
    items: longItems(
      LONG_FR,
      'Accueillez les mariés à leur entrée, puis invitez les témoins à rejoindre la table d’honneur avant le service.',
    ),
    lang: 'fr',
  }),
  longPt: at({
    name: 'A long name, place and note, read in pt-BR',
    who: slugOf(ownerKey(LONG_PT.owner)),
    items: longItems(
      LONG_PT,
      'Receba os noivos na entrada e depois convide os padrinhos para a mesa de honra antes do jantar.',
    ),
    lang: 'pt',
  }),
  allDone: at({
    name: 'All their cues done or skipped: no more cues, Ire Events will message',
    marks: {
      ...AT_SPEECHES,
      speeches: { started: '2026-11-06T19:22', ended: '2026-11-06T19:50' },
    },
    at: '2026-11-06T19:55',
  }),
  allSkipped: at({
    name: 'Speeches skipped after Grand entrance: the same ending',
    marks: AFTER_DINNER,
    skipped: ['speeches'],
    at: '2026-11-06T19:24',
  }),
  ended: at({ name: 'The event Finished or called off: the thank-you only', ended: true }),
  offline: at({ name: 'Offline: the last cues kept, Times as of 17:25', offline: true }),
  noWake: at({ name: 'A browser that cannot keep the screen on', wake: 'none' }),
  replaced: at({ name: 'The link was replaced: This link does not work.', replaced: true }),
  unknown: at({
    name: 'A name no item carries (Tunde Bakare): This link does not work.',
    who: 'tunde-bakare',
  }),
} satisfies Record<string, CueStart>;

export type CueStateName = keyof typeof CUE_STATES;

export function cueStart(raw: string | null): CueStart {
  return raw != null && Object.hasOwn(CUE_STATES, raw)
    ? CUE_STATES[raw as CueStateName]
    : CUE_STATES.running;
}

export function worldOf(start: CueStart): CueWorld {
  return {
    items: start.items(),
    marks: start.marks,
    skipped: start.skipped,
    at: start.at,
    started: start.started,
    ended: start.ended,
    replaced: start.replaced,
  };
}

export function keyOfSlug(items: readonly Item[], slug: string | undefined): string | null {
  return ownersOf(items).find((one) => slugOf(one.key) === slug)?.key ?? null;
}

export function cueAt(state?: CueStateName): string {
  const who = state == null ? KEMI : CUE_STATES[state].who;

  return `/demo/cue/${who}${state == null ? '' : `?state=${state}`}`;
}

export function previewAt(who: string, state?: CueStateName, locale?: string): string {
  const query = [
    state == null ? null : `state=${state}`,
    locale == null ? null : `locale=${locale}`,
  ]
    .filter((part) => part != null)
    .join('&');

  return `/demo/events/evt-wed-4/schedule/cues/${who}${query === '' ? '' : `?${query}`}`;
}

export const CUE_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The cue page, phone first (390 px), at tablet widths and 1280 too: narrow or widen the window',
    states: (Object.keys(CUE_STATES) as CueStateName[]).map((state) => ({
      to: cueAt(state),
      name: CUE_STATES[state].name,
    })),
  },
  {
    name: 'Preview as {owner}, from the Schedule page, at 1280 × 800 in the member’s language',
    states: [
      { to: previewAt(KEMI), name: 'Preview as Kemi Adebayo, Grand entrance running' },
      { to: previewAt(KEMI, 'allDone'), name: 'Preview of an owner whose cues are all done' },
      { to: previewAt(KEMI, 'ended'), name: 'Preview once the event is Finished' },
      { to: previewAt(KEMI, undefined, 'fr-FR'), name: 'Preview as Kemi Adebayo, read in fr-FR' },
      { to: previewAt(KEMI, undefined, 'pt-BR'), name: 'Preview as Kemi Adebayo, read in pt-BR' },
    ],
  },
];
