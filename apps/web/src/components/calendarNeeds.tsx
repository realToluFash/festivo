import { type Milestone, agendaDays, monthOfDay } from '@soirely/domain';
import { type TFunction } from 'i18next';
import { type ReactNode } from 'react';

import {
  type CalendarFrame,
  type CalendarLens,
  type Item,
  type MarkItem,
  firstOf,
  timeOf,
} from './calendarWeeks.ts';
import { Glyph } from './Glyph.tsx';

/** A row is overdue once its `at` has passed and its area still returns it; it stays on its own day (sc-32803). */
export function isOverdue(milestone: Milestone, now: Date): boolean {
  return Date.parse(milestone.at) <= now.getTime();
}

/** Where Today and Agenda land under Only what needs you: the day asked for when it holds a row, else the month's next that does, else its last, else its empty line. */
export function needsLanding(days: ReadonlyMap<string, Item[]>, from: string): string {
  const month = monthOfDay(from);
  const held = agendaDays(month, days).map(({ day }) => day);

  return held.find((day) => day >= from) ?? held.at(-1) ?? firstOf(month);
}

/** Only what needs you: how its rows read, its empty lines and where Today lands. */
export function needsLens(t: TFunction, frame: CalendarFrame, locale: string): CalendarLens {
  const clock = (item: MarkItem) => timeOf(t, item.event, item.milestone.at, frame.zone, locale);

  return {
    late: (item) => isOverdue(item.milestone, frame.now),
    label: (item) => {
      const args = { title: item.milestone.title, event: item.event.name, time: clock(item) };

      return isOverdue(item.milestone, frame.now)
        ? t('calendar.needsRowOverdue', args)
        : t('calendar.needsRow', args);
    },
    lines: (item): ReactNode[] => [
      isOverdue(item.milestone, frame.now) ? (
        <span key="time" className="cal-late cal-late-line">
          <Glyph name="clock" size={14} weight={2.4} />
          <span>{`${clock(item)} · ${t('calendar.overdue')}`}</span>
        </span>
      ) : (
        clock(item)
      ),
      <span key="event" className="cal-row-event">
        {item.event.name}
      </span>,
    ],
    emptyDay: t('calendar.emptyNeedsDay'),
    emptyMonth: (month) => t('calendar.emptyNeedsMonth', { month }),
    landing: needsLanding,
  };
}
