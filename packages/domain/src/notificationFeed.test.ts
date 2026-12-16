import { describe, expect, test } from 'vitest';

import {
  type FeedItem,
  type LoadedFeed,
  badgeOf,
  feedAllRead,
  feedWithAllReadRefused,
  feedWithArrival,
  feedWithLiveRead,
  feedWithMissed,
  feedWithPage,
  feedReading,
  feedReadingAll,
  feedWithAllReadCounted,
  feedWithRead,
  feedWithReadCounted,
  feedWithReadsUndone,
  readSettled,
  whenShown,
} from './notificationFeed.ts';

function item(id: string, overrides: Partial<FeedItem> = {}): FeedItem {
  return {
    id,
    createdAt: '2026-10-29T10:00:00Z',
    category: 'messages',
    eventId: 'e1',
    muted: false,
    read: false,
    ...overrides,
  };
}

function at(id: string, minute: number, overrides: Partial<FeedItem> = {}): FeedItem {
  return item(id, { createdAt: `2026-10-29T10:0${minute}:00Z`, ...overrides });
}

function feed(items: FeedItem[], next: string | null = null): LoadedFeed<FeedItem> {
  return { items, unread: items.filter((shown) => !shown.read).length, unreadVersion: 0, next };
}

describe('the bell feed (sc-3980)', () => {
  test('a live item joins the top with the count published with it, without moving the page boundary', () => {
    const after = feedWithArrival(feed([item('a')], 'cursor'), {
      item: item('b'),
      unreadCount: 2,
      unreadVersion: 1,
    });

    expect(after.items.map((shown) => shown.id)).toEqual(['b', 'a']);
    expect(after.unread).toBe(2);
    expect(after.next).toBe('cursor');
  });

  test('an item already shown is not added twice', () => {
    const after = feedWithArrival(feed([item('a')]), {
      item: item('a'),
      unreadCount: 1,
      unreadVersion: 1,
    });

    expect(after.items.map((shown) => shown.id)).toEqual(['a']);
    expect(after.unread).toBe(1);
  });

  test('a rewritten item replaces the one shown and moves to the top (sc-13214)', () => {
    const rewritten = item('a', { category: 'event_day' });
    const after = feedWithArrival(feed([item('b'), item('a'), item('c', { read: true })]), {
      item: rewritten,
      unreadCount: 2,
      unreadVersion: 1,
    });

    expect(after.items.map((shown) => shown.id)).toEqual(['a', 'b', 'c']);
    expect(after.items[0]).toBe(rewritten);
    expect(after.unread).toBe(2);
  });

  test('a raised item past the loaded page leaves the count as the server has it (sc-21785)', () => {
    const loaded = { ...feed([item('a'), item('b')], 'cursor'), unread: 91 };
    const after = feedWithArrival(loaded, { item: item('far'), unreadCount: 91, unreadVersion: 1 });

    expect(after.items.map((shown) => shown.id)).toEqual(['far', 'a', 'b']);
    expect(after.unread).toBe(91);
  });

  test('a read that did not save puts its row back to unread, and the count up', () => {
    const loaded = feed([item('a'), item('b')]);

    expect(feedWithReadsUndone(feedWithRead(loaded, 'a'), ['a'])).toEqual(loaded);
  });

  test('undoing leaves alone a row no longer shown, or already unread', () => {
    const loaded = feed([item('a')]);

    expect(feedWithReadsUndone(loaded, ['a'])).toBe(loaded);
    expect(feedWithReadsUndone(loaded, ['gone'])).toBe(loaded);
  });

  test('a refused Mark all read with nothing arriving meanwhile is the feed as it was (sc-27096)', () => {
    const before = { ...feed([item('a'), item('b', { read: true })], 'cursor'), unread: 7 };

    expect(feedWithAllReadRefused(feedAllRead(before), before, false)).toBe(before);
  });

  test('a refused Mark all read keeps an arrival on top, unread, and the count the server published (sc-27096)', () => {
    const before = feed([item('a'), item('b', { read: true })]);
    const current = feedWithArrival(feedAllRead(before), {
      item: item('new'),
      unreadCount: 2,
      unreadVersion: 1,
    });
    const after = feedWithAllReadRefused(current, before, true);

    expect(after.items.map((shown) => [shown.id, shown.read])).toEqual([
      ['new', false],
      ['a', false],
      ['b', true],
    ]);
    expect(after.unread).toBe(2);
  });

  test('reads page one again when an item arrived while it loaded', async () => {
    let arrivals = 0;
    const pages = ['without B', 'with B'];
    const asked: string[] = [];

    const page = await readSettled(
      () => {
        const next = pages[asked.length] ?? 'none';
        asked.push(next);
        if (asked.length === 1) arrivals += 1;

        return Promise.resolve(next);
      },
      () => arrivals,
    );

    expect(asked).toEqual(['without B', 'with B']);
    expect(page).toBe('with B');
  });

  test('reads once when nothing arrived meanwhile', async () => {
    let asked = 0;

    const page = await readSettled(
      () => {
        asked += 1;

        return Promise.resolve('page');
      },
      () => 0,
    );

    expect(asked).toBe(1);
    expect(page).toBe('page');
  });

  test('opening an unread item reads it once', () => {
    const once = feedWithRead(feed([item('a'), item('b')]), 'a');

    expect(once.unread).toBe(1);
    expect(once.items[0]?.read).toBe(true);
    expect(feedWithRead(once, 'a')).toBe(once);
  });

  test('Mark all read reads every item', () => {
    const after = feedAllRead(feed([item('a'), item('b')]));

    expect(after.unread).toBe(0);
    expect(after.items.every((shown) => shown.read)).toBe(true);
  });

  test('the next page goes below, leaving out what a live arrival already showed', () => {
    const { feed: after, added } = feedWithPage(feed([item('live'), item('a')], 'c1'), {
      items: [item('live'), item('b')],
      next: null,
    });

    expect(after.items.map((shown) => shown.id)).toEqual(['live', 'a', 'b']);
    expect(added.map((shown) => shown.id)).toEqual(['b']);
    expect(after.next).toBeNull();
  });

  test('a gap reread adds what was missed on top and keeps every page loaded', () => {
    const loaded = feed([at('b', 3), at('a', 2), at('older', 1)], 'c2');
    const after = feedWithMissed(loaded, {
      items: [at('new', 4), at('b', 3), at('a', 2)],
      unreadCount: 4,
      unreadVersion: 1,
    });

    expect(after.items.map((shown) => shown.id)).toEqual(['new', 'b', 'a', 'older']);
    expect(after.unread).toBe(4);
    expect(after.next).toBe('c2');
  });

  test('after a gap, a row read in another session meanwhile shows read', () => {
    const after = feedWithMissed(feed([at('b', 3), at('a', 2), at('older', 1)]), {
      items: [at('b', 3, { read: true }), at('a', 2, { read: true })],
      unreadCount: 1,
      unreadVersion: 1,
    });

    expect(after.items.map((shown) => shown.read)).toEqual([true, true, false]);
    expect(after.unread).toBe(1);
  });

  test('after a gap, an unread item taken away meanwhile leaves the feed (sc-13214)', () => {
    const after = feedWithMissed(feed([at('c', 3), at('gone', 2), at('a', 1), at('older', 0)]), {
      items: [at('c', 3), at('a', 1)],
      unreadCount: 2,
      unreadVersion: 1,
    });

    expect(after.items.map((shown) => shown.id)).toEqual(['c', 'a', 'older']);
  });

  test('after a gap, an empty page one leaves nothing above it', () => {
    expect(
      feedWithMissed(feed([at('gone', 1)]), { items: [], unreadCount: 0, unreadVersion: 1 }).items,
    ).toEqual([]);
  });

  test('after a gap, an item rewritten meanwhile shows as it is now, on top', () => {
    const after = feedWithMissed(feed([item('b'), item('a')]), {
      items: [item('a', { category: 'event_day' }), item('b')],
      unreadCount: 2,
      unreadVersion: 1,
    });

    expect(after.items.map((shown) => [shown.id, shown.category])).toEqual([
      ['a', 'event_day'],
      ['b', 'messages'],
    ]);
  });

  test('an unread item taken away leaves the feed, with the count the server published', () => {
    const after = feedWithLiveRead(feed([item('b'), item('a')]), {
      id: 'a',
      unreadCount: 1,
      unreadVersion: 1,
      removed: true,
    });

    expect(after.items.map((shown) => shown.id)).toEqual(['b']);
    expect(after.unread).toBe(1);
  });

  test("a rewrite by the member takes the item's place, keeping its time, and moves nothing else", () => {
    const loaded = feed([at('c', 3), at('b', 2), at('a', 1)], 'cursor');

    const after = feedWithLiveRead(loaded, {
      id: 'b',
      unreadCount: 3,
      unreadVersion: 1,
      updated: at('b', 9, { category: 'event_changes', muted: true }),
    });

    expect(after.items.map((shown) => [shown.id, shown.category, shown.muted])).toEqual([
      ['c', 'messages', false],
      ['b', 'event_changes', true],
      ['a', 'messages', false],
    ]);
    expect(after.items[1]?.createdAt).toBe('2026-10-29T10:02:00Z');
    expect(after.unread).toBe(3);
    expect(after.next).toBe('cursor');
  });

  test('a rewrite of an item shown as read leaves it read', () => {
    const after = feedWithLiveRead(feed([item('a', { read: true })]), {
      id: 'a',
      unreadCount: 0,
      unreadVersion: 1,
      updated: item('a', { category: 'event_changes' }),
    });

    expect(after.items).toEqual([item('a', { read: true, category: 'event_changes' })]);
  });

  test('a rewrite of an item not loaded adds nothing', () => {
    const loaded = feed([item('b')], 'cursor');

    const after = feedWithLiveRead(loaded, {
      id: 'a',
      unreadCount: 1,
      unreadVersion: 1,
      updated: item('a'),
    });

    expect(after.items).toEqual(loaded.items);
  });

  test("a read published from another session reads the row, and the count is the server's", () => {
    const loaded = feed([item('b'), item('a')]);

    const one = feedWithLiveRead(loaded, { id: 'a', unreadCount: 7, unreadVersion: 1 });
    expect(one.items.map((shown) => shown.read)).toEqual([false, true]);
    expect(one.unread).toBe(7);

    const all = feedWithLiveRead(loaded, { id: null, unreadCount: 0, unreadVersion: 1 });
    expect(all.items.map((shown) => shown.read)).toEqual([true, true]);
    expect(all.unread).toBe(0);
  });
});

