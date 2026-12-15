import type { StaffChange, StaffEntry, StaffReminder } from '@soirely/api-client';
import { wallDay } from './calendar.ts';
import { clockText, formatEventClock, formatEventWeekday } from './datetime.ts';
import type { Translate } from './eventWords.ts';
import type { StaffBriefingState } from './staffRules.ts';

/** A weekday can name two days of an event longer than this, so each carries its date too (sc-4333). */
const LONG_EVENT_MS = 7 * 86_400_000;

export interface NoticeClock {
  timeZone: string;
  locale: string;
  long: boolean;
}

export function noticeClock(
  event: { startsAt: string; endsAt: string; timeZone: string },
  locale: string,
): NoticeClock {
  return {
    timeZone: event.timeZone,
    locale,
    long: Date.parse(event.endsAt) - Date.parse(event.startsAt) > LONG_EVENT_MS,
  };
}

/** A time with its weekday unless it falls on the day of the time before it, as the shift lines of the message have it. */
export function slotWords(moment: string, before: string | null, clock: NoticeClock): string {
  if (before != null && wallDay(before, clock.timeZone) === wallDay(moment, clock.timeZone))
    return formatEventClock(moment, clock.timeZone, clock.locale);

  return clockText(
    new Intl.DateTimeFormat(clock.locale, {
      weekday: 'long',
      ...(clock.long ? { day: 'numeric', month: 'short' } : {}),
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: clock.timeZone,
    }),
    new Date(moment),
  );
}

/** A calendar day, `2026-10-16`, as "Friday, Oct 16". */
export function dayWords(day: string, locale: string): string {
  return formatEventWeekday(`${day}T12:00:00Z`, 'UTC', locale);
}

/** The Waiting line for one change; the More changes line belongs to the message alone, as the roster's lines are not capped. */
export function changeWords(change: StaffChange, clock: NoticeClock, t: Translate): string | null {
  const lineClock = change.dated ? { ...clock, long: true } : clock;
  const at = (moment: string | null, before: string | null) =>
    moment == null ? '' : slotWords(moment, before, lineClock);

  switch (change.kind) {
    case 'start_time':
    case 'end_time':
      return t(change.kind === 'start_time' ? 'notices.start' : 'notices.end', {
        new: at(change.start, change.on),
        old: at(change.oldStart, change.on),
      });
    case 'shift_added':
    case 'shift_removed':
      return t(change.kind === 'shift_added' ? 'notices.assigned' : 'notices.unassigned', {
        start: at(change.start, null),
        end: at(change.end, change.start),
      });
    case 'shift_retimed':
      return t('notices.retimed', {
        start: at(change.start, null),
        end: at(change.end, change.start),
        oldStart: at(change.oldStart, change.start),
        oldEnd: at(change.oldEnd, change.oldStart),
      });
    case 'no_shift_left':
      return t('notices.noShift');
    case 'job':
      return t('notices.job', { new: change.new ?? '', old: change.old ?? '' });
    case 'venue':
      return t('notices.venue', { new: change.new ?? '', old: change.old ?? '' });
    case 'date':
      return t('notices.date', {
        new: change.new == null ? '' : dayWords(change.new, clock.locale),
        old: change.old == null ? '' : dayWords(change.old, clock.locale),
      });
    case 'more_changes':
      return null;
  }
}

export type NoticeMark =
  'waiting' | 'quiet' | 'told' | 'toldByText' | 'failed' | 'unreachable' | 'called_off' | 'ended';

/** A person whose briefing went whom nothing can reach: neither push nor a mobile number (sc-96965). The row reads Can't be reached in place of its briefing word. */
export function cannotBeReached(one: StaffEntry): boolean {
  return one.briefing !== 'none' && one.noticeReach === 'none' && one.shifts.length > 0;
}

/** The Briefing tally counts each person once, under the word their row shows: a row reading Can't be reached counts there, never under its briefing word (sc-96965). */
export function reachTally(people: readonly StaffEntry[]): {
  tally: Record<StaffBriefingState, number>;
  unreachable: number;
} {
  const tally: Record<StaffBriefingState, number> = { read: 0, sent: 0, changed: 0, none: 0 };
  let unreachable = 0;
  for (const one of people) {
    if (cannotBeReached(one)) unreachable += 1;
    else tally[one.briefing] += 1;
  }

  return { tally, unreachable };
}

