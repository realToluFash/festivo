import { describe, expect, it } from 'vitest';

import { type Act, type Flow, HELD, reduce, startFlow } from './automaticFlow.ts';
import { shownOn } from './automaticPaid.ts';
import { railOf, waitingOf } from './automaticRules.ts';
import { STARTS, type StateKey } from './automaticStates.ts';

const run = (from: Flow, ...acts: readonly Act[]): Flow => acts.reduce(reduce, from);
const at = (key: StateKey, ...acts: readonly Act[]): Flow => run(startFlow(STARTS[key]()), ...acts);
const PRESS: Act = { do: 'press', key: 'reminders' };
const TURN_OFF: Act = { do: 'answer', off: true };
const LANDS: Act = { do: 'settle', key: 'reminders' };

describe('the summary and the timeline', () => {
  it('goes there and back, with what was changed on the way', () => {
    const back = at('messages', { do: 'open' }, PRESS, TURN_OFF, LANDS, { do: 'messages' });

    expect(back.screen).toBe('messages');
    expect(back.live.setup.switches.reminders).toBe(false);
  });

  it('closes what is on top first, whoever asks it to go back', () => {
    const asked = at('timeline', { do: 'channels', message: 'reminders' }, { do: 'back' }, PRESS);
    const kept = run(asked, { do: 'back' });

    expect([asked.layer, asked.live.asking]).toEqual([null, 'reminders']);
    expect([kept.live.asking, kept.screen]).toEqual([null, 'timeline']);
    expect(shownOn(kept.live, 'reminders')).toBe(true);
    expect(run(kept, { do: 'back' }).screen).toBe('messages');
  });
});

describe('a switch', () => {
  it('stays on while its question is open, and goes over once it is answered', () => {
    const asked = at('timeline', PRESS);
    const answered = run(asked, TURN_OFF);

    expect(shownOn(asked.live, 'reminders')).toBe(true);
    expect(answered.live.asking).toBeNull();
    expect(shownOn(answered.live, 'reminders')).toBe(false);
    expect(run(answered, LANDS).landed).toEqual({ key: 'reminders', on: false, trouble: null });
  });

  it('says what stays when a save fails, and goes through at the next press', () => {
    const failed = at('switch-not-saved');
    const through = run(failed, PRESS, TURN_OFF, LANDS);

    expect(failed.live.troubles).toEqual({ reminders: 'notSaved' });
    expect(through.live.troubles).toEqual({});
    expect(railOf(through.live.setup)[0]).toMatchObject({ kind: 'undated', message: 'reminders' });
  });

  it('puts the line back and changes nothing else when the second press fails too', () => {
    const failed = at('not-saved-again');
    const pressed = run(failed, PRESS, TURN_OFF);
    const again = run(pressed, LANDS);

    expect(pressed.live.troubles).toEqual({});
    expect(again.live).toEqual(failed.live);
    expect(again.landed).toEqual({ key: 'reminders', on: true, trouble: 'notSaved' });
  });

  it('changes nothing while offline, in Channels and on either card', () => {
    const { setup } = startFlow(STARTS['not-saved-again']()).live;
    for (const key of ['remindersSms', 'remindersWhatsApp', 'beforeTexts'] as const) {
      const after = at('not-saved-again', { do: 'press', key }, { do: 'settle', key });

      expect(after.live.setup).toEqual(setup);
      expect(after.live.troubles[key]).toBe('notSaved');
    }
  });

  it.each([
    ['channels-not-allowed', 'remindersWhatsApp', 'notAllowed'],
    ['switch-event-state', 'before', 'eventState'],
  ] as const)('is refused again in %s', (state, key, trouble) => {
    const start = at(state);
    const after = run(start, { do: 'press', key }, TURN_OFF, { do: 'settle', key });

    expect(start.live.troubles).toEqual({ [key]: trouble });
    expect(after.live).toEqual(start.live);
  });

  it('does nothing for somebody who may only read', () => {
    const { live } = at('view-only');
    for (const key of ['reminders', 'before', 'beforeTexts'] as const)
      expect(at('view-only', { do: 'press', key }).live).toEqual(live);
  });
});

describe('Channels', () => {
  it('keeps an option in the sheet it was turned off in', () => {
    const open = at(
      'requested-off',
      { do: 'channels', message: 'reminders' },
      { do: 'press', key: 'remindersWhatsApp' },
      { do: 'settle', key: 'remindersWhatsApp' },
    );
    const off = run(open, { do: 'press', key: 'remindersWhatsApp' }, { do: 'close' });

    expect(open.layer).toMatchObject({ kind: 'channels', paid: ['remindersWhatsApp'] });
    expect(off.layer).toBeNull();
  });

  it('leaves the counts beside it as they are, whichever way a guest is told', () => {
    const before = at('channels');
    const after = run(
      before,
      { do: 'press', key: 'remindersWhatsApp' },
      { do: 'settle', key: 'remindersWhatsApp' },
    );

    expect(waitingOf(after.live.setup, 'reminders')).toBe(
      waitingOf(before.live.setup, 'reminders'),
    );
  });
});

describe('the preview', () => {
  const asks = (flow: Flow) => (flow.layer?.kind === 'preview' ? flow.layer.read : null);

  it('drops an answer to the message that was open before', () => {
    const first = at('timeline', { do: 'preview', message: 'reminders' });
    const second = run(first, { do: 'close' }, { do: 'preview', message: 'before' });
    const late = run(second, { do: 'read', key: asks(first)?.key ?? '', ok: true });

    expect(asks(late)).toEqual({ key: asks(second)?.key, status: 'loading' });
    expect(asks(run(late, { do: 'read', key: asks(second)?.key ?? '', ok: true }))?.status).toBe(
      'ready',
    );
  });

  it('drops an answer to the same message closed and opened again', () => {
    const first = at('timeline', { do: 'preview', message: 'before' });
    const again = run(first, { do: 'close' }, { do: 'preview', message: 'before' });

    expect(asks(run(again, { do: 'read', key: asks(first)?.key ?? '', ok: false }))?.status).toBe(
      'loading',
    );
  });

  it('tries again with its tab and its rules as they were', () => {
    const failed = at('preview-failed', { do: 'fold' }, { do: 'tab', channel: 'sms' });
    const again = run(failed, { do: 'again' });

    expect(asks(failed)).toEqual({ key: HELD, status: 'failed' });
    expect(again.layer).toMatchObject({ channel: 'sms', rules: true, read: { status: 'loading' } });
  });
});
