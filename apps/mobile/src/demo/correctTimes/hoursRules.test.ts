import type { HoursRow } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  clockedWords,
  scheduledWords,
  summaryLines,
  timesProblem,
  trailWords,
  typedOf,
} from '../../kit/staffHours.ts';
import { hoursWords } from '../../kit/shiftClock.ts';
import { speechIn } from '../replyBy/replyByWords.ts';
import { LANGUAGES } from '../writeToGuests/writeWords.ts';
import { CORRECT_TIMES_BOARDS } from './HoursBoards.ts';
import {
  type Sheet,
  answered,
  correctsRow,
  latestRead,
  leavingAsks,
  outWaits,
  saveIsOn,
  sheetFor,
} from './hoursFlow.ts';
import {
  clockedOut,
  corrected,
  hoursOf,
  rowsAfter,
  rowsDuring,
  rowsOnFridayToo,
  rowsOverTwoDays,
} from './hoursSample.ts';
import { STARTS, STATE_KEYS, stateKeyOf } from './hoursStates.ts';
import {
  correctSaid,
  dayHeading,
  daysOf,
  detailWords,
  recordedLines,
  scheduledLine,
  shiftLine,
  withItsWord,
  wordsIn,
} from './hoursWords.ts';

const EN = speechIn('en');
const AFTER = hoursOf(rowsAfter(), { live: false });
const DURING = hoursOf(rowsDuring(), { live: true });
const [CHIDI, NGOZI, TARIQ] = AFTER.rows as [HoursRow, HoursRow, HoursRow];
const [CHIDI_ON, NGOZI_ON] = DURING.rows as [HoursRow, HoursRow];
const typing = (row: HoursRow, typed: Partial<Sheet['draft']> = {}): Sheet => {
  const sheet = sheetFor(row.shiftId, row);

  return { ...sheet, draft: { ...sheet.draft, ...typed } };
};
const factsOf = (row: HoursRow, live = false) => [
  scheduledWords(EN.t, row, EN.locale),
  clockedWords(EN.t, row, live, EN.locale),
  hoursWords(EN.t, row.workedMinutes),
];

describe('the event’s hours, as the boards have them (sc-190515)', () => {
  it('adds up what was worked, what is assumed and who was not there', () => {
    expect(summaryLines(EN.t, AFTER.summary)).toEqual({
      head: '11 h 43 min of 16 h 30 min scheduled',
      rest: 'of which 6 h 25 min assumed (not clocked out) · 1 shift with no attendance recorded',
    });
    expect(factsOf(CHIDI)).toEqual(['18:00 to 23:00 · 5 h', 'In 17:52 · Out 23:10', '5 h 18 min']);
    expect(factsOf(NGOZI)).toEqual([
      '17:00 to 23:30 · 6 h 30 min',
      'In 17:05 · No clock-out',
      '6 h 25 min',
    ]);
    expect(factsOf(TARIQ)).toEqual(['16:00 to 21:00 · 5 h', 'No clock-in', '0 h']);
  });

  it('keeps each number with its word', () => {
    expect(withItsWord('dont 6 h 25 min estimées · 1 service sans pointage')).toBe(
      'dont 6\u00a0h 25\u00a0min estimées · 1\u00a0service sans pointage',
    );
  });

  it('counts who is at work while shifts are on, and assumes nothing', () => {
    expect([DURING.summary.clockedIn, DURING.summary.total]).toEqual([2, 3]);
    expect(DURING.summary.assumedMinutes).toBe(0);
    expect(DURING.rows.map(({ stillOn }) => stillOn)).toEqual([true, true, false]);
  });

  it('says what a time was corrected from, by whom and when', () => {
    const saved = corrected(AFTER, NGOZI, typedOf(typing(NGOZI, { outTime: '23:10' }).draft));
    const [, now] = saved.rows as [HoursRow, HoursRow];

    expect(factsOf(now).slice(1)).toEqual(['In 17:05 · Out 23:10', '6 h 5 min']);
    expect(trailWords(EN.t, now, EN.locale)).toEqual([
      'Out 23:10 · corrected from no clock-out by Folake Adeyemi, Friday 09:40',
    ]);
    expect(summaryLines(EN.t, saved.summary)).toEqual({
      head: '11 h 23 min of 16 h 30 min scheduled',
      rest: '1 shift with no attendance recorded',
    });
  });

  it('forgets a correction that is put back to what was recorded', () => {
    const once = corrected(AFTER, CHIDI, typedOf(typing(CHIDI, { inTime: '18:00' }).draft));
    const [changed] = once.rows as [HoursRow];
    const back = corrected(once, changed, typedOf(typing(changed, { inTime: '17:52' }).draft));

    expect(changed.corrections).toHaveLength(1);
    expect(back.rows[0]?.corrections).toEqual([]);
  });

  it('keeps somebody on shift when only their start is corrected', () => {
    const saved = corrected(DURING, NGOZI_ON, typedOf(typing(NGOZI_ON, { inTime: '17:00' }).draft));

    expect(saved.rows[1]).toMatchObject({ stillOn: true, clockedOutAt: null, live: 'in' });
    expect(saved.summary.clockedIn).toBe(2);
  });
});

