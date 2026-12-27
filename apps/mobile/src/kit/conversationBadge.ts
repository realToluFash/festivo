import type { ConversationCounts } from '@soirely/api-client';
import type { TFunction } from 'i18next';

export interface ConversationBadge {
  count: number;
  name: string;
  words: string;
}

export function conversationBadge(
  { waiting, notMatched }: ConversationCounts,
  t: TFunction,
): ConversationBadge | null {
  const count = waiting + notMatched;
  if (!count) return null;
  const parts = [
    ...(waiting ? [t('eventMessages.waitingCount', { count: waiting })] : []),
    ...(notMatched ? [t('eventMessages.notMatchedCount', { count: notMatched })] : []),
  ];
  return { count, words: parts.join(' · '), name: [t('eventNav.messages'), ...parts].join(', ') };
}
