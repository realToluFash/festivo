import type { UnreadCount } from '@soirely/api-client';
import {
  type FeedItem,
  type LoadedFeed,
  feedReading,
  feedWithReadCounted,
  feedWithReadsUndone,
} from '@soirely/domain';

/** Opening an unread item reads it at once; the server's answer then counts it unless a newer count came first, and a read that did not save puts it back (sc-21805). */
export function readOpened<Item extends FeedItem>(
  client: { readNotification(id: string): Promise<UnreadCount> },
  id: string,
  change: (next: (feed: LoadedFeed<Item>) => LoadedFeed<Item>) => void,
): Promise<void> {
  change((feed) => feedReading(feed, id));

  return client.readNotification(id).then(
    (answer) => change((feed) => feedWithReadCounted(feed, id, answer)),
    () => change((feed) => feedWithReadsUndone(feed, [id])),
  );
}

/** Mark all read says what the server did once it has answered: all read, or not saved. */
export async function markAllRead(client: {
  readAllNotifications(): Promise<UnreadCount>;
}): Promise<{ said: 'notifications.allRead'; left: UnreadCount } | { said: 'eventMute.notSaved' }> {
  try {
    return { said: 'notifications.allRead', left: await client.readAllNotifications() };
  } catch {
    return { said: 'eventMute.notSaved' };
  }
}