describe('when a correction can be saved, and when leaving asks', () => {
  it('has nothing to save until a time differs from the one saved', () => {
    expect(saveIsOn(typing(CHIDI), CHIDI)).toBe(false);
    expect(saveIsOn(typing(CHIDI, { inTime: '18:00' }), CHIDI)).toBe(true);
  });

  it('can record the scheduled end that was only counted, and asks nothing on the way out', () => {
    expect(correctsRow(typing(NGOZI).draft, NGOZI)).toBe(true);
    expect(saveIsOn(typing(NGOZI), NGOZI)).toBe(true);
    expect(leavingAsks(typing(NGOZI))).toBeNull();
  });

  it('answers a time that is not right by showing it', () => {
    expect(saveIsOn(typing(CHIDI, { outTime: '' }), CHIDI)).toBe(true);
  });

  it('asks before a change is lost', () => {
    expect(leavingAsks(typing(CHIDI))).toBeNull();
    expect(leavingAsks(typing(CHIDI, { outDate: '2026-11-06' }))).toBe('discard');
  });

  it('can try again only a save that is known not to have happened', () => {
    const sheet = typing(CHIDI, { inTime: '18:00' });
    const after = (answer: Parameters<typeof answered>[1]) => answered(sheet, answer);

    expect(saveIsOn(after('notSaved'), CHIDI)).toBe(true);
    expect(saveIsOn(after('unconfirmed'), CHIDI)).toBe(false);
    expect(saveIsOn(after('ownShift'), CHIDI)).toBe(false);
    expect(saveIsOn({ ...sheet, save: 'onItsWay' }, CHIDI)).toBe(false);
  });

  it('asks about a save that may have happened even with nothing changed since', () => {
    expect(leavingAsks(answered(typing(NGOZI), 'unconfirmed'))).toBe('leave');
  });
});

describe('a clock-out recorded while the sheet is open', () => {
  const [now] = clockedOut(DURING, CHIDI_ON).rows as [HoursRow];
  const refused = answered(typing(CHIDI_ON, { inTime: '18:00', outTime: '20:00' }), 'clockedOut');

  it('takes the clock-out off the sheet and keeps the clock-in, with nothing to save', () => {
    expect(refused.draft).toMatchObject({ inTime: '18:00', outTime: '' });
    expect([outWaits(refused), saveIsOn(refused, CHIDI_ON)]).toEqual([true, false]);
  });

  it('fills in the recorded clock-out once it is read, and Save is on again', () => {
    const read = latestRead(refused, now);

    expect(read.draft).toEqual({
      inDate: '2026-11-05',
      inTime: '18:00',
      outDate: '2026-11-05',
      outTime: '19:38',
    });
    expect([outWaits(read), saveIsOn(read, now)]).toEqual([false, true]);
  });

  it('leaves Save off where the clock-in is the one saved, or comes after the clock-out', () => {
    const alike = latestRead(answered(typing(CHIDI_ON), 'clockedOut'), now);
    const late = latestRead(answered(typing(CHIDI_ON, { inTime: '19:40' }), 'clockedOut'), now);

    expect(saveIsOn(alike, now)).toBe(false);
    expect(timesProblem(late.draft, now.stillOn)).toEqual({ field: 'out', problem: 'order' });
    expect(saveIsOn(late, now)).toBe(false);
  });
});

