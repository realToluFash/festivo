import { describe, expect, it } from 'vitest';

import { draftOf } from '../shiftClock/clock.ts';
import { YOU, liveRows, sampleRows } from '../shiftClock/staffHoursModel.ts';
import {
  type CheckAnswer,
  OTHER,
  actionsOf,
  afterCheck,
  askOvertaken,
  closeAsk,
  fieldsOf,
  focusGoes,
  lost,
  recoveryStart,
  recoveryStateOf,
  saveOn,
  shiftAfter,
} from './recoveryRules.ts';

const tope = sampleRows().find((one) => one.id === 'tope')!;
const first = draftOf(tope, tope);
const submitted = { ...first, outTime: '01:15' };
const sent = lost(submitted);
const answered = (answer: CheckAnswer) => afterCheck(sent, answer);

describe('while the original submission is unconfirmed', () => {
  it.each(['unknown', 'failed'] as const)('%s keeps the times, holds Save, checks again', (one) => {
    const now = answered(one);

    expect(now.original).toBe('unknown');
    expect(now.submitted).toEqual(submitted);
    expect(fieldsOf(now)).toBe('submitted');
    expect(saveOn(now, submitted, tope)).toBe(false);
    expect(actionsOf(now)).toEqual(['check']);
  });

  it('settles on a later check', () => {
    expect(afterCheck(answered('failed'), 'saved')).toMatchObject({
      original: 'saved',
      check: 'idle',
    });
  });

  it('stays unconfirmed, with Save held, over the latest times', () => {
    const now = { ...answered('unknownChanged'), latest: 'shown' as const };

    expect(fieldsOf(now)).toBe('readLatest');
    expect(actionsOf(now)).toEqual(['check']);
    expect(saveOn(now, first, tope)).toBe(false);
    expect(closeAsk(now, submitted, first, tope)).toBe('leave');
  });
});

describe('once the original is known', () => {
  it('shows a save with nothing left to press or lose', () => {
    const now = answered('saved');

    expect(fieldsOf(now)).toBe('confirmed');
    expect(actionsOf(now)).toEqual([]);
    expect(saveOn(now, submitted, tope)).toBe(false);
    expect(closeAsk(now, submitted, first, tope)).toBeNull();
  });

  it('gives a refusal its entered times back to edit and save', () => {
    const now = answered('refused');

    expect(fieldsOf(now)).toBe('editSubmitted');
    expect(saveOn(now, submitted, tope)).toBe(true);
    expect(closeAsk(now, submitted, first, tope)).toBe('discard');
  });

  it.each(['refused', 'refusedChanged'] as const)('%s closes over unchanged times', (answer) => {
    expect(closeAsk(answered(answer), first, first, tope)).toBeNull();
  });

  it.each([
    ['saved', true],
    ['refused', true],
    ['otherManager', true],
    ['unknown', false],
    ['failed', false],
    ['staffLost', false],
  ] as const)('%s overtakes Leave this correction?: %s', (answer, gone) => {
    expect(askOvertaken('leave', closeAsk(answered(answer), submitted, first, tope))).toBe(gone);
  });

  it('has no question to overtake when none is open', () => {
    expect(askOvertaken(null, 'leave')).toBe(false);
  });

  it.each(['savedChanged', 'refusedChanged'] as const)(
    '%s holds Save until the latest is read and a time is changed',
    (answer) => {
      const unread = answered(answer);
      const row = shiftAfter(tope, submitted, answer, false);
      const latest = draftOf(row, row);
      const read = { ...unread, latest: 'shown' as const };

      expect(actionsOf(unread)).toEqual(['latest']);
      expect(saveOn(unread, submitted, row)).toBe(false);
      expect(saveOn({ ...unread, latest: 'failed' }, submitted, row)).toBe(false);
      expect(fieldsOf(read)).toBe('editLatest');
      expect(saveOn(read, latest, row)).toBe(false);
      expect(saveOn(read, { ...latest, outTime: '01:30' }, row)).toBe(true);
    },
  );
});

