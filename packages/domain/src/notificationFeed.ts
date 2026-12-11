import { formatDay, formatTimeOfDay } from './datetime.ts';

/** The shape `@soirely/api-client` reads as `NotificationItem`; only what the feed needs. */
export interface FeedItem {
  id: string;
  createdAt: string;
  category: string;
  eventId: string | null;
  muted: boolean;
  read: boolean;
}

export interface LoadedFeed<Item extends FeedItem> {
  items: Item[];
  unread: number;
  /** The version of the server's count `unread` last took; a count read here since only moved it. */
  unreadVersion: number;
  /** The member's reads sent and not yet answered: a count the server worked out before one landed still counts it (sc-21805). */
  reading?: readonly string[];
  /** The member's own Mark all read, sent and not yet answered: counts that come meanwhile wait here, the newest kept, until its answer says which of them came after it. */
  readingAll?: { setAside: ServerCount | null } | undefined;
  next: string | null;
}

/** A count as the server sends it, with the order it was worked out in (sc-21805). */
export interface ServerCount {
  unreadCount: number;
  unreadVersion: number;
}

/** A count the server worked out before the one the feed holds never replaces it, whichever reached the bell first (sc-21805). */
export function isNewerCount(heldVersion: number, count: ServerCount): boolean {
  return count.unreadVersion >= heldVersion;
}

export function feedCounted<Item extends FeedItem>(
  feed: LoadedFeed<Item>,
  count: ServerCount,
): LoadedFeed<Item> {
  if (!isNewerCount(feed.unreadVersion, count)) return feed;
  if (feed.readingAll != null) {
    const held = feed.readingAll.setAside;
    if (held != null && !isNewerCount(held.unreadVersion, count)) return feed;

    return { ...feed, readingAll: { setAside: count } };
  }

  return {
    ...feed,
    unread: Math.max(count.unreadCount - (feed.reading?.length ?? 0), 0),
    unreadVersion: count.unreadVersion,
  };
}

/** The member opens an unread item: it reads at once, and counts as read in every count until the server answers. */
export function feedReading<Item extends FeedItem>(
  feed: LoadedFeed<Item>,
  id: string,
): LoadedFeed<Item> {
  const read = feedWithRead(feed, id);
  if (read === feed) return feed;

  return { ...read, reading: [...(feed.reading ?? []), id] };
}

/** The count the server worked out with the member's read, from its answer or its live echo, whichever comes first. One older than the count held is set aside, and that count, worked out after the read, already left the item out. */
export function feedWithReadCounted<Item extends FeedItem>(
  feed: LoadedFeed<Item>,
  id: string,
  count: ServerCount,
): LoadedFeed<Item> {
  const reading = feed.reading ?? [];
  if (!reading.includes(id)) return feedCounted(feed, count);

  const settled = { ...feed, reading: reading.filter((pending) => pending !== id) };

  return isNewerCount(feed.unreadVersion, count)
    ? feedCounted(settled, count)
    : { ...settled, unread: feed.unread + 1 };
}

/** A live item joins the top, replacing the one it rewrites (sc-13214), and the page boundary does not move; the count is the one the server published with it, as the item it rewrote may not be loaded (sc-21785), unless a newer one has already arrived. */
export function feedWithArrival<Item extends FeedItem>(
  feed: LoadedFeed<Item>,
  arrival: ServerCount & { item: Item },
): LoadedFeed<Item> {
  return feedCounted(
    {
      ...feed,
      items: [arrival.item, ...feed.items.filter((candidate) => candidate.id !== arrival.item.id)],
    },
    arrival,
  );
}

export function feedWithRead<Item extends FeedItem>(
  feed: LoadedFeed<Item>,
  id: string,
): LoadedFeed<Item> {
  const item = feed.items.find((shown) => shown.id === id);
  if (item == null || item.read) return feed;

  return {
    ...feed,
    items: feed.items.map((shown) => (shown.id === id ? { ...shown, read: true } : shown)),
    unread: Math.max(feed.unread - 1, 0),
  };
}

/** Reads that did not save put their rows back to unread, and the count up with them; a row no longer shown, or unread again, is left alone. */
export function feedWithReadsUndone<Item extends FeedItem>(
  feed: LoadedFeed<Item>,
  ids: readonly string[],
): LoadedFeed<Item> {
  const undo = new Set(ids);
  const undone = feed.items.filter((shown) => shown.read && undo.has(shown.id)).length;
  const settled =
    feed.reading?.some((pending) => undo.has(pending)) === true
      ? { ...feed, reading: feed.reading.filter((pending) => !undo.has(pending)) }
      : feed;
  if (undone === 0) return settled;

  return {
    ...settled,
    items: feed.items.map((shown) =>
      shown.read && undo.has(shown.id) ? { ...shown, read: false } : shown,
    ),
    unread: feed.unread + undone,
  };
}

/** A refused Mark all read, never reloaded: with nothing arriving meanwhile the feed is as it was, and otherwise the rows it read go back, arrivals stay on top, and the count is the server's, which never heard the press. */
export function feedWithAllReadRefused<Item extends FeedItem>(
  current: LoadedFeed<Item>,
  before: LoadedFeed<Item>,
  arrivedSince: boolean,
): LoadedFeed<Item> {
  if (!arrivedSince) return before;

  const read = before.items.filter((shown) => !shown.read).map((shown) => shown.id);
  const setAside = current.readingAll?.setAside ?? null;
  const undone = {
    ...feedWithReadsUndone(current, read),
    unread: current.unread,
    readingAll: undefined,
  };

  return setAside == null ? undone : feedCounted(undone, setAside);
}

