interface Route {
  name: string;
}

export type TopScreen = 'today' | 'events' | 'calendar';

/** The pages an event is opened from. The overview's own list of events goes by its link, so it has no name here. */
const OPENERS: Readonly<Record<string, TopScreen | null>> = {
  today: 'today',
  'events/index': 'events',
  calendar: 'calendar',
  'overview-stages-events': null,
};

export interface Under {
  screen: TopScreen;
  /** How many pages back it is. */
  pages: number;
}

export function screenUnder(routes: readonly Route[]): Under | null {
  const at = routes.findLastIndex(({ name }) => name in OPENERS);
  const screen = OPENERS[routes[at]?.name ?? ''] ?? null;

  return screen == null ? null : { screen, pages: routes.length - 1 - at };
}

interface Keeper {
  under: () => Under | null;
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
  screen: (): TopScreen | null => [...kept].at(-1)?.under()?.screen ?? null,
  goBack: (only?: TopScreen): boolean => {
    const keeper = [...kept].at(-1);
    const under = keeper?.under();
    if (keeper == null || under == null || (only != null && under.screen !== only)) return false;
    if (under.pages > 0) keeper.back(under.pages);

    return true;
  },
};
