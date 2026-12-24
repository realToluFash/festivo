import type { NotificationItem } from '@soirely/api-client';

export function bellRowContext(
  item: Pick<NotificationItem, 'hideCreatedAt' | 'eventName' | 'createdAt'>,
  when: (createdAt: string) => string,
  whereWhen: (event: string, time: string) => string,
): string | null {
  if (item.hideCreatedAt === true) return null;

  const time = when(item.createdAt);
  return item.eventName == null ? time : whereWhen(item.eventName, time);
}