describe("the bell's count when two events reach it out of order (sc-21805)", () => {
  const loaded = { ...feed([item('b'), item('a')]), unread: 2, unreadVersion: 10 };
  const pairs: [
    string,
    (f: LoadedFeed<FeedItem>) => LoadedFeed<FeedItem>,
    (f: LoadedFeed<FeedItem>) => LoadedFeed<FeedItem>,
    number,
  ][] = [
    [
      'two arrivals',
      (f) => feedWithArrival(f, { item: item('c'), unreadCount: 3, unreadVersion: 11 }),
      (f) => feedWithArrival(f, { item: item('d'), unreadCount: 4, unreadVersion: 12 }),
      4,
    ],
    [
      'an arrival and a read',
      (f) => feedWithArrival(f, { item: item('c'), unreadCount: 3, unreadVersion: 11 }),
      (f) => feedWithLiveRead(f, { id: 'a', unreadCount: 2, unreadVersion: 12 }),
      2,
    ],
    [
      'a read and a removal',
      (f) => feedWithLiveRead(f, { id: 'a', unreadCount: 1, unreadVersion: 11 }),
      (f) => feedWithLiveRead(f, { id: 'b', unreadCount: 0, unreadVersion: 12, removed: true }),
      0,
    ],
    [
      'Mark all read and an arrival',
      (f) => feedWithLiveRead(f, { id: null, unreadCount: 0, unreadVersion: 11 }),
      (f) => feedWithArrival(f, { item: item('c'), unreadCount: 1, unreadVersion: 12 }),
      1,
    ],
  ];

  test.each(pairs)(
    '%s delivered in the reverse of the order they were published end on the newer count',
    (_pair, older, newer, count) => {
      const after = older(newer(loaded));

      expect(after.unread).toBe(count);
      expect(after.unreadVersion).toBe(12);
      expect(older(newer(loaded)).unread).toBe(newer(older(loaded)).unread);
    },
  );

  test('a late arrival still joins the top, and a late removal still takes its row away, with only the count set aside', () => {
    const newer = { ...loaded, unread: 5, unreadVersion: 20 };

    expect(
      feedWithArrival(newer, { item: item('c'), unreadCount: 3, unreadVersion: 11 }).items.map(
        (shown) => shown.id,
      ),
    ).toEqual(['c', 'b', 'a']);
    const removed = feedWithLiveRead(newer, {
      id: 'a',
      unreadCount: 1,
      unreadVersion: 11,
      removed: true,
    });
    expect(removed.items.map((shown) => shown.id)).toEqual(['b']);
    expect(removed.unread).toBe(5);
  });

  test("the answer to the member's own read, worked out before a live arrival it reaches the bell after, is set aside", () => {
    const opened = feedReading(loaded, 'a');
    expect(opened.unread).toBe(1);
    const arrived = feedWithArrival(opened, { item: item('c'), unreadCount: 2, unreadVersion: 12 });

    const answered = feedWithReadCounted(arrived, 'a', { unreadCount: 1, unreadVersion: 11 });

    expect(answered).toMatchObject({ unread: 2, unreadVersion: 12, reading: [] });
    expect(feedWithReadCounted(opened, 'a', { unreadCount: 1, unreadVersion: 11 })).toMatchObject({
      unread: 1,
      unreadVersion: 11,
      reading: [],
    });
  });

  test("a live arrival worked out before the member's own read landed does not count the item read here again", () => {
    const five = {
      ...feed([item('e'), item('d'), item('c'), item('b'), item('a')]),
      unreadVersion: 10,
    };
    const opened = feedReading(five, 'a');
    expect(opened.unread).toBe(4);

    const arrived = feedWithArrival(opened, { item: item('f'), unreadCount: 6, unreadVersion: 11 });
    expect(arrived.unread).toBe(5);

    expect(feedWithReadCounted(arrived, 'a', { unreadCount: 5, unreadVersion: 12 })).toMatchObject({
      unread: 5,
      unreadVersion: 12,
      reading: [],
    });
  });

  test("the live echo of the member's own read settles it as the answer does, and the answer after it changes nothing", () => {
    const opened = feedReading(loaded, 'a');
    const arrived = feedWithArrival(opened, { item: item('c'), unreadCount: 3, unreadVersion: 11 });

    const echoed = feedWithLiveRead(arrived, { id: 'a', unreadCount: 2, unreadVersion: 12 });
    expect(echoed).toMatchObject({ unread: 2, unreadVersion: 12, reading: [] });
    expect(feedWithReadCounted(echoed, 'a', { unreadCount: 2, unreadVersion: 12 }).unread).toBe(2);
  });

  test('a read that did not save, or Mark all read, leaves nothing waiting on an answer', () => {
    const opened = feedReading(loaded, 'a');

    expect(feedWithReadsUndone(opened, ['a'])).toMatchObject({ unread: 2, reading: [] });
    expect(feedAllRead(opened)).toMatchObject({ unread: 0, reading: [] });
    expect(feedReading(opened, 'a')).toBe(opened);
  });

  test("while the member's own Mark all read is unanswered no count moves the badge, and its answer keeps only those worked out after it", () => {
    const pressed = feedReadingAll(loaded);
    const before = feedWithArrival(pressed, { item: item('c'), unreadCount: 3, unreadVersion: 11 });

    expect(before).toMatchObject({ unread: 0, unreadVersion: 10 });
    expect(before.items.map((shown) => shown.id)).toEqual(['c', 'b', 'a']);
    expect(feedWithAllReadCounted(before, { unreadCount: 0, unreadVersion: 12 })).toMatchObject({
      unread: 0,
      unreadVersion: 12,
      readingAll: undefined,
    });

    const after = feedWithArrival(pressed, { item: item('c'), unreadCount: 1, unreadVersion: 13 });
    expect(after.unread).toBe(0);
    expect(feedWithAllReadCounted(after, { unreadCount: 0, unreadVersion: 12 })).toMatchObject({
      unread: 1,
      unreadVersion: 13,
    });
  });

  test("a refused Mark all read takes the server's count set aside while it was unanswered", () => {
    const pressed = feedReadingAll(loaded);
    const arrived = feedWithArrival(pressed, {
      item: item('c'),
      unreadCount: 3,
      unreadVersion: 11,
    });

    expect(feedWithAllReadRefused(arrived, loaded, true)).toMatchObject({
      unread: 3,
      unreadVersion: 11,
      readingAll: undefined,
    });
  });

  test("an older Mark all read from another session keeps the member's own read waiting on its answer", () => {
    const opened = feedReading(loaded, 'a');
    const arrived = feedWithArrival(opened, { item: item('c'), unreadCount: 2, unreadVersion: 12 });
    expect(arrived.unread).toBe(1);

    const echoed = feedWithLiveRead(arrived, { id: null, unreadCount: 0, unreadVersion: 9 });
    expect(echoed).toMatchObject({ unread: 1, reading: ['a'] });

    expect(feedWithReadCounted(echoed, 'a', { unreadCount: 1, unreadVersion: 11 })).toMatchObject({
      unread: 2,
      unreadVersion: 12,
      reading: [],
    });
    expect(
      feedWithLiveRead(arrived, { id: null, unreadCount: 0, unreadVersion: 13 }),
    ).toMatchObject({ unread: 0, reading: [] });
  });

  test("a read the member made here moves the count at once, and a page read again after a gap takes the server's newer count", () => {
    const opened = feedWithRead(loaded, 'a');

    expect(opened).toMatchObject({ unread: 1, unreadVersion: 10 });
    expect(feedWithMissed(opened, { items: [], unreadCount: 7, unreadVersion: 13 }).unread).toBe(7);
    expect(feedWithMissed(opened, { items: [], unreadCount: 7, unreadVersion: 9 }).unread).toBe(1);
  });
});