describe('the shift behind it', () => {
  it('holds the original correction once, and nothing for a refusal', () => {
    expect(shiftAfter(tope, submitted, 'saved', false).corrected).toMatchObject({
      by: YOU,
      changes: [{ field: 'out', was: null }],
    });
    expect(shiftAfter(tope, submitted, 'refused', false)).toBe(tope);
  });

  it('keeps the other manager’s times after either outcome', () => {
    for (const answer of ['savedChanged', 'refusedChanged'] as const) {
      expect(shiftAfter(tope, submitted, answer, false).corrected?.by).toBe(OTHER);
    }
  });

  it('records a clock-out only for someone still on', () => {
    const chidi = sampleRows().find((one) => one.id === 'chidi')!;
    const times = draftOf(chidi, chidi);

    for (const answer of ['savedChanged', 'refusedChanged'] as const) {
      const now = shiftAfter(chidi, { ...times, outTime: '00:45' }, answer, false);

      expect(draftOf(now, now).outTime).toBe('01:40');
      expect(now.corrected).toMatchObject({
        by: OTHER,
        changes: [{ field: 'out', was: chidi.clockOut }],
      });
    }
  });

  it('keeps the original correction beside a clock-out recorded after it', () => {
    const chidi = liveRows().find((one) => one.id === 'chidi')!;
    const times = { ...draftOf(chidi, chidi, true), inTime: '12:45' };
    const now = shiftAfter(chidi, times, 'savedChanged', true);

    expect(draftOf(now, now)).toMatchObject({ inTime: '12:45', outTime: '21:28' });
    expect(now.corrected).toMatchObject({ by: YOU, changes: [{ field: 'in' }] });
  });

  it('fills a newly recorded clock-out from the shift, not from the draft', () => {
    const start = recoveryStart('clockOutLatest');
    const chidi = start.rows.find((one) => one.id === 'chidi')!;

    expect(start.open?.recovery.submitted.outTime).toBe('');
    expect(draftOf(chidi, chidi, false).outTime).toBe('21:28');
  });
});

describe('where screen reader focus goes with an answer', () => {
  it.each(['saved', 'refused', 'staffLost', 'eventLost', 'otherManager'] as const)(
    '%s takes Check saved times away, so focus moves',
    (answer) => {
      expect(focusGoes(answered(answer), 0)).toBe(true);
    },
  );

  it.each(['unknown', 'failed', 'savedChanged', 'refusedChanged'] as const)(
    '%s leaves an action in its place, so focus stays',
    (answer) => {
      expect(focusGoes(answered(answer), 0)).toBe(false);
    },
  );

  it('moves once the latest shows, unless Check saved times still holds it', () => {
    const settled = { ...answered('savedChanged'), latest: 'shown' as const };
    const unknown = { ...answered('unknownChanged'), latest: 'shown' as const };

    expect(focusGoes(settled, 0)).toBe(true);
    expect(focusGoes(unknown, 1)).toBe(true);
    expect(focusGoes(unknown, 0)).toBe(false);
  });

  it('stays on any other control the manager has reached', () => {
    expect(focusGoes(answered('saved'), null)).toBe(false);
  });
});

describe('a refused check', () => {
  it.each(['staffLost', 'eventLost', 'otherManager'] as const)(
    '%s gives no outcome, change or action',
    (one) => {
      const now = answered(one);

      expect(now).toMatchObject({ original: 'unknown', shiftChanged: false, access: one });
      expect(actionsOf(now)).toEqual([]);
      expect(saveOn(now, submitted, tope)).toBe(false);
    },
  );

  it('drops what an earlier check and load had shown', () => {
    const read = { ...answered('unknownChanged'), latest: 'shown' as const };

    expect(fieldsOf(afterCheck(read, 'staffLost'))).toBe('submitted');
  });

  it('keeps the viewer’s own times, and shows another manager none', () => {
    expect(fieldsOf(answered('eventLost'))).toBe('submitted');
    expect(closeAsk(answered('eventLost'), submitted, first, tope)).toBe('leave');
    expect(fieldsOf(answered('otherManager'))).toBe('none');
    expect(closeAsk(answered('otherManager'), submitted, first, tope)).toBeNull();
  });
});

it('opens the hours for a state it does not know', () => {
  expect(recoveryStateOf('nothing')).toBe('hours');
});
