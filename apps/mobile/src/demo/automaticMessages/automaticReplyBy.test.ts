import { describe, expect, it } from 'vitest';

import { type Act, type Flow, covers, reduce, startFlow } from './automaticFlow.ts';
import { controlOf, needsReplyBy, railOf } from './automaticRules.ts';
import { REPLY_BY } from './automaticSample.ts';
import { STARTS, type StateKey } from './automaticStates.ts';

const run = (from: Flow, ...acts: readonly Act[]): Flow => acts.reduce(reduce, from);
const at = (key: StateKey, ...acts: readonly Act[]): Flow => run(startFlow(STARTS[key]()), ...acts);
const SAVE: Act = { do: 'saveDate', day: REPLY_BY };
const LANDS: Act = { do: 'dateLands' };

describe('setting a reply-by date from the timeline (AM-03)', () => {
  it('opens Reply by over the timeline, and closes with nothing changed', () => {
    const open = at('needs-a-date', { do: 'setDate' });
    const closed = run(open, { do: 'close' });

    expect(open.layer).toEqual({ kind: 'replyBy', saving: 'none', day: null });
    expect([covers(open), closed.layer, closed.dated]).toEqual([true, null, false]);
    expect(closed.live).toEqual(at('needs-a-date').live);
  });

  it('gives the timeline the reminders of a schedule that always had the date', () => {
    const saved = at('needs-a-date', { do: 'setDate' }, SAVE, LANDS);

    expect([saved.layer, saved.dated]).toEqual([null, true]);
    expect(saved.live.setup).toEqual(STARTS.timeline().setup);
    expect(railOf(saved.live.setup).map((entry) => entry.kind)).toEqual(
      railOf(STARTS.timeline().setup).map((entry) => entry.kind),
    );
    expect(controlOf(saved.live.setup, 'reminders')).toBe('switch');
  });

  it('works the sends out from the day that was chosen', () => {
    const { setup } = at(
      'needs-a-date',
      { do: 'setDate' },
      { do: 'saveDate', day: '2026-11-02' },
      LANDS,
    ).live;
    const days = railOf(setup).flatMap((entry) =>
      entry.kind === 'send' && entry.point.message === 'reminders' ? [entry.point.day] : [],
    );

    expect(days).toEqual(['2026-10-26', '2026-10-30', '2026-11-01']);
  });

  it('changes nothing until the save is back, and sends one save however often it is pressed', () => {
    const pressed = at('needs-a-date', { do: 'setDate' }, SAVE);
    const again = run(pressed, { do: 'saveDate', day: '2026-11-01' });

    expect(again).toBe(pressed);
    expect(pressed.live).toEqual(at('needs-a-date').live);
    expect(run(pressed, LANDS, LANDS).live.setup.replyBy).toBe(REPLY_BY);
  });

  it('keeps the sheet and the schedule when the save fails, and saves at the next press', () => {
    const failed = at('reply-by-saves-slowly', SAVE, LANDS);
    const saved = run(failed, SAVE, LANDS);

    expect(failed.layer).toMatchObject({ kind: 'replyBy', saving: 'failed' });
    expect([failed.live, failed.dated]).toEqual([at('needs-a-date').live, false]);
    expect([saved.layer, saved.dated, saved.live.setup.replyBy]).toEqual([null, true, REPLY_BY]);
  });

  it('leaves no reminder to send after replies are closed at once', () => {
    const { setup } = at(
      'needs-a-date',
      { do: 'setDate' },
      { do: 'saveDate', day: '2026-10-23' },
      LANDS,
    ).live;

    expect(railOf(setup)[0]).toEqual({ kind: 'undated', message: 'reminders', why: 'noUpcoming' });
    expect(railOf(setup)).not.toContainEqual(expect.objectContaining({ marker: 'repliesClose' }));
  });

  it.each([
    ['needs-a-date', 'setDate'],
    ['needs-a-date-text', 'needsDate'],
    ['no-date-far-off', 'switch'],
    ['no-date-meals', 'switch'],
  ] as const)('offers in %s what its board has: %s', (key, control) => {
    const { setup } = STARTS[key]();

    expect([setup.replyBy, controlOf(setup, 'reminders')]).toEqual([null, control]);
  });

  it('opens each of its own states from the schedule that needs a date', () => {
    for (const key of [
      'reply-by',
      'reply-by-chosen',
      'reply-by-refused',
      'reply-by-now',
      'reply-by-not-saved',
      'reply-by-discard',
      'reply-by-saves-slowly',
    ] as const) {
      const { live, layer } = at(key);
      expect([key, layer?.kind, needsReplyBy(live.setup)]).toEqual([key, 'replyBy', true]);
    }
  });
});