/** A moment given with the recipient's own offset, as their wall clock reads it: a text held for quiet hours goes at 09:00 their time. */
function theirDay(moment: string, locale: string): { date: string; time: string } {
  const wall = `${moment.slice(0, 16)}:00Z`;

  return {
    date: new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
      new Date(wall),
    ),
    time: formatEventClock(wall, 'UTC', locale),
  };
}

/** The lines under the state word in the Briefing column; a change still waiting once the event is Finished sends nothing, so it is not shown. */
export function noticeLines(
  one: StaffEntry,
  finished: boolean,
  clock: NoticeClock,
  t: Translate,
): { mark: NoticeMark | null; words: string }[] {
  if (cannotBeReached(one)) return [{ mark: 'unreachable', words: t('notices.unreachableLine') }];
  const notice = one.notice;
  if (notice == null) return [];
  if (notice.state === 'failed')
    return [
      {
        mark: 'failed',
        words: t('notices.failed', {
          reason: t(`notices.reason.${notice.reason}`, { code: notice.code ?? '' }),
        }),
      },
    ];
  if (notice.state === 'told')
    return [
      {
        mark: notice.channel === 'text' ? 'toldByText' : 'told',
        words: t(notice.channel === 'text' ? 'notices.toldByText' : 'notices.told', {
          date: formatEventWeekday(notice.at, clock.timeZone, clock.locale),
          time: formatEventClock(notice.at, clock.timeZone, clock.locale),
        }),
      },
      ...(notice.ending == null
        ? []
        : [
            {
              mark: notice.ending,
              words: notice.ending === 'called_off' ? t('notices.calledOff') : t('notices.ended'),
            },
          ]),
    ];
  if (finished) return [];
  if (notice.state === 'quiet')
    return [{ mark: 'quiet', words: t('notices.quiet', theirDay(notice.goesAt, clock.locale)) }];

  return [
    {
      mark: 'waiting',
      words: t('notices.goesAt', {
        time: formatEventClock(notice.goesAt, clock.timeZone, clock.locale),
      }),
    },
    ...notice.changes.flatMap((change) => {
      const words = changeWords(change, clock, t);
      return words == null ? [] : [{ mark: null, words }];
    }),
    { mark: null, words: t('notices.sameMessage') },
  ];
}

export type ReminderCardLines =
  | { kind: 'finished'; line: string }
  | {
      kind: 'open';
      top: string | null;
      cost: string | null;
      short: number;
      ceiling: string | null;
      left: string[];
    };

/** Once the event is Finished, only the Sent line or why none goes; while the switch is off, nothing under what it does; once the last day's has gone, the Sent line alone. The cost of the next one's texts, or in its place how many the credits do not cover (sc-96965). The end-of-shift ceiling shows with the switch on, under the cost, the shortfall, the Sent line or Nobody to remind yet (sc-12923). */
export function reminderLines(
  card: StaffReminder,
  locale: string,
  t: Translate,
): ReminderCardLines {
  const sent =
    card.sent == null
      ? null
      : t('notices.sent', { date: dayWords(card.sent.date, locale), count: card.sent.count });

  if (card.concluded != null)
    return {
      kind: 'finished',
      line:
        sent ??
        (card.concluded === 'called_off' ? t('notices.noneCalledOff') : t('notices.noneEnded')),
    };
  if (!card.on) return { kind: 'open', top: null, cost: null, short: 0, ceiling: null, left: [] };
  const ceiling =
    card.clockOutTexts > 0 ? t('notices.ceiling', { count: card.clockOutTexts }) : null;
  if (sent != null) return { kind: 'open', top: sent, cost: null, short: 0, ceiling, left: [] };
  const texts = card.next == null ? null : card.texts;

  return {
    kind: 'open',
    top:
      card.next == null
        ? t('notices.nobody')
        : t('notices.next', { date: dayWords(card.next.date, locale), count: card.next.count }),
    cost:
      texts == null || texts.count === 0 || texts.short > 0
        ? null
        : t('notices.cost', { count: texts.count, credits: texts.credits }),
    short: texts?.short ?? 0,
    ceiling,
    left: [
      ...(card.notBriefed > 0 ? [t('notices.notBriefed', { count: card.notBriefed })] : []),
      ...(card.unreachable > 0 ? [t('notices.cannotReach', { count: card.unreachable })] : []),
    ],
  };
}