describe('shifts on more than one day (54)', () => {
  const FRIDAY_TOO = hoursOf(rowsOnFridayToo(), { live: false });
  const plain = (words: string | null) => words?.replaceAll('\u00a0', ' ');
  const inEach = <T>(said: (speech: ReturnType<typeof speechIn>) => T) =>
    LANGUAGES.map((language) => said(speechIn(language)));

  it('puts each shift under the day it starts on, the earliest day first', () => {
    const days = daysOf([...FRIDAY_TOO.rows].reverse());

    expect(days.map(({ day, rows }) => [day, rows.length])).toEqual([
      ['2026-11-05', 3],
      ['2026-11-06', 1],
    ]);
    expect(daysOf(rowsOverTwoDays()).map(({ rows }) => rows.length)).toEqual([1, 2]);
    expect(daysOf([])).toEqual([]);
    expect(inEach((speech) => dayHeading(speech, '2026-11-05'))).toEqual([
      'Thursday 5 November',
      'Jueves, 5 de noviembre',
      'Jeudi 5 novembre',
      'Quinta-feira, 5 de novembro',
    ]);
  });

  it('keeps one total, and ends it with how many days they start on', () => {
    const { head, rest } = summaryLines(EN.t, FRIDAY_TOO.summary);

    expect(head).toBe('16 h 50 min of 21 h 30 min scheduled');
    expect(plain(detailWords(EN, rest, 2))).toBe(
      'of which 6 h 25 min assumed (not clocked out) · 1 shift with no attendance recorded · shifts on 2 days',
    );
    expect(detailWords(EN, null, 1)).toBeNull();
    expect(inEach((speech) => plain(detailWords(speech, null, 2)))).toEqual([
      'shifts on 2 days',
      'turnos en 2 días',
      'services sur 2 jours',
      'turnos em 2 dias',
    ]);
  });

  it('counts a Friday correction on Friday and in the total', () => {
    const friday = FRIDAY_TOO.rows[3] as HoursRow;
    const saved = corrected(
      FRIDAY_TOO,
      friday,
      typedOf(typing(friday, { outTime: '17:12' }).draft),
    );

    expect(hoursWords(EN.t, saved.rows[3]?.workedMinutes ?? 0)).toBe('5 h 17 min');
    expect(saved.rows[0]).toEqual(FRIDAY_TOO.rows[0]);
    expect(summaryLines(EN.t, saved.summary).head).toBe('17 h of 21 h 30 min scheduled');
  });

  it('names a shift by its day and hours for somebody with another one, and nobody else', () => {
    const { rows } = FRIDAY_TOO;
    const chidi = rows[3] as HoursRow;

    expect(rows.map((row) => correctSaid(EN, row, rows))).toEqual([
      'Correct times, Chidi Okeke, Thursday 5 November, 18:00 to 23:00',
      'Correct times, Ngozi Eze',
      'Correct times, Tariq Hassan',
      'Correct times, Chidi Okeke, Friday 6 November, 12:00 to 17:00',
    ]);
    expect(inEach((speech) => correctSaid(speech, chidi, rows)).slice(1)).toEqual([
      'Corregir horas, Chidi Okeke, viernes, 6 de noviembre, de 12:00 a 17:00',
      'Corriger les heures, Chidi Okeke, vendredi 6 novembre, de 12:00 à 17:00',
      'Corrigir horas, Chidi Okeke, sexta-feira, 6 de novembro, das 12:00 às 17:00',
    ]);
  });

  it('names the next day beside the end of a shift that runs past midnight', () => {
    const [before, on] = rowsOverTwoDays() as [HoursRow, HoursRow];

    expect(scheduledLine(EN, before)).toBe('18:00 to Thu 5 Nov, 00:30 · 6\u00a0h\u00a030\u00a0min');
    expect(plain(scheduledLine(EN, on))).toBe(scheduledWords(EN.t, on, EN.locale));
  });
});

describe('the words of a correction', () => {
  it('gives the day under the name, and both days where the end is on another', () => {
    const [before, on] = rowsOverTwoDays() as [HoursRow, HoursRow];

    expect(shiftLine(EN, on)).toBe('Bar · Thu 5 Nov, 17:00 to 23:30');
    expect(shiftLine(EN, before)).toBe('Bar · Wed 4 Nov, 18:00 to Thu 5 Nov, 00:30');
  });

  it('says what was recorded, and that a time recorded since is not known yet', () => {
    expect(recordedLines(EN, NGOZI, false)).toEqual({
      in: 'Recorded 17:05',
      out: 'Not recorded, counted to 23:30',
    });
    expect(recordedLines(EN, CHIDI_ON, false).out).toBe('Not recorded');
    expect(recordedLines(EN, CHIDI_ON, true)).toEqual({
      in: 'Recorded 17:52',
      out: 'Recorded. Time unavailable.',
    });
  });

  it('has every sentence in each language, and none of them alike', () => {
    const keys = Object.keys(wordsIn('en')) as (keyof ReturnType<typeof wordsIn>)[];
    for (const key of keys)
      expect(new Set(LANGUAGES.map((language) => wordsIn(language)[key])).size, key).toBe(4);
  });
});

describe('the states by link', () => {
  it('opens each as it is named, and any other name on the page', () => {
    expect(STATE_KEYS.map((key) => stateKeyOf(key))).toEqual(STATE_KEYS);
    expect(stateKeyOf('nowhere')).toBe('page');
    expect(CORRECT_TIMES_BOARDS.map(({ state }) => state)).toEqual(STATE_KEYS);
  });

  it('begins each afresh, on a shift that is on its page', () => {
    for (const key of STATE_KEYS) {
      const start = STARTS[key]();
      const { sheet, hours } = start;
      expect(start, key).not.toBe(STARTS[key]());
      if (sheet != null)
        expect(
          hours.rows.some(({ shiftId }) => shiftId === sheet.key),
          key,
        ).toBe(true);
    }
  });

  it('refuses the field each refusal is about', () => {
    const problemAt = (key: 'refused' | 'no-start' | 'end-before-start' | 'over-a-day') => {
      const { sheet, hours } = STARTS[key]();
      const row = hours.rows.find(({ shiftId }) => shiftId === sheet?.key);

      return sheet && row && timesProblem(sheet.draft, row.stillOn);
    };

    expect(problemAt('refused')).toEqual({ field: 'out', problem: 'outBlank' });
    expect(problemAt('no-start')).toEqual({ field: 'in', problem: 'inBlank' });
    expect(problemAt('end-before-start')).toEqual({ field: 'out', problem: 'order' });
    expect(problemAt('over-a-day')).toEqual({ field: 'out', problem: 'long' });
  });
});
