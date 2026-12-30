import { describe, expect, it } from 'vitest';

import { type Act, type Flow, HELD, noticeOf, reduce, startFlow } from './automaticFlow.ts';
import { questionOf, shownOn, warningsOf } from './automaticPaid.ts';
import { railOf, waitingOf } from './automaticRules.ts';
import { STARTS, type StateKey } from './automaticStates.ts';

const run = (from: Flow, ...acts: readonly Act[]): Flow => acts.reduce(reduce, from);
const at = (key: StateKey, ...acts: readonly Act[]): Flow => run(startFlow(STARTS[key]()), ...acts);
const PRESS: Act = { do: 'press', key: 'reminders' };
const TURN_OFF: Act = { do: 'answer', off: true };
const LANDS: Act = { do: 'settle', key: 'reminders' };
const BEFORE_BACK: Act = { do: 'settle', key: 'before' };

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

describe('a second switch, pressed while the first still saves', () => {
  const BEFORE: Act = { do: 'press', key: 'before' };
  const BEFORE_LANDS: Act = { do: 'settle', key: 'before' };
  const both = (key: StateKey) => at(key, PRESS, TURN_OFF, BEFORE);

  it('asks once the first is back, and names it as staying on only where it does', () => {
    const pressed = both('timeline');
    const saved = run(pressed, LANDS);
    const failed = run(both('not-saved-again'), LANDS);

    expect([pressed.live.asking, pressed.live.waiting]).toEqual([null, 'before']);
    expect(shownOn(pressed.live, 'before')).toBe(true);
    expect([saved.live.asking, saved.live.waiting]).toEqual(['before', null]);
    expect(questionOf(saved.live)?.stays).toBeNull();
    expect(failed.live.asking).toBe('before');
    expect(questionOf(failed.live)?.stays).toBe('reminders');
  });

  it('does the same the other way round', () => {
    const pressed = at('timeline', BEFORE, TURN_OFF, PRESS);
    const saved = run(pressed, BEFORE_LANDS);

    expect(pressed.live.asking).toBeNull();
    expect(saved.live.asking).toBe('reminders');
    expect(questionOf(saved.live)?.stays).toBeNull();
  });

  it('is one press however often it is made, and cancels nothing by itself', () => {
    const saved = run(both('timeline'), BEFORE, BEFORE, LANDS);

    expect(saved.live.asking).toBe('before');
    expect(saved.live.saving).toEqual({});
    expect(run(saved, { do: 'answer', off: false }).live.setup.switches).toMatchObject({
      reminders: false,
      before: true,
    });
  });

  it('waits for a paid option that still saves', () => {
    const pressed = at(
      'timeline',
      { do: 'channels', message: 'reminders' },
      { do: 'press', key: 'remindersSms' },
      { do: 'close' },
      BEFORE,
    );

    expect(pressed.live.asking).toBeNull();
    expect(run(pressed, { do: 'settle', key: 'remindersSms' }).live.asking).toBe('before');
  });

  it.each([
    { do: 'messages' },
    { do: 'back' },
    { do: 'rules' },
    { do: 'preview', message: 'before' },
    { do: 'channels', message: 'before' },
  ] as const)('is not asked over what was opened since ($do)', (then) => {
    const saved = run(both('timeline'), then, LANDS);

    expect([saved.live.asking, saved.live.waiting]).toEqual([null, null]);
    expect(shownOn(saved.live, 'before')).toBe(true);
  });
});

describe('the brief notice', () => {
  const fails = (
    key: 'remindersSms' | 'remindersWhatsApp' | 'beforeTexts',
    seen = false,
  ): Act[] => [
    { do: 'press', key },
    { do: 'settle', key, seen },
  ];
  const away = (...acts: readonly Act[]) => at('not-saved-again', ...acts);

  it('names a paid option that failed out of sight, until it is closed', () => {
    const failed = away({ do: 'messages' }, ...fails('beforeTexts'));

    expect(noticeOf(failed)).toBe('beforeTexts');
    expect(noticeOf(run(failed, { do: 'open' }))).toBe('beforeTexts');
    expect(noticeOf(run(failed, { do: 'told' }))).toBeNull();
    expect(run(failed, { do: 'told' }).live.troubles).toMatchObject({ beforeTexts: 'notSaved' });
  });

  it('is not needed where its line is seen, nor in its own Channels', () => {
    const open: Act = { do: 'channels', message: 'before' };

    expect(noticeOf(away(...fails('beforeTexts', true)))).toBeNull();
    expect(noticeOf(away(open, ...fails('beforeTexts'), { do: 'close' }))).toBeNull();
    expect(noticeOf(away({ do: 'press', key: 'before' }, TURN_OFF, BEFORE_BACK))).toBeNull();
  });

  it('waits under what is open, and does not come back from under what is opened over it', () => {
    const under = away({ do: 'rules' }, ...fails('beforeTexts'));
    expect(noticeOf(under)).toBeNull();
    const shown = run(under, { do: 'close' });
    expect(noticeOf(shown)).toBe('beforeTexts');

    for (const then of [{ do: 'rules' }, PRESS] as const)
      expect(noticeOf(run(shown, then, { do: 'back' }))).toBeNull();
  });

  it('comes once for each that failed, in their order', () => {
    const both = away(...fails('remindersSms'), ...fails('remindersWhatsApp'));
    const second = run(both, { do: 'told' });

    expect([noticeOf(both), noticeOf(second)]).toEqual(['remindersSms', 'remindersWhatsApp']);
    expect(noticeOf(run(second, { do: 'told' }))).toBeNull();
    const opened = run(both, { do: 'channels', message: 'reminders' }, { do: 'close' });
    expect(noticeOf(opened)).toBeNull();
  });

  it('is not said of an option that has saved since', () => {
    const tried = fails('beforeTexts');
    const failed = at('paid-saves-slowly', { do: 'rules' }, ...tried);

    expect(noticeOf(run(failed, { do: 'close' }))).toBe('beforeTexts');
    expect(noticeOf(run(failed, ...tried, { do: 'close' }))).toBeNull();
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

describe('the balance', () => {
  const short = (flow: Flow) => warningsOf(flow.live.setup).map(({ message }) => message);

  it('is spent elsewhere too, and the next paid send is short of it from then on', () => {
    const enough = at('few-credits', { do: 'credits', credits: 100 });
    const spent = run(
      enough,
      { do: 'press', key: 'remindersWhatsApp' },
      { do: 'credits', credits: 0 },
    );

    expect(short(enough)).toEqual([]);
    expect(short(spent)).toEqual(['reminders']);
    expect(spent.live.saving).toEqual({ remindersWhatsApp: true });
    expect(run(spent, { do: 'credits', credits: 0 })).toBe(spent);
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
