import { firstAndLastDay } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { spanWords } from './daySpan.ts';
import { type Lang, type Visit, startOf } from './guest.ts';
import {
  AGREED,
  GUEST_DATES_ASK_STATES,
  type GuestDatesAskState,
  MOVED,
  MOVED_AGAIN,
  afterDates,
  answered,
  asks,
  companionWords,
  dateAsked,
  dateWords,
  failed,
  filledDates,
  pressed,
} from './guestDatesAsk.ts';
import { DATE_WORDS } from './guestDatesWords.ts';

const at = (state: GuestDatesAskState): Visit => startOf(state, {});
const after = (was: Visit, change: Partial<Visit>): Visit => ({ ...was, ...change });

describe('the question about new dates on the guest’s page (sc-219127)', () => {
  it('is open to a Coming guest before and after replies close, until the event starts', () => {
    for (const state of ['datesAsked', 'datesAfterReplyBy', 'datesRepliesClosed'] as const)
      expect(dateAsked(at(state))).toMatchObject({ agreed: AGREED, current: MOVED });

    const was = at('datesAsked');
    expect(dateAsked({ ...was, started: true })).toBeNull();
    expect(dateAsked({ ...was, recorded: { answer: 'notComing', on: '2026-10-20' } })).toBeNull();
    expect(dateAsked({ ...was, recorded: null })).toBeNull();
  });

  it('keeps the first reply on Still coming, clears the question and thanks once', () => {
    const was = at('datesAfterReplyBy');
    const now = after(was, answered(was, 'still'));

    expect(now.recorded).toEqual(was.recorded);
    expect(now.companionsComing).toBe(was.companionsComing);
    expect(dateAsked(now)).toBeNull();
    expect(now).toMatchObject({ datesSaid: 'thanks', datesNow: MOVED });
  });

  it('records the ordinary Not coming, dated that day, on Can’t come', () => {
    const was = at('datesAfterReplyBy');
    const now = after(was, answered(was, 'cant'));

    expect(now.recorded).toEqual({ answer: 'notComing', on: '2026-11-02' });
    expect(now.view.kind).toBe('closed');
    expect(now.datesSaid).toBeNull();
  });

  it('takes one press at a time, and none once the question is gone', () => {
    const was = at('datesAsked');
    const busy = after(was, pressed(was, 'still'));

    expect(busy.datesAsk?.busy).toBe('still');
    expect(pressed(busy, 'cant')).toEqual({});
    expect(answered(after(was, answered(was, 'still')), 'cant')).toEqual({});
  });

  it('records nothing when the answer fails, and says what is open now', () => {
    const was = at('datesAsked');
    const net = after(was, failed(was, 'cant', 'net'));
    const moved = after(was, failed(was, 'still', 'moved'));
    const untold = after(was, failed(was, 'still', 'movedUntold'));
    const started = after(was, failed(was, 'still', 'started'));

    for (const one of [net, moved, untold, started]) expect(one.recorded).toEqual(was.recorded);
    expect(dateAsked(net)).toMatchObject({ busy: null, unconfirmed: 'cant' });
    expect(dateAsked(moved)).toMatchObject({ current: MOVED_AGAIN, movedAgain: true });
    expect(dateAsked(untold)).toBeNull();
    expect(untold.datesSaid).toBe('movedAgain');
    expect(dateAsked(started)).toBeNull();
    expect(started.datesSaid).toBe('started');
  });

  it('settles the question with any other answer sent from the page', () => {
    const was = at('datesAsked');

    expect(afterDates(was, 'coming')).toMatchObject({ datesAsk: null, datesSaid: 'thanks' });
    expect(afterDates(was, 'notComing')).toMatchObject({ datesAsk: null, datesSaid: null });
  });

  it('labels each date by its own length', () => {
    const { datesAsk } = at('datesDayToRange');
    if (datesAsk == null) throw new Error('no question');

    expect(dateWords('en', datesAsk)).toMatchObject({
      current: 'New dates',
      previous: 'Date you agreed to',
    });
  });

  it('says both ranges when only the last day moved', () => {
    const { datesAsk } = at('datesLastDay');

    expect(datesAsk?.agreed.first).toBe(datesAsk?.current.first);
    expect(datesAsk?.agreed.last).not.toBe(datesAsk?.current.last);
    expect(dateWords('en', asks(AGREED, MOVED)).question).toBe(
      'The dates have changed. Can you still come?',
    );
  });

  it('shows the cover on the days it asks or speaks about, in every state and after a date moves again', () => {
    const shown = ({ dates }: Visit) => {
      if (dates == null) throw new Error('no dates on the cover');
      const { firstDay, lastDay } = firstAndLastDay(dates);

      return { first: firstDay, last: lastDay };
    };
    const states = Object.keys(GUEST_DATES_ASK_STATES) as GuestDatesAskState[];
    const visits = states.flatMap((state): [string, Visit][] => {
      const was = at(state);

      return [
        [state, was],
        [`${state}, moved`, after(was, failed(was, 'still', 'moved'))],
        [`${state}, movedUntold`, after(was, failed(was, 'still', 'movedUntold'))],
      ];
    });
    const spoken = visits.filter(
      ([, { datesAsk, datesNow }]) => (datesAsk?.current ?? datesNow) != null,
    );

    expect(spoken.map(([name]) => name)).toEqual(
      expect.arrayContaining(['datesAsked', 'datesLastDay', 'datesConfirmed', 'datesMovedUntold']),
    );
    for (const [name, visit] of spoken)
      expect(shown(visit), name).toEqual(visit.datesAsk?.current ?? visit.datesNow);
  });

  it('leaves companions out at none, and numbers them only from two', () => {
    expect(companionWords('en', 0)).toBeNull();
    expect(companionWords('en', 1)).toBe('Your answer is for you and your companion.');
    expect(companionWords('fr', 2)).toBe('Votre réponse vaut pour vous et vos 2 accompagnants.');
  });

  it('keeps the French question mark on the line of its last word', () => {
    expect(Object.values(DATE_WORDS.fr.question).join(' ')).not.toMatch(/ [?!:;]/u);
  });

  it('fills every slot in the four languages', () => {
    for (const lang of Object.keys(DATE_WORDS) as Lang[]) {
      expect(filledDates(DATE_WORDS[lang].closedBy, { date: 'X' })).not.toContain('{{');
      expect(companionWords(lang, 3)).toContain('3');
    }
  });

  it('names the answer Try again sends by its own button, in the four languages (#224963)', () => {
    const line = (lang: Lang, answer: 'still' | 'cant') =>
      filledDates(DATE_WORDS[lang].answered, { answer: DATE_WORDS[lang][answer] });

    expect([line('en', 'still'), line('en', 'cant')]).toEqual([
      'You answered “Still coming”.',
      'You answered “Can’t come”.',
    ]);
    expect([line('es', 'still'), line('es', 'cant')]).toEqual([
      'Respondió «Sí, puedo ir».',
      'Respondió «No puedo ir».',
    ]);
    expect([line('fr', 'still'), line('fr', 'cant')]).toEqual([
      'Vous avez répondu «\u00a0Je confirme\u00a0».',
      'Vous avez répondu «\u00a0Je ne peux pas venir\u00a0».',
    ]);
    expect([line('pt', 'still'), line('pt', 'cant')]).toEqual([
      'Respondeu «Sim, posso ir».',
      'Respondeu «Não posso ir».',
    ]);
  });

  it('starts every state it lists', () => {
    for (const state of Object.keys(GUEST_DATES_ASK_STATES) as GuestDatesAskState[])
      expect(at(state).recorded, state).not.toBeNull();
  });
});

describe('an event’s days', () => {
  it('writes one day once and several as a range', () => {
    expect(spanWords({ first: MOVED.first, last: MOVED.first }, 'en-US')).toBe(
      'Friday, November 13',
    );
    expect(spanWords(MOVED, 'en-US')).toMatch(/^Friday, November 13\s–\sSunday, November 15$/u);
  });
});