describe('the time on a bell item', () => {
  test('is the time today, on a 24-hour clock', () => {
    expect(
      whenShown('2026-10-29T14:05:00Z', new Date('2026-10-29T18:00:00Z'), 'en', 'UTC'),
    ).toEqual({ today: true, time: '14:05' });
  });

  test("is the locale's date before today", () => {
    expect(
      whenShown('2026-10-20T09:00:00Z', new Date('2026-10-29T18:00:00Z'), 'en', 'UTC'),
    ).toEqual({ today: false, date: 'Tuesday, Oct 20' });
  });

  test('reads in the zone it is given, so London and Lagos differ by the hour (sc-82298)', () => {
    const now = new Date('2026-11-22T12:00:00Z');

    expect(whenShown('2026-11-22T05:15:00Z', now, 'en', 'Europe/London')).toEqual({
      today: true,
      time: '05:15',
    });
    expect(whenShown('2026-11-22T05:15:00Z', now, 'en', 'Africa/Lagos')).toEqual({
      today: true,
      time: '06:15',
    });
  });

  test('decides today in that zone: 23:30 in London is yesterday there and today in Lagos', () => {
    const made = '2026-11-21T23:30:00Z';
    const opened = new Date('2026-11-22T08:00:00Z');

    expect(whenShown(made, opened, 'en-GB', 'Europe/London')).toEqual({
      today: false,
      date: 'Saturday 21 Nov',
    });
    expect(whenShown(made, opened, 'en-GB', 'Africa/Lagos')).toEqual({
      today: true,
      time: '00:30',
    });
  });
});

describe('the badge', () => {
  test('counts 1 to 99, then 99+, and shows nothing at 0', () => {
    expect(badgeOf(0, '99+')).toBeNull();
    expect(badgeOf(1, '99+')).toBe('1');
    expect(badgeOf(99, '99+')).toBe('99');
    expect(badgeOf(100, '99+')).toBe('99+');
  });
});
