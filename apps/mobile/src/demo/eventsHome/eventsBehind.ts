interface Route {
  name: string;
}

const LISTS = ['events/index', 'overview-stages-events'];

/** How many pages back Events is, or null where another list of events is nearer or it is not behind. */
export function pagesToEvents(routes: readonly Route[]): number | null {
  const at = routes.findLastIndex(({ name }) => LISTS.includes(name));

  return at < 0 || routes[at]?.name !== LISTS[0] ? null : routes.length - 1 - at;
}

type GoesBack = () => boolean;

let open: GoesBack | null = null;

/** The Events list open behind a page. Its link names no place in it, so a way back goes to the page itself: opened again, it would start afresh. */
export const eventsBehind = {
  keep: (goesBack: GoesBack) => {
    open = goesBack;

    return () => {
      if (open === goesBack) open = null;
    };
  },
  goBack: (): boolean => open?.() ?? false,
};
