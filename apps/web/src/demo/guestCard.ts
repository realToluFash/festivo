import type { Lang, Visit } from './guest.ts';
import type { DemoLink } from './settings.ts';

/** sc-203585: the host's own invitation card, saved as the event's cover, and how its viewer stands. */
export interface GuestCard {
  /** The host's switch, Guests can open the whole picture. */
  on: boolean;
  /** The start, the end or the venue differs from when the picture was saved. */
  stale: boolean;
  /** The host's Describe the image; null when it was left blank. */
  described: string | null;
}

export type Viewer = 'closed' | 'loading' | 'ready' | 'failed';

/** What the hosts wrote in Describe the image for the sample card. */
export const CARD_DESCRIPTION =
  'Invitation card in green and gold: Adaeze and Tunde’s wedding, Thursday, November 5, at The Landmark, London.';

/** The largest copy on its way, and how long the demo waits before a called-off refresh lands. */
export const CARD_LOAD_MS = 900;
export const CARD_REFRESH_MS = 5000;

export const ZOOM_STEPS = [1, 1.5, 2, 3, 4] as const;
export const ZOOM_MOST = 4;

export function zoomedIn(zoom: number): number {
  return ZOOM_STEPS.find((step) => step > zoom + 0.01) ?? ZOOM_MOST;
}

export function zoomedOut(zoom: number): number {
  return ZOOM_STEPS.filter((step) => step < zoom - 0.01).at(-1) ?? 1;
}

export function pinched(from: number, spread: number): number {
  return Math.min(ZOOM_MOST, Math.max(1, from * spread));
}

/** The button and the viewer: a switch that is on, on the page of an event that is not called off. */
export function opensCard(visit: Pick<Visit, 'card' | 'page' | 'phase'>): boolean {
  return visit.card?.on === true && visit.page === 'event' && visit.phase !== 'calledOff';
}

/** A card still on its way opens; one the guest closed meanwhile stays closed. */
export function cardLanded({ viewer }: Pick<Visit, 'viewer'>): Partial<Visit> {
  return viewer === 'loading' ? { viewer: 'ready' } : {};
}

const CARD: GuestCard = { on: true, stale: false, described: CARD_DESCRIPTION };
const COMING = { answer: 'coming', on: '2026-10-27' } as const;
const CLOSED = { kind: 'closed' } as const;
const SHOWN: Partial<Visit> = { photo: true, card: CARD };

const STATES = {
  card: { name: 'Not answered yet: See the invitation card, under the cover', starts: SHOWN },
  cardSpanish: { name: 'In Spanish, the longest button', starts: { ...SHOWN, lang: 'es' } },
  cardOnTheDay: {
    name: 'Happening now, Coming: the button below the venue, the entry code where it was',
    starts: {
      ...SHOWN,
      started: true,
      day: 'onTheDay',
      now: '2026-11-05T19:00:00Z',
      recorded: COMING,
      view: CLOSED,
    },
  },
  cardOnTheDayNever: {
    name: 'Happening now, never answered: no code to keep, so under the cover',
    starts: {
      ...SHOWN,
      started: true,
      day: 'onTheDay',
      now: '2026-11-05T19:00:00Z',
      view: CLOSED,
    },
  },
  cardPaused: {
    name: 'Paused',
    starts: { ...SHOWN, phase: 'paused', recorded: COMING, view: CLOSED },
  },
  cardFinished: {
    name: 'Finished',
    starts: { ...SHOWN, phase: 'finished', started: true, recorded: COMING, view: CLOSED },
  },
  cardCalledOff: {
    name: 'Called off: no button',
    starts: { ...SHOWN, phase: 'calledOff', recorded: COMING, view: CLOSED },
  },
  cardOff: {
    name: 'The switch off: the same cover, no button',
    starts: { ...SHOWN, card: { ...CARD, on: false } },
  },
  cardLoading: { name: 'Opened: loading', starts: { ...SHOWN, viewer: 'loading' } },
  cardOpen: { name: 'Opened: the whole card', starts: { ...SHOWN, viewer: 'ready' } },
  cardZoomed: { name: 'Opened: zoomed to 200%', starts: { ...SHOWN, viewer: 'ready' } },
  cardStale: {
    name: 'Opened: details changed since the card was made',
    starts: { ...SHOWN, card: { ...CARD, stale: true }, viewer: 'ready' },
  },
  cardFailed: {
    name: 'Opened: the card did not load; Try again loads it',
    starts: { ...SHOWN, viewer: 'failed' },
  },
  cardNoDescription: {
    name: 'Opened: Describe the image left blank',
    starts: { ...SHOWN, card: { ...CARD, described: null }, viewer: 'ready' },
  },
  cardRefreshed: {
    name: 'Opened, then the event is called off: the viewer closes by itself',
    starts: { ...SHOWN, viewer: 'ready' },
  },
} satisfies Record<string, { name: string; starts: Partial<Visit> }>;

