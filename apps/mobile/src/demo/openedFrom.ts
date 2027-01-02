export interface Route {
  key?: string;
  name: string;
  params?: object | undefined;
}

const OVERS = ['notifications', 'event', 'outside'] as const;
export type Over = (typeof OVERS)[number];
export type TopScreen = 'today' | 'events' | 'calendar' | Exclude<Over, 'outside'>;

/** What a page was opened over when that is no top screen: the notification list, another event, or nothing of the app's, for a link from outside. Its link says so. */
export function overOf({ params }: Route): Over | null {
  const { over } = (params ?? {}) as { over?: string };

  return OVERS.find((one) => one === over) ?? null;
}

export function withOver(href: string, over: Over | null): string {
  return over == null ? href : `${href}${href.includes('?') ? '&' : '?'}over=${over}`;
}

/** Where the event in front begins among the pages open, when it was opened over another event or a notification, else -1. */
export function overAt(routes: readonly Route[]): number {
  return routes.findLastIndex((route) => overOf(route) != null);
}

/** The pages an event is opened from. The overview's own list of events goes by its link, so it has no name here. */
const OPENERS: Readonly<Record<string, TopScreen | null>> = {
  today: 'today',
  'events/index': 'events',
  calendar: 'calendar',
  'overview-stages-events': null,
};

export const isOpener = (name: string): boolean => name in OPENERS;

export interface Under {
  screen: TopScreen;
  /** How many pages back it is. */
  pages: number;
}

export function screenUnder(routes: readonly Route[]): Under | null {
  const at = routes.findLastIndex(({ name }) => name in OPENERS);
  const began = overAt(routes);
  const over = routes[began];
  if (over != null && began > Math.max(at, 0)) {
    const opened = overOf(over) ?? 'event';

    return opened === 'outside' ? null : { screen: opened, pages: routes.length - began };
  }
  const screen = OPENERS[routes[at]?.name ?? ''] ?? null;

  return screen == null ? null : { screen, pages: routes.length - 1 - at };
}

/** The language of what is open since the top screen under an event, or of that screen, as its link asked for it. */
export function wordsUnder(routes: readonly Route[]): string | null {
  const outside = routes.findLastIndex((route) => overOf(route) === 'outside');
  const from = Math.max(
    0,
    outside,
    routes.findLastIndex(({ name }) => name in OPENERS),
  );
  const words = routes.slice(from).map(({ params }) => (params as { words?: string })?.words);

  return words.findLast((one) => one != null) ?? null;
}

/** Whether the overview's own list of events is the one an event was opened from. */
export function stagesListUnder(routes: readonly Route[]): boolean {
  const at = routes.findLastIndex(({ name }) => name in OPENERS);

  return at > overAt(routes) && routes[at]?.name === 'overview-stages-events';
}

/** The pages open up to one of them, as what is opened over it says nothing of where it was opened from. */
export function upTo(routes: readonly Route[], page: string | undefined): readonly Route[] {
  const at = page == null ? -1 : routes.findIndex(({ key }) => key === page);

  return at < 0 ? routes : routes.slice(0, at + 1);
}

interface Keeper {
  /** From the page named, or from the one in front. */
  under: (page?: string) => Under | null;
  routes?: (page?: string) => readonly Route[];
  back: (pages: number) => void;
}

const kept = new Set<Keeper>();

/** The top screen open under an event. Its link names no place in it, so a way back goes to the page itself: opened again, it would start afresh. */
export const openedFrom = {
  keep: (keeper: Keeper) => {
    kept.add(keeper);

    return () => {
      kept.delete(keeper);
    };
  },
  screen: (page?: string): TopScreen | null => [...kept].at(-1)?.under(page)?.screen ?? null,
  /** Every page open in the demo, from the last screen kept. */
  pages: (): readonly Route[] => [...kept].at(-1)?.routes?.() ?? [],
  words: (page?: string): string | null => wordsUnder([...kept].at(-1)?.routes?.(page) ?? []),
  stagesList: (): boolean => stagesListUnder([...kept].at(-1)?.routes?.() ?? []),
  goBack: (only?: TopScreen): boolean => {
    const keeper = [...kept].at(-1);
    const under = keeper?.under();
    if (keeper == null || under == null || (only != null && under.screen !== only)) return false;
    if (under.pages > 0) keeper.back(under.pages);

    return true;
  },
};
