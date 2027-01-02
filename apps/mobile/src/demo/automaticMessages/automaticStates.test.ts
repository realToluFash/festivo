import { describe, expect, it } from 'vitest';

import { ADDED } from '../writeToGuests/writeSample.ts';
import { cardOf, estimateOf, summaryOf, warningsOf } from './automaticPaid.ts';
import { previewOf } from './automaticPreview.ts';
import { MESSAGES, aheadOf, cancelledBy, offQuestion, railOf } from './automaticRules.ts';
import { BASE, GUESTS } from './automaticSample.ts';
import {
  ALSO_ON,
  BOARD_OF,
  REDRAWN,
  STARTS,
  STATE_KEYS,
  stateHref,
  stateKeyOf,
} from './automaticStates.ts';

describe('the states', () => {
  it('has one for each of the boards, and none for the two retired', () => {
    const from = (first: number, last: number) =>
      Array.from({ length: last - first + 1 }, (_, at) => String(first + at).padStart(2, '0'));
    const reached = [
      ...from(239, 250),
      ...from(255, 262),
      ...from(269, 272),
      ...from(277, 281),
      '290',
      ...from(297, 300),
      ...from(303, 304),
      ...from(320, 323),
      ...from(325, 330),
      ...from(350, 352),
      ...from(354, 363),
      ...from(365, 373),
      ...from(375, 384),
      ...from(394, 396),
    ];
    const numbers = [...from(1, 65), ...from(194, 197)];
    const again = Object.values(REDRAWN);

    expect(again).toEqual(['51', '52', '60', '61', '210', '211']);
    const drawn = Object.values(BOARD_OF).filter((board) => board != null);
    expect(drawn.filter((board) => !reached.includes(board))).toEqual(
      numbers.filter((one) => !['04', '05', ...again].includes(one)),
    );
    const whoBoards = [
      ...drawn.filter((board) => reached.includes(board)),
      ...Object.values(ALSO_ON).flat(),
    ];
    expect([...new Set(whoBoards)].sort()).toEqual(reached);
    expect(Object.keys(STARTS).sort()).toEqual([...STATE_KEYS].sort());
  });

  it('opens at Messages for a name it does not have', () => {
    expect([stateKeyOf('meals'), stateKeyOf('04'), stateKeyOf(undefined)]).toEqual([
      'meals',
      'messages',
      'messages',
    ]);
    expect(stateHref('meals')).toBe('/demo/automatic-timeline?state=meals');
  });

  it('opens a question only where there is one to ask', () => {
    for (const key of STATE_KEYS) {
      const { asking, setup } = STARTS[key]();
      if (asking != null) expect(offQuestion(setup, asking)).not.toBeNull();
    }
  });
});

describe('the one sample', () => {
  it('is the Messages tab’s own 105 guests', () => {
    expect(GUESTS.map(({ id }) => id)).toEqual(ADDED.map(({ id }) => id));
  });

  it.each([
    ['reminders', '2026-10-28T10:00:00Z', 26],
    ['before', '2026-11-04T10:00:00Z', 63],
  ] as const)('sends %s next at %s, to %i guests', (message, at, count) => {
    expect(aheadOf(BASE, message)[0]).toMatchObject({
      at: Date.parse(at),
      sends: { length: count },
    });
  });

  it.each(STATE_KEYS)('gives every count in %s from the same sends', (key) => {
    const { setup } = STARTS[key]();
    const rail = railOf(setup).flatMap((entry) => (entry.kind === 'send' ? [entry.point] : []));

    for (const message of MESSAGES) {
      const points = aheadOf(setup, message);
      const [first] = points;
      const all = points.reduce((sum, { sends }) => sum + sends.length, 0);
      const { waiting, next, saved } = cardOf(setup, message);
      const { line } = summaryOf(setup, message);
      const question = offQuestion(setup, message);
      const asked = saved.reduce((sum, { count }) => sum + count, 0);

      expect(rail.filter((point) => point.message === message)).toEqual(points);
      expect([null, all]).toContain(waiting);
      if (next != null) expect(next).toEqual({ day: first?.day, count: first?.sends.length });
      if (next == null) expect(asked).toBe(all);
      if (line?.kind === 'next' || line?.kind === 'requested')
        expect([line.day, line.count]).toEqual([first?.day, first?.sends.length]);
      if (question != null)
        expect(
          cancelledBy(question) + question.saved.reduce((sum, one) => sum + one.count, 0),
        ).toBe(all);
      const previewed = previewOf(setup, message);
      if (previewed.kind === 'guest')
        expect(first?.sends.map(({ guest }) => guest.id)).toContain(previewed.guest.id);
      for (const { day, credits } of warningsOf(setup).filter((one) => one.message === message))
        expect(credits).toBeLessThanOrEqual(
          points.find((point) => point.day === day)?.sends.length ?? 0,
        );
    }
    const sms = estimateOf(setup, 'remindersSms');
    if (sms.state === 'calculated')
      expect(sms.credits).toBeLessThanOrEqual(
        aheadOf(setup, 'reminders').reduce((sum, { sends }) => sum + sends.length, 0),
      );
  });
});
