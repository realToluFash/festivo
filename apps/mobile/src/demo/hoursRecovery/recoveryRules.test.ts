import { describe, expect, it } from 'vitest';

import { draftOf } from '../shiftClock/clock.ts';
import { YOU, sampleRows } from '../shiftClock/staffHoursModel.ts';
import {
  type CheckAnswer,
  OTHER,
  actionsOf,
  afterCheck,
  closeAsk,
  fieldsOf,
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

  it.each(['savedChanged', 'refusedChanged'] as const)(
    '%s holds Save until the latest is read and a time is changed',
    (answer) => {
      const unread = answered(answer);
      const row = shiftAfter(tope, submitted, answer);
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
    expect(shiftAfter(tope, submitted, 'saved').corrected).toMatchObject({
      by: YOU,
      changes: [{ field: 'out', was: null }],
    });
    expect(shiftAfter(tope, submitted, 'refused')).toBe(tope);
  });

  it('keeps the other manager’s times after either outcome', () => {
    for (const answer of ['savedChanged', 'refusedChanged'] as const) {
      expect(shiftAfter(tope, submitted, answer).corrected?.by).toBe(OTHER);
    }
  });

  it('fills a newly recorded clock-out from the shift, not from the draft', () => {
    const start = recoveryStart('clockOutLatest');
    const chidi = start.rows.find((one) => one.id === 'chidi')!;

    expect(start.open?.recovery.submitted.outTime).toBe('');
    expect(draftOf(chidi, chidi, false).outTime).toBe('21:28');
  });
});

describe('a refused check', () => {
  it.each(['staffLost', 'eventLost'] as const)('%s gives no outcome, change or action', (one) => {
    const now = answered(one);

    expect(now).toMatchObject({ original: 'unknown', shiftChanged: false, access: one });
    expect(actionsOf(now)).toEqual([]);
    expect(saveOn(now, submitted, tope)).toBe(false);
  });
});

it('opens the hours for a state it does not know', () => {
  expect(recoveryStateOf('nothing')).toBe('hours');
});
