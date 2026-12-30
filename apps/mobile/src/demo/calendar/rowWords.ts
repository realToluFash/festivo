import { type Speech, phaseSaid, rowHours, rowTitle } from './calendarSpeech.ts';
import { type Row, type Show, isDueToday, lateBy, rowPhase } from './dayRules.ts';
import { type TwoClocks, clocksAloud, clocksOf, readersLine } from './spokenTimes.ts';

export interface RowWords {
  title: string;
  chip: { words: string; look: 'now' | 'yours' | 'quiet' } | null;
  /** Under the title: whose it is or where, then what sets it apart. */
  below: string | null;
  after: string | null;
  due: { words: string; late: boolean } | null;
  /** The reader's own hours, where the reader is on another clock. */
  yours: { city: string; words: string; single: boolean } | null;
  aloud: string;
}

export interface Reading {
  speech: Speech;
  show: Show;
  now: Date;
  /** The reader's day and time zone. */
  today: string;
  reader: string;
  /** The names two of the reader's events share. */
  shared: ReadonlySet<string>;
}

function chipOf(row: Row, { speech, show, now }: Reading): RowWords['chip'] {
  if (row.kind === 'meeting') return null;
  if (row.kind === 'event') {
    const phase = rowPhase(row, now);

    return phase == null
      ? null
      : { words: phaseSaid(phase, speech), look: phase === 'happening' ? 'now' : 'quiet' };
  }
  const { owner } = row.milestone;
  if (owner === 'you')
    return show === 'needs' ? null : { words: speech.t('timeline.owner_you'), look: 'yours' };

  return owner === 'automatic'
    ? { words: speech.t('timeline.owner_automatic'), look: 'quiet' }
    : null;
}

function linesUnder(
  row: Row,
  { speech, shared }: Reading,
): readonly [string | null, string | null] {
  if (row.kind === 'meeting') return [null, null];
  if (row.kind === 'event')
    return [
      row.event.place,
      row.of === 1 ? null : speech.t('todayScreen.dayOf', { day: row.nth, total: row.of }),
    ];
  const { name, place } = row.milestone.event;

  return [name, shared.has(name) ? place : null];
}

function dueOf(row: Row, { speech: { t }, show, now }: Reading): RowWords['due'] {
  if (row.kind !== 'milestone') return null;
  const late = lateBy(row.milestone, now);
  if (late != null)
    return {
      words: late === 0 ? t('todayScreen.overdue') : t('todayScreen.overdueDays', { count: late }),
      late: true,
    };

  return show === 'needs' && isDueToday(row.milestone, now)
    ? { words: t('todayScreen.dueToday'), late: false }
    : null;
}

function aloud(
  { title, chip, below, after, due }: Omit<RowWords, 'aloud' | 'yours'>,
  hours: string,
  clocks: TwoClocks | null,
  { speech }: Reading,
): string {
  const said = [title, chip?.words, below, after, due?.words].filter((part) => part != null);

  return clocks == null
    ? [...said, hours].join(', ')
    : `${said.join(', ')}. ${clocksAloud(clocks, speech.language)}`;
}

/** Everything a row says, on the screen and aloud. */
export function rowWords(row: Row, reading: Reading): RowWords {
  const { speech, reader, today } = reading;
  const title = rowTitle(row, speech.t);
  const chip = chipOf(row, reading);
  const [below, after] = linesUnder(row, reading);
  const due = dueOf(row, reading);
  const clocks = clocksOf(row, reader, today);
  const line = clocks == null ? null : readersLine(clocks, speech.language);
  const words = { title, chip, below, after, due };

  return {
    ...words,
    yours:
      line == null ? null : { city: line.city, words: line.yours, single: clocks?.until == null },
    aloud: aloud(words, rowHours(row, speech), clocks, reading),
  };
}
