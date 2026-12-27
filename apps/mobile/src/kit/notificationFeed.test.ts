import { describe, expect, it } from 'vitest';

import { type FeedItem, type LoadedFeed, feedWithArrival } from '@soirely/domain';

import { markAllRead, readOpened } from './notificationFeed.ts';

function item(id: string): FeedItem {
  return {
    id,
    createdAt: '2026-12-11T10:00:00Z',
    category: 'messages',
    eventId: 'e1',
    muted: false,
    read: false,
  };
}

describe('The bell feed in the app (sc-3980)', () => {
  it('says all read only once the server has answered, with the count it left', async () => {
    let answer: (left: { unreadCount: number; unreadVersion: number }) => void = () => {};
    const said: string[] = [];
    const marking = markAllRead({
      readAllNotifications: () => new Promise((resolve) => (answer = resolve)),
    }).then((outcome) => said.push(outcome.said));

    await Promise.resolve();
    expect(said).toEqual([]);
    answer({ unreadCount: 0, unreadVersion: 3 });
    await marking;

    expect(said).toEqual(['notifications.allRead']);
    const left = { unreadCount: 2, unreadVersion: 4 };
    expect(await markAllRead({ readAllNotifications: () => Promise.resolve(left) })).toEqual({
      said: 'notifications.allRead',
      left,
    });
  });

  it('says not saved when Mark all read fails', async () => {
    expect(
      await markAllRead({ readAllNotifications: () => Promise.reject(new Error('down')) }),
    ).toEqual({ said: 'eventMute.notSaved' });
  });

  describe('opening an unread item (sc-21805)', () => {
    function screen(): {
      feed: () => LoadedFeed<FeedItem>;
      change: (next: (feed: LoadedFeed<FeedItem>) => LoadedFeed<FeedItem>) => void;
    } {
      let feed: LoadedFeed<FeedItem> = {
        items: [item('b'), item('a')],
        unread: 2,
        unreadVersion: 10,
        next: null,
      };

      return { feed: () => feed, change: (next) => (feed = next(feed)) };
    }

    it('reads the item at once, and sets aside an answer worked out before a live arrival that reached the bell first', async () => {
      const { feed, change } = screen();
      let answer: (count: { unreadCount: number; unreadVersion: number }) => void = () => {};
      const reading = readOpened(
        { readNotification: () => new Promise((resolve) => (answer = resolve)) },
        'a',
        change,
      );
      expect(feed().unread).toBe(1);
      change((f) => feedWithArrival(f, { item: item('c'), unreadCount: 2, unreadVersion: 12 }));

      answer({ unreadCount: 1, unreadVersion: 11 });
      await reading;

      expect(feed()).toMatchObject({ unread: 2, unreadVersion: 12 });
    });

    it('does not count the item again for a live arrival worked out before the read landed', async () => {
      const { feed, change } = screen();
      let answer: (count: { unreadCount: number; unreadVersion: number }) => void = () => {};
      const reading = readOpened(
        { readNotification: () => new Promise((resolve) => (answer = resolve)) },
        'a',
        change,
      );
      change((f) => feedWithArrival(f, { item: item('c'), unreadCount: 3, unreadVersion: 11 }));
      expect(feed().unread).toBe(2);

      answer({ unreadCount: 2, unreadVersion: 12 });
      await reading;

      expect(feed()).toMatchObject({ unread: 2, unreadVersion: 12 });
    });

    it('puts the item back when the read did not save', async () => {
      const { feed, change } = screen();

      await readOpened({ readNotification: () => Promise.reject(new Error('down')) }, 'a', change);

      expect(feed().unread).toBe(2);
      expect(feed().items.find((shown) => shown.id === 'a')?.read).toBe(false);
    });
  });
});
