const NEAR = 8;
const NOBODY = Symbol('nobody');

type Newest = (list: HTMLElement) => Element | null;

const lastItem: Newest = (list) => list.lastElementChild;

/** The last item marked `data-newest`, its value naming it across a re-render; with none marked, the stream's top. */
const lastMarked: Newest = (list) => {
  const marked = list.querySelectorAll('[data-newest]');

  return marked.item(marked.length - 1);
};

function topOf(list: HTMLElement, item: Element | null): number {
  if (item == null) return 0;

  return item.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
}

function nameOf(item: Element | null): unknown {
  return item instanceof HTMLElement && item.dataset.newest != null ? item.dataset.newest : item;
}

function marksIn(list: HTMLElement): ReadonlySet<unknown> {
  return new Set(Array.from(list.querySelectorAll('[data-newest]'), nameOf));
}

/** Whether the stream's last `data-newest-end` part belongs to its newest item, not to one before it. */
function endsNewest(list: HTMLElement, newest: Element | null): boolean {
  const end = Array.from(list.querySelectorAll('[data-newest-end]')).at(-1);
  if (end == null) return false;

  return (
    newest == null || (end.compareDocumentPosition(newest) & Node.DOCUMENT_POSITION_FOLLOWING) === 0
  );
}

type Following = {
  /** A newest item that was already marked before the change, as when the one after it is removed, is not an added one. */
  removalStays?: boolean;
};

/** An item holding a `data-newest-end` part, on opening or later, is shown at the stream's foot instead of its start, until a newer item comes. */
function follow(
  list: HTMLElement | null,
  newestOf: Newest,
  { removalStays = false }: Following = {},
): (() => void) | undefined {
  if (list == null) return undefined;

  let newest = nameOf(newestOf(list));
  let marks = marksIn(list);
  let footFor: unknown = NOBODY;
  let pinned = true;
  const target = (): number => {
    const item = newestOf(list);
    if (endsNewest(list, item)) footFor = newest;

    return footFor === newest ? list.scrollHeight : topOf(list, item);
  };
  const go = (): void => {
    list.scrollTop = target();
  };
  const onScroll = (): void => {
    const at = Math.min(target(), list.scrollHeight - list.clientHeight);

    pinned = Math.abs(list.scrollTop - at) <= NEAR;
  };
  const changes = new MutationObserver(() => {
    const now = nameOf(newestOf(list));
    const added = now !== newest && !(removalStays && marks.has(now));

    newest = now;
    marks = marksIn(list);
    if (added || pinned) go();
  });
  const resizes =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => pinned && go());

  go();
  changes.observe(list, { childList: true, subtree: true, characterData: true });
  resizes?.observe(list);
  list.addEventListener('scroll', onScroll, { passive: true });

  return () => {
    changes.disconnect();
    resizes?.disconnect();
    list.removeEventListener('scroll', onScroll);
  };
}

/** A reader scrolled up is moved only by an item added, never by a change to one. */
export function newestInView(list: HTMLElement | null): (() => void) | undefined {
  return follow(list, lastItem);
}

/** The same, for a stream whose items span several elements, each new one marking its start with `data-newest`. */
export function newestMarkedInView(
  list: HTMLElement | null,
  following?: Following,
): (() => void) | undefined {
  return follow(list, lastMarked, following);
}
