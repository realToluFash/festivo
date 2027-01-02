import { type CalendarMonth, monthOfDay } from '@soirely/domain';

import { monthKey } from '../../kit/calendar.ts';
import { type Days, type Row, type Show, daysIn, lateBy } from './dayRules.ts';

export type Block =
  | { kind: 'month'; key: string; month: CalendarMonth }
  | { kind: 'empty'; key: string; month: CalendarMonth }
  | {
      kind: 'day';
      key: string;
      day: string;
      rows: readonly Row[];
      /** Whether its month's card starts and ends with it. */
      opens: boolean;
      closes: boolean;
    };

const emptyKey = (month: CalendarMonth) => `empty-${monthKey(month)}`;

/** Every month with a day to list, one after another. Today is always listed, and so is the month the reader has gone to, whatever it holds. */
export function agendaOf(days: Days, today: string, gone: CalendarMonth | null): Block[] {
  const listed = new Set([...days.keys(), today]);
  const months = new Set([...listed].map((day) => day.slice(0, 7)));
  if (gone != null) months.add(monthKey(gone));

  return [...months].sort().flatMap((key, index): Block[] => {
    const month = monthOfDay(`${key}-01`);
    const held = [...listed].filter((day) => day.startsWith(key)).sort();
    // The page's own heading already names the first month.
    const named: Block[] = index === 0 ? [] : [{ kind: 'month', key: `month-${key}`, month }];
    if (held.length === 0) return [...named, { kind: 'empty', key: emptyKey(month), month }];

    return [
      ...named,
      ...held.map((day, at): Block => ({
        kind: 'day',
        key: day,
        day,
        rows: days.get(day) ?? [],
        opens: at === 0,
        closes: at === held.length - 1,
      })),
    ];
  });
}

export function monthOfBlock(block: Block): CalendarMonth {
  return block.kind === 'day' ? monthOfDay(block.day) : block.month;
}

/** The first day of a month that has anything, or the line that says it has nothing. */
export function firstBlock(month: CalendarMonth, days: Days, today: string): string {
  const held = daysIn(month, days);
  if (monthKey(month) === today.slice(0, 7)) held.push(today);

  return held.sort()[0] ?? emptyKey(month);
}

/** Where Agenda opens on a month: at what is late where only what needs the reader is shown, else at today in its own month, else at the month's first day. */
export function landingOn(
  month: CalendarMonth,
  days: Days,
  show: Show,
  today: string,
  now: Date,
): string {
  const late =
    show === 'needs'
      ? daysIn(month, days).find((day) =>
          days
            .get(day)
            ?.some((row) => row.kind === 'milestone' && lateBy(row.milestone, now) != null),
        )
      : undefined;
  if (late != null) return late;

  return monthKey(month) === today.slice(0, 7) ? today : firstBlock(month, days, today);
}

/** The block at the top of the page: the last one that starts by there. */
export function blockAt(
  blocks: readonly Block[],
  places: ReadonlyMap<string, number>,
  y: number,
): Block | null {
  let found: Block | null = null;
  for (const block of blocks) {
    const at = places.get(block.key);
    if (at != null && at <= y + 1) found = block;
  }

  return found ?? blocks[0] ?? null;
}
