import { isOverdue, monthOfDay, needsLanding } from '@soirely/domain';
import { type TFunction } from 'i18next';
import { type ReactNode } from 'react';

import {
  type CalendarFrame,
  type CalendarLens,
  type MarkItem,
  firstOf,
  timeOf,
} from './calendarWeeks.ts';
import { Glyph } from './Glyph.tsx';

/** Only what needs you: how its rows read, its empty lines and where Today lands. */
export function needsLens(t: TFunction, frame: CalendarFrame, locale: string): CalendarLens {
  const clock = (item: MarkItem) => timeOf(t, item.event, item.milestone.at, frame.zone, locale);

  return {
    late: (item) => isOverdue(item.milestone.at, frame.now),
    label: (item) => {
      const args = { title: item.milestone.title, event: item.event.name, time: clock(item) };

      return isOverdue(item.milestone.at, frame.now)
        ? t('calendar.needsRowOverdue', args)
        : t('calendar.needsRow', args);
    },
    lines: (item): ReactNode[] => [
      isOverdue(item.milestone.at, frame.now) ? (
        <span key="time" className="cal-late cal-late-line">
          <Glyph name="clock" size={14} weight={2.4} />
          <span>{t('calendar.timeOverdue', { time: clock(item) })}</span>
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
    landing: (days, from) => needsLanding(days, from, firstOf(monthOfDay(from))),
  };
}
