import type { ConversationCounts } from '@soirely/api-client';
import { type EventState, type Milestone, isNeed } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { conversationBadge } from './conversationBadge.ts';
import { dueWords } from './todayNeeds.ts';

export interface EventNeed {
  key: string;
  title: string;
  due: string;
  late: boolean;
  /** Share tables, the only date Seating gives a person, opens the event's Seating (sc-209020); final numbers, the only one Menu gives, its Kitchen sheet (sc-209019). */
  opens?: 'seating' | 'kitchen';
}

type DayWords = (day: string, withYear: boolean) => string;

/** This event's You milestones the reader can act on, earliest first and a tie by title in the shown language: Today's rows for one event, naming none (sc-32801). */
export function eventNeeds(
  milestones: readonly Milestone[],
  event: { permissions: readonly string[]; status: EventState; startsAt: string; endsAt: string },
  timeZone: string,
  now: Date,
  locale: string,
  day: DayWords,
  t: TFunction,
): EventNeed[] {
  const byTitle = new Intl.Collator(locale);

  return milestones
    .filter((milestone) => isNeed(milestone, event, now))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || byTitle.compare(a.title, b.title))
    .map((milestone) => {
      const { words: due, late } = dueWords(milestone.at, timeZone, now, day, t);

      return {
        key: `${milestone.area}|${milestone.at}|${milestone.title}`,
        title: milestone.title,
        due,
        late,
        ...(milestone.area === 'seating' && { opens: 'seating' as const }),
        ...(milestone.area === 'menu' && { opens: 'kitchen' as const }),
      };
    });
}

export type DatesLoad = 'loading' | 'failed' | 'loaded';

export interface ConversationCountsRead {
  counts: ConversationCounts | null;
  failed: boolean;
}

export function needsSummary(
  rows: number,
  dates: DatesLoad,
  messages: ConversationCountsRead | null,
  t: TFunction,
) {
  const counts = messages?.counts ?? null;
  const entry = counts == null ? null : conversationBadge(counts, t);
  const total =
    dates === 'loaded' && (messages == null || counts != null) ? rows + (entry?.count ?? 0) : null;

  return {
    entry,
    total,
    allClear: total === 0,
    heading:
      total != null && total > 0
        ? t('todayScreen.needsHead', { count: total })
        : t('todayScreen.needsYou'),
    messagesLoading: messages != null && counts == null && !messages.failed,
    messagesError: messages?.failed
      ? t(counts == null ? 'eventMessages.overviewFailed' : 'eventMessages.overviewRefreshFailed')
      : null,
  };
}