export type GuestCardState = keyof typeof STATES;

export function isGuestCardState(value: string | null): value is GuestCardState {
  return value != null && Object.hasOwn(STATES, value);
}

export function guestCardStarts(state: GuestCardState): Partial<Visit> {
  return STATES[state].starts;
}

export function firstZoom(state: string | null): number {
  return state === 'cardZoomed' ? 2 : 1;
}

const links = (states: readonly GuestCardState[]): DemoLink[] =>
  states.map((state) => ({ to: `/demo/guest?state=${state}`, name: STATES[state].name }));

export const GUEST_CARD_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'See the invitation card, on the guest’s page',
    states: links([
      'card',
      'cardSpanish',
      'cardOnTheDay',
      'cardOnTheDayNever',
      'cardPaused',
      'cardFinished',
      'cardCalledOff',
      'cardOff',
    ]),
  },
  {
    name: 'The card, opened whole',
    states: links([
      'cardLoading',
      'cardOpen',
      'cardZoomed',
      'cardStale',
      'cardFailed',
      'cardNoDescription',
      'cardRefreshed',
    ]),
  },
];

interface CardWords {
  see: string;
  title: string;
  loading: string;
  failed: string;
  retry: string;
  close: string;
  zoomIn: string;
  zoomOut: string;
  zoomed: (percent: string) => string;
  stale: string;
  blank: string;
}

/** Working copy for l10n; the brackets mark words nobody has settled, as elsewhere in the demo. */
const WORDS: Record<Lang, CardWords> = {
  en: {
    see: 'See the invitation card',
    title: 'Invitation card',
    loading: 'Loading the card…',
    failed: 'The card did not load.',
    retry: 'Try again',
    close: 'Close',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    zoomed: (percent) => `Zoom ${percent}`,
    stale: 'Some details have changed since this card was made. This page has the latest.',
    blank: 'The hosts’ invitation card. The details are on this page.',
  },
  es: {
    see: '[Ver la tarjeta de invitación]',
    title: '[Tarjeta de invitación]',
    loading: '[Cargando la tarjeta…]',
    failed: '[La tarjeta no se cargó.]',
    retry: '[Intentar de nuevo]',
    close: '[Cerrar]',
    zoomIn: '[Acercar]',
    zoomOut: '[Alejar]',
    zoomed: (percent) => `[Zoom ${percent}]`,
    stale:
      '[Algunos detalles han cambiado desde que se hizo esta tarjeta. Esta página tiene los más recientes.]',
    blank: '[La tarjeta de invitación de los anfitriones. Los detalles están en esta página.]',
  },
  fr: {
    see: '[Voir la carte d’invitation]',
    title: '[Carte d’invitation]',
    loading: '[Chargement de la carte…]',
    failed: '[La carte ne s’est pas chargée.]',
    retry: '[Réessayer]',
    close: '[Fermer]',
    zoomIn: '[Agrandir]',
    zoomOut: '[Réduire]',
    zoomed: (percent) => `[Zoom ${percent}]`,
    stale:
      '[Certains détails ont changé depuis la création de cette carte. Cette page est à jour.]',
    blank: '[La carte d’invitation des hôtes. Les détails sont sur cette page.]',
  },
  pt: {
    see: '[Ver o cartão de convite]',
    title: '[Cartão de convite]',
    loading: '[A carregar o cartão…]',
    failed: '[O cartão não carregou.]',
    retry: '[Tentar de novo]',
    close: '[Fechar]',
    zoomIn: '[Ampliar]',
    zoomOut: '[Reduzir]',
    zoomed: (percent) => `[Zoom ${percent}]`,
    stale:
      '[Alguns detalhes mudaram desde que este cartão foi feito. Esta página tem os mais recentes.]',
    blank: '[O cartão de convite dos anfitriões. Os detalhes estão nesta página.]',
  },
};

export function cardWords(lang: Lang): CardWords {
  return WORDS[lang];
}