/** The member presses Mark all read: every row reads at once, and no count moves the badge until the server answers. */
export function feedReadingAll<Item extends FeedItem>(feed: LoadedFeed<Item>): LoadedFeed<Item> {
  return { ...feedAllRead(feed), readingAll: { setAside: null } };
}

/** The server's answer to the member's Mark all read: its count, then any set aside meanwhile that it worked out later. */
export function feedWithAllReadCounted<Item extends FeedItem>(
  feed: LoadedFeed<Item>,
  count: ServerCount,
): LoadedFeed<Item> {
  const setAside = feed.readingAll?.setAside ?? null;
  const settled = feedCounted({ ...feed, readingAll: undefined }, count);

  return setAside == null ? settled : feedCounted(settled, setAside);
}

export function feedAllRead<Item extends FeedItem>(feed: LoadedFeed<Item>): LoadedFeed<Item> {
  return {
    ...feed,
    items: feed.items.map((item) => ({ ...item, read: true })),
    unread: 0,
    reading: [],
  };
}

/** The next page goes below the last item, leaving out any a live arrival already showed. */
export function feedWithPage<Item extends FeedItem>(
  feed: LoadedFeed<Item>,
  page: { items: Item[]; next: string | null },
): { feed: LoadedFeed<Item>; added: Item[] } {
  const shown = new Set(feed.items.map((item) => item.id));
  const added = page.items.filter((item) => !shown.has(item.id));

  return { feed: { ...feed, items: [...feed.items, ...added], next: page.next }, added };
}

/** After a gap in the live line, page one read again replaces every loaded row in its range, so one taken away meanwhile goes too; the pages loaded below it stay, and the count is the server's. */
export function feedWithMissed<Item extends FeedItem>(
  feed: LoadedFeed<Item>,
  page: ServerCount & { items: Item[] },
): LoadedFeed<Item> {
  const again = new Set(page.items.map((item) => item.id));
  const last = page.items.at(-1);
  const below = (item: Item): boolean => {
    if (last == null) return false;
    const at = Date.parse(item.createdAt);
    const lastAt = Date.parse(last.createdAt);

    return at < lastAt || (at === lastAt && item.id < last.id);
  };

  return feedCounted(
    {
      ...feed,
      items: [...page.items, ...feed.items.filter((item) => !again.has(item.id) && below(item))],
    },
    page,
  );
}

/** A read made in another of the member's sessions, an unread item taken away, or one the member's own change rewrote: the rows follow it, and the count is the one the server published with it, unless a newer one has already arrived. */
export function feedWithLiveRead<Item extends FeedItem>(
  feed: LoadedFeed<Item>,
  read: ServerCount & { id: string | null; removed?: boolean; updated?: Item },
): LoadedFeed<Item> {
  if (read.id != null && read.removed !== true && read.updated == null) {
    if (feed.reading?.includes(read.id) === true) return feedWithReadCounted(feed, read.id, read);
  }

  const followed =
    read.id == null
      ? isNewerCount(feed.unreadVersion, read)
        ? feedAllRead(feed)
        : { ...feedAllRead(feed), reading: feed.reading ?? [] }
      : read.removed === true
        ? { ...feed, items: feed.items.filter((item) => item.id !== read.id) }
        : read.updated != null
          ? feedWithUpdate(feed, read.updated)
          : feedWithRead(feed, read.id);

  return feedCounted({ ...followed, unread: feed.unread }, read);
}

/** The rewritten words take the item's place, which keeps its time and its read state; an item not loaded yet stays unloaded (sc-21643). */
function feedWithUpdate<Item extends FeedItem>(
  feed: LoadedFeed<Item>,
  updated: Item,
): LoadedFeed<Item> {
  return {
    ...feed,
    items: feed.items.map((shown) =>
      shown.id === updated.id
        ? { ...updated, read: shown.read, createdAt: shown.createdAt }
        : shown,
    ),
  };
}

/** A page asked for before an arrival is missing it, and the count with it, so it is asked for again. */
export async function readSettled<Page>(
  read: () => Promise<Page>,
  arrivalsSeen: () => number,
): Promise<Page> {
  const seen = arrivalsSeen();
  const page = await read();

  return arrivalsSeen() === seen ? page : readSettled(read, arrivalsSeen);
}

/** "at 14:05" today, the locale's date before today, both in `timeZone`, where the reader's day turns over. */
export function whenShown(
  createdAt: string,
  now: Date,
  locale: string,
  timeZone: string,
): { today: true; time: string } | { today: false; date: string } {
  const calendar = calendarIn(timeZone);

  return calendar.format(new Date(createdAt)) === calendar.format(now)
    ? { today: true, time: formatTimeOfDay(createdAt, locale, timeZone) }
    : { today: false, date: formatDay(createdAt, locale, timeZone) };
}

const calendars = new Map<string, Intl.DateTimeFormat>();

/** Made once a zone, since the bell asks for every item on every render. */
function calendarIn(timeZone: string): Intl.DateTimeFormat {
  const made =
    calendars.get(timeZone) ?? new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone });
  calendars.set(timeZone, made);

  return made;
}

/** 1 to 99, then the locale's "99+", and none at 0. */
export function badgeOf(unread: number, overNinetyNine: string): string | null {
  if (unread <= 0) return null;

  return unread > 99 ? overNinetyNine : String(unread);
}
